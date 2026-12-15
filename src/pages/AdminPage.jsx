import { useState, useEffect, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '../components/Icons'
import UserSiteDemoPane from '../components/UserSiteDemoPane'
import AdminPromoCenter from '../components/AdminPromoCenter'
import DiscountCouponStudio from '../components/DiscountCouponStudio'
import AdminMidtransPanel from '../components/AdminMidtransPanel'
import { useAuth } from '../context/AuthContext'
import {
  useOrder,
  formatIDR,
  DEFAULT_SITE_TEXT,
} from '../context/OrderContext'
import { provisionStaffAuthAccount } from '../lib/supabase'
import { listAllOrders } from '../lib/orders'
import { STATUS_META } from '../lib/orderStatus'

const PERMISSION_DEFINITIONS = [
  {
    key: 'manage_orders',
    label: 'Kelola Pesanan & Pengiriman',
    shortLabel: 'Kelola Pesanan',
    desc: 'Ubah status cetak, kirim barang & kirim email pelanggan.',
  },
  {
    key: 'confirm_custom_price',
    label: 'Konfirmasi Harga Custom',
    shortLabel: 'Cek Harga Custom',
    desc: 'Setujui harga ukuran custom (otomatis tersimpan permanen).',
  },
  {
    key: 'download_files',
    label: 'Unduh Desain & Detail (.txt)',
    shortLabel: 'Unduh File',
    desc: 'Download file gambar resolusi penuh & detail-pesanan.txt.',
  },
  {
    key: 'manage_catalog',
    label: 'Bantu Edit Katalog',
    shortLabel: 'Edit Katalog',
    desc: 'Bantu perbarui daftar ukuran atau harga material.',
  },
  {
    key: 'manage_discounts',
    label: 'Kelola Diskon, Sale & Kupon',
    shortLabel: 'Diskon & Kupon',
    desc: 'Atur global sale (Black Friday), diskon per item, dan generate kode kupon.',
  },
  {
    key: 'handle_support',
    label: 'Balas Chat Customer Service',
    shortLabel: 'Customer Service',
    desc: 'Membaca dan membalas pesan bantuan langsung dari pelanggan.',
  },
  {
    key: 'delete_orders',
    label: 'Batalkan Pesanan',
    shortLabel: 'Batalkan Order',
    desc: 'Hapus atau batalkan pesanan yang bermasalah.',
  },
]

const MATERIAL_VARIANTS = [
  { value: 'vinyl', label: 'Vinyl Matte (Ungu Elegan)' },
  { value: 'blockout', label: 'Heavy Blockout (Gelap Solid)' },
  { value: 'mesh', label: 'Mesh Perforated (Pola Mikro)' },
  { value: 'satin', label: 'Kain Satin / Indoor (Biru Halus)' },
  { value: 'backlit', label: 'Backlit NeonBox (Cahaya Neon)' },
]

const NAV_GROUPS = [
  {
    group: 'MONITORING',
    items: [
      { id: 'overview', label: 'Ringkasan Dashboard', icon: 'grid' },
    ],
  },
  {
    group: 'KONTROL WEBSITE',
    items: [
      { id: 'studio', label: 'Live Site Studio (Teks)', icon: 'edit', hasDemo: true },
      { id: 'sizes', label: 'Ukuran Unggulan & Tag', icon: 'ruler', hasDemo: true },
      { id: 'materials', label: 'Material & Harga Cetak', icon: 'layers', hasDemo: true },
    ],
  },
  {
    group: 'PROMO, DISKON & KUPON',
    items: [
      { id: 'discounts', label: 'Diskon Global & Item Sale', icon: 'tag' },
      { id: 'coupons', label: 'Generate Kupon Diskon', icon: 'zap' },
      { id: 'promos', label: 'Promo Notifikasi Lonceng', icon: 'bell' },
    ],
  },
  {
    group: 'PEMBAYARAN & TRANSAKSI',
    items: [
      { id: 'midtrans', label: 'Payment Gateway Midtrans', icon: 'creditCard' },
    ],
  },
  {
    group: 'TIM & OPERASIONAL',
    items: [
      { id: 'staff', label: 'Akun Staff & Hak Akses', icon: 'user' },
      { id: 'custom_prices', label: 'Antrean Harga Custom', icon: 'zap' },
    ],
  },
]

function formatDateTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

export default function AdminPage() {
  const navigate = useNavigate()
  const { user, profile, isAdmin, isStaff, signOut } = useAuth()
  const {
    sizes,
    sizeCategories,
    materials,
    grommets,
    turnarounds,
    siteText,
    customPrices,
    priceRequests,
    staffAccounts,
    discountConfig,
    coupons,
    updateCmsSection,
    resetCmsToDefault,
    confirmCustomSizePrice,
    removeCustomSizePrice,
    updateStaffAccounts,
  } = useOrder()

  const [activeNav, setActiveNav] = useState('overview') // 'overview' | 'studio' | 'sizes' | 'materials' | 'staff' | 'custom_prices'
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [showDemoPane, setShowDemoPane] = useState(true)
  const [demoFocusSection, setDemoFocusSection] = useState('hero')
  const [toastMsg, setToastMsg] = useState('')
  const [toastType, setToastType] = useState('success')

  // Live overview order feed
  const [recentOrders, setRecentOrders] = useState([])
  const [loadingOrders, setLoadingOrders] = useState(false)

  // Live Studio Sub-sections
  const [textSectionTab, setTextSectionTab] = useState('hero') // 'navbar' | 'hero' | 'steps' | 'sizes' | 'materials' | 'footer' | 'pages'
  const [autoSyncText, setAutoSyncText] = useState(true)
  const [textDraft, setTextDraft] = useState(() => ({ ...DEFAULT_SITE_TEXT, ...siteText }))

  // Sync textDraft whenever external siteText loads from Supabase if user hasn't edited yet
  const [textDirty, setTextDirty] = useState(false)
  useEffect(() => {
    if (!textDirty) {
      setTextDraft({ ...DEFAULT_SITE_TEXT, ...siteText })
    }
  }, [siteText, textDirty])

  // Debounced auto-save when autoSyncText is enabled
  useEffect(() => {
    if (!autoSyncText || !textDirty) return
    const timer = setTimeout(() => {
      updateCmsSection('siteText', textDraft)
      setTextDirty(false)
    }, 450)
    return () => clearTimeout(timer)
  }, [autoSyncText, textDirty, textDraft]) // eslint-disable-line react-hooks/exhaustive-deps

  // Clear "viewing site" flag once inside /admin so direct reloads or next visits default to /admin
  useEffect(() => {
    if (isAdmin) {
      try { sessionStorage.removeItem('cetakbanner:admin_viewing_site') } catch { /* ignore */ }
    }
  }, [isAdmin])

  const refreshRecentOrders = async () => {
    try {
      setLoadingOrders(true)
      const rows = await listAllOrders()
      if (Array.isArray(rows)) setRecentOrders(rows)
    } catch { /* ignore */ } finally {
      setLoadingOrders(false)
    }
  }

  // Fetch orders for Dashboard Overview KPIs
  useEffect(() => {
    if (!isAdmin) return
    let cancelled = false
    setLoadingOrders(true)
    listAllOrders()
      .then(rows => {
        if (!cancelled && Array.isArray(rows)) setRecentOrders(rows)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingOrders(false)
      })
    return () => { cancelled = true }
  }, [isAdmin])

  const showToast = (msg, type = 'success') => {
    setToastMsg(msg)
    setToastType(type)
    setTimeout(() => setToastMsg(''), 4000)
  }

  // ── Staff Management state ──
  const [newStaffEmail, setNewStaffEmail] = useState('')
  const [newStaffPassword, setNewStaffPassword] = useState('')
  const [newStaffName, setNewStaffName] = useState('')
  const [newStaffRoleTitle, setNewStaffRoleTitle] = useState('Staff Produksi & Cetak')
  const [creatingStaff, setCreatingStaff] = useState(false)
  const [newStaffPerms, setNewStaffPerms] = useState({
    manage_orders: true,
    confirm_custom_price: true,
    download_files: true,
    manage_catalog: false,
    manage_discounts: false,
    handle_support: true,
    delete_orders: false,
  })

  // ── Featured Sizes & Filter Tags state ──
  const [showAddSizeForm, setShowAddSizeForm] = useState(false)
  const [newTagLabel, setNewTagLabel] = useState('')
  const [newSize, setNewSize] = useState({
    w: 100,
    h: 200,
    name: '',
    desc: '',
    price: 175000,
    tag: 'Outdoor',
    featuredOnFront: true,
    categories: ['Semua Populer', 'Outdoor Besar'],
  })

  // ── Materials, Grommets & Turnarounds state ──
  const [matSubTab, setMatSubTab] = useState('materials')
  const [showAddMaterialForm, setShowAddMaterialForm] = useState(false)
  const [newMat, setNewMat] = useState({
    name: '',
    subtitle: 'Outdoor / Kualitas Tinggi',
    desc: '',
    extra: 20000,
    badge: 'Baru',
    variant: 'vinyl',
    specsText: 'Ketahanan 3-5 tahun outdoor, Anti-pudar & tahan UV, Resolusi cetak 1440 DPI',
  })
  const [newGrommet, setNewGrommet] = useState({ name: '', desc: '', extra: 0 })

  // ── Custom Price Queue state ──
  const [manualCustomW, setManualCustomW] = useState(100)
  const [manualCustomH, setManualCustomH] = useState(200)
  const [manualCustomPrice, setManualCustomPrice] = useState('')
  const [priceInputs, setPriceInputs] = useState({})

  // Synchronize section focus in demo when switching tabs
  const handleSelectNav = (navId) => {
    setActiveNav(navId)
    setMobileSidebarOpen(false)
    if (navId === 'sizes') setDemoFocusSection('sizes')
    else if (navId === 'materials') setDemoFocusSection('materials')
    else if (navId === 'studio') setDemoFocusSection(textSectionTab === 'pages' ? 'hero' : textSectionTab)
  }

  const handleSelectTextSubTab = (tabKey) => {
    setTextSectionTab(tabKey)
    if (['navbar', 'hero', 'steps', 'sizes', 'materials', 'footer'].includes(tabKey)) {
      setDemoFocusSection(tabKey)
    }
  }

  // Real-time combined config pushed directly to UserSiteDemoPane
  const liveDemoConfig = useMemo(() => {
    let previewSizes = [...sizes]
    if (activeNav === 'sizes' && showAddSizeForm && (Number(newSize.w) > 0 || Number(newSize.h) > 0)) {
      const wNum = Math.max(20, Number(newSize.w) || 100)
      const hNum = Math.max(20, Number(newSize.h) || 200)
      const draftSize = {
        id: 'draft-size-preview',
        w: wNum,
        h: hNum,
        name: newSize.name.trim() || `${wNum} × ${hNum} cm`,
        desc: newSize.desc.trim() || `Preview ukuran baru ${wNum} × ${hNum} cm.`,
        price: Math.max(0, Number(newSize.price) || 0),
        tag: newSize.tag.trim() || 'Draft',
        featuredOnFront: newSize.featuredOnFront !== false,
        categories: newSize.categories.length > 0 ? newSize.categories : ['Semua Populer'],
      }
      const customIdx = previewSizes.findIndex(s => s.isCustom)
      if (customIdx >= 0) previewSizes.splice(customIdx, 0, draftSize)
      else previewSizes.push(draftSize)
    }

    let previewMaterials = [...materials]
    if (activeNav === 'materials' && showAddMaterialForm && newMat.name.trim()) {
      previewMaterials = [
        ...previewMaterials,
        {
          id: 'draft-mat-preview',
          name: newMat.name.trim(),
          subtitle: newMat.subtitle.trim() || 'Preview Material Baru',
          desc: newMat.desc.trim() || 'Preview deskripsi material baru yang sedang dibuat...',
          extra: Math.max(0, Number(newMat.extra) || 0),
          badge: newMat.badge.trim() || 'Draft Baru',
          variant: newMat.variant || 'vinyl',
          specs: newMat.specsText.split(',').map(s => s.trim()).filter(Boolean),
          _isDraftPreview: true,
        },
      ]
    }

    return {
      sizes: previewSizes,
      sizeCategories,
      materials: previewMaterials,
      grommets,
      turnarounds,
      siteText: textDraft,
      customPrices,
      discountConfig,
    }
  }, [sizes, sizeCategories, materials, grommets, turnarounds, textDraft, customPrices, discountConfig, activeNav, showAddSizeForm, newSize, showAddMaterialForm, newMat])

  // Strict Admin Guard
  if (!isAdmin) {
    return (
      <div className="page active">
        <div className="container">
          <div className="empty-state" style={{ maxWidth: 540, margin: '80px auto' }}>
            <Icon name="lock" size="xl" />
            <h3>Akses Khusus Administrator Utama</h3>
            <p>
              Dashboard Kontrol Website ini hanya dapat dibuka oleh <strong>Admin Utama</strong>.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 12, flexWrap: 'wrap' }}>
              {isStaff && (
                <Link to="/staff" className="btn btn-primary">
                  <Icon name="shieldCheck" size="sm" /> Buka Panel Staff Produksi
                </Link>
              )}
              <Link to="/?view=site" className="btn btn-secondary">
                <Icon name="arrowLeft" size="sm" /> Kembali ke Beranda
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const pendingPriceRequests = (priceRequests || []).filter(r => r.status === 'pending')
  const savedCustomPricesList = Object.entries(customPrices || {}).map(([key, val]) => ({ key, ...val }))
  const frontSizesList = sizes.filter(s => s.featuredOnFront !== false && !s.isCustom)
  const standardSizesCount = sizes.filter(s => !s.isCustom).length
  const totalRevenue = recentOrders.reduce((acc, o) => acc + (o.status === 'cancelled' ? 0 : (Number(o.total) || 0)), 0)
  const activeOrdersCount = recentOrders.filter(o => !['completed', 'cancelled'].includes(o.status)).length

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS — TEXT DRAFT & PUBLISH
  // ══════════════════════════════════════════════════════════════════
  const patchText = (key, value) => {
    setTextDraft(prev => ({ ...prev, [key]: value }))
    setTextDirty(true)
  }

  const handlePublishText = () => {
    updateCmsSection('siteText', textDraft)
    setTextDirty(false)
    showToast('Semua teks website berhasil dipublikasikan ke situs live!')
  }

  const handleUpdateStat = (idx, field, val) => {
    const currentStats = Array.isArray(textDraft.stats) ? [...textDraft.stats] : [...DEFAULT_SITE_TEXT.stats]
    currentStats[idx] = { ...currentStats[idx], [field]: val }
    patchText('stats', currentStats)
  }

  const handleUpdateStep = (idx, field, val) => {
    const currentSteps = Array.isArray(textDraft.steps) ? [...textDraft.steps] : [...DEFAULT_SITE_TEXT.steps]
    currentSteps[idx] = { ...currentSteps[idx], [field]: val }
    patchText('steps', currentSteps)
  }

  const handleUpdateTrustItem = (idx, field, val) => {
    const currentTrust = Array.isArray(textDraft.trustItems) ? [...textDraft.trustItems] : [...DEFAULT_SITE_TEXT.trustItems]
    currentTrust[idx] = { ...currentTrust[idx], [field]: val }
    patchText('trustItems', currentTrust)
  }

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS — STAFF & PERMISSIONS
  // ══════════════════════════════════════════════════════════════════
  const handleAddStaff = async (e) => {
    e.preventDefault()
    const cleanEmail = newStaffEmail.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@')) {
      showToast('Masukkan alamat email staff yang valid.', 'error')
      return
    }
    if (staffAccounts.some(s => s.email.toLowerCase() === cleanEmail)) {
      showToast('Email staff tersebut sudah terdaftar.', 'error')
      return
    }

    setCreatingStaff(true)
    let authFeedback = ''
    if (newStaffPassword.trim().length > 0) {
      if (newStaffPassword.trim().length < 6) {
        setCreatingStaff(false)
        showToast('Password minimal 6 karakter (atau kosongkan untuk login Google/akun lama).', 'error')
        return
      }
      const res = await provisionStaffAuthAccount({
        email: cleanEmail,
        password: newStaffPassword.trim(),
        name: newStaffName.trim(),
      })
      authFeedback = res.message ? ` (${res.message})` : ''
    }

    const nextList = [
      ...staffAccounts,
      {
        id: `staff-${Date.now()}`,
        email: cleanEmail,
        name: newStaffName.trim() || cleanEmail.split('@')[0],
        roleTitle: newStaffRoleTitle.trim() || 'Staff Produksi',
        active: true,
        createdAt: new Date().toISOString(),
        permissions: { ...newStaffPerms },
      },
    ]
    await updateStaffAccounts(nextList)
    setCreatingStaff(false)
    setNewStaffEmail('')
    setNewStaffPassword('')
    setNewStaffName('')
    showToast(`Akun staff ${cleanEmail} berhasil ditambahkan!${authFeedback}`)
  }

  const handleToggleStaffPerm = (staffId, permKey) => {
    const nextList = staffAccounts.map(s => {
      if (s.id !== staffId) return s
      return {
        ...s,
        permissions: { ...(s.permissions || {}), [permKey]: !s.permissions?.[permKey] },
      }
    })
    updateStaffAccounts(nextList)
    showToast('Izin akses staff diperbarui.')
  }

  const handleToggleStaffActive = (staffId) => {
    const nextList = staffAccounts.map(s => (s.id === staffId ? { ...s, active: s.active === false } : s))
    updateStaffAccounts(nextList)
    showToast('Status aktif akun staff diperbarui.')
  }

  const handleRemoveStaff = (staffId, email) => {
    const nextList = staffAccounts.filter(s => s.id !== staffId)
    updateStaffAccounts(nextList)
    showToast(`Staff ${email} dihapus dari daftar akses.`)
  }

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS — FRONT PAGE FEATURED SIZES & FILTER TAGS
  // ══════════════════════════════════════════════════════════════════
  const handleAddCategoryTag = (e) => {
    e.preventDefault()
    const label = newTagLabel.trim()
    if (!label) return
    if (sizeCategories.some(c => String(c).toLowerCase() === label.toLowerCase())) {
      showToast('Tag kategori tersebut sudah ada.', 'error')
      return
    }
    updateCmsSection('sizeCategories', [...sizeCategories, label])
    setNewTagLabel('')
    showToast(`Tag filter "${label}" berhasil ditambahkan!`)
  }

  const handleDeleteCategoryTag = (catLabel) => {
    if (catLabel === 'Semua Populer' || catLabel === 'Ukuran Custom') return
    updateCmsSection('sizeCategories', sizeCategories.filter(c => c !== catLabel))
    showToast(`Tag filter "${catLabel}" dihapus.`)
  }

  const handleUpdateSizeField = (index, field, value) => {
    const nextSizes = sizes.map((s, i) => {
      if (i !== index) return s
      const updated = { ...s, [field]: value }
      if (!updated.isCustom && (field === 'w' || field === 'h')) {
        updated.w = Math.max(20, Number(updated.w) || 60)
        updated.h = Math.max(20, Number(updated.h) || 120)
      }
      return updated
    })
    updateCmsSection('sizes', nextSizes)
  }

  const handleMoveSize = (index, dir) => {
    const targetIdx = index + dir
    if (targetIdx < 0 || targetIdx >= sizes.length) return
    if (sizes[index]?.isCustom || sizes[targetIdx]?.isCustom) return
    const next = [...sizes]
    const temp = next[index]
    next[index] = next[targetIdx]
    next[targetIdx] = temp
    updateCmsSection('sizes', next)
  }

  const handleToggleSizeCategory = (sizeIndex, catLabel) => {
    const target = sizes[sizeIndex]
    if (!target) return
    const current = Array.isArray(target.categories) ? target.categories : ['Semua Populer']
    const exists = current.includes(catLabel)
    const nextCats = exists ? current.filter(k => k !== catLabel) : [...current, catLabel]
    handleUpdateSizeField(sizeIndex, 'categories', nextCats)
  }

  const handleAddPredeterminedSize = (e) => {
    e.preventDefault()
    const wNum = Math.max(20, Number(newSize.w) || 60)
    const hNum = Math.max(20, Number(newSize.h) || 120)
    const priceNum = Math.max(0, Number(newSize.price) || 100000)
    const item = {
      id: `sz-${wNum}x${hNum}-${Date.now()}`,
      w: wNum,
      h: hNum,
      name: newSize.name.trim() || `${wNum} × ${hNum} cm`,
      desc: newSize.desc.trim() || `Ukuran standar ${wNum} × ${hNum} cm siap cetak.`,
      price: priceNum,
      tag: newSize.tag.trim() || '',
      featuredOnFront: newSize.featuredOnFront !== false,
      categories: newSize.categories.length > 0 ? newSize.categories : ['Semua Populer'],
    }
    const customIdx = sizes.findIndex(s => s.isCustom)
    const nextSizes = [...sizes]
    if (customIdx >= 0) nextSizes.splice(customIdx, 0, item)
    else nextSizes.push(item)
    updateCmsSection('sizes', nextSizes)
    setNewSize({
      w: 100,
      h: 200,
      name: '',
      desc: '',
      price: 175000,
      tag: 'Outdoor',
      featuredOnFront: true,
      categories: ['Semua Populer', 'Outdoor Besar'],
    })
    setShowAddSizeForm(false)
    showToast(`Ukuran ${item.name} (${formatIDR(item.price)}) ditambahkan!`)
  }

  const handleDeleteSize = (index) => {
    if (sizes[index]?.isCustom) return
    const removed = sizes[index]
    updateCmsSection('sizes', sizes.filter((_, i) => i !== index))
    showToast(`Ukuran ${removed?.name} dihapus.`)
  }

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS — MATERIALS, GROMMETS & TURNAROUNDS
  // ══════════════════════════════════════════════════════════════════
  const handleUpdateMaterial = (index, field, value) => {
    const nextMats = materials.map((m, i) => {
      if (i !== index) return m
      if (field === 'specsText') {
        return { ...m, specs: value.split(',').map(s => s.trim()).filter(Boolean) }
      }
      return { ...m, [field]: value }
    })
    updateCmsSection('materials', nextMats)
  }

  const handleAddMaterial = (e) => {
    e.preventDefault()
    if (!newMat.name.trim()) {
      showToast('Masukkan nama material baru.', 'error')
      return
    }
    const created = {
      id: `mat-${Date.now()}`,
      name: newMat.name.trim(),
      subtitle: newMat.subtitle.trim() || 'Material Berkualitas Tinggi',
      desc: newMat.desc.trim() || 'Material berkualitas tinggi untuk indoor & outdoor.',
      extra: Math.max(0, Number(newMat.extra) || 0),
      badge: newMat.badge.trim() || 'Tersedia',
      variant: newMat.variant || 'vinyl',
      specs: newMat.specsText.split(',').map(s => s.trim()).filter(Boolean),
    }
    updateCmsSection('materials', [...materials, created])
    setNewMat({
      name: '',
      subtitle: 'Outdoor / Kualitas Tinggi',
      desc: '',
      extra: 20000,
      badge: 'Baru',
      variant: 'vinyl',
      specsText: 'Ketahanan 3-5 tahun outdoor, Anti-pudar & tahan UV, Resolusi cetak 1440 DPI',
    })
    setShowAddMaterialForm(false)
    showToast(`Material "${created.name}" berhasil ditambahkan ke situs!`)
  }

  const handleDeleteMaterial = (index) => {
    if (materials.length <= 1) {
      showToast('Minimal harus ada 1 material di katalog.', 'error')
      return
    }
    const removed = materials[index]
    updateCmsSection('materials', materials.filter((_, i) => i !== index))
    showToast(`Material "${removed?.name}" dihapus.`)
  }

  const handleUpdateGrommet = (index, field, value) => {
    updateCmsSection('grommets', grommets.map((g, i) => (i === index ? { ...g, [field]: value } : g)))
  }

  const handleAddGrommet = (e) => {
    e.preventDefault()
    if (!newGrommet.name.trim()) return
    const created = {
      id: `gr-${Date.now()}`,
      name: newGrommet.name.trim(),
      desc: newGrommet.desc.trim() || 'Opsi finishing tambahan.',
      extra: Math.max(0, Number(newGrommet.extra) || 0),
    }
    updateCmsSection('grommets', [...grommets, created])
    setNewGrommet({ name: '', desc: '', extra: 0 })
    showToast(`Opsi finishing "${created.name}" ditambahkan!`)
  }

  const handleDeleteGrommet = (index) => {
    if (grommets.length <= 1) return
    updateCmsSection('grommets', grommets.filter((_, i) => i !== index))
    showToast('Opsi finishing dihapus.')
  }

  const handleUpdateTurnaround = (index, field, value) => {
    updateCmsSection('turnarounds', turnarounds.map((t, i) => (i === index ? { ...t, [field]: value } : t)))
  }

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS — CUSTOM PRICE DATABASE
  // ══════════════════════════════════════════════════════════════════
  const handleConfirmPendingCustom = (req) => {
    const key = req.sizeKey || `${req.w}x${req.h}`
    const raw = priceInputs[key]
    const numPrice = Number(String(raw || '').replace(/[^0-9]/g, ''))
    if (!numPrice || numPrice < 1000) {
      showToast('Masukkan harga valid (minimal Rp 1.000).', 'error')
      return
    }
    confirmCustomSizePrice({
      w: req.w,
      h: req.h,
      price: numPrice,
      confirmedBy: user?.email || 'Admin',
    })
    setPriceInputs(prev => ({ ...prev, [key]: '' }))
    showToast(`Harga ukuran custom ${req.w}×${req.h} cm (${formatIDR(numPrice)}) dikonfirmasi!`)
  }

  const handleSaveManualCustomPrice = (e) => {
    e.preventDefault()
    const wNum = Math.max(20, Number(manualCustomW) || 100)
    const hNum = Math.max(20, Number(manualCustomH) || 200)
    const numPrice = Number(String(manualCustomPrice || '').replace(/[^0-9]/g, ''))
    if (!numPrice || numPrice < 1000) {
      showToast('Masukkan harga valid (minimal Rp 1.000).', 'error')
      return
    }
    confirmCustomSizePrice({
      w: wNum,
      h: hNum,
      price: numPrice,
      confirmedBy: user?.email || 'Admin',
    })
    setManualCustomPrice('')
    showToast(`Harga custom ${wNum}×${hNum} cm (${formatIDR(numPrice)}) disimpan!`)
  }

  const currentNavMeta = NAV_GROUPS.flatMap(g => g.items).find(i => i.id === activeNav)
  const canShowDemoOnThisTab = Boolean(currentNavMeta?.hasDemo)
  const adminEmail = user?.email || 'admin@gmail.com'
  const adminName = profile?.full_name || 'Administrator'

  const browseSite = (path) => {
    try { sessionStorage.setItem('cetakbanner:admin_viewing_site', '1') } catch { /* ignore */ }
    navigate(path)
  }

  return (
    <div className="admin-os-shell">
      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div className="admin-sidebar-backdrop" onClick={() => setMobileSidebarOpen(false)} />
      )}

      {/* ═══════════════════════════════════════════════════════════════
          LEFT SIDEBAR — ACTUAL ADMIN CONSOLE NAVIGATION
      ═══════════════════════════════════════════════════════════════ */}
      <aside className={`admin-sidebar ${mobileSidebarOpen ? 'open' : ''}`}>
        <div className="admin-sidebar-brand">
          <div className="admin-sidebar-logo">
            <Icon name="shield" size="md" />
          </div>
          <div>
            <strong>{siteText?.brandName || 'CetakBanner'}</strong>
            <span>ADMIN CONTROL OS</span>
          </div>
        </div>

        <nav className="admin-sidebar-nav">
          {NAV_GROUPS.map(group => (
            <div key={group.group} className="admin-nav-group">
              <div className="admin-nav-group-label">{group.group}</div>
              {group.items.map(item => {
                const badgeCount =
                  item.id === 'custom_prices' && pendingPriceRequests.length > 0
                    ? pendingPriceRequests.length
                    : item.id === 'staff'
                      ? staffAccounts.length
                      : item.id === 'coupons'
                        ? coupons.length
                        : item.id === 'discounts' && discountConfig?.globalSale?.enabled
                          ? 'ON'
                          : null
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`admin-sidebar-link ${activeNav === item.id ? 'active' : ''}`}
                    onClick={() => handleSelectNav(item.id)}
                  >
                    <Icon name={item.icon} size="sm" />
                    <span className="link-label">{item.label}</span>
                    {badgeCount !== null && (
                      <span className={`sidebar-badge ${item.id === 'custom_prices' ? 'warn' : ''}`}>
                        {badgeCount}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}

          <div className="admin-nav-group">
            <div className="admin-nav-group-label">NAVIGASI CEPAT</div>
            <Link
              to="/staff?view=site"
              className="admin-sidebar-link"
              onClick={() => {
                try { sessionStorage.setItem('cetakbanner:admin_viewing_site', '1') } catch { /* ignore */ }
              }}
            >
              <Icon name="printer" size="sm" />
              <span className="link-label">Panel Staff Produksi</span>
            </Link>
            <Link
              to="/?view=site"
              className="admin-sidebar-link"
              onClick={() => {
                try { sessionStorage.setItem('cetakbanner:admin_viewing_site', '1') } catch { /* ignore */ }
              }}
            >
              <Icon name="externalLink" size="sm" />
              <span className="link-label">Buka Situs Pelanggan</span>
            </Link>
          </div>
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-user-pill">
            <div className="admin-user-avatar">{adminName.charAt(0).toUpperCase()}</div>
            <div className="admin-user-meta">
              <strong>{adminName}</strong>
              <span>{adminEmail}</span>
            </div>
          </div>
          <button
            type="button"
            className="admin-logout-btn"
            onClick={async () => {
              await signOut()
              navigate('/login')
            }}
            title="Keluar dari akun Admin"
          >
            <Icon name="logOut" size="sm" /> Keluar
          </button>
        </div>
      </aside>

      {/* ═══════════════════════════════════════════════════════════════
          MAIN WORKSPACE AREA (TOPBAR + BODY)
      ═══════════════════════════════════════════════════════════════ */}
      <div className="admin-os-main">
        {/* Top Workspace Header */}
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              type="button"
              className="admin-mobile-menu-btn"
              onClick={() => setMobileSidebarOpen(v => !v)}
              aria-label="Toggle Menu Admin"
            >
              <Icon name="grid" size="md" />
            </button>
            <div>
              <div className="admin-topbar-crumb">Console Admin / {currentNavMeta?.label || 'Overview'}</div>
              <h2>{currentNavMeta?.label || 'Ringkasan Dashboard'}</h2>
            </div>
          </div>

          <div className="admin-topbar-actions">
            {activeNav === 'studio' && (
              <>
                <label className="admin-autosync-toggle" title="Otomatis terapkan ketikan ke website live dalam 0.5 detik">
                  <input
                    type="checkbox"
                    checked={autoSyncText}
                    onChange={e => setAutoSyncText(e.target.checked)}
                  />
                  <span>Auto-Live</span>
                </label>
                {textDirty && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={handlePublishText}>
                    <Icon name="check" size="sm" /> Publikasikan Sekarang
                  </button>
                )}
              </>
            )}

            {canShowDemoOnThisTab && (
              <button
                type="button"
                className={`btn btn-sm ${showDemoPane ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setShowDemoPane(v => !v)}
              >
                <Icon name="eye" size="sm" />
                {showDemoPane ? 'Demo Situs: AKTIF' : 'Tampilkan Demo Situs'}
              </button>
            )}

            <Link
              to="/?view=site"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                try { sessionStorage.setItem('cetakbanner:admin_viewing_site', '1') } catch { /* ignore */ }
              }}
            >
              <Icon name="externalLink" size="sm" /> Situs Live
            </Link>
          </div>
        </header>

        {/* Global Toast Feedback */}
        {toastMsg && (
          <div className={`admin-os-toast ${toastType}`}>
            <Icon name={toastType === 'error' ? 'alertTriangle' : 'checkCircle'} size="sm" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════
            WORKSPACE CONTENT
        ═════════════════════════════════════════════════════════════ */}
        <main className={`admin-os-body ${canShowDemoOnThisTab && showDemoPane ? 'split-studio' : ''}`}>

          {/* -----------------------------------------------------------
              VIEW 1: OVERVIEW DASHBOARD
          ----------------------------------------------------------- */}
          {activeNav === 'overview' && (
            <div className="admin-overview-wrap">
              <div className="admin-kpi-strip">
                <div className="admin-kpi-card" onClick={() => handleSelectNav('staff')}>
                  <div className="admin-kpi-icon purple"><Icon name="user" size="md" /></div>
                  <div>
                    <div className="admin-kpi-val">{staffAccounts.filter(s => s.active !== false).length} / {staffAccounts.length}</div>
                    <div className="admin-kpi-lbl">Staff Aktif Terdaftar</div>
                  </div>
                </div>
                <div className="admin-kpi-card" onClick={() => handleSelectNav('sizes')}>
                  <div className="admin-kpi-icon blue"><Icon name="ruler" size="md" /></div>
                  <div>
                    <div className="admin-kpi-val">{frontSizesList.length} / {standardSizesCount}</div>
                    <div className="admin-kpi-lbl">Ukuran Unggulan Beranda</div>
                  </div>
                </div>
                <div className="admin-kpi-card" onClick={() => handleSelectNav('materials')}>
                  <div className="admin-kpi-icon green"><Icon name="layers" size="md" /></div>
                  <div>
                    <div className="admin-kpi-val">{materials.length} Bahan</div>
                    <div className="admin-kpi-lbl">{grommets.length} Finishing • {turnarounds.length} Paket Waktu</div>
                  </div>
                </div>
                <div className="admin-kpi-card" onClick={() => handleSelectNav('custom_prices')}>
                  <div className={`admin-kpi-icon ${pendingPriceRequests.length > 0 ? 'amber' : 'purple'}`}>
                    <Icon name="zap" size="md" />
                  </div>
                  <div>
                    <div className="admin-kpi-val">
                      {pendingPriceRequests.length > 0 ? `${pendingPriceRequests.length} Antrean` : `${savedCustomPricesList.length} Ukuran`}
                    </div>
                    <div className="admin-kpi-lbl">
                      {pendingPriceRequests.length > 0 ? 'Cek Harga Menunggu' : 'Harga Custom Tersimpan'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="admin-overview-grid">
                {/* Quick Site Control Launchpad */}
                <div className="admin-cms-card">
                  <div className="admin-cms-card-head">
                    <div>
                      <h3><Icon name="zap" size="sm" /> Kontrol Cepat Website &amp; Tim</h3>
                      <p>Langsung menuju alat kontrol untuk mengubah tampilan depan atau tim staff.</p>
                    </div>
                  </div>

                  <div className="admin-launchpad-grid">
                    <button type="button" className="admin-launch-tile" onClick={() => handleSelectNav('studio')}>
                      <div className="launch-icon purple"><Icon name="edit" size="md" /></div>
                      <strong>Live Site Studio</strong>
                      <span>Edit semua teks situs + lihat demo real-time di sebelahnya.</span>
                    </button>
                    <button type="button" className="admin-launch-tile" onClick={() => handleSelectNav('sizes')}>
                      <div className="launch-icon blue"><Icon name="ruler" size="md" /></div>
                      <strong>Ukuran Unggulan</strong>
                      <span>Atur ukuran mana yang muncul di beranda &amp; tag filternya.</span>
                    </button>
                    <button type="button" className="admin-launch-tile" onClick={() => handleSelectNav('materials')}>
                      <div className="launch-icon green"><Icon name="layers" size="md" /></div>
                      <strong>Tambah Material</strong>
                      <span>Buat bahan vinyl/kain baru lengkap dengan preview real-time.</span>
                    </button>
                    <button type="button" className="admin-launch-tile" onClick={() => handleSelectNav('staff')}>
                      <div className="launch-icon amber"><Icon name="user" size="md" /></div>
                      <strong>Tambah Akun Staff</strong>
                      <span>Buat akun operator baru &amp; atur izin kerjanya.</span>
                    </button>
                  </div>
                </div>

                {/* Live Business Orders Snapshot */}
                <div className="admin-cms-card">
                  <div className="admin-cms-card-head">
                    <div>
                      <h3><Icon name="cart" size="sm" /> Aktivitas Pesanan Terbaru</h3>
                      <p>
                        Total {recentOrders.length} pesanan • {activeOrdersCount} sedang berjalan • Omzet {formatIDR(totalRevenue)}
                      </p>
                    </div>
                    <Link
                      to="/staff?view=site"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        try { sessionStorage.setItem('cetakbanner:admin_viewing_site', '1') } catch { /* ignore */ }
                      }}
                    >
                      Kelola di Panel Staff
                    </Link>
                  </div>

                  {loadingOrders ? (
                    <div className="admin-cms-empty">Memuat pesanan dari database...</div>
                  ) : recentOrders.length === 0 ? (
                    <div className="admin-cms-empty">
                      Belum ada pesanan masuk saat ini. Cek Panel Staff untuk melihat contoh alur produksi.
                    </div>
                  ) : (
                    <div className="admin-overview-orders">
                      {recentOrders.slice(0, 6).map(o => {
                        const meta = STATUS_META[o.status] || { label: o.status, color: 'badge-blue' }
                        return (
                          <Link
                            key={o.id}
                            to="/staff?view=site"
                            className="admin-ov-order-row"
                            onClick={() => {
                              try { sessionStorage.setItem('cetakbanner:admin_viewing_site', '1') } catch { /* ignore */ }
                            }}
                          >
                            <div>
                              <strong>{o.order_code}</strong>
                              <span>
                                {o.contact?.full_name || 'Pelanggan'} • {o.width_cm}×{o.height_cm} cm • {o.material}
                              </span>
                            </div>
                            <div className="ov-order-right">
                              <span className={`badge badge-sm ${meta.color}`}>{meta.label}</span>
                              <strong>{formatIDR(o.total)}</strong>
                            </div>
                          </Link>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* -----------------------------------------------------------
              SPLIT-SCREEN LEFT EDITOR (STUDIO / FEATURED SIZES / MATERIALS)
          ----------------------------------------------------------- */}
          {canShowDemoOnThisTab && (
            <div className="admin-studio-editor-col">

              {/* === VIEW 2: LIVE SITE STUDIO (EVERY TEXT ON SITE) === */}
              {activeNav === 'studio' && (
                <div className="admin-cms-card">
                  <div className="admin-cms-card-head">
                    <div>
                      <h3><Icon name="edit" size="sm" /> Editor Semua Teks Website</h3>
                      <p>Setiap ketikan langsung terlihat pada <strong>Demo Situs Real-Time</strong> di sebelah kanan.</p>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          resetCmsToDefault()
                          setTextDraft({ ...DEFAULT_SITE_TEXT })
                          setTextDirty(false)
                          showToast('Semua teks & katalog dikembalikan ke pengaturan default.')
                        }}
                      >
                        Reset Default
                      </button>
                      <button type="button" className="btn btn-primary btn-sm" onClick={handlePublishText}>
                        <Icon name="check" size="sm" /> Simpan Live
                      </button>
                    </div>
                  </div>

                  {/* Section Selector Subtabs */}
                  <div className="admin-subtab-group" style={{ marginBottom: 16 }}>
                    {[
                      { id: 'navbar', label: 'Navbar & Brand' },
                      { id: 'hero', label: 'Hero Utama' },
                      { id: 'steps', label: 'Statistik Hero' },
                      { id: 'sizes', label: 'Teks Ukuran' },
                      { id: 'materials', label: 'Teks Material' },
                      { id: 'footer', label: 'Footer / Trust Bar' },
                      { id: 'pages', label: 'Halaman Order & Checkout' },
                    ].map(st => (
                      <button
                        key={st.id}
                        type="button"
                        className={`admin-subtab-btn ${textSectionTab === st.id ? 'active' : ''}`}
                        onClick={() => handleSelectTextSubTab(st.id)}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  {/* SUB-PANEL: NAVBAR & BRAND */}
                  {textSectionTab === 'navbar' && (
                    <div className="admin-cms-form">
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Nama Brand Utama (Logo Navbar)</label>
                          <input
                            type="text"
                            value={textDraft.brandName || ''}
                            onChange={e => patchText('brandName', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Nomor Telepon / WhatsApp Navbar</label>
                          <input
                            type="text"
                            value={textDraft.phone || ''}
                            onChange={e => patchText('phone', e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="admin-cms-row-4">
                        <div className="admin-cms-field">
                          <label>Menu 1 (Beranda)</label>
                          <input
                            type="text"
                            value={textDraft.navSizesLabel || ''}
                            onChange={e => patchText('navSizesLabel', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Menu 2 (Order Custom)</label>
                          <input
                            type="text"
                            value={textDraft.navCustomLabel || ''}
                            onChange={e => patchText('navCustomLabel', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Menu 3 (Preview)</label>
                          <input
                            type="text"
                            value={textDraft.navPreviewLabel || ''}
                            onChange={e => patchText('navPreviewLabel', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Menu 4 (Pesanan Saya)</label>
                          <input
                            type="text"
                            value={textDraft.navOrdersLabel || ''}
                            onChange={e => patchText('navOrdersLabel', e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="admin-section-mini-title" style={{ marginTop: 8 }}>
                        Sambutan Tutorial Pengguna Baru (Gunakan <code>{'{brand}'}</code> untuk mengikuti Nama Brand otomatis)
                      </div>
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Judul Sambutan Tutorial</label>
                          <input
                            type="text"
                            placeholder="Baru di {brand}?"
                            value={textDraft.tutorialWelcomeTitle ?? 'Baru di {brand}?'}
                            onChange={e => patchText('tutorialWelcomeTitle', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Subteks Sambutan Tutorial</label>
                          <input
                            type="text"
                            placeholder="Apakah Anda ingin melihat tutorial singkat penggunaan situs ini?"
                            value={textDraft.tutorialWelcomeDesc ?? ''}
                            onChange={e => patchText('tutorialWelcomeDesc', e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Tombol Lewati Tutorial</label>
                          <input
                            type="text"
                            placeholder="Lewati Tutorial"
                            value={textDraft.tutorialSkipLabel ?? 'Lewati Tutorial'}
                            onChange={e => patchText('tutorialSkipLabel', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Tombol Mulai Tutorial</label>
                          <input
                            type="text"
                            placeholder="Ya"
                            value={textDraft.tutorialStartLabel ?? 'Ya'}
                            onChange={e => patchText('tutorialStartLabel', e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-PANEL: HERO */}
                  {textSectionTab === 'hero' && (
                    <div className="admin-cms-form">
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Tag Badge Pill Atas</label>
                          <input
                            type="text"
                            value={textDraft.heroPillTag || ''}
                            onChange={e => patchText('heroPillTag', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Teks Pill Promo Atas</label>
                          <input
                            type="text"
                            value={textDraft.heroPillText || ''}
                            onChange={e => patchText('heroPillText', e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Judul Utama (Putih)</label>
                          <input
                            type="text"
                            value={textDraft.heroTitleMain || ''}
                            onChange={e => patchText('heroTitleMain', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Judul Highlight (Gradien Ungu)</label>
                          <input
                            type="text"
                            value={textDraft.heroTitleHighlight || ''}
                            onChange={e => patchText('heroTitleHighlight', e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="admin-cms-field">
                        <label>Deskripsi Subjudul Hero</label>
                        <textarea
                          rows={3}
                          value={textDraft.heroSubtitle || ''}
                          onChange={e => patchText('heroSubtitle', e.target.value)}
                        />
                      </div>
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Tombol Utama Hero</label>
                          <input
                            type="text"
                            value={textDraft.heroBtnPrimary || ''}
                            onChange={e => patchText('heroBtnPrimary', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Tombol Kedua Hero</label>
                          <input
                            type="text"
                            value={textDraft.heroBtnSecondary || ''}
                            onChange={e => patchText('heroBtnSecondary', e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-PANEL: HERO STATS */}
                  {textSectionTab === 'steps' && (
                    <div className="admin-cms-form">
                      <div className="admin-section-mini-title">4 Kotak Statistik Hero</div>
                      <div className="admin-cms-row-2">
                        {(textDraft.stats || DEFAULT_SITE_TEXT.stats).map((st, idx) => (
                          <div key={idx} className="admin-mini-edit-box">
                            <label>Statistik #{idx + 1}</label>
                            <input
                              type="text"
                              placeholder="Nilai (mis. 24 Jam)"
                              value={st.value || ''}
                              onChange={e => handleUpdateStat(idx, 'value', e.target.value)}
                            />
                            <input
                              type="text"
                              placeholder="Label"
                              value={st.label || ''}
                              onChange={e => handleUpdateStat(idx, 'label', e.target.value)}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* SUB-PANEL: SIZE SECTION TEXT */}
                  {textSectionTab === 'sizes' && (
                    <div className="admin-cms-form">
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Eyebrow Ukuran</label>
                          <input
                            type="text"
                            value={textDraft.sizeSectionEyebrow || ''}
                            onChange={e => patchText('sizeSectionEyebrow', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Judul Section Ukuran</label>
                          <input
                            type="text"
                            value={textDraft.sizeSectionTitle || ''}
                            onChange={e => patchText('sizeSectionTitle', e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="admin-cms-field">
                        <label>Deskripsi Section Ukuran (kosongkan agar tetap ringkas)</label>
                        <textarea
                          rows={2}
                          placeholder="Opsional..."
                          value={textDraft.sizeSectionDesc || ''}
                          onChange={e => patchText('sizeSectionDesc', e.target.value)}
                        />
                      </div>
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Teks Awal Harga Kartu</label>
                          <input
                            type="text"
                            value={textDraft.sizeCardPricePrefix || ''}
                            onChange={e => patchText('sizeCardPricePrefix', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Label Harga Custom Tersedia</label>
                          <input
                            type="text"
                            value={textDraft.sizeCardCustomPriceLabel || ''}
                            onChange={e => patchText('sizeCardCustomPriceLabel', e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Teks Tombol Kartu Standar</label>
                          <input
                            type="text"
                            value={textDraft.sizeCardBtnLabel || ''}
                            onChange={e => patchText('sizeCardBtnLabel', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Teks Tombol Kartu Custom</label>
                          <input
                            type="text"
                            value={textDraft.sizeCardCustomBtnLabel || ''}
                            onChange={e => patchText('sizeCardCustomBtnLabel', e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUB-PANEL: MATERIAL SECTION TEXT */}
                  {textSectionTab === 'materials' && (
                    <div className="admin-cms-form">
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Eyebrow Material</label>
                          <input
                            type="text"
                            value={textDraft.materialSectionEyebrow || ''}
                            onChange={e => patchText('materialSectionEyebrow', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Judul Section Material</label>
                          <input
                            type="text"
                            value={textDraft.materialSectionTitle || ''}
                            onChange={e => patchText('materialSectionTitle', e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="admin-cms-field">
                        <label>Deskripsi Section Material</label>
                        <textarea
                          rows={2}
                          value={textDraft.materialSectionDesc || ''}
                          onChange={e => patchText('materialSectionDesc', e.target.value)}
                        />
                      </div>
                      <div className="admin-cms-field">
                        <label>Badge Harga Material Gratis (+Rp 0)</label>
                        <input
                          type="text"
                          value={textDraft.materialIncludedLabel || ''}
                          onChange={e => patchText('materialIncludedLabel', e.target.value)}
                        />
                      </div>
                    </div>
                  )}

                  {/* SUB-PANEL: TRUST BAR / FOOTER */}
                  {textSectionTab === 'footer' && (
                    <div className="admin-cms-form">
                      <div className="admin-cms-row-2">
                        {(textDraft.trustItems || DEFAULT_SITE_TEXT.trustItems).map((item, idx) => (
                          <div key={idx} className="admin-mini-edit-box">
                            <label>Kolom Footer / Trust #{idx + 1}</label>
                            <input
                              type="text"
                              value={item.title || ''}
                              onChange={e => handleUpdateTrustItem(idx, 'title', e.target.value)}
                            />
                            <textarea
                              rows={2}
                              value={item.desc || ''}
                              onChange={e => handleUpdateTrustItem(idx, 'desc', e.target.value)}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* SUB-PANEL: INNER ORDER & CHECKOUT PAGES */}
                  {textSectionTab === 'pages' && (
                    <div className="admin-cms-form">
                      <div className="admin-section-mini-title">Halaman Order (/order)</div>
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Breadcrumb Langkah 2</label>
                          <input
                            type="text"
                            value={textDraft.orderPageEyebrow || ''}
                            onChange={e => patchText('orderPageEyebrow', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Akhiran Judul Produk</label>
                          <input
                            type="text"
                            value={textDraft.orderPageTitleSuffix || ''}
                            onChange={e => patchText('orderPageTitleSuffix', e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="admin-section-mini-title">Halaman Checkout (/checkout)</div>
                      <div className="admin-cms-row-2">
                        <div className="admin-cms-field">
                          <label>Badge Langkah 4</label>
                          <input
                            type="text"
                            value={textDraft.checkoutPageEyebrow || ''}
                            onChange={e => patchText('checkoutPageEyebrow', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Judul Checkout</label>
                          <input
                            type="text"
                            value={textDraft.checkoutPageTitle || ''}
                            onChange={e => patchText('checkoutPageTitle', e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="admin-cms-field">
                        <label>Deskripsi Checkout</label>
                        <textarea
                          rows={2}
                          value={textDraft.checkoutPageDesc || ''}
                          onChange={e => patchText('checkoutPageDesc', e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* === VIEW 3: FRONT PAGE FEATURED SIZES & FILTER TAGS === */}
              {activeNav === 'sizes' && (
                <div className="admin-clean-stack">
                  {/* Filter Tags Card */}
                  <div className="admin-cms-card">
                    <div className="admin-cms-card-head">
                      <div>
                        <h3><Icon name="award" size="sm" /> Tag Kategori Filter Beranda</h3>
                        <p>Tambahkan tag filter kategori untuk menyaring ukuran di halaman depan.</p>
                      </div>
                      <form onSubmit={handleAddCategoryTag} className="admin-tag-quick-form">
                        <input
                          type="text"
                          placeholder="Tag baru (mis: Indoor)"
                          value={newTagLabel}
                          onChange={e => setNewTagLabel(e.target.value)}
                          required
                        />
                        <button type="submit" className="btn btn-primary btn-sm">+ Tambah Tag</button>
                      </form>
                    </div>
                    <div className="admin-tags-bar">
                      {sizeCategories.map(catLabel => (
                        <div key={catLabel} className="admin-tag-pill">
                          <strong>{catLabel}</strong>
                          {catLabel !== 'Semua Populer' && catLabel !== 'Ukuran Custom' && (
                            <button
                              type="button"
                              className="admin-tag-del"
                              onClick={() => handleDeleteCategoryTag(catLabel)}
                            >
                              ×
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Featured Sizes Manager */}
                  <div className="admin-cms-card">
                    <div className="admin-cms-card-head">
                      <div>
                        <h3><Icon name="ruler" size="sm" /> Ukuran Unggulan Beranda ({frontSizesList.length} Aktif)</h3>
                        <p>Aktifkan/matikan tombol <strong>Tampil di Beranda</strong>, atur urutan, badge, dan harganya.</p>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm ${showAddSizeForm ? 'btn-secondary' : 'btn-primary'}`}
                        onClick={() => setShowAddSizeForm(v => !v)}
                      >
                        <Icon name={showAddSizeForm ? 'x' : 'plus'} size="sm" />
                        {showAddSizeForm ? 'Tutup Form' : 'Tambah Ukuran'}
                      </button>
                    </div>

                    {showAddSizeForm && (
                      <form onSubmit={handleAddPredeterminedSize} className="admin-drawer-form">
                        <div className="admin-drawer-title">Tambah Ukuran Baru (Preview langsung di demo kanan!)</div>
                        <div className="admin-cms-row-4">
                          <div className="admin-cms-field">
                            <label>Lebar (cm)</label>
                            <input
                              type="number"
                              min="20"
                              max="5000"
                              value={newSize.w}
                              onChange={e => setNewSize(s => ({ ...s, w: e.target.value }))}
                              required
                            />
                          </div>
                          <div className="admin-cms-field">
                            <label>Tinggi (cm)</label>
                            <input
                              type="number"
                              min="20"
                              max="5000"
                              value={newSize.h}
                              onChange={e => setNewSize(s => ({ ...s, h: e.target.value }))}
                              required
                            />
                          </div>
                          <div className="admin-cms-field">
                            <label>Harga Dasar (Rp)</label>
                            <input
                              type="number"
                              min="0"
                              step="1000"
                              value={newSize.price}
                              onChange={e => setNewSize(s => ({ ...s, price: e.target.value }))}
                              required
                            />
                          </div>
                          <div className="admin-cms-field">
                            <label>Badge Label</label>
                            <input
                              type="text"
                              placeholder="Terpopuler / Outdoor"
                              value={newSize.tag}
                              onChange={e => setNewSize(s => ({ ...s, tag: e.target.value }))}
                            />
                          </div>
                        </div>
                        <div className="admin-cms-row-2">
                          <div className="admin-cms-field">
                            <label>Judul Kartu</label>
                            <input
                              type="text"
                              placeholder={`${newSize.w} × ${newSize.h} cm`}
                              value={newSize.name}
                              onChange={e => setNewSize(s => ({ ...s, name: e.target.value }))}
                            />
                          </div>
                          <div className="admin-cms-field">
                            <label>Deskripsi</label>
                            <input
                              type="text"
                              placeholder="Cocok untuk..."
                              value={newSize.desc}
                              onChange={e => setNewSize(s => ({ ...s, desc: e.target.value }))}
                            />
                          </div>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                          <label className="admin-inline-switch">
                            <input
                              type="checkbox"
                              checked={newSize.featuredOnFront !== false}
                              onChange={e => setNewSize(s => ({ ...s, featuredOnFront: e.target.checked }))}
                            />
                            <span>Tampilkan di Halaman Depan (Featured)</span>
                          </label>
                          <button type="submit" className="btn btn-primary btn-sm">
                            <Icon name="check" size="sm" /> Simpan Ukuran Baru
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="admin-sizes-editor-list">
                      {sizes.map((size, idx) => {
                        const isFront = size.featuredOnFront !== false
                        return (
                          <div key={size.id || idx} className={`admin-size-clean-card ${!isFront ? 'hidden-front' : ''}`}>
                            <div className="admin-size-clean-top">
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span className="admin-size-dimension-badge">
                                  {size.isCustom ? 'Ukuran Custom' : `${size.w} × ${size.h} cm`}
                                </span>
                                {!size.isCustom && (
                                  <span className="admin-size-price-preview">{formatIDR(size.price)}</span>
                                )}
                                <button
                                  type="button"
                                  className={`admin-featured-toggle ${isFront ? 'on' : 'off'}`}
                                  onClick={() => handleUpdateSizeField(idx, 'featuredOnFront', !isFront)}
                                  title="Tampilkan atau sembunyikan di Beranda"
                                >
                                  <Icon name={isFront ? 'star' : 'x'} size="xs" />
                                  {isFront ? 'Tampil di Beranda' : 'Disembunyikan di Beranda'}
                                </button>
                              </div>

                              {!size.isCustom && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                  <button
                                    type="button"
                                    className="admin-reorder-btn"
                                    onClick={() => handleMoveSize(idx, -1)}
                                    disabled={idx === 0}
                                    title="Geser Naik"
                                  >
                                    ↑
                                  </button>
                                  <button
                                    type="button"
                                    className="admin-reorder-btn"
                                    onClick={() => handleMoveSize(idx, 1)}
                                    disabled={idx >= sizes.length - 1 || sizes[idx + 1]?.isCustom}
                                    title="Geser Turun"
                                  >
                                    ↓
                                  </button>
                                  <button
                                    type="button"
                                    className="admin-icon-del-btn"
                                    onClick={() => handleDeleteSize(idx)}
                                  >
                                    Hapus
                                  </button>
                                </div>
                              )}
                            </div>

                            {!size.isCustom && (
                              <>
                                <div className="admin-cms-row-4 compact">
                                  <div className="admin-cms-field">
                                    <label>Lebar (cm)</label>
                                    <input
                                      type="number"
                                      min="20"
                                      value={size.w}
                                      onChange={e => handleUpdateSizeField(idx, 'w', Number(e.target.value))}
                                    />
                                  </div>
                                  <div className="admin-cms-field">
                                    <label>Tinggi (cm)</label>
                                    <input
                                      type="number"
                                      min="20"
                                      value={size.h}
                                      onChange={e => handleUpdateSizeField(idx, 'h', Number(e.target.value))}
                                    />
                                  </div>
                                  <div className="admin-cms-field">
                                    <label>Harga (Rp)</label>
                                    <input
                                      type="number"
                                      step="1000"
                                      value={size.price}
                                      onChange={e => handleUpdateSizeField(idx, 'price', Math.max(0, Number(e.target.value) || 0))}
                                    />
                                  </div>
                                  <div className="admin-cms-field">
                                    <label>Badge Kartu</label>
                                    <input
                                      type="text"
                                      placeholder="Terpopuler / Outdoor"
                                      value={size.tag || ''}
                                      onChange={e => handleUpdateSizeField(idx, 'tag', e.target.value)}
                                    />
                                  </div>
                                </div>
                                <div className="admin-cms-row-2 compact">
                                  <div className="admin-cms-field">
                                    <label>Judul Kartu</label>
                                    <input
                                      type="text"
                                      value={size.name}
                                      onChange={e => handleUpdateSizeField(idx, 'name', e.target.value)}
                                    />
                                  </div>
                                  <div className="admin-cms-field">
                                    <label>Deskripsi</label>
                                    <input
                                      type="text"
                                      value={size.desc}
                                      onChange={e => handleUpdateSizeField(idx, 'desc', e.target.value)}
                                    />
                                  </div>
                                </div>
                                <div className="admin-size-tags-footer">
                                  {sizeCategories.filter(c => c !== 'Ukuran Custom').map(catLabel => {
                                    const hasCat = Array.isArray(size.categories) && size.categories.includes(catLabel)
                                    return (
                                      <button
                                        key={catLabel}
                                        type="button"
                                        className={`admin-perm-chip sm ${hasCat ? 'enabled' : 'disabled'}`}
                                        onClick={() => handleToggleSizeCategory(idx, catLabel)}
                                      >
                                        <Icon name={hasCat ? 'check' : 'x'} size="xs" />
                                        <span>{catLabel}</span>
                                      </button>
                                    )
                                  })}
                                </div>
                              </>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* === VIEW 4: BANNER MATERIALS, FINISHING & TURNAROUNDS === */}
              {activeNav === 'materials' && (
                <div className="admin-cms-card">
                  <div className="admin-cms-card-head">
                    <div className="admin-subtab-group">
                      <button
                        type="button"
                        className={`admin-subtab-btn ${matSubTab === 'materials' ? 'active' : ''}`}
                        onClick={() => setMatSubTab('materials')}
                      >
                        <Icon name="layers" size="sm" /> Material ({materials.length})
                      </button>
                      <button
                        type="button"
                        className={`admin-subtab-btn ${matSubTab === 'grommets' ? 'active' : ''}`}
                        onClick={() => setMatSubTab('grommets')}
                      >
                        Finishing ({grommets.length})
                      </button>
                      <button
                        type="button"
                        className={`admin-subtab-btn ${matSubTab === 'turnarounds' ? 'active' : ''}`}
                        onClick={() => setMatSubTab('turnarounds')}
                      >
                        Kecepatan ({turnarounds.length})
                      </button>
                    </div>

                    {matSubTab === 'materials' && (
                      <button
                        type="button"
                        className={`btn btn-sm ${showAddMaterialForm ? 'btn-secondary' : 'btn-primary'}`}
                        onClick={() => setShowAddMaterialForm(v => !v)}
                      >
                        <Icon name={showAddMaterialForm ? 'x' : 'plus'} size="sm" />
                        {showAddMaterialForm ? 'Tutup Form' : 'Tambah Material Baru'}
                      </button>
                    )}
                  </div>

                  {matSubTab === 'materials' && (
                    <>
                      {showAddMaterialForm && (
                        <form onSubmit={handleAddMaterial} className="admin-drawer-form">
                          <div className="admin-drawer-title">
                            Tambah Material Banner Baru (Ketik nama untuk melihat preview kartu di demo kanan!)
                          </div>
                          <div className="admin-cms-row-2">
                            <div className="admin-cms-field">
                              <label>Nama Material Baru</label>
                              <input
                                type="text"
                                placeholder="Contoh: Flexi Korea 440gsm / Albatros Indoor"
                                value={newMat.name}
                                onChange={e => setNewMat(m => ({ ...m, name: e.target.value }))}
                                required
                              />
                            </div>
                            <div className="admin-cms-field">
                              <label>Tampilan Visual Tekstur</label>
                              <select
                                value={newMat.variant}
                                onChange={e => setNewMat(m => ({ ...m, variant: e.target.value }))}
                              >
                                {MATERIAL_VARIANTS.map(v => (
                                  <option key={v.value} value={v.value}>{v.label}</option>
                                ))}
                              </select>
                            </div>
                          </div>
                          <div className="admin-cms-row-3">
                            <div className="admin-cms-field">
                              <label>Subjudul</label>
                              <input
                                type="text"
                                value={newMat.subtitle}
                                onChange={e => setNewMat(m => ({ ...m, subtitle: e.target.value }))}
                              />
                            </div>
                            <div className="admin-cms-field">
                              <label>Biaya Tambahan (Rp)</label>
                              <input
                                type="number"
                                step="1000"
                                min="0"
                                value={newMat.extra}
                                onChange={e => setNewMat(m => ({ ...m, extra: e.target.value }))}
                              />
                            </div>
                            <div className="admin-cms-field">
                              <label>Badge Material</label>
                              <input
                                type="text"
                                value={newMat.badge}
                                onChange={e => setNewMat(m => ({ ...m, badge: e.target.value }))}
                              />
                            </div>
                          </div>
                          <div className="admin-cms-field">
                            <label>Deskripsi Material</label>
                            <textarea
                              rows={2}
                              placeholder="Keunggulan bahan..."
                              value={newMat.desc}
                              onChange={e => setNewMat(m => ({ ...m, desc: e.target.value }))}
                            />
                          </div>
                          <div className="admin-cms-field">
                            <label>Daftar Poin Spesifikasi (pisahkan koma)</label>
                            <input
                              type="text"
                              value={newMat.specsText}
                              onChange={e => setNewMat(m => ({ ...m, specsText: e.target.value }))}
                            />
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAddMaterialForm(false)}>
                              Batal
                            </button>
                            <button type="submit" className="btn btn-primary btn-sm">
                              <Icon name="check" size="sm" /> Simpan Material Baru
                            </button>
                          </div>
                        </form>
                      )}

                      <div className="admin-sizes-editor-list">
                        {materials.map((mat, idx) => (
                          <div key={mat.id || idx} className="admin-size-clean-card">
                            <div className="admin-size-clean-top">
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span className="admin-size-dimension-badge">{mat.name}</span>
                                <span className="admin-size-price-preview">
                                  {Number(mat.extra) > 0 ? `+${formatIDR(mat.extra)}` : 'Termasuk'}
                                </span>
                              </div>
                              {materials.length > 1 && (
                                <button
                                  type="button"
                                  className="admin-icon-del-btn"
                                  onClick={() => handleDeleteMaterial(idx)}
                                >
                                  Hapus
                                </button>
                              )}
                            </div>
                            <div className="admin-cms-row-4 compact">
                              <div className="admin-cms-field">
                                <label>Nama Material</label>
                                <input
                                  type="text"
                                  value={mat.name}
                                  onChange={e => handleUpdateMaterial(idx, 'name', e.target.value)}
                                />
                              </div>
                              <div className="admin-cms-field">
                                <label>Tekstur Kartu</label>
                                <select
                                  value={mat.variant || 'vinyl'}
                                  onChange={e => handleUpdateMaterial(idx, 'variant', e.target.value)}
                                >
                                  {MATERIAL_VARIANTS.map(v => (
                                    <option key={v.value} value={v.value}>{v.label}</option>
                                  ))}
                                </select>
                              </div>
                              <div className="admin-cms-field">
                                <label>Tambahan (Rp)</label>
                                <input
                                  type="number"
                                  step="1000"
                                  min="0"
                                  value={mat.extra ?? 0}
                                  onChange={e => handleUpdateMaterial(idx, 'extra', Math.max(0, Number(e.target.value) || 0))}
                                />
                              </div>
                              <div className="admin-cms-field">
                                <label>Badge</label>
                                <input
                                  type="text"
                                  value={mat.badge || ''}
                                  onChange={e => handleUpdateMaterial(idx, 'badge', e.target.value)}
                                />
                              </div>
                            </div>
                            <div className="admin-cms-row-2 compact">
                              <div className="admin-cms-field">
                                <label>Subjudul</label>
                                <input
                                  type="text"
                                  value={mat.subtitle || ''}
                                  onChange={e => handleUpdateMaterial(idx, 'subtitle', e.target.value)}
                                />
                              </div>
                              <div className="admin-cms-field">
                                <label>Poin Spesifikasi (koma)</label>
                                <input
                                  type="text"
                                  value={(mat.specs || []).join(', ')}
                                  onChange={e => handleUpdateMaterial(idx, 'specsText', e.target.value)}
                                />
                              </div>
                            </div>
                            <div className="admin-cms-field" style={{ marginTop: 8 }}>
                              <label>Deskripsi</label>
                              <input
                                type="text"
                                value={mat.desc}
                                onChange={e => handleUpdateMaterial(idx, 'desc', e.target.value)}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {matSubTab === 'grommets' && (
                    <>
                      <form onSubmit={handleAddGrommet} className="admin-cms-inline-form" style={{ marginBottom: 14 }}>
                        <input
                          type="text"
                          placeholder="Nama Finishing Baru (mis: Selongsong Bambu)"
                          value={newGrommet.name}
                          onChange={e => setNewGrommet(g => ({ ...g, name: e.target.value }))}
                          required
                        />
                        <input
                          type="text"
                          placeholder="Deskripsi singkat..."
                          value={newGrommet.desc}
                          onChange={e => setNewGrommet(g => ({ ...g, desc: e.target.value }))}
                        />
                        <input
                          type="number"
                          step="1000"
                          placeholder="Biaya (Rp)"
                          style={{ maxWidth: 140 }}
                          value={newGrommet.extra}
                          onChange={e => setNewGrommet(g => ({ ...g, extra: e.target.value }))}
                        />
                        <button type="submit" className="btn btn-primary btn-sm">+ Tambah</button>
                      </form>
                      <div className="admin-sizes-editor-list">
                        {grommets.map((g, idx) => (
                          <div key={g.id || idx} className="admin-size-clean-card">
                            <div className="admin-size-clean-top">
                              <span className="admin-size-dimension-badge">{g.name}</span>
                              {grommets.length > 1 && (
                                <button type="button" className="admin-icon-del-btn" onClick={() => handleDeleteGrommet(idx)}>
                                  Hapus
                                </button>
                              )}
                            </div>
                            <div className="admin-cms-row-2 compact">
                              <div className="admin-cms-field">
                                <label>Nama Finishing</label>
                                <input type="text" value={g.name} onChange={e => handleUpdateGrommet(idx, 'name', e.target.value)} />
                              </div>
                              <div className="admin-cms-field">
                                <label>Biaya Tambahan (Rp)</label>
                                <input
                                  type="number"
                                  step="1000"
                                  value={g.extra ?? 0}
                                  onChange={e => handleUpdateGrommet(idx, 'extra', Math.max(0, Number(e.target.value) || 0))}
                                />
                              </div>
                            </div>
                            <div className="admin-cms-field" style={{ marginTop: 8 }}>
                              <label>Deskripsi</label>
                              <input type="text" value={g.desc} onChange={e => handleUpdateGrommet(idx, 'desc', e.target.value)} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {matSubTab === 'turnarounds' && (
                    <div className="admin-sizes-editor-list">
                      {turnarounds.map((t, idx) => (
                        <div key={t.key || idx} className="admin-size-clean-card">
                          <div className="admin-size-clean-top">
                            <span className="admin-size-dimension-badge">{t.name}</span>
                            <span className="admin-size-price-preview">{Number(t.fee) > 0 ? `+${formatIDR(t.fee)}` : 'Gratis'}</span>
                          </div>
                          <div className="admin-cms-row-2 compact">
                            <div className="admin-cms-field">
                              <label>Nama Paket Waktu</label>
                              <input type="text" value={t.name} onChange={e => handleUpdateTurnaround(idx, 'name', e.target.value)} />
                            </div>
                            <div className="admin-cms-field">
                              <label>Biaya Tambahan (Rp)</label>
                              <input
                                type="number"
                                step="1000"
                                value={t.fee ?? 0}
                                onChange={e => handleUpdateTurnaround(idx, 'fee', Math.max(0, Number(e.target.value) || 0))}
                              />
                            </div>
                          </div>
                          <div className="admin-cms-field" style={{ marginTop: 8 }}>
                            <label>Detail Estimasi</label>
                            <input type="text" value={t.detail || ''} onChange={e => handleUpdateTurnaround(idx, 'detail', e.target.value)} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* -----------------------------------------------------------
              SPLIT-SCREEN RIGHT: LIVE REAL-TIME USER SITE DEMO
          ----------------------------------------------------------- */}
          {canShowDemoOnThisTab && showDemoPane && (
            <div className="admin-studio-demo-col">
              <UserSiteDemoPane
                demoConfig={liveDemoConfig}
                focusSection={demoFocusSection}
                onSelectSection={(secKey) => {
                  setDemoFocusSection(secKey)
                  if (activeNav === 'studio' && ['navbar', 'hero', 'steps', 'sizes', 'materials', 'footer'].includes(secKey)) {
                    setTextSectionTab(secKey)
                  }
                }}
                hasUnsavedText={textDirty}
                onPublishText={handlePublishText}
                onOpenLiveSite={() => browseSite('/')}
              />
            </div>
          )}

          {/* -----------------------------------------------------------
              VIEW 5: STAFF ACCOUNTS & PERMISSIONS
          ----------------------------------------------------------- */}
          {activeNav === 'staff' && (
            <div className="admin-clean-split">
              <div className="admin-cms-card">
                <div className="admin-cms-card-head">
                  <div>
                    <h3><Icon name="user" size="sm" /> Buat / Tambah Akun Staff</h3>
                    <p>Isi password jika ingin membuat login baru sekaligus, atau kosongkan jika staff login dengan Google / akun lama.</p>
                  </div>
                </div>
                <form onSubmit={handleAddStaff} className="admin-cms-form">
                  <div className="admin-cms-field">
                    <label>Email Staff</label>
                    <input
                      type="email"
                      placeholder="operator.cetak@gmail.com"
                      value={newStaffEmail}
                      onChange={e => setNewStaffEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="admin-cms-field">
                    <label>Password Login Baru (Opsional, min. 6 karakter)</label>
                    <input
                      type="password"
                      placeholder="Kosongkan jika pakai Google / akun yang sudah ada"
                      value={newStaffPassword}
                      onChange={e => setNewStaffPassword(e.target.value)}
                    />
                  </div>
                  <div className="admin-cms-row-2">
                    <div className="admin-cms-field">
                      <label>Nama Lengkap</label>
                      <input
                        type="text"
                        placeholder="Budi Santoso"
                        value={newStaffName}
                        onChange={e => setNewStaffName(e.target.value)}
                      />
                    </div>
                    <div className="admin-cms-field">
                      <label>Divisi / Jabatan</label>
                      <input
                        type="text"
                        placeholder="Staff Produksi & Cetak"
                        value={newStaffRoleTitle}
                        onChange={e => setNewStaffRoleTitle(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="admin-cms-field">
                    <label>Izin Akses Staff</label>
                    <div className="admin-perm-compact-grid">
                      {PERMISSION_DEFINITIONS.map(perm => {
                        const checked = Boolean(newStaffPerms[perm.key])
                        return (
                          <label key={perm.key} className={`admin-perm-compact-card ${checked ? 'checked' : ''}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => setNewStaffPerms(p => ({ ...p, [perm.key]: !p[perm.key] }))}
                            />
                            <div>
                              <strong>{perm.label}</strong>
                              <span>{perm.desc}</span>
                            </div>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={creatingStaff} style={{ width: '100%', marginTop: 4 }}>
                    <Icon name="check" size="sm" /> {creatingStaff ? 'Mendaftarkan Akun...' : '+ Tambahkan Akun Staff'}
                  </button>
                </form>
              </div>

              <div className="admin-cms-card">
                <div className="admin-cms-card-head">
                  <div>
                    <h3><Icon name="shieldCheck" size="sm" /> Direktori Staff &amp; Kontrol Hak Akses</h3>
                    <p>Klik chip izin untuk mengubah hak akses staff secara instan.</p>
                  </div>
                  <span className="admin-subtle-pill">{staffAccounts.length} Akun</span>
                </div>

                {staffAccounts.length === 0 ? (
                  <div className="admin-cms-empty">Belum ada akun staff yang ditambahkan.</div>
                ) : (
                  <div className="admin-staff-list">
                    {staffAccounts.map(staff => {
                      const initial = (staff.name || staff.email || 'S').charAt(0).toUpperCase()
                      return (
                        <div key={staff.id} className={`admin-staff-item ${staff.active === false ? 'suspended' : ''}`}>
                          <div className="admin-staff-top">
                            <div className="admin-staff-identity">
                              <div className="admin-staff-avatar">{initial}</div>
                              <div>
                                <div className="admin-staff-name">
                                  <strong>{staff.name}</strong>
                                  <span className="admin-staff-role-badge">{staff.roleTitle || staff.roleLabel || 'Staff'}</span>
                                  <span className={`admin-staff-status ${staff.active === false ? 'off' : 'on'}`}>
                                    {staff.active === false ? 'Nonaktif' : 'Aktif'}
                                  </span>
                                </div>
                                <div className="admin-staff-email">{staff.email}</div>
                              </div>
                            </div>
                            <div className="admin-staff-actions">
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleToggleStaffActive(staff.id)}>
                                {staff.active === false ? 'Aktifkan' : 'Nonaktifkan'}
                              </button>
                              <button type="button" className="btn btn-secondary btn-sm danger-text" onClick={() => handleRemoveStaff(staff.id, staff.email)}>
                                Hapus
                              </button>
                            </div>
                          </div>

                          <div className="admin-staff-perms-row">
                            <span className="admin-perms-label">Izin:</span>
                            {PERMISSION_DEFINITIONS.map(perm => {
                              const enabled = Boolean(staff.permissions?.[perm.key])
                              return (
                                <button
                                  key={perm.key}
                                  type="button"
                                  className={`admin-perm-chip ${enabled ? 'enabled' : 'disabled'}`}
                                  onClick={() => handleToggleStaffPerm(staff.id, perm.key)}
                                  title={perm.desc}
                                >
                                  <Icon name={enabled ? 'check' : 'x'} size="xs" />
                                  <span>{perm.shortLabel}</span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* -----------------------------------------------------------
              VIEW 6: CUSTOM SIZE CHECK PRICE QUEUE & MEMORY DB
          ----------------------------------------------------------- */}
          {activeNav === 'custom_prices' && (
            <div className="admin-clean-split">
              <div className="admin-cms-card">
                <div className="admin-cms-card-head">
                  <div>
                    <h3><Icon name="zap" size="sm" /> Antrean &ldquo;Cek Harga&rdquo; Pelanggan</h3>
                    <p>Setelah Anda konfirmasi, harga otomatis dikirim ke pelanggan dan tersimpan permanen.</p>
                  </div>
                  <span className={`admin-subtle-pill ${pendingPriceRequests.length > 0 ? 'warn' : ''}`}>
                    {pendingPriceRequests.length} Menunggu
                  </span>
                </div>

                {pendingPriceRequests.length === 0 ? (
                  <div className="admin-cms-empty">Tidak ada permintaan cek harga yang menunggu saat ini.</div>
                ) : (
                  <div className="admin-staff-list">
                    {pendingPriceRequests.map(req => {
                      const key = req.sizeKey || `${req.w}x${req.h}`
                      return (
                        <div key={req.id} className="staff-custom-price-card pending">
                          <div className="staff-custom-price-top">
                            <span className="staff-custom-dim-badge">{req.w} × {req.h} cm</span>
                            <span className="staff-custom-status-pill pending">MENUNGGU HARGA</span>
                          </div>
                          <div className="staff-custom-meta">
                            <div><strong>Pelanggan:</strong> {req.userName || 'Pelanggan'} {req.userEmail ? `(${req.userEmail})` : ''}</div>
                            <div><strong>Luas Area:</strong> {((req.w * req.h) / 10000).toFixed(2)} m² • {formatDateTime(req.createdAt)}</div>
                          </div>
                          <div className="staff-custom-input-row">
                            <div className="staff-custom-rp-input">
                              <span>Rp</span>
                              <input
                                type="number"
                                min="1000"
                                step="1000"
                                placeholder="Contoh: 185000"
                                value={priceInputs[key] || ''}
                                onChange={e => setPriceInputs(prev => ({ ...prev, [key]: e.target.value }))}
                              />
                            </div>
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => handleConfirmPendingCustom(req)}>
                              <Icon name="check" size="sm" /> Konfirmasi
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="admin-cms-card">
                <div className="admin-cms-card-head">
                  <div>
                    <h3><Icon name="shieldCheck" size="sm" /> Database Harga Custom Permanen ({savedCustomPricesList.length})</h3>
                    <p>Ukuran custom yang sudah dikonfirmasi akan langsung memunculkan harganya secara otomatis.</p>
                  </div>
                </div>

                <form onSubmit={handleSaveManualCustomPrice} className="admin-custom-quick-bar">
                  <div className="admin-custom-dim-inputs">
                    <input
                      type="number"
                      min="20"
                      max="5000"
                      placeholder="L (cm)"
                      value={manualCustomW}
                      onChange={e => setManualCustomW(e.target.value)}
                      required
                    />
                    <span>×</span>
                    <input
                      type="number"
                      min="20"
                      max="5000"
                      placeholder="T (cm)"
                      value={manualCustomH}
                      onChange={e => setManualCustomH(e.target.value)}
                      required
                    />
                  </div>
                  <input
                    type="number"
                    min="1000"
                    step="1000"
                    placeholder="Harga Dasar (Rp)"
                    value={manualCustomPrice}
                    onChange={e => setManualCustomPrice(e.target.value)}
                    required
                  />
                  <button type="submit" className="btn btn-primary btn-sm">+ Simpan Harga</button>
                </form>

                {savedCustomPricesList.length === 0 ? (
                  <div className="admin-cms-empty">Belum ada ukuran custom tersimpan di memori harga.</div>
                ) : (
                  <div className="admin-staff-list">
                    {savedCustomPricesList.map(item => (
                      <div key={item.key} className="admin-staff-item">
                        <div className="admin-staff-top">
                          <div>
                            <div className="admin-staff-name">
                              <span className="admin-size-dimension-badge">{item.w} × {item.h} cm</span>
                              <strong style={{ color: '#c4b5fd', fontSize: '1rem' }}>{formatIDR(item.price)}</strong>
                            </div>
                            <div className="admin-staff-email">
                              Oleh {item.confirmedBy || 'Admin'} • {formatDateTime(item.confirmedAt)}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="admin-icon-del-btn"
                            onClick={() => {
                              removeCustomSizePrice(item.key)
                              showToast(`Harga custom ${item.w}×${item.h} cm dihapus.`)
                            }}
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* -----------------------------------------------------------
              VIEW 7: STOREWIDE PROMO SALE & NOTIFICATION BROADCASTER
          ----------------------------------------------------------- */}
          {activeNav === 'promos' && (
            <AdminPromoCenter showToast={showToast} />
          )}

          {/* -----------------------------------------------------------
              VIEW 8 & 9: GLOBAL / ITEM SALE & GENERATE COUPON STUDIO
          ----------------------------------------------------------- */}
          {activeNav === 'discounts' && (
            <DiscountCouponStudio mode="discounts" showToast={showToast} />
          )}
          {activeNav === 'coupons' && (
            <DiscountCouponStudio mode="coupons" showToast={showToast} />
          )}

          {/* -----------------------------------------------------------
              VIEW 10: MIDTRANS CORE API — SANDBOX / PRODUCTION SWITCHER
          ----------------------------------------------------------- */}
          {activeNav === 'midtrans' && (
            <AdminMidtransPanel
              orders={recentOrders}
              onRefreshOrders={refreshRecentOrders}
              showToast={showToast}
            />
          )}
        </main>
      </div>
    </div>
  )
}
