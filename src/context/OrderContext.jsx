import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'

const OrderContext = createContext()

// Default Banner sizes (metric, IDR)
export const DEFAULT_SIZES = [
  { id: 'sz-1', w: 60, h: 120, name: '60 × 120 cm', desc: 'Compact / Promosi Kecil & Pameran Mini', price: 85000, tag: '', featuredOnFront: true, categories: ['Semua Populer'] },
  { id: 'sz-2', w: 90, h: 180, name: '90 × 180 cm', desc: 'Standar / Cocok untuk Acara & Pameran Besar', price: 150000, tag: 'Terpopuler', featuredOnFront: true, categories: ['Semua Populer'] },
  { id: 'sz-3', w: 120, h: 240, name: '120 × 240 cm', desc: 'Besar / Outdoor, Toko, & Event Berskala Besar', price: 250000, tag: 'Outdoor', featuredOnFront: true, categories: ['Semua Populer', 'Outdoor Besar'] },
  { id: 'sz-4', w: 60, h: 300, name: '60 × 300 cm', desc: 'Spanduk Panjang / Jalan, Gerbang, & Festival', price: 195000, tag: '', featuredOnFront: true, categories: ['Semua Populer', 'Spanduk & Horizontal'] },
  { id: 'sz-5', w: 150, h: 240, name: '150 × 240 cm', desc: 'Extra Besar / Backdrop Panggung & Dekorasi', price: 350000, tag: 'Outdoor', featuredOnFront: true, categories: ['Semua Populer', 'Outdoor Besar'] },
  { id: 'sz-6', w: 240, h: 120, name: '240 × 120 cm', desc: 'Trade Show / Dinding Booth & Background Foto', price: 320000, tag: '', featuredOnFront: true, categories: ['Semua Populer', 'Outdoor Besar', 'Spanduk & Horizontal'] },
  { id: 'sz-7', w: 75, h: 200, name: '75 × 200 cm', desc: 'Roll Up / Stand Banner Portable & Presentasi', price: 275000, tag: 'Roll Up', featuredOnFront: true, categories: ['Semua Populer'] },
  { id: 'sz-custom', w: 0, h: 0, name: 'Ukuran Custom', desc: 'Bebas tentukan dimensi sesuai kebutuhan Anda.', price: 0, tag: 'Custom', isCustom: true, featuredOnFront: true, categories: ['Semua Populer', 'Ukuran Custom'] },
]

export const DEFAULT_SIZE_CATEGORIES = [
  'Semua Populer',
  'Ukuran Custom',
  'Outdoor Besar',
  'Spanduk & Horizontal',
]

export const DEFAULT_MATERIALS = [
  {
    id: 'mat-1',
    name: '13oz Scrim Matte Vinyl',
    subtitle: 'Standar Industri / Paling Populer',
    extra: 0,
    desc: 'Bahan vinyl matte standar industri, tahan cuaca, anti-pudar, dan hasil cetak tajam. Cocok untuk outdoor & indoor.',
    badge: 'Standar',
    variant: 'vinyl',
    specs: ['Ketahanan 3-5 tahun outdoor', 'Anti-pudar & tahan UV', 'Resolusi cetak hingga 1440 DPI'],
  },
  {
    id: 'mat-2',
    name: '18oz Heavy Blockout Matte',
    subtitle: 'Heavy Duty / Kualitas Premium',
    extra: 35000,
    desc: 'Material ekstra tebal dengan opaque sempurna. Tidak tembus cahaya, ideal untuk backdrop dan banner dua sisi.',
    badge: 'Premium',
    variant: 'blockout',
    specs: ['100% Opaque / Blockout penuh', 'Ketebalan premium 18oz', 'Finishing matte profesional'],
  },
  {
    id: 'mat-3',
    name: '9oz Mesh Tahan Angin',
    subtitle: 'Outdoor / Tahan Angin',
    extra: 25000,
    desc: 'Material mesh berlubang mikro yang memungkinkan angin melewati banner. Ideal untuk gedung tinggi & area berangin.',
    badge: 'Outdoor',
    variant: 'mesh',
    specs: ['Permeabilitas angin 37%', 'Ideal untuk fasad gedung', 'Ringan & mudah dipasang'],
  },
]

export const DEFAULT_GROMMETS = [
  { id: 'gr-1', name: 'Brass Grommet (Setiap 60 cm)', desc: 'Ring kuningan anti-karat di sekeliling tepi, jarak 60 cm.', extra: 0 },
  { id: 'gr-2', name: 'Nickel Grommet (Hanya Sudut)', desc: '4 ring stainless steel di setiap sudut saja.', extra: 0 },
  { id: 'gr-3', name: 'Pole Pocket (Atas & Bawah)', desc: 'Lipatan kantong 7 cm untuk tiang di sisi atas dan bawah.', extra: 0 },
  { id: 'gr-4', name: 'Welded Hem (Tanpa Grommet)', desc: 'Tepi dilipat & dilas panas, tanpa ring sama sekali.', extra: 0 },
]

export const DEFAULT_TURNAROUNDS = [
  { key: 'standard', name: 'Standar 2-3 Hari', detail: 'Pengerjaan hari kerja biasa', fee: 0 },
  { key: 'express', name: 'Express 1 Hari', detail: 'Selesai besok, dikirim lusa', fee: 50000 },
  { key: 'same_day', name: 'Same-Day Priority', detail: 'Selesai hari ini jika order sebelum 10:00', fee: 95000 },
]

export const DEFAULT_SITE_TEXT = {
  brandName: 'CetakBanner',
  phone: '0812-BANNER-ID',
  navSizesLabel: 'Ukuran Banner',
  navCustomLabel: 'Pesan Custom',
  navPreviewLabel: 'Preview Desain',
  navOrdersLabel: 'Pesanan Saya',
  heroPillTag: 'Baru',
  heroPillText: 'Cetak cepat, siap kirim dalam 24 jam',
  heroTitleMain: 'Banner Custom Vinyl & Kain',
  heroTitleHighlight: 'Siap dalam 24 Jam',
  heroSubtitle: 'Pilih ukuran, upload desain, dan kami cetakkan banner berkualitas tinggi untuk bisnis, acara, atau promosi Anda. Resolusi tinggi, tahan cuaca, dan bergaransi.',
  heroBtnPrimary: 'Lihat Ukuran Populer',
  heroBtnSecondary: 'Ukuran Custom',
  stats: [
    { value: '24 Jam', label: 'Waktu produksi' },
    { value: '1440 DPI', label: 'Resolusi cetak' },
    { value: '3–5 Thn', label: 'Ketahanan outdoor' },
    { value: '100%', label: 'Garansi cetak ulang' },
  ],
  stepsEyebrow: 'Cara Kerja',
  stepsTitle: '4 Langkah Mudah ke Banner Anda',
  stepsDesc: '',
  steps: [
    { icon: 'grid', title: 'Pilih Ukuran & Harga', sub: 'Tentukan dimensi banner dari ukuran populer atau custom.', to: '/' },
    { icon: 'upload', title: 'Upload Desain', sub: 'Unggah file artwork Anda — PDF, AI, PNG, atau JPG.', to: '/order' },
    { icon: 'eye', title: 'Preview & Setujui', sub: 'Cek hasil, area aman, dan bleed sebelum dicetak.', to: '/preview' },
    { icon: 'clock', title: 'Kirim & Pantau Produksi', sub: 'Kirim pesanan dan pantau setiap tahap produksi secara real-time.', to: '/pesanan' },
  ],
  sizeSectionEyebrow: 'Standardisasi & Dimensi Presisi',
  sizeSectionTitle: 'Ukuran Banner',
  sizeSectionDesc: '',
  sizeCardPricePrefix: 'Mulai dari',
  sizeCardCustomPriceLabel: 'Harga Tersedia',
  sizeCardBtnLabel: 'Pilih Ukuran & Konfigurasi',
  sizeCardCustomBtnLabel: 'Atur Pesanan Custom',
  materialSectionEyebrow: 'Material & Kualitas Cetak',
  materialSectionTitle: 'Spesifikasi Material & Kualitas',
  materialSectionDesc: 'Material pilihan terbaik untuk ketahanan tinggi, tahan cuaca, dan hasil cetak resolusi premium.',
  materialIncludedLabel: 'Termasuk',
  ctaTitleMain: 'Siap membuat banner Anda',
  ctaTitleHighlight: 'bersinar?',
  ctaDesc: 'Upload desain sekarang dan dapatkan preview instan. Tim kami siap membantu jika Anda butuh bantuan.',
  ctaBtnPrimary: 'Mulai Pesan Sekarang',
  ctaBtnSecondary: 'Lihat Harga',
  trustItems: [
    { icon: 'shieldCheck', title: '100% Garansi', desc: 'Garansi cetak ulang gratis jika hasil tidak sesuai spesifikasi.' },
    { icon: 'truck', title: 'Pengiriman Cepat', desc: 'Pengiriman express ke seluruh Indonesia. Estimasi 1-3 hari kerja.' },
    { icon: 'layers', title: 'Spesifikasi Material', desc: '13oz & 18oz vinyl blockout, mesh tahan angin, welded hem, dan brass grommet.' },
    { icon: 'phone', title: 'Dukungan Langsung', desc: 'Tim spesialis siap membantu Senin-Jumat, 08:00-17:00 WIB.' },
  ],
  orderPageEyebrow: 'LANGKAH 2 DARI 4 — KUSTOMISASI PESANAN',
  orderPageTitleSuffix: 'Banner Vinyl Premium',
  checkoutPageEyebrow: 'LANGKAH 4 DARI 4 — KONFIRMASI',
  checkoutPageTitle: 'Konfirmasi Pesanan',
  checkoutPageDesc: 'Periksa kembali spesifikasi, file desain, dan alamat Anda. Setelah dikirim, pesanan langsung masuk ke antrean produksi.',
}

export const DEFAULT_STAFF_ACCOUNTS = [
  {
    id: 'staff-default-1',
    email: 'staff@gmail.com',
    name: 'Operator Produksi Utama',
    roleTitle: 'Staff Produksi & Cetak',
    permissions: {
      manage_orders: true,
      confirm_custom_price: true,
      download_files: true,
      manage_catalog: false,
      delete_orders: false,
    },
    createdAt: '2026-11-01T08:00:00.000Z',
  },
]

// Backwards-compatible static exports
export let SIZES = DEFAULT_SIZES
export let MATERIALS = DEFAULT_MATERIALS
export let GROMMETS = DEFAULT_GROMMETS

export function formatIDR(num) {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return 'Belum Ada Harga'
  return 'Rp ' + Number(num).toLocaleString('id-ID')
}
export const formatRp = formatIDR

export const CMS_STORAGE_KEY = 'cetakbanner:cms_config_v1'
export const CUSTOM_PRICES_KEY = 'cetakbanner:custom_prices_v1'
export const PRICE_REQUESTS_KEY = 'cetakbanner:price_requests_v1'
export const STAFF_ACCOUNTS_KEY = 'cetakbanner:staff_accounts_v1'

function readJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function writeJsonStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch { /* ignore */ }
}

export function makeCustomSizeKey(w, h) {
  const sw = Math.max(20, Math.round(Number(w) || 100))
  const sh = Math.max(20, Math.round(Number(h) || 200))
  return `${sw}x${sh}`
}

/**
 * Legacy helper: checks if a custom size has a confirmed price in localStorage,
 * or matches a predetermined size. Returns number or null.
 */
export function getCustomPrice(w = 100, h = 200) {
  const key = makeCustomSizeKey(w, h)
  const map = readJsonStorage(CUSTOM_PRICES_KEY, {})
  if (map[key] && Number(map[key].price) > 0) {
    return Number(map[key].price)
  }
  const cms = readJsonStorage(CMS_STORAGE_KEY, null)
  const sizeList = cms?.sizes || DEFAULT_SIZES
  const sw = Math.max(20, Math.round(Number(w) || 100))
  const sh = Math.max(20, Math.round(Number(h) || 200))
  const match = sizeList.find(s => !s.isCustom && Number(s.w) === sw && Number(s.h) === sh)
  if (match && Number(match.price) > 0) return Number(match.price)
  return null
}

const DEFAULT_ORDER = {
  selectedSize: null,
  selectedMaterial: 0,
  selectedGrommet: 0,
  selectedTurnaround: 0,
  quantity: 1,
  uploadedFile: null,
  uploadedFileUrl: null,
  customWidth: 100,
  customHeight: 200,
  selectedShipping: 0,
  paymentMethod: 0,
  billingCheckbox: true,
  productionNotes: '',
  designTransform: null,
}

const ORDER_STORAGE_KEY = 'cetakbanner:order'

function loadOrder() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(ORDER_STORAGE_KEY) || 'null')
    return saved ? { ...DEFAULT_ORDER, ...saved, uploadedFile: null, uploadedFileUrl: null } : DEFAULT_ORDER
  } catch {
    return DEFAULT_ORDER
  }
}

export function OrderProvider({ children }) {
  const [order, setOrder] = useState(loadOrder)

  // Live CMS state (Sizes, Categories, Materials, Grommets, Turnarounds, Site Text)
  const [cmsConfig, setCmsConfig] = useState(() => {
    const saved = readJsonStorage(CMS_STORAGE_KEY, null)
    const mergedText = { ...DEFAULT_SITE_TEXT, ...(saved?.siteText || {}) }
    if (mergedText.sizeSectionTitle === 'Pilih Ukuran Banner Anda') {
      mergedText.sizeSectionTitle = 'Ukuran Banner'
    }
    if (mergedText.stepsDesc === 'Dari ukuran hingga pengiriman — semuanya bisa dilakukan online dalam hitungan menit.') {
      mergedText.stepsDesc = ''
    }
    if (mergedText.sizeSectionDesc === 'Semua banner menggunakan bahan vinyl berkualitas tinggi dengan hasil cetak resolusi tinggi dan finishing anti-pudar.') {
      mergedText.sizeSectionDesc = ''
    }
    return {
      sizes: saved?.sizes || DEFAULT_SIZES,
      sizeCategories: saved?.sizeCategories || DEFAULT_SIZE_CATEGORIES,
      materials: saved?.materials || DEFAULT_MATERIALS,
      grommets: saved?.grommets || DEFAULT_GROMMETS,
      turnarounds: saved?.turnarounds || DEFAULT_TURNAROUNDS,
      siteText: mergedText,
    }
  })

  // Confirmed Custom Size Prices map: { "100x200": { w: 100, h: 200, price: 165000, confirmedAt, confirmedBy } }
  const [customPrices, setCustomPrices] = useState(() => readJsonStorage(CUSTOM_PRICES_KEY, {}))

  // Customer "Check Price" requests for unpriced custom sizes
  const [priceRequests, setPriceRequests] = useState(() => readJsonStorage(PRICE_REQUESTS_KEY, []))

  // Staff Accounts & Granular Permissions managed by Admin
  const [staffAccounts, setStaffAccounts] = useState(() => readJsonStorage(STAFF_ACCOUNTS_KEY, DEFAULT_STAFF_ACCOUNTS))

  // Keep module-level SIZES, MATERIALS, GROMMETS synced for any code importing them directly
  SIZES = cmsConfig.sizes
  MATERIALS = cmsConfig.materials
  GROMMETS = cmsConfig.grommets

  useEffect(() => {
    const { uploadedFile, uploadedFileUrl, ...rest } = order // eslint-disable-line no-unused-vars
    try { sessionStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(rest)) } catch { /* ignore */ }
  }, [order])

  // Load & subscribe to Supabase `site_settings` table (if present) + cross-tab localStorage events
  const pullRemoteSettings = useCallback(async () => {
    try {
      const { data, error } = await supabase.from('site_settings').select('key, value')
      if (error || !data) return
      for (const row of data) {
        if (row.key === 'cms_config' && row.value) {
          const merged = {
            sizes: row.value.sizes || DEFAULT_SIZES,
            sizeCategories: row.value.sizeCategories || DEFAULT_SIZE_CATEGORIES,
            materials: row.value.materials || DEFAULT_MATERIALS,
            grommets: row.value.grommets || DEFAULT_GROMMETS,
            turnarounds: row.value.turnarounds || DEFAULT_TURNAROUNDS,
            siteText: { ...DEFAULT_SITE_TEXT, ...(row.value.siteText || {}) },
          }
          setCmsConfig(merged)
          writeJsonStorage(CMS_STORAGE_KEY, merged)
        } else if (row.key === 'custom_prices' && row.value) {
          setCustomPrices(row.value)
          writeJsonStorage(CUSTOM_PRICES_KEY, row.value)
        } else if (row.key === 'price_requests' && Array.isArray(row.value)) {
          setPriceRequests(row.value)
          writeJsonStorage(PRICE_REQUESTS_KEY, row.value)
        } else if (row.key === 'staff_accounts' && Array.isArray(row.value)) {
          setStaffAccounts(row.value)
          writeJsonStorage(STAFF_ACCOUNTS_KEY, row.value)
        }
      }
    } catch { /* table may not be created yet; localStorage fallback handles everything */ }
  }, [])

  useEffect(() => {
    pullRemoteSettings()

    const channel = supabase
      .channel('site-settings-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'site_settings' }, () => {
        pullRemoteSettings()
      })
      .subscribe()

    const onStorage = (e) => {
      if (e.key === CMS_STORAGE_KEY && e.newValue) {
        try { setCmsConfig(JSON.parse(e.newValue)) } catch { /* ignore */ }
      } else if (e.key === CUSTOM_PRICES_KEY && e.newValue) {
        try { setCustomPrices(JSON.parse(e.newValue)) } catch { /* ignore */ }
      } else if (e.key === PRICE_REQUESTS_KEY && e.newValue) {
        try { setPriceRequests(JSON.parse(e.newValue)) } catch { /* ignore */ }
      } else if (e.key === STAFF_ACCOUNTS_KEY && e.newValue) {
        try { setStaffAccounts(JSON.parse(e.newValue)) } catch { /* ignore */ }
      }
    }
    window.addEventListener('storage', onStorage)

    return () => {
      supabase.removeChannel(channel)
      window.removeEventListener('storage', onStorage)
    }
  }, [pullRemoteSettings])

  const persistSetting = async (key, storageKey, value) => {
    writeJsonStorage(storageKey, value)
    try {
      await supabase
        .from('site_settings')
        .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    } catch { /* fallback is already in localStorage */ }
  }

  const updateCmsConfig = async (partial) => {
    const next = {
      ...cmsConfig,
      ...partial,
      siteText: partial.siteText ? { ...cmsConfig.siteText, ...partial.siteText } : cmsConfig.siteText,
    }
    setCmsConfig(next)
    await persistSetting('cms_config', CMS_STORAGE_KEY, next)
  }

  const updateCmsSection = async (key, val) => {
    await updateCmsConfig({ [key]: val })
  }

  const resetCmsToDefault = async () => {
    const def = {
      sizes: DEFAULT_SIZES,
      sizeCategories: DEFAULT_SIZE_CATEGORIES,
      materials: DEFAULT_MATERIALS,
      grommets: DEFAULT_GROMMETS,
      turnarounds: DEFAULT_TURNAROUNDS,
      siteText: DEFAULT_SITE_TEXT,
    }
    setCmsConfig(def)
    await persistSetting('cms_config', CMS_STORAGE_KEY, def)
  }

  // Look up whether a custom size (w × h cm) already has a confirmed price
  const getConfirmedCustomPrice = useCallback((w, h) => {
    const sw = Math.max(20, Math.round(Number(w) || 100))
    const sh = Math.max(20, Math.round(Number(h) || 200))
    const key = `${sw}x${sh}`
    if (customPrices[key] && Number(customPrices[key].price) > 0) {
      return Number(customPrices[key].price)
    }
    const stdMatch = cmsConfig.sizes.find(s => !s.isCustom && Number(s.w) === sw && Number(s.h) === sh)
    if (stdMatch && Number(stdMatch.price) > 0) {
      return Number(stdMatch.price)
    }
    return null
  }, [customPrices, cmsConfig.sizes])

  // Customer clicks "Cek Harga" for a custom size
  const requestCustomSizePrice = async ({ w, h, user, profile, note = '' }) => {
    const sw = Math.max(20, Math.round(Number(w) || 100))
    const sh = Math.max(20, Math.round(Number(h) || 200))
    const sizeKey = `${sw}x${sh}`

    const existingIdx = priceRequests.findIndex(r => r.sizeKey === sizeKey && r.status === 'pending')
    const reqObj = {
      id: existingIdx >= 0 ? priceRequests[existingIdx].id : `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      w: sw,
      h: sh,
      sizeKey,
      userId: user?.id || null,
      userEmail: user?.email || 'Pelanggan',
      userName: profile?.full_name || user?.email?.split('@')[0] || 'Pelanggan',
      userPhone: profile?.phone || '',
      note: note || '',
      status: 'pending',
      confirmedPrice: null,
      createdAt: existingIdx >= 0 ? priceRequests[existingIdx].createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    const next = existingIdx >= 0
      ? priceRequests.map((r, i) => (i === existingIdx ? reqObj : r))
      : [reqObj, ...priceRequests]

    setPriceRequests(next)
    await persistSetting('price_requests', PRICE_REQUESTS_KEY, next)
    return reqObj
  }

  // Staff or Admin confirms a price for a custom size (w × h cm) -> saves permanently & notifies customer
  const confirmCustomSizePrice = async ({ w, h, price, confirmedBy = 'Staff' }) => {
    const sw = Math.max(20, Math.round(Number(w) || 100))
    const sh = Math.max(20, Math.round(Number(h) || 200))
    const cleanPrice = Math.max(1000, Math.round(Number(price) || 0))
    const sizeKey = `${sw}x${sh}`
    const nowIso = new Date().toISOString()

    const nextPrices = {
      ...customPrices,
      [sizeKey]: {
        w: sw,
        h: sh,
        sizeKey,
        price: cleanPrice,
        confirmedBy,
        confirmedAt: nowIso,
      },
    }
    setCustomPrices(nextPrices)
    await persistSetting('custom_prices', CUSTOM_PRICES_KEY, nextPrices)

    const nextRequests = priceRequests.map(req =>
      req.sizeKey === sizeKey
        ? {
            ...req,
            status: 'confirmed',
            confirmedPrice: cleanPrice,
            confirmedBy,
            confirmedAt: nowIso,
            updatedAt: nowIso,
          }
        : req
    )
    setPriceRequests(nextRequests)
    await persistSetting('price_requests', PRICE_REQUESTS_KEY, nextRequests)
  }

  const removeCustomSizePrice = async (sizeKey) => {
    const nextPrices = { ...customPrices }
    delete nextPrices[sizeKey]
    setCustomPrices(nextPrices)
    await persistSetting('custom_prices', CUSTOM_PRICES_KEY, nextPrices)
  }

  const dismissPriceRequest = async (reqId) => {
    const next = priceRequests.filter(r => r.id !== reqId)
    setPriceRequests(next)
    await persistSetting('price_requests', PRICE_REQUESTS_KEY, next)
  }

  const updateStaffAccounts = async (nextList) => {
    setStaffAccounts(nextList)
    await persistSetting('staff_accounts', STAFF_ACCOUNTS_KEY, nextList)
    window.dispatchEvent(new CustomEvent('cetakbanner:staff-updated'))
  }

  const updateOrder = (updates) => {
    setOrder(prev => ({ ...prev, ...updates }))
  }

  const resetOrder = () => setOrder(DEFAULT_ORDER)

  const getPrice = () => {
    const sizeList = cmsConfig.sizes
    const customIdx = sizeList.findIndex(s => s.isCustom)
    const sizeIdx = order.selectedSize !== null ? order.selectedSize : 1
    const size = sizeList[sizeIdx] || sizeList[1] || DEFAULT_SIZES[1]

    const isCustom = Boolean(size?.isCustom)
    const confirmedCustomPrice = isCustom
      ? getConfirmedCustomPrice(order.customWidth, order.customHeight)
      : null

    const isPriceConfirmed = !isCustom || confirmedCustomPrice !== null
    const basePrice = isCustom
      ? (confirmedCustomPrice ?? 0)
      : (Number(size?.price) || 150000)

    const matExtra = Number(cmsConfig.materials[order.selectedMaterial]?.extra) || 0
    const turnExtra = Number(cmsConfig.turnarounds[order.selectedTurnaround]?.fee) || 0
    const grommetExtra = Number(cmsConfig.grommets[order.selectedGrommet]?.extra) || 0
    const unitPrice = isPriceConfirmed ? (basePrice + matExtra + grommetExtra) : 0
    const subtotal = unitPrice * order.quantity
    const shipping = 0
    const tax = isPriceConfirmed ? Math.round(subtotal * 0.11) : 0
    const total = isPriceConfirmed ? (subtotal + turnExtra + tax) : 0

    return {
      basePrice,
      matExtra,
      grommetExtra,
      turnExtra,
      unitPrice,
      subtotal,
      shipping,
      tax,
      total,
      isCustom,
      isPriceConfirmed,
      customIdx,
    }
  }

  return (
    <OrderContext.Provider
      value={{
        order,
        updateOrder,
        resetOrder,
        getPrice,
        // Live CMS & Catalog
        cmsConfig,
        sizes: cmsConfig.sizes,
        sizeCategories: cmsConfig.sizeCategories,
        materials: cmsConfig.materials,
        grommets: cmsConfig.grommets,
        turnarounds: cmsConfig.turnarounds,
        siteText: cmsConfig.siteText,
        updateCmsConfig,
        updateCmsSection,
        resetCmsToDefault,
        // Custom Size Price Memory & Requests
        customPrices,
        priceRequests,
        getConfirmedCustomPrice,
        requestCustomSizePrice,
        confirmCustomSizePrice,
        removeCustomSizePrice,
        dismissPriceRequest,
        // Staff Accounts & Permissions
        staffAccounts,
        updateStaffAccounts,
      }}
    >
      {children}
    </OrderContext.Provider>
  )
}

export function useOrder() {
  return useContext(OrderContext)
}
