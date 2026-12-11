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
export async function createOrder({
  order,
  profile,
  user,
  sizes: liveSizes,
  materials: liveMaterials,
  grommets: liveGrommets,
  turnarounds: liveTurnarounds,
  priceSnapshot,
}) {
  const sizeList = liveSizes?.length ? liveSizes : SIZES
  const matList = liveMaterials?.length ? liveMaterials : MATERIALS
  const grommetList = liveGrommets?.length ? liveGrommets : GROMMETS
  const turnList = liveTurnarounds?.length ? liveTurnarounds : TURNAROUNDS

  const size = sizeList[order.selectedSize ?? 1] || sizeList[1]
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

  // 3. Create the order row (prefer live priceSnapshot from Checkout/CMS so prices always match)
  const customConfirmedPrice = size.isCustom
    ? (priceSnapshot?.isPriceConfirmed ? priceSnapshot.basePrice : getCustomPrice(widthCm, heightCm))
    : null
  if (size.isCustom && (customConfirmedPrice === null || customConfirmedPrice === undefined)) {
    await supabase.storage.from(DESIGN_BUCKET).remove([path])
    throw new Error(`Harga untuk ukuran custom ${widthCm} × ${heightCm} cm belum dikonfirmasi oleh Staff. Silakan klik tombol Cek Harga terlebih dahulu.`)
  }
  const basePrice = size.isCustom ? Number(customConfirmedPrice) : (Number(size.price) || 150000)
  const matObj = matList[order.selectedMaterial] || matList[0]
  const grommetObj = grommetList[order.selectedGrommet] || grommetList[0]
  const turnObj = turnList[order.selectedTurnaround] || turnList[0]

  const matExtra = Number(matObj?.extra) || 0
  const grommetExtra = Number(grommetObj?.extra) || 0
  const turnFee = priceSnapshot?.turnExtra ?? (Number(turnObj?.fee) || 0)
  const qty = Math.max(1, Number(order.quantity) || 1)
  const rawUnitPrice = priceSnapshot?.rawUnitPrice > 0 ? Number(priceSnapshot.rawUnitPrice) : (basePrice + matExtra + grommetExtra)
  const rawSubtotal = rawUnitPrice * qty

  const saleDiscount = Math.max(0, Math.round(Number(priceSnapshot?.saleDiscountTotal) || 0))
  const couponDiscount = Math.max(0, Math.round(Number(priceSnapshot?.couponDiscount) || 0))
  const discountAmount = Math.min(rawSubtotal, saleDiscount + couponDiscount)
  const subtotal = Math.max(0, rawSubtotal - discountAmount)
  const tax = Math.round(subtotal * 0.11)
  const total = subtotal + turnFee + tax

  const discountNotes = []
  if (saleDiscount > 0) discountNotes.push(`Sale ${priceSnapshot?.saleLabel || 'Promo'}: -Rp ${saleDiscount.toLocaleString('id-ID')}`)
  if (couponDiscount > 0 && priceSnapshot?.couponCode) discountNotes.push(`Kupon ${priceSnapshot.couponCode}: -Rp ${couponDiscount.toLocaleString('id-ID')}`)

  const baseRow = {
    user_id: user.id,
    size_name: size.isCustom ? 'Ukuran Custom' : size.name,
    width_cm: widthCm,
    height_cm: heightCm,
    is_custom: !!size.isCustom,
    material: matObj.name,
    grommet: grommetObj.name,
    turnaround: turnObj.key,
    quantity: qty,
    unit_price: rawUnitPrice,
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

  const extendedRow = {
    ...baseRow,
    sale_label: saleDiscount > 0 ? (priceSnapshot?.saleLabel || 'Promo Sale') : null,
    sale_discount: saleDiscount,
    coupon_code: couponDiscount > 0 ? (priceSnapshot?.couponCode || null) : null,
    coupon_discount: couponDiscount,
    discount_amount: discountAmount,
  }

  let insertRes = await supabase.from('orders').insert(extendedRow).select().single()
  if (insertRes.error) {
    const errMsg = insertRes.error.message || ''
    const missingDiscountCol = insertRes.error.code === '42703' || insertRes.error.code === 'PGRST204' || /column|schema cache/i.test(errMsg)
    if (missingDiscountCol) {
      // Fallback safely when discounts_and_coupons_setup.sql hasn't been executed yet
      const fallbackUnit = discountAmount > 0 ? Math.max(1, Math.round(subtotal / qty)) : rawUnitPrice
      const fallbackSub = fallbackUnit * qty
      const fallbackTax = Math.round(fallbackSub * 0.11)
      const fallbackRow = {
        ...baseRow,
        unit_price: fallbackUnit,
        subtotal: fallbackSub,
        tax: fallbackTax,
        total: fallbackSub + turnFee + fallbackTax,
        production_notes: discountNotes.length > 0
          ? [baseRow.production_notes, `[${discountNotes.join(' | ')}]`].filter(Boolean).join('\n')
          : baseRow.production_notes,
      }
      insertRes = await supabase.from('orders').insert(fallbackRow).select().single()
    }
  }

  if (insertRes.error) {
    // Don't leave an orphaned file behind if the order couldn't be saved
    await supabase.storage.from(DESIGN_BUCKET).remove([path])
    throw new Error(friendlyError(insertRes.error))
  }
  return insertRes.data
}

// Fast in-memory signed URL cache (30 min TTL) + per-user sessionStorage order cache
const THUMB_URL_CACHE = new Map()
const THUMB_TTL_MS = 30 * 60 * 1000
const MY_ORDERS_CACHE_PREFIX = 'cetakbanner:my_orders_cache_v1:'

function attachCachedThumbs(rows) {
  const now = Date.now()
  return rows.map(r => {
    if (!r.design_path) return { ...r, thumbnail_url: null }
    const hit = THUMB_URL_CACHE.get(r.design_path)
    if (hit && hit.expiresAt > now) {
      return { ...r, thumbnail_url: hit.url }
    }
    return { ...r, thumbnail_url: r.thumbnail_url || null }
  })
}

export function getCachedMyOrders(userId) {
  if (!userId || typeof window === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(MY_ORDERS_CACHE_PREFIX + userId)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    return attachCachedThumbs(parsed)
  } catch {
    return null
  }
}

function saveCachedMyOrders(userId, rows) {
  if (!userId || typeof window === 'undefined') return
  try {
    // Strip transient thumbnail_url before persisting; in-memory THUMB_URL_CACHE holds fresh signed URLs
    const compact = (rows || []).map(({ thumbnail_url, ...rest }) => rest) // eslint-disable-line no-unused-vars
    sessionStorage.setItem(MY_ORDERS_CACHE_PREFIX + userId, JSON.stringify(compact))
  } catch { /* ignore quota errors */ }
}

async function signOrderThumbnails(rows) {
  const now = Date.now()
  const needSign = rows
    .filter(r => {
      if (!r.design_path) return false
      if (r.design_mime && !r.design_mime.startsWith('image/')) return false
      const hit = THUMB_URL_CACHE.get(r.design_path)
      return !(hit && hit.expiresAt > now)
    })
    .map(r => r.design_path)

  if (needSign.length === 0) return null

  try {
    const { data: signed } = await supabase.storage.from(DESIGN_BUCKET).createSignedUrls(needSign, 3600)
    const urlMap = {}
    const expiresAt = Date.now() + THUMB_TTL_MS
    for (const s of signed || []) {
      if (s.signedUrl) {
        urlMap[s.path] = s.signedUrl
        THUMB_URL_CACHE.set(s.path, { url: s.signedUrl, expiresAt })
      }
    }
    return urlMap
  } catch {
    return null
  }
}

const MY_ORDERS_SELECT =
  '*, order_events(id, status, note, created_at)'

export async function listMyOrders(userId, options = {}) {
  const { onThumbnailsReady } = options
  const { data, error } = await supabase
    .from('orders')
    .select(MY_ORDERS_SELECT)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw new Error(friendlyError(error))

  const rows = data || []
  for (const row of rows) {
    row.order_events?.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  }

  saveCachedMyOrders(userId, rows)
  const immediate = attachCachedThumbs(rows)

  // If caller passed progressive callback, return DB rows immediately without blocking on Storage signing!
  if (typeof onThumbnailsReady === 'function') {
    signOrderThumbnails(rows).then(urlMap => {
      if (urlMap && Object.keys(urlMap).length > 0) onThumbnailsReady(urlMap)
    })
    return immediate
  }

  const urlMap = await signOrderThumbnails(rows)
  if (!urlMap) return immediate
  return immediate.map(r => ({
    ...r,
    thumbnail_url: r.thumbnail_url || urlMap[r.design_path] || null,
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

