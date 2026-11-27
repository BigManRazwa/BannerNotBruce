import { supabase } from './supabase'
import { SIZES, MATERIALS, GROMMETS, getCustomPrice } from '../context/OrderContext'
import { TURNAROUNDS } from './orderStatus'
import { isRenderableImage, renderComposite } from './design'

const DESIGN_BUCKET = 'designs'

// Turn raw Supabase errors into something the user (or developer) can act on
export function friendlyError(error) {
  if (!error) return ''
  const msg = error.message || String(error)
  if (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|Could not find the table/i.test(msg)) {
    return 'Database pesanan belum disiapkan. Jalankan file supabase/schema.sql di Supabase SQL Editor.'
  }
  if (/Bucket not found/i.test(msg)) {
    return 'Penyimpanan file desain belum disiapkan. Jalankan file supabase/schema.sql di Supabase SQL Editor.'
  }
  if (/exceeded the maximum allowed size|Payload too large/i.test(msg)) {
    return 'File desain terlalu besar (maksimal 50 MB).'
  }
  if (/Failed to fetch|NetworkError/i.test(msg)) {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.'
  }
  return msg
}

function safeFileName(name = 'desain') {
  return name.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').slice(-80)
}

/**
 * Upload the design and create the order.
 * Prices are recalculated by the database, so the values sent here are informational only.
 */
export async function createOrder({ order, profile, user }) {
  const size = SIZES[order.selectedSize ?? 1] || SIZES[1]
  if (!order.uploadedFileUrl || !order.uploadedFile) throw new Error('Upload desain terlebih dahulu.')

  const widthCm = size.isCustom ? Number(order.customWidth) || 100 : size.w
  const heightCm = size.isCustom ? Number(order.customHeight) || 200 : size.h

  // 1. Prepare the file. For images, upload exactly what sits inside the banner lines
  //    (the crop/position the customer approved in the preview). Other formats go up as-is.
  let blob = null
  let fileName = order.uploadedFile.name
  let mime = order.uploadedFile.type
  if (isRenderableImage(order.uploadedFile.type)) {
    try {
      const out = await renderComposite({
        src: order.uploadedFileUrl, transform: order.designTransform, bannerW: widthCm, bannerH: heightCm,
      })
      blob = out.blob
      fileName = `${order.uploadedFile.name.replace(/\.[^.]+$/, '')}-cetak-${widthCm}x${heightCm}cm.jpg`
      mime = 'image/jpeg'
    } catch {
      blob = null // fall back to the original file
    }
  }
  if (!blob) blob = await (await fetch(order.uploadedFileUrl)).blob()

  // 2. Upload the design file to the customer's private folder
  const path = `${user.id}/${Date.now()}-${safeFileName(fileName)}`
  const { error: uploadError } = await supabase.storage
    .from(DESIGN_BUCKET)
    .upload(path, blob, { contentType: mime || blob.type, upsert: false })
  if (uploadError) throw new Error(friendlyError(uploadError))

  // 3. Create the order row
  const customConfirmedPrice = size.isCustom ? getCustomPrice(widthCm, heightCm) : null
  if (size.isCustom && !customConfirmedPrice) {
    await supabase.storage.from(DESIGN_BUCKET).remove([path])
    throw new Error(`Harga untuk ukuran custom ${widthCm} × ${heightCm} cm belum dikonfirmasi oleh Staff. Silakan klik tombol Cek Harga terlebih dahulu.`)
  }
  const basePrice = size.isCustom ? customConfirmedPrice : (Number(size.price) || 150000)
  const matExtra = Number((MATERIALS[order.selectedMaterial] || MATERIALS[0])?.extra) || 0
  const grommetExtra = Number((GROMMETS[order.selectedGrommet] || GROMMETS[0])?.extra) || 0
  const turnObj = TURNAROUNDS[order.selectedTurnaround] || TURNAROUNDS[0]
  const turnFee = Number(turnObj?.fee) || 0
  const qty = Math.max(1, Number(order.quantity) || 1)
  const unitPrice = basePrice + matExtra + grommetExtra
  const subtotal = unitPrice * qty
  const tax = Math.round(subtotal * 0.11)
  const total = subtotal + turnFee + tax

  const row = {
    user_id: user.id,
    size_name: size.isCustom ? 'Ukuran Custom' : size.name,
    width_cm: widthCm,
    height_cm: heightCm,
    is_custom: !!size.isCustom,
    material: (MATERIALS[order.selectedMaterial] || MATERIALS[0]).name,
    grommet: (GROMMETS[order.selectedGrommet] || GROMMETS[0]).name,
    turnaround: turnObj.key,
    quantity: qty,
    unit_price: unitPrice,
    subtotal,
    turnaround_fee: turnFee,
    tax,
    total,
    production_notes: order.productionNotes?.trim() || null,
    design_path: path,
    design_name: fileName,
    design_mime: mime || blob.type || null,
    design_size: blob.size || null,
    contact: { ...profile, email: user.email },
  }

  const { data, error } = await supabase.from('orders').insert(row).select().single()
  if (error) {
    // Don't leave an orphaned file behind if the order couldn't be saved
    await supabase.storage.from(DESIGN_BUCKET).remove([path])
    throw new Error(friendlyError(error))
  }
  return data
}

export async function listMyOrders(userId) {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_events(id, status, note, created_at)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw new Error(friendlyError(error))

  const rows = data || []
  for (const row of rows) {
    row.order_events?.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  }

  // Sign image thumbnails in a single batch so Pesanan Saya shows real design previews
  const thumbPaths = rows
    .filter(r => r.design_path && (!r.design_mime || r.design_mime.startsWith('image/')))
    .map(r => r.design_path)

  const urlMap = {}
  if (thumbPaths.length > 0) {
    try {
      const { data: signed } = await supabase.storage.from(DESIGN_BUCKET).createSignedUrls(thumbPaths, 3600)
      for (const s of signed || []) {
        if (s.signedUrl) urlMap[s.path] = s.signedUrl
      }
    } catch { /* ignore thumbnail signing errors */ }
  }

  return rows.map(r => ({
    ...r,
    thumbnail_url: urlMap[r.design_path] || null,
  }))
}

export async function getOrderByCode(code) {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_events(id, status, note, created_at)')
    .eq('order_code', code)
    .maybeSingle()
  if (error) throw new Error(friendlyError(error))
  if (data) data.order_events.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  return data
}

export async function getDesignUrl(path, expiresInSeconds = 3600) {
  if (!path) return null
  const { data, error } = await supabase.storage.from(DESIGN_BUCKET).createSignedUrl(path, expiresInSeconds)
  if (error) return null
  return data.signedUrl
}

/**
 * Every design the customer has sent with an order (newest first), with image thumbnails.
 * Returns { items, orderCount }.
 */
export async function listMyDesigns(userId) {
  const { data, error } = await supabase
    .from('orders')
    .select('order_code, design_path, design_name, design_mime, design_size, width_cm, height_cm, created_at')
    .eq('user_id', userId)
    .not('design_path', 'is', null)
    .order('created_at', { ascending: false })
  if (error) throw new Error(friendlyError(error))

  const seen = new Set()
  const items = (data || []).filter(row => !seen.has(row.design_path) && seen.add(row.design_path))

  const imagePaths = items.filter(i => i.design_mime?.startsWith('image/')).map(i => i.design_path)
  const urls = {}
  if (imagePaths.length) {
    const { data: signed } = await supabase.storage.from(DESIGN_BUCKET).createSignedUrls(imagePaths, 3600)
    for (const s of signed || []) if (s.signedUrl) urls[s.path] = s.signedUrl
  }
  return { items: items.map(i => ({ ...i, url: urls[i.design_path] || null })), orderCount: data?.length || 0 }
}

/** Download a previously used design so it can be placed on a new banner. */
export async function downloadDesign(path) {
  const { data, error } = await supabase.storage.from(DESIGN_BUCKET).download(path)
  if (error) throw new Error(friendlyError(error))
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = e => resolve(e.target.result)
    reader.onerror = () => reject(new Error('Gagal membaca file desain'))
    reader.readAsDataURL(data)
  })
  return { blob: data, dataUrl }
}

/** Calls `onChange` whenever the order or its status history changes. Returns an unsubscribe function. */
export function subscribeToOrder(orderId, onChange) {
  const channel = supabase
    .channel(`order-${orderId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` }, onChange)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_events', filter: `order_id=eq.${orderId}` }, onChange)
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}

/** Calls `onChange` whenever any of the user's orders change. Returns an unsubscribe function. */
export function subscribeToMyOrders(userId, onChange) {
  const channel = supabase
    .channel(`orders-of-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${userId}` }, onChange)
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}

/** Staff / Admin: list all orders across all customers */
export async function listAllOrders() {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_events(id, status, note, created_at)')
    .order('created_at', { ascending: false })
  if (error) throw new Error(friendlyError(error))
  for (const row of data || []) {
    row.order_events?.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  }
  return data || []
}

/** Staff / Admin: move an order to a new production stage (and log an optional note) */
export async function updateOrderStatus(orderId, status, note = '') {
  const { data, error } = await supabase.rpc('update_order_status', {
    p_order_id: orderId,
    p_status: status,
    p_note: note?.trim() || null,
  })
  if (error) throw new Error(friendlyError(error))
  return data
}

async function callStaffServerApi(path, body = {}) {
  const { data: { session } } = await supabase.auth.getSession()
  const accessToken = session?.access_token
  if (!accessToken) throw new Error('Sesi login tidak ditemukan.')

  const res = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(body),
  })

  const contentType = res.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    throw new Error(`Endpoint ${path} hanya aktif saat dijalankan di Vercel (atau vercel dev), bukan Vite dev biasa.`)
  }

  const payload = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(payload?.error || `Request ke ${path} gagal (${res.status})`)
  }
  return payload
}

/** Staff / Admin: archive a completed order to Google Drive and free Supabase Storage */
export function archiveOrderToDrive(orderId) {
  return callStaffServerApi('/api/gdrive-sync', { orderId })
}

/** Staff / Admin: run live end-to-end health check for Vercel env, Supabase schema/storage, and Google Drive */
export function checkDriveHealth(writeTest = false) {
  return callStaffServerApi('/api/gdrive-health', { writeTest })
}

/** Customer (or Staff): confirm that the delivered banner is in the customer's hands -> marks order 'completed' */
export async function confirmOrderReceived(orderId, note = '') {
  const { data, error } = await supabase.rpc('confirm_order_received', {
    p_order_id: orderId,
    p_note: note?.trim() || null,
  })
  if (error) throw new Error(friendlyError(error))
  return data
}

/** Build the arrival notification email & confirmation link for the customer */
export function buildArrivalConfirmationEmail(order) {
  const c = order?.contact || {}
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173'
  const confirmUrl = `${origin}/pesanan/${order.order_code}?confirm=1`
  const subject = `[CetakBanner] Pesanan #${order.order_code} Telah Tiba — Mohon Konfirmasi Penerimaan`
  const body = [
    `Halo ${c.full_name || 'Pelanggan CetakBanner'},`,
    '',
    `Pesanan banner Anda (#${order.order_code} — ${order.width_cm} × ${order.height_cm} cm, ${order.quantity} Pcs) telah tiba di alamat tujuan:`,
    `${c.address || ''}${c.city ? `, ${c.city}` : ''}`,
    '',
    'Apakah barang sudah berada di tangan Anda dalam kondisi baik?',
    'Silakan klik tautan berikut untuk mengonfirmasi penerimaan dan menyelesaikan pesanan:',
    confirmUrl,
    '',
    'Terima kasih telah memesan di CetakBanner!',
  ].join('\n')

  const mailtoUrl = c.email
    ? `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    : null

  return { to: c.email || '', subject, body, confirmUrl, mailtoUrl }
}

/** Admin only: delete an order and its design file */
export async function deleteOrder(orderId, designPath) {
  if (designPath) {
    await supabase.storage.from(DESIGN_BUCKET).remove([designPath])
  }
  const { error } = await supabase.from('orders').delete().eq('id', orderId)
  if (error) throw new Error(friendlyError(error))
}

/** Staff / Admin: subscribe to all order & status changes in real time */
export function subscribeToAllOrders(onChange) {
  const channel = supabase
    .channel('all-orders-admin')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, onChange)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_events' }, onChange)
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}

