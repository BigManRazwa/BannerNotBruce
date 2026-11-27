import { createClient } from '@supabase/supabase-js'

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files'
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files'

export function createSupabaseAdmin() {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) {
    return null
  }
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export async function authorizeDriveRequest(req, supabaseAdmin) {
  const webhookSecret = process.env.GDRIVE_WEBHOOK_SECRET
  const headerSecret =
    req.headers['x-webhook-secret'] ||
    req.headers['x-gdrive-secret'] ||
    ''

  const authHeader = req.headers.authorization || ''
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''

  if (webhookSecret && (headerSecret === webhookSecret || bearerToken === webhookSecret)) {
    return { ok: true, mode: 'webhook' }
  }

  if (bearerToken && supabaseAdmin) {
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(bearerToken)
    const user = userData?.user
    if (!userErr && user) {
      if (String(user.email || '').toLowerCase() === 'admin@gmail.com') {
        return { ok: true, mode: 'staff_jwt', userId: user.id }
      }
      const { data: roleRow } = await supabaseAdmin
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .maybeSingle()

      if (roleRow?.role === 'admin' || roleRow?.role === 'staff') {
        return { ok: true, mode: 'staff_jwt', userId: user.id }
      }
    }
  }

  return { ok: false }
}

function escapeDriveQuery(value = '') {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

export async function getGoogleAccessToken() {
  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or GOOGLE_REFRESH_TOKEN environment variables')
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  })

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) {
    throw new Error(`Google OAuth token refresh failed (${res.status}): ${data.error_description || data.error || 'Unknown error'}`)
  }

  return data.access_token
}

export async function verifyRootFolder(accessToken, rootFolderId) {
  const params = new URLSearchParams({
    fields: 'id,name,mimeType,trashed',
    supportsAllDrives: 'true',
  })
  const res = await fetch(`${DRIVE_FILES_URL}/${encodeURIComponent(rootFolderId)}?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.trashed) {
    throw new Error(`Root Drive folder inaccessible (${res.status}): ${data.error?.message || rootFolderId}`)
  }
  return data
}

export async function findOrCreateFolder(accessToken, name, parentId) {
  const q = [
    `name = '${escapeDriveQuery(name)}'`,
    `mimeType = 'application/vnd.google-apps.folder'`,
    `'${escapeDriveQuery(parentId)}' in parents`,
    'trashed = false',
  ].join(' and ')

  const searchParams = new URLSearchParams({
    q,
    fields: 'files(id,name,webViewLink)',
    pageSize: '1',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  })

  const searchRes = await fetch(`${DRIVE_FILES_URL}?${searchParams}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const searchData = await searchRes.json().catch(() => ({}))
  if (!searchRes.ok) {
    throw new Error(`Drive folder search failed (${searchRes.status}): ${searchData.error?.message || 'Unknown error'}`)
  }

  if (searchData.files?.length > 0) {
    return searchData.files[0]
  }

  const createRes = await fetch(`${DRIVE_FILES_URL}?fields=id,name,webViewLink&supportsAllDrives=true`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    }),
  })
  const created = await createRes.json().catch(() => ({}))
  if (!createRes.ok || !created.id) {
    throw new Error(`Drive folder create failed (${createRes.status}): ${created.error?.message || 'Unknown error'}`)
  }
  return created
}

async function findExistingFileInFolder(accessToken, fileName, parentId) {
  const q = [
    `name = '${escapeDriveQuery(fileName)}'`,
    `mimeType != 'application/vnd.google-apps.folder'`,
    `'${escapeDriveQuery(parentId)}' in parents`,
    'trashed = false',
  ].join(' and ')

  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,webViewLink)',
    pageSize: '1',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  })

  const res = await fetch(`${DRIVE_FILES_URL}?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) return null
  return data.files?.[0] || null
}

/**
 * Upload or replace a file inside a Drive folder via Drive API v3 resumable upload.
 * Works reliably for both small .txt summaries and large banner design binaries.
 */
export async function uploadFileToFolder(accessToken, { name, mimeType, dataBuffer, parentId }) {
  const existing = await findExistingFileInFolder(accessToken, name, parentId)
  const contentType = mimeType || 'application/octet-stream'

  const initUrl = existing?.id
    ? `${DRIVE_UPLOAD_URL}/${encodeURIComponent(existing.id)}?uploadType=resumable&fields=id,name,webViewLink&supportsAllDrives=true`
    : `${DRIVE_UPLOAD_URL}?uploadType=resumable&fields=id,name,webViewLink&supportsAllDrives=true`

  const initMethod = existing?.id ? 'PATCH' : 'POST'
  const metadata = existing?.id ? { name, mimeType: contentType } : { name, mimeType: contentType, parents: [parentId] }

  const initRes = await fetch(initUrl, {
    method: initMethod,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': contentType,
      'X-Upload-Content-Length': String(dataBuffer.byteLength),
    },
    body: JSON.stringify(metadata),
  })

  if (!initRes.ok) {
    const errText = await initRes.text().catch(() => '')
    throw new Error(`Drive upload session failed (${initRes.status}): ${errText}`)
  }

  const uploadLocation = initRes.headers.get('location')
  if (!uploadLocation) {
    throw new Error('Google Drive did not return a resumable upload Location header')
  }

  const putRes = await fetch(uploadLocation, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(dataBuffer.byteLength),
    },
    body: dataBuffer,
  })

  const uploaded = await putRes.json().catch(() => ({}))
  if (!putRes.ok || !uploaded.id) {
    throw new Error(`Drive file upload failed (${putRes.status}): ${uploaded.error?.message || 'Unknown error'}`)
  }

  return uploaded
}

export function formatJakartaDateKey(isoString) {
  if (!isoString) return 'Tanpa-Tanggal'
  const d = new Date(isoString)
  if (Number.isNaN(d.getTime())) return 'Tanpa-Tanggal'
  // en-CA yields YYYY-MM-DD cleanly in Asia/Jakarta timezone
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

export function formatOrderFolderName(order) {
  const customerName = String(order?.contact?.full_name || 'Pelanggan')
    .replace(/[^\w\s-]/g, '')
    .trim() || 'Pelanggan'
  return `${order.order_code} - ${customerName}`
}

function formatIDRServer(amount) {
  return `Rp ${Number(amount || 0).toLocaleString('id-ID')}`
}

function formatJakartaDateTime(isoString) {
  if (!isoString) return '-'
  return new Date(isoString).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const TURNAROUND_LABELS = {
  standard: 'Standar 2–3 Hari Kerja',
  express: 'Express 1 Hari Kerja',
  same_day: 'Same-Day Priority',
}

export function buildServerOrderDescriptionTxt(order) {
  const c = order.contact || {}
  const dateKey = formatJakartaDateKey(order.created_at)
  const folderName = formatOrderFolderName(order)
  const turnaroundText = TURNAROUND_LABELS[order.turnaround] || order.turnaround || '-'

  return [
    '================================================================',
    'CETAKBANNER — ARSIP PESANAN SELESAI (GOOGLE DRIVE)',
    '================================================================',
    `Path Folder Drive : /${dateKey}/${folderName}/`,
    `Kode Pesanan      : ${order.order_code}`,
    `Tanggal Masuk     : ${formatJakartaDateTime(order.created_at)}`,
    `Status Produksi   : Selesai (Diterima)`,
    `Prioritas Kerja   : ${turnaroundText}`,
    '',
    '----------------------------------------------------------------',
    '1. DATA PELANGGAN & ALAMAT PENGIRIMAN',
    '----------------------------------------------------------------',
    `Nama Pemesan      : ${c.full_name || '-'}${c.company ? ` (${c.company})` : ''}`,
    `No. Telepon / WA  : ${c.phone || '-'}`,
    `Email             : ${c.email || '-'}`,
    `Alamat Lengkap    : ${c.address || '-'}`,
    `Kota / Provinsi   : ${c.city || '-'}, ${c.province || '-'} ${c.postal_code || ''}`,
    `Patokan Alamat    : ${c.address_notes || '-'}`,
    '',
    '----------------------------------------------------------------',
    '2. SPESIFIKASI CETAK BANNER & FILE GAMBAR',
    '----------------------------------------------------------------',
    `Ukuran Banner     : ${order.width_cm} x ${order.height_cm} cm ${order.is_custom ? '(Ukuran Custom)' : `(${order.size_name || 'Standar'})`}`,
    `Orientasi         : ${Number(order.width_cm) >= Number(order.height_cm) ? 'Horizontal (Landscape)' : 'Vertikal (Portrait)'}`,
    `Material Substrat : ${order.material || '-'}`,
    `Finishing Grommet : ${order.grommet || '-'}`,
    `Jumlah Cetak      : ${order.quantity} Pcs`,
    `Nama File Gambar  : ${order.design_name || 'desain-banner.jpg'}`,
    `Ukuran File       : ${order.design_size ? `${(Number(order.design_size) / (1024 * 1024)).toFixed(2)} MB` : '-'}`,
    '',
    '----------------------------------------------------------------',
    '3. INSTRUKSI PRODUKSI / CATATAN KHUSUS PELANGGAN',
    '----------------------------------------------------------------',
    order.production_notes ? order.production_notes : '(Tidak ada catatan khusus dari pelanggan)',
    '',
    '----------------------------------------------------------------',
    '4. RINCIAN BIAYA PESANAN',
    '----------------------------------------------------------------',
    `Harga Satuan      : ${formatIDRServer(order.unit_price || 0)}`,
    `Subtotal (${order.quantity} pcs)  : ${formatIDRServer(order.subtotal || (order.unit_price || 0) * (order.quantity || 1))}`,
    `Biaya Express     : ${order.turnaround_fee ? formatIDRServer(order.turnaround_fee) : 'Gratis'}`,
    `PPN (11%)         : ${formatIDRServer(order.tax || 0)}`,
    `TOTAL BAYAR       : ${formatIDRServer(order.total || 0)}`,
    '================================================================',
  ].join('\n')
}

export async function deleteDriveFile(accessToken, fileId) {
  if (!fileId) return
  const res = await fetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok && res.status !== 404) {
    const data = await res.json().catch(() => ({}))
    throw new Error(`Drive cleanup delete failed (${res.status}): ${data.error?.message || 'Unknown error'}`)
  }
}

export async function runDriveSystemHealthCheck({ writeTest = false } = {}) {
  const requiredEnv = {
    SUPABASE_URL: Boolean(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL),
    SUPABASE_SERVICE_ROLE_KEY: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    GOOGLE_CLIENT_ID: Boolean(process.env.GOOGLE_CLIENT_ID),
    GOOGLE_CLIENT_SECRET: Boolean(process.env.GOOGLE_CLIENT_SECRET),
    GOOGLE_REFRESH_TOKEN: Boolean(process.env.GOOGLE_REFRESH_TOKEN),
    GDRIVE_ROOT_FOLDER_ID: Boolean(process.env.GDRIVE_ROOT_FOLDER_ID),
    GDRIVE_WEBHOOK_SECRET: Boolean(process.env.GDRIVE_WEBHOOK_SECRET),
  }

  const missingEnv = Object.entries(requiredEnv)
    .filter(([, present]) => !present)
    .map(([key]) => key)

  const checks = {
    env: {
      ok: missingEnv.length === 0,
      details: requiredEnv,
      missing: missingEnv,
      message: missingEnv.length === 0
        ? 'Semua environment variables lengkap'
        : `Variabel belum diisi: ${missingEnv.join(', ')}`,
    },
    supabaseDb: { ok: false, message: 'Belum dicek' },
    supabaseStorage: { ok: false, message: 'Belum dicek' },
    googleOAuth: { ok: false, message: 'Belum dicek' },
    googleDriveFolder: { ok: false, message: 'Belum dicek' },
  }

  let orderStats = null
  const supabaseAdmin = createSupabaseAdmin()

  if (!supabaseAdmin) {
    checks.supabaseDb = { ok: false, message: 'SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum ada' }
    checks.supabaseStorage = { ok: false, message: 'SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum ada' }
  } else {
    try {
      const { error: colErr } = await supabaseAdmin
        .from('orders')
        .select('id, gdrive_folder_id, gdrive_folder_url, gdrive_file_id, gdrive_file_url, gdrive_synced_at, gdrive_error')
        .limit(1)

      if (colErr) {
        checks.supabaseDb = {
          ok: false,
          message: `Kolom Google Drive belum ada / gagal baca tabel orders (${colErr.message}). Jalankan supabase/gdrive_archive_setup.sql di SQL Editor.`,
        }
      } else {
        const { data: compRows } = await supabaseAdmin
          .from('orders')
          .select('id, gdrive_synced_at, gdrive_error, design_path')
          .eq('status', 'completed')

        const completed = compRows || []
        orderStats = {
          totalCompleted: completed.length,
          syncedCount: completed.filter(r => Boolean(r.gdrive_synced_at)).length,
          pendingCount: completed.filter(r => !r.gdrive_synced_at && (!r.gdrive_error || r.gdrive_error === '__SYNCING__')).length,
          errorCount: completed.filter(r => !r.gdrive_synced_at && r.gdrive_error && r.gdrive_error !== '__SYNCING__').length,
        }
        checks.supabaseDb = {
          ok: true,
          message: `Tabel orders & 6 kolom Google Drive siap (${orderStats.syncedCount}/${orderStats.totalCompleted} order selesai sudah diarsipkan)`,
        }
      }
    } catch (err) {
      checks.supabaseDb = { ok: false, message: err.message || 'Gagal koneksi Supabase DB' }
    }

    try {
      const { data: bucket, error: bucketErr } = await supabaseAdmin.storage.getBucket('designs')
      if (bucketErr || !bucket) {
        checks.supabaseStorage = { ok: false, message: bucketErr?.message || 'Bucket designs tidak ditemukan' }
      } else {
        checks.supabaseStorage = {
          ok: true,
          message: `Bucket '${bucket.name}' siap diakses oleh service key`,
        }
      }
    } catch (err) {
      checks.supabaseStorage = { ok: false, message: err.message || 'Gagal cek Supabase Storage' }
    }
  }

  const rootFolderId = process.env.GDRIVE_ROOT_FOLDER_ID
  let accessToken = null
  try {
    accessToken = await getGoogleAccessToken()
    checks.googleOAuth = { ok: true, message: 'OAuth Refresh Token aktif (access_token berhasil dibuat)' }
  } catch (err) {
    checks.googleOAuth = { ok: false, message: err.message || 'OAuth Refresh Token gagal' }
  }

  if (accessToken && rootFolderId) {
    try {
      const folder = await verifyRootFolder(accessToken, rootFolderId)
      checks.googleDriveFolder = {
        ok: true,
        folderId: folder.id,
        folderName: folder.name,
        message: `Folder Drive terhubung: "${folder.name}" (${folder.id})`,
      }

      if (writeTest) {
        try {
          const probe = await uploadFileToFolder(accessToken, {
            name: `_cetakbanner_healthcheck_${Date.now()}.txt`,
            mimeType: 'text/plain; charset=utf-8',
            dataBuffer: Buffer.from(`CetakBanner Drive write healthcheck OK at ${new Date().toISOString()}\n`, 'utf-8'),
            parentId: folder.id,
          })
          await deleteDriveFile(accessToken, probe.id)
          checks.googleDriveWriteTest = {
            ok: true,
            message: 'Tes tulis + hapus file sementara di Google Drive berhasil (Drive bersih)',
          }
        } catch (err) {
          checks.googleDriveWriteTest = {
            ok: false,
            message: `Folder terbaca, tetapi gagal tulis/hapus tes file: ${err.message}`,
          }
        }
      }
    } catch (err) {
      checks.googleDriveFolder = { ok: false, message: err.message || 'Folder Drive tidak dapat diakses' }
    }
  } else {
    checks.googleDriveFolder = {
      ok: false,
      message: !rootFolderId ? 'GDRIVE_ROOT_FOLDER_ID belum diisi' : 'Menunggu token OAuth Google valid',
    }
  }

  const allOk = Object.values(checks).every(c => c.ok)
  return {
    ok: allOk,
    timestamp: new Date().toISOString(),
    checks,
    orderStats,
  }
}
