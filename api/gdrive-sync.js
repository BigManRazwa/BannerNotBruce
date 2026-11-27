import {
  createSupabaseAdmin,
  authorizeDriveRequest,
  getGoogleAccessToken,
  findOrCreateFolder,
  uploadFileToFolder,
  formatJakartaDateKey,
  formatOrderFolderName,
  buildServerOrderDescriptionTxt,
} from './_lib/gdrive.js'

const DESIGN_BUCKET = 'designs'
const SYNCING_MARKER = '__SYNCING__'

function parseBody(req) {
  if (!req.body) return {}
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body) } catch { return {} }
  }
  return req.body
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const rootFolderId = process.env.GDRIVE_ROOT_FOLDER_ID
  const supabaseAdmin = createSupabaseAdmin()

  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY' })
  }
  if (!rootFolderId) {
    return res.status(500).json({ error: 'Missing GDRIVE_ROOT_FOLDER_ID' })
  }

  const authCheck = await authorizeDriveRequest(req, supabaseAdmin)
  if (!authCheck.ok) {
    return res.status(401).json({ error: 'Unauthorized request' })
  }

  const body = parseBody(req)
  const record = body.record || null
  const orderId = body.orderId || record?.id

  if (!orderId) {
    return res.status(400).json({ error: 'Missing orderId or webhook record.id' })
  }

  // Quick pre-filter for non-completed webhook updates before hitting extra logic
  if (record && record.status && record.status !== 'completed') {
    return res.status(200).json({ ok: true, skipped: true, reason: 'Status is not completed' })
  }

  const { data: order, error: fetchErr } = await supabaseAdmin
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle()

  if (fetchErr || !order) {
    return res.status(404).json({ error: fetchErr?.message || 'Order not found' })
  }

  if (order.status !== 'completed') {
    return res.status(200).json({ ok: true, skipped: true, reason: `Order status is '${order.status}', waiting for 'completed'` })
  }

  if (order.gdrive_synced_at) {
    return res.status(200).json({
      ok: true,
      skipped: true,
      reason: 'Already archived to Google Drive',
      gdrive_folder_url: order.gdrive_folder_url,
    })
  }

  // Prevent concurrent webhook + manual triggers from duplicating uploads
  const lastUpdateMs = order.updated_at ? new Date(order.updated_at).getTime() : 0
  if (order.gdrive_error === SYNCING_MARKER && Date.now() - lastUpdateMs < 120000) {
    return res.status(200).json({ ok: true, skipped: true, reason: 'Archive sync already in progress' })
  }

  await supabaseAdmin
    .from('orders')
    .update({ gdrive_error: SYNCING_MARKER })
    .eq('id', order.id)

  try {
    const accessToken = await getGoogleAccessToken()
    const dateKey = formatJakartaDateKey(order.created_at)
    const orderFolderName = formatOrderFolderName(order)

    // 1. Date folder inside Root Folder (e.g. Antrean Cetak / 2026-11-27)
    const dateFolder = await findOrCreateFolder(accessToken, dateKey, rootFolderId)
    // 2. Order folder inside Date folder (e.g. 2026-11-27 / CB-261127-ABCDE - Budi Santoso)
    const orderFolder = await findOrCreateFolder(accessToken, orderFolderName, dateFolder.id)

    // 3. Upload detail-pesanan-{order_code}.txt
    const txtContent = buildServerOrderDescriptionTxt(order)
    await uploadFileToFolder(accessToken, {
      name: `detail-pesanan-${order.order_code}.txt`,
      mimeType: 'text/plain; charset=utf-8',
      dataBuffer: Buffer.from(txtContent, 'utf-8'),
      parentId: orderFolder.id,
    })

    // 4. Download design from Supabase Storage and upload to Google Drive
    let uploadedDesign = null
    if (order.design_path) {
      const { data: blob, error: dlErr } = await supabaseAdmin.storage
        .from(DESIGN_BUCKET)
        .download(order.design_path)

      if (dlErr || !blob) {
        throw new Error(`Failed downloading Supabase design '${order.design_path}': ${dlErr?.message || 'empty blob'}`)
      }

      const arrayBuffer = await blob.arrayBuffer()
      const designBuffer = Buffer.from(arrayBuffer)
      const imgFileName = order.design_name || `desain-${order.order_code}-${order.width_cm}x${order.height_cm}cm.jpg`

      uploadedDesign = await uploadFileToFolder(accessToken, {
        name: imgFileName,
        mimeType: order.design_mime || blob.type || 'application/octet-stream',
        dataBuffer: designBuffer,
        parentId: orderFolder.id,
      })

      // Delete heavy design file from Supabase only AFTER verified Google Drive upload
      // (skip deletion only in the rare case another order points to the exact same path)
      const { data: sharedRefs } = await supabaseAdmin
        .from('orders')
        .select('id')
        .eq('design_path', order.design_path)
        .neq('id', order.id)
        .limit(1)

      if (!sharedRefs || sharedRefs.length === 0) {
        await supabaseAdmin.storage.from(DESIGN_BUCKET).remove([order.design_path])
      }
    }

    const folderUrl = orderFolder.webViewLink || `https://drive.google.com/drive/folders/${orderFolder.id}`
    const syncedAt = new Date().toISOString()

    const { error: updateErr } = await supabaseAdmin
      .from('orders')
      .update({
        gdrive_folder_id: orderFolder.id,
        gdrive_folder_url: folderUrl,
        gdrive_file_id: uploadedDesign?.id || order.gdrive_file_id || null,
        gdrive_file_url: uploadedDesign?.webViewLink || order.gdrive_file_url || null,
        gdrive_synced_at: syncedAt,
        gdrive_error: null,
        design_path: order.design_path ? null : order.design_path,
      })
      .eq('id', order.id)

    if (updateErr) {
      throw new Error(`Drive upload succeeded, but failed updating order record: ${updateErr.message}`)
    }

    return res.status(200).json({
      ok: true,
      order_code: order.order_code,
      folder_path: `/${dateKey}/${orderFolderName}/`,
      gdrive_folder_url: folderUrl,
      gdrive_file_url: uploadedDesign?.webViewLink || null,
      supabase_storage_cleaned: Boolean(order.design_path),
    })
  } catch (err) {
    const errMsg = String(err?.message || err || 'Unknown Drive sync error').slice(0, 500)
    await supabaseAdmin
      .from('orders')
      .update({ gdrive_error: errMsg })
      .eq('id', order.id)
    return res.status(500).json({ error: errMsg })
  }
}
