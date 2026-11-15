// Geometry for placing a design on the banner.
//
// A placement ("transform") is stored relative to the banner so it stays valid at any zoom level:
//   x, y      offset of the image centre from the banner centre, as a fraction of banner width / height
//   scale     width of the image (along its own axis) as a fraction of banner width
//   rotation  0 | 90 | 180 | 270 — quarter turns only, so everything stays axis-aligned
//   mode      'cover' | 'contain' (auto-fit, recalculated when the banner size changes) or 'manual'

const RENDERABLE = /^image\/(jpe?g|png|webp|gif|bmp|svg\+xml|avif)$/i

export function isRenderableImage(mime) {
  return RENDERABLE.test(mime || '')
}

/** Scale that makes the image cover (or fit inside) the banner. */
export function fitScale(mode, nw, nh, bannerW, bannerH, rotation = 0) {
  if (!nw || !nh || !bannerW || !bannerH) return 1
  const aspect = nw / nh
  const ratio = bannerH / bannerW
  if (rotation % 180 === 0) {
    return mode === 'contain' ? Math.min(1, aspect * ratio) : Math.max(1, aspect * ratio)
  }
  return mode === 'contain' ? Math.min(aspect, ratio) : Math.max(aspect, ratio)
}

export function presetTransform(mode, nw, nh, bannerW, bannerH, rotation = 0) {
  return { mode, rotation, x: 0, y: 0, scale: fitScale(mode, nw, nh, bannerW, bannerH, rotation) }
}

/** Image bounding box in banner fractions (0 = left/top edge, 1 = right/bottom edge). */
export function imageBox(t, nw, nh, bannerW, bannerH) {
  const widthCm = t.scale * bannerW
  const heightCm = widthCm / (nw / nh)
  const rotated = t.rotation % 180 !== 0
  const bbW = (rotated ? heightCm : widthCm) / bannerW
  const bbH = (rotated ? widthCm : heightCm) / bannerH
  const cx = 0.5 + t.x
  const cy = 0.5 + t.y
  return { left: cx - bbW / 2, right: cx + bbW / 2, top: cy - bbH / 2, bottom: cy + bbH / 2, bbW, bbH, widthCm }
}

/** Real print metrics for the current placement. */
export function analyzePlacement(t, nw, nh, bannerW, bannerH) {
  const box = imageBox(t, nw, nh, bannerW, bannerH)
  const overlapW = Math.max(0, Math.min(1, box.right) - Math.max(0, box.left))
  const overlapH = Math.max(0, Math.min(1, box.bottom) - Math.max(0, box.top))
  const overlap = overlapW * overlapH
  return {
    coverage: overlap,                          // share of the banner covered by the image
    visible: overlap / (box.bbW * box.bbH),     // share of the image that ends up on the banner
    dpi: nw / (box.widthCm / 2.54),             // effective print resolution
  }
}

/** Inline style for an <img> placed on a banner that is `bw` × `bh` pixels on screen. */
export function imageStyle(t, nw, nh, bw, bh) {
  const w = t.scale * bw
  const h = w / (nw / nh)
  return {
    width: w,
    height: h,
    left: (0.5 + t.x) * bw - w / 2,
    top: (0.5 + t.y) * bh - h / 2,
    transform: t.rotation ? `rotate(${t.rotation}deg)` : undefined,
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Gambar tidak dapat dibaca'))
    img.src = src
  })
}

/**
 * Render exactly what sits inside the banner lines into a print-ready JPEG.
 * Output keeps the image's native resolution (capped at `maxSide` px on the longest side).
 */
export async function renderComposite({ src, transform, bannerW, bannerH, maxSide = 6000 }) {
  const img = await loadImage(src)
  const nw = img.naturalWidth
  const nh = img.naturalHeight
  if (!nw || !nh) throw new Error('Ukuran gambar tidak diketahui')

  const t = transform || presetTransform('cover', nw, nh, bannerW, bannerH)
  let outW = nw / t.scale
  let outH = outW * (bannerH / bannerW)
  const shrink = Math.min(1, maxSide / Math.max(outW, outH))
  outW = Math.max(1, Math.round(outW * shrink))
  outH = Math.max(1, Math.round(outH * shrink))

  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff' // blank banner material
  ctx.fillRect(0, 0, outW, outH)
  ctx.imageSmoothingQuality = 'high'

  const w = t.scale * outW
  const h = w / (nw / nh)
  ctx.translate((0.5 + t.x) * outW, (0.5 + t.y) * outH)
  ctx.rotate((t.rotation * Math.PI) / 180)
  ctx.drawImage(img, -w / 2, -h / 2, w, h)

  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Gagal membuat file cetak'))), 'image/jpeg', 0.92)
  )
  return { blob, width: outW, height: outH }
}

// ---------------------------------------------------------------------------
// Session & Local Design History Cache
// Tracks every banner design the user uploads/uses in the previewer so they can
// see how many designs they've used and switch back to any previous design.
// ---------------------------------------------------------------------------
const HISTORY_STORAGE_KEY = 'cetakbanner:design_history_v1'
const memoryDataUrls = new Map() // id -> full-res dataUrl for the current tab session

function loadStoredHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveStoredHistory(list) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list.slice(0, 20)))
  } catch {
    // If quota exceeded, keep fewer items
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list.slice(0, 6)))
    } catch { /* ignore */ }
  }
}

async function createThumbnailDataUrl(src, maxDim = 360) {
  try {
    const img = await loadImage(src)
    const nw = img.naturalWidth || 1
    const nh = img.naturalHeight || 1
    const scale = Math.min(1, maxDim / Math.max(nw, nh))
    const w = Math.max(1, Math.round(nw * scale))
    const h = Math.max(1, Math.round(nh * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, w, h)
    return {
      thumbUrl: canvas.toDataURL('image/jpeg', 0.78),
      width: nw,
      height: nh,
    }
  } catch {
    return { thumbUrl: null, width: 0, height: 0 }
  }
}

export function getLocalDesignHistory() {
  const list = loadStoredHistory()
  return list.map(item => ({
    ...item,
    fullDataUrl: memoryDataUrls.get(item.id) || item.thumbUrl || null,
  }))
}

export async function recordLocalDesign({ file, dataUrl, bannerW, bannerH }) {
  if (!file?.name || !dataUrl) return getLocalDesignHistory()
  const list = loadStoredHistory()
  // Deduplicate by file name + file size
  const sig = `${file.name}::${file.size || 0}`
  const existingIdx = list.findIndex(item => item.sig === sig)

  let thumbUrl = null
  let width = 0
  let height = 0
  if (isRenderableImage(file.type)) {
    const res = await createThumbnailDataUrl(dataUrl)
    thumbUrl = res.thumbUrl
    width = res.width
    height = res.height
  }

  const id = existingIdx >= 0 ? list[existingIdx].id : `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  memoryDataUrls.set(id, dataUrl)

  const entry = {
    id,
    sig,
    name: file.name,
    size: file.size || 0,
    type: file.type || 'image/jpeg',
    width: width || (existingIdx >= 0 ? list[existingIdx].width : 0),
    height: height || (existingIdx >= 0 ? list[existingIdx].height : 0),
    bannerW: bannerW || 90,
    bannerH: bannerH || 180,
    thumbUrl: thumbUrl || (existingIdx >= 0 ? list[existingIdx].thumbUrl : null),
    usedCount: existingIdx >= 0 ? (list[existingIdx].usedCount || 1) : 1,
    createdAt: existingIdx >= 0 ? list[existingIdx].createdAt : new Date().toISOString(),
    lastUsedAt: new Date().toISOString(),
  }

  const next = existingIdx >= 0
    ? [entry, ...list.filter((_, i) => i !== existingIdx)]
    : [entry, ...list]

  saveStoredHistory(next)
  return getLocalDesignHistory()
}

export function removeLocalDesign(id) {
  memoryDataUrls.delete(id)
  const list = loadStoredHistory().filter(item => item.id !== id)
  saveStoredHistory(list)
  return getLocalDesignHistory()
}


