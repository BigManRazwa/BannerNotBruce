import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../components/Icons'
import { useAuth } from '../context/AuthContext'
import {
  useOrder,
  formatIDR,
  DEFAULT_SITE_TEXT,
} from '../context/OrderContext'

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
    key: 'delete_orders',
    label: 'Batalkan Pesanan',
    shortLabel: 'Batalkan Order',
    desc: 'Hapus atau batalkan pesanan yang bermasalah.',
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
  const { user, isAdmin, isStaff } = useAuth()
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
    updateCmsSection,
    resetCmsToDefault,
    confirmCustomSizePrice,
    removeCustomSizePrice,
    updateStaffAccounts,
  } = useOrder()

  const [activeTab, setActiveTab] = useState('staff')
  const [toastMsg, setToastMsg] = useState('')

  // Sub-sections to keep each tab clean and uncluttered
  const [showAddSizeForm, setShowAddSizeForm] = useState(false)
  const [showAddMaterialForm, setShowAddMaterialForm] = useState(false)
  const [matSubTab, setMatSubTab] = useState('materials') // 'materials' | 'grommets' | 'turnarounds'
  const [textSubTab, setTextSubTab] = useState('hero') // 'hero' | 'steps' | 'sections' | 'cta'

  const showToast = (msg) => {
    setToastMsg(msg)
    setTimeout(() => setToastMsg(''), 3500)
  }

  // ── Tab 1: Staff Management state ──
  const [newStaffEmail, setNewStaffEmail] = useState('')
  const [newStaffName, setNewStaffName] = useState('')
  const [newStaffRoleTitle, setNewStaffRoleTitle] = useState('Staff Produksi & Cetak')
  const [newStaffPerms, setNewStaffPerms] = useState({
    manage_orders: true,
    confirm_custom_price: true,
    download_files: true,
    manage_catalog: false,
    delete_orders: false,
  })

  // ── Tab 2: Sizes & Filter Tags state ──
  const [newTagLabel, setNewTagLabel] = useState('')
  const [newSize, setNewSize] = useState({
    w: 100,
    h: 200,
    name: '',
    desc: '',
    price: 175000,
    tag: 'Outdoor',
    categories: ['Semua Populer', 'Outdoor Besar'],
  })

  // ── Tab 3: Materials & Grommets state ──
  const [newMat, setNewMat] = useState({
    name: '',
    subtitle: 'Outdoor / Kualitas Tinggi',
    desc: '',
    extra: 20000,
    badge: 'Baru',
    variant: 'vinyl',
    specsText: 'Ketahanan 3-5 tahun outdoor, Anti-pudar & tahan UV, Resolusi cetak 1440 DPI',
  })
  const [newGrommet, setNewGrommet] = useState({
    name: '',
    desc: '',
    extra: 0,
  })

  // ── Tab 4: Website Text Draft state ──
  const [textDraft, setTextDraft] = useState(() => ({ ...DEFAULT_SITE_TEXT, ...siteText }))

  // ── Tab 5: Custom Price Database state ──
  const [manualCustomW, setManualCustomW] = useState(100)
  const [manualCustomH, setManualCustomH] = useState(200)
  const [manualCustomPrice, setManualCustomPrice] = useState('')
  const [priceInputs, setPriceInputs] = useState({})

  // Strict Admin Guard
  if (!isAdmin) {
    return (
      <div className="page active">
        <div className="container">
          <div className="empty-state" style={{ maxWidth: 540, margin: '64px auto' }}>
            <Icon name="lock" size="xl" />
            <h3>Khusus Administrator Utama</h3>
            <p>
              Dashboard Admin ini hanya dapat diakses oleh akun <strong>Admin Utama</strong> untuk mengatur akun staff, izin akses, teks website, katalog ukuran/tag, dan harga material.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 12, flexWrap: 'wrap' }}>
              {isStaff && (
                <button type="button" className="btn btn-primary" onClick={() => navigate('/staff')}>
                  <Icon name="shieldCheck" size="sm" /> Buka Panel Staff Produksi
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={() => navigate('/')}>
                <Icon name="arrowLeft" size="sm" /> Kembali ke Beranda
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const pendingPriceRequests = (priceRequests || []).filter(r => r.status === 'pending')
  const savedCustomPricesList = Object.entries(customPrices || {}).map(([key, val]) => ({
    key,
    ...val,
  }))
  const standardSizesCount = sizes.filter(s => !s.isCustom).length

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS — TAB 1: STAFF & PERMISSIONS
  // ══════════════════════════════════════════════════════════════════
  const handleAddStaff = (e) => {
    e.preventDefault()
    const cleanEmail = newStaffEmail.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@')) {
      showToast('Masukkan alamat email staff yang valid.')
      return
    }
    if (staffAccounts.some(s => s.email.toLowerCase() === cleanEmail)) {
      showToast('Email staff tersebut sudah terdaftar.')
      return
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
    updateStaffAccounts(nextList)
    setNewStaffEmail('')
    setNewStaffName('')
    showToast(`Akun staff ${cleanEmail} berhasil ditambahkan!`)
  }

  const handleToggleStaffPerm = (staffId, permKey) => {
    const nextList = staffAccounts.map(s => {
      if (s.id !== staffId) return s
      return {
        ...s,
        permissions: {
          ...(s.permissions || {}),
          [permKey]: !s.permissions?.[permKey],
        },
      }
    })
    updateStaffAccounts(nextList)
    showToast('Izin akses staff diperbarui.')
  }

  const handleToggleStaffActive = (staffId) => {
    const nextList = staffAccounts.map(s => (s.id === staffId ? { ...s, active: s.active === false ? true : false } : s))
    updateStaffAccounts(nextList)
    showToast('Status akun staff diperbarui.')
  }

  const handleRemoveStaff = (staffId, email) => {
    const nextList = staffAccounts.filter(s => s.id !== staffId)
    updateStaffAccounts(nextList)
    showToast(`Staff ${email} dihapus dari daftar akses.`)
  }

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS — TAB 2: SIZES & FILTER TAGS
  // ══════════════════════════════════════════════════════════════════
  const handleAddCategoryTag = (e) => {
    e.preventDefault()
    const label = newTagLabel.trim()
    if (!label) return
    if (sizeCategories.some(c => String(c).toLowerCase() === label.toLowerCase())) {
      showToast('Tag kategori tersebut sudah ada.')
      return
    }
    const nextCats = [...sizeCategories, label]
    updateCmsSection('sizeCategories', nextCats)
    setNewTagLabel('')
    showToast(`Tag filter "${label}" berhasil ditambahkan!`)
  }

  const handleDeleteCategoryTag = (catLabel) => {
    if (catLabel === 'Semua Populer' || catLabel === 'Ukuran Custom') return
    const nextCats = sizeCategories.filter(c => c !== catLabel)
    updateCmsSection('sizeCategories', nextCats)
    showToast(`Tag filter "${catLabel}" dihapus.`)
  }

  const handleUpdateSizeField = (index, field, value) => {
    const nextSizes = sizes.map((s, i) => {
      if (i !== index) return s
      const updated = { ...s, [field]: value }
      if (!updated.isCustom && (field === 'w' || field === 'h')) {
        const wNum = Math.max(10, Number(updated.w) || 60)
        const hNum = Math.max(10, Number(updated.h) || 120)
        updated.w = wNum
        updated.h = hNum
      }
      return updated
    })
    updateCmsSection('sizes', nextSizes)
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
      categories: newSize.categories.length > 0 ? newSize.categories : ['Semua Populer'],
    }
    const customIdx = sizes.findIndex(s => s.isCustom)
    const nextSizes = [...sizes]
    if (customIdx >= 0) {
      nextSizes.splice(customIdx, 0, item)
    } else {
      nextSizes.push(item)
    }
    updateCmsSection('sizes', nextSizes)
    setNewSize({
      w: 100,
      h: 200,
      name: '',
      desc: '',
      price: 175000,
      tag: 'Outdoor',
      categories: ['Semua Populer', 'Outdoor Besar'],
    })
    setShowAddSizeForm(false)
    showToast(`Ukuran ${item.name} (${formatIDR(item.price)}) berhasil ditambahkan ke katalog!`)
  }

  const handleDeleteSize = (index) => {
    if (sizes[index]?.isCustom) return
    const removed = sizes[index]
    const nextSizes = sizes.filter((_, i) => i !== index)
    updateCmsSection('sizes', nextSizes)
    showToast(`Ukuran ${removed?.name} dihapus.`)
  }

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS — TAB 3: MATERIALS, GROMMETS & TURNAROUNDS
  // ══════════════════════════════════════════════════════════════════
  const handleUpdateMaterial = (index, field, value) => {
    const nextMats = materials.map((m, i) => {
      if (i !== index) return m
      if (field === 'specsText') {
        return {
          ...m,
          specs: value.split(',').map(s => s.trim()).filter(Boolean),
        }
      }
      return { ...m, [field]: value }
    })
    updateCmsSection('materials', nextMats)
  }

  const handleAddMaterial = (e) => {
    e.preventDefault()
    if (!newMat.name.trim()) {
      showToast('Masukkan nama material baru.')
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
    showToast(`Material "${created.name}" berhasil ditambahkan!`)
  }

  const handleDeleteMaterial = (index) => {
    if (materials.length <= 1) {
      showToast('Minimal harus ada 1 material di katalog.')
      return
    }
    const removed = materials[index]
    updateCmsSection('materials', materials.filter((_, i) => i !== index))
    showToast(`Material "${removed?.name}" dihapus.`)
  }

  const handleUpdateGrommet = (index, field, value) => {
    const next = grommets.map((g, i) => (i === index ? { ...g, [field]: value } : g))
    updateCmsSection('grommets', next)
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
    const next = turnarounds.map((t, i) => (i === index ? { ...t, [field]: value } : t))
    updateCmsSection('turnarounds', next)
  }

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS — TAB 4: WEBSITE TEXT CMS
  // ══════════════════════════════════════════════════════════════════
  const handleSaveSiteText = (e) => {
    e.preventDefault()
    updateCmsSection('siteText', textDraft)
    showToast('Seluruh teks website berhasil disimpan & langsung tampil di halaman utama!')
  }

  const handleUpdateStat = (idx, field, val) => {
    const currentStats = Array.isArray(textDraft.stats) ? [...textDraft.stats] : [...DEFAULT_SITE_TEXT.stats]
    currentStats[idx] = { ...currentStats[idx], [field]: val }
    setTextDraft(d => ({ ...d, stats: currentStats }))
  }

  const handleUpdateStep = (idx, field, val) => {
    const currentSteps = Array.isArray(textDraft.steps) ? [...textDraft.steps] : [...DEFAULT_SITE_TEXT.steps]
    currentSteps[idx] = { ...currentSteps[idx], [field]: val }
    setTextDraft(d => ({ ...d, steps: currentSteps }))
  }

  const handleUpdateTrustItem = (idx, field, val) => {
    const currentTrust = Array.isArray(textDraft.trustItems) ? [...textDraft.trustItems] : [...DEFAULT_SITE_TEXT.trustItems]
    currentTrust[idx] = { ...currentTrust[idx], [field]: val }
    setTextDraft(d => ({ ...d, trustItems: currentTrust }))
  }

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS — TAB 5: CUSTOM PRICE DATABASE
  // ══════════════════════════════════════════════════════════════════
  const handleConfirmPendingCustom = (req) => {
    const key = req.sizeKey || `${req.w}x${req.h}`
    const raw = priceInputs[key]
    const numPrice = Number(String(raw || '').replace(/[^0-9]/g, ''))
    if (!numPrice || numPrice < 1000) {
      showToast('Masukkan harga valid (minimal Rp 1.000).')
      return
    }
    confirmCustomSizePrice({
      w: req.w,
      h: req.h,
      price: numPrice,
      confirmedBy: user?.email || 'Admin',
    })
    setPriceInputs(prev => ({ ...prev, [key]: '' }))
    showToast(`Harga ukuran custom ${req.w}×${req.h} cm (${formatIDR(numPrice)}) dikonfirmasi & disimpan permanen!`)
  }

  const handleSaveManualCustomPrice = (e) => {
    e.preventDefault()
    const wNum = Math.max(20, Number(manualCustomW) || 100)
    const hNum = Math.max(20, Number(manualCustomH) || 200)
    const numPrice = Number(String(manualCustomPrice || '').replace(/[^0-9]/g, ''))
    if (!numPrice || numPrice < 1000) {
      showToast('Masukkan harga valid (minimal Rp 1.000).')
      return
    }
    confirmCustomSizePrice({
      w: wNum,
      h: hNum,
      price: numPrice,
      confirmedBy: user?.email || 'Admin',
    })
    setManualCustomPrice('')
    showToast(`Harga ukuran custom ${wNum}×${hNum} cm (${formatIDR(numPrice)}) disimpan ke database!`)
  }

  return (
    <div className="page active">
      <div className="container admin-clean-shell">
        {/* TOP HERO / HEADER BAR */}
        <div className="admin-clean-header">
          <div className="admin-clean-header-left">
            <div className="preflight-badge">
              <Icon name="shield" size="sm" /> ADMINISTRATOR &amp; WEBSITE CMS
            </div>
            <h1>Pusat Kontrol Admin</h1>
            <p>
              Atur akun staff &amp; izin kerja, kelola ukuran &amp; tag filter, ubah harga material, dan edit seluruh konten teks website secara real-time.
            </p>
          </div>
          <div className="admin-clean-header-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/staff')}>
              <Icon name="folder" size="sm" /> Panel Staff
              {pendingPriceRequests.length > 0 && (
                <span className="admin-notif-pill">{pendingPriceRequests.length}</span>
              )}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/')}>
              <Icon name="eye" size="sm" /> Lihat Website
            </button>
          </div>
        </div>

        {/* COMPACT KPI SUMMARY BAR */}
        <div className="admin-kpi-strip">
          <div className="admin-kpi-card" onClick={() => setActiveTab('staff')}>
            <div className="admin-kpi-icon purple"><Icon name="user" size="md" /></div>
            <div>
              <div className="admin-kpi-val">{staffAccounts.length} Akun</div>
              <div className="admin-kpi-lbl">Staff &amp; Operator</div>
            </div>
          </div>
          <div className="admin-kpi-card" onClick={() => setActiveTab('sizes')}>
            <div className="admin-kpi-icon blue"><Icon name="ruler" size="md" /></div>
            <div>
              <div className="admin-kpi-val">{standardSizesCount} Ukuran</div>
              <div className="admin-kpi-lbl">{sizeCategories.length} Tag Kategori Filter</div>
            </div>
          </div>
          <div className="admin-kpi-card" onClick={() => setActiveTab('materials')}>
            <div className="admin-kpi-icon green"><Icon name="layers" size="md" /></div>
            <div>
              <div className="admin-kpi-val">{materials.length} Material</div>
              <div className="admin-kpi-lbl">{grommets.length} Finishing • {turnarounds.length} Durasi</div>
            </div>
          </div>
          <div className="admin-kpi-card" onClick={() => setActiveTab('custom_prices')}>
            <div className={`admin-kpi-icon ${pendingPriceRequests.length > 0 ? 'amber' : 'purple'}`}>
              <Icon name="sparkle" size="md" />
            </div>
            <div>
              <div className="admin-kpi-val">
                {pendingPriceRequests.length > 0
                  ? `${pendingPriceRequests.length} Menunggu`
                  : `${savedCustomPricesList.length} Tersimpan`}
              </div>
              <div className="admin-kpi-lbl">Database Harga Custom</div>
            </div>
          </div>
        </div>

        {/* TOAST NOTIFICATION */}
        {toastMsg && (
          <div className="admin-cms-toast">
            <Icon name="check" size="sm" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* CLEAN SEGMENTED NAVIGATION TABS */}
        <div className="admin-cms-tabs">
          <button
            type="button"
            className={`admin-cms-tab ${activeTab === 'staff' ? 'active' : ''}`}
            onClick={() => setActiveTab('staff')}
          >
            <Icon name="user" size="sm" />
            <span>Staff &amp; Izin</span>
            <span className="admin-tab-count">{staffAccounts.length}</span>
          </button>
          <button
            type="button"
            className={`admin-cms-tab ${activeTab === 'sizes' ? 'active' : ''}`}
            onClick={() => setActiveTab('sizes')}
          >
            <Icon name="ruler" size="sm" />
            <span>Ukuran &amp; Tag Filter</span>
            <span className="admin-tab-count">{standardSizesCount}</span>
          </button>
          <button
            type="button"
            className={`admin-cms-tab ${activeTab === 'materials' ? 'active' : ''}`}
            onClick={() => setActiveTab('materials')}
          >
            <Icon name="layers" size="sm" />
            <span>Material &amp; Harga</span>
            <span className="admin-tab-count">{materials.length}</span>
          </button>
          <button
            type="button"
            className={`admin-cms-tab ${activeTab === 'text' ? 'active' : ''}`}
            onClick={() => {
              setTextDraft({ ...DEFAULT_SITE_TEXT, ...siteText })
              setActiveTab('text')
            }}
          >
            <Icon name="edit" size="sm" />
            <span>Teks Website (CMS)</span>
          </button>
          <button
            type="button"
            className={`admin-cms-tab ${activeTab === 'custom_prices' ? 'active' : ''}`}
            onClick={() => setActiveTab('custom_prices')}
          >
            <Icon name="sparkle" size="sm" />
            <span>Harga Custom</span>
            {pendingPriceRequests.length > 0 ? (
              <span className="admin-notif-pill">{pendingPriceRequests.length}</span>
            ) : (
              <span className="admin-tab-count">{savedCustomPricesList.length}</span>
            )}
          </button>
        </div>

        {/* ═══════════════════════════════════════════════════════════════
            TAB 1: STAFF ACCOUNTS & PERMISSIONS
        ═══════════════════════════════════════════════════════════════ */}
        {activeTab === 'staff' && (
          <div className="admin-clean-split">
            {/* Left Column: Compact Add Staff Card */}
            <div className="admin-cms-card">
              <div className="admin-cms-card-head">
                <div>
                  <h3><Icon name="user" size="sm" /> Tambah Staff Baru</h3>
                  <p>Daftarkan email staff dan tentukan izin kerjanya di Panel Staff.</p>
                </div>
              </div>
              <form onSubmit={handleAddStaff} className="admin-cms-form">
                <div className="admin-cms-field">
                  <label>Email Login Staff</label>
                  <input
                    type="email"
                    placeholder="operator.cetak@gmail.com"
                    value={newStaffEmail}
                    onChange={e => setNewStaffEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="admin-cms-row-2">
                  <div className="admin-cms-field">
                    <label>Nama Staff</label>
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
                  <label>Izin Akses yang Diberikan</label>
                  <div className="admin-perm-compact-grid">
                    {PERMISSION_DEFINITIONS.map(perm => {
                      const checked = Boolean(newStaffPerms[perm.key])
                      return (
                        <label
                          key={perm.key}
                          className={`admin-perm-compact-card ${checked ? 'checked' : ''}`}
                        >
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

                <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: 4 }}>
                  <Icon name="check" size="sm" /> + Tambahkan Akun Staff
                </button>
              </form>
            </div>

            {/* Right Column: Clean Staff Directory */}
            <div className="admin-cms-card">
              <div className="admin-cms-card-head">
                <div>
                  <h3><Icon name="shieldCheck" size="sm" /> Daftar Staff &amp; Kontrol Hak Akses</h3>
                  <p>Klik chip izin di bawah nama staff untuk mengaktifkan/mencabut akses secara instan.</p>
                </div>
                <span className="admin-subtle-pill">{staffAccounts.length} Terdaftar</span>
              </div>

              {staffAccounts.length === 0 ? (
                <div className="admin-cms-empty">
                  Belum ada akun staff yang ditambahkan.
                </div>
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
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleToggleStaffActive(staff.id)}
                            >
                              {staff.active === false ? 'Aktifkan' : 'Nonaktifkan'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm danger-text"
                              onClick={() => handleRemoveStaff(staff.id, staff.email)}
                            >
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

        {/* ═══════════════════════════════════════════════════════════════
            TAB 2: PREDETERMINED SIZES & FILTER TAGS
        ═══════════════════════════════════════════════════════════════ */}
        {activeTab === 'sizes' && (
          <div className="admin-clean-stack">
            {/* Compact Filter Tags Bar */}
            <div className="admin-cms-card">
              <div className="admin-cms-card-head">
                <div>
                  <h3><Icon name="award" size="sm" /> Tag Kategori Filter di Halaman Utama</h3>
                  <p>Tombol filter yang tampil di atas katalog ukuran beranda (misal: Outdoor, Indoor, Spanduk).</p>
                </div>
                <form onSubmit={handleAddCategoryTag} className="admin-tag-quick-form">
                  <input
                    type="text"
                    placeholder="Tambah tag baru (misal: Indoor)..."
                    value={newTagLabel}
                    onChange={e => setNewTagLabel(e.target.value)}
                    required
                  />
                  <button type="submit" className="btn btn-primary btn-sm">
                    + Tambah Tag
                  </button>
                </form>
              </div>

              <div className="admin-tags-bar" style={{ marginBottom: 0 }}>
                {sizeCategories.map(catLabel => (
                  <div key={catLabel} className="admin-tag-pill">
                    <Icon name="sparkle" size="xs" />
                    <strong>{catLabel}</strong>
                    {catLabel !== 'Semua Populer' && catLabel !== 'Ukuran Custom' && (
                      <button
                        type="button"
                        className="admin-tag-del"
                        onClick={() => handleDeleteCategoryTag(catLabel)}
                        title="Hapus tag ini"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Catalog Sizes Header + Collapsible New Size Drawer */}
            <div className="admin-cms-card">
              <div className="admin-cms-card-head">
                <div>
                  <h3><Icon name="grid" size="sm" /> Katalog Ukuran Banner Standar ({standardSizesCount})</h3>
                  <p>Ubah dimensi, harga dasar, badge label, atau tag filter. Semua perubahan langsung tersimpan otomatis.</p>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${showAddSizeForm ? 'btn-secondary' : 'btn-primary'}`}
                  onClick={() => setShowAddSizeForm(v => !v)}
                >
                  <Icon name={showAddSizeForm ? 'x' : 'plus'} size="sm" />
                  {showAddSizeForm ? 'Tutup Form' : 'Tambah Ukuran Baru'}
                </button>
              </div>

              {showAddSizeForm && (
                <form onSubmit={handleAddPredeterminedSize} className="admin-drawer-form">
                  <div className="admin-drawer-title">Tambah Kartu Ukuran Standar Baru</div>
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
                      <label>Badge Kartu</label>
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
                      <label>Judul Kartu (Kosongkan = otomatis &ldquo;L × T cm&rdquo;)</label>
                      <input
                        type="text"
                        placeholder={`${newSize.w} × ${newSize.h} cm`}
                        value={newSize.name}
                        onChange={e => setNewSize(s => ({ ...s, name: e.target.value }))}
                      />
                    </div>
                    <div className="admin-cms-field">
                      <label>Deskripsi Kegunaan</label>
                      <input
                        type="text"
                        placeholder="Contoh: Outdoor / Promosi Toko & Event"
                        value={newSize.desc}
                        onChange={e => setNewSize(s => ({ ...s, desc: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="admin-cms-field">
                    <label>Tag Kategori Filter:</label>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {sizeCategories.filter(c => c !== 'Ukuran Custom').map(catLabel => {
                        const active = newSize.categories.includes(catLabel)
                        return (
                          <button
                            key={catLabel}
                            type="button"
                            className={`admin-perm-chip ${active ? 'enabled' : 'disabled'}`}
                            onClick={() => {
                              setNewSize(s => ({
                                ...s,
                                categories: active
                                  ? s.categories.filter(k => k !== catLabel)
                                  : [...s.categories, catLabel],
                              }))
                            }}
                          >
                            <Icon name={active ? 'check' : 'grid'} size="xs" />
                            <span>{catLabel}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAddSizeForm(false)}>
                      Batal
                    </button>
                    <button type="submit" className="btn btn-primary btn-sm">
                      <Icon name="check" size="sm" /> Simpan Ukuran Baru
                    </button>
                  </div>
                </form>
              )}

              {/* 2-Column Clean Grid of Size Cards */}
              <div className="admin-sizes-clean-grid">
                {sizes.map((size, idx) => {
                  if (size.isCustom) return null
                  return (
                    <div key={size.id || idx} className="admin-size-clean-card">
                      <div className="admin-size-clean-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="admin-size-dimension-badge">{size.w} × {size.h} cm</span>
                          <span className="admin-size-price-preview">{formatIDR(size.price)}</span>
                        </div>
                        <button
                          type="button"
                          className="admin-icon-del-btn"
                          onClick={() => handleDeleteSize(idx)}
                          title="Hapus ukuran ini"
                        >
                          Hapus
                        </button>
                      </div>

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
                          <label>Badge</label>
                          <input
                            type="text"
                            placeholder="Opsional"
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
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════
            TAB 3: MATERIALS, GROMMETS & TURNAROUND PRICES
        ═══════════════════════════════════════════════════════════════ */}
        {activeTab === 'materials' && (
          <div className="admin-cms-card">
            <div className="admin-cms-card-head">
              <div className="admin-subtab-group">
                <button
                  type="button"
                  className={`admin-subtab-btn ${matSubTab === 'materials' ? 'active' : ''}`}
                  onClick={() => setMatSubTab('materials')}
                >
                  <Icon name="layers" size="sm" /> Material Cetak ({materials.length})
                </button>
                <button
                  type="button"
                  className={`admin-subtab-btn ${matSubTab === 'grommets' ? 'active' : ''}`}
                  onClick={() => setMatSubTab('grommets')}
                >
                  <Icon name="target" size="sm" /> Finishing &amp; Grommet ({grommets.length})
                </button>
                <button
                  type="button"
                  className={`admin-subtab-btn ${matSubTab === 'turnarounds' ? 'active' : ''}`}
                  onClick={() => setMatSubTab('turnarounds')}
                >
                  <Icon name="clock" size="sm" /> Kecepatan Produksi ({turnarounds.length})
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

            {/* SUB-TAB A: MATERIALS */}
            {matSubTab === 'materials' && (
              <>
                {showAddMaterialForm && (
                  <form onSubmit={handleAddMaterial} className="admin-drawer-form">
                    <div className="admin-drawer-title">Tambah Material Cetak Baru</div>
                    <div className="admin-cms-row-4">
                      <div className="admin-cms-field">
                        <label>Nama Material</label>
                        <input
                          type="text"
                          placeholder="Contoh: Flexi Korea 440gsm"
                          value={newMat.name}
                          onChange={e => setNewMat(m => ({ ...m, name: e.target.value }))}
                          required
                        />
                      </div>
                      <div className="admin-cms-field">
                        <label>Subjudul</label>
                        <input
                          type="text"
                          placeholder="Outdoor / Kualitas Premium"
                          value={newMat.subtitle}
                          onChange={e => setNewMat(m => ({ ...m, subtitle: e.target.value }))}
                        />
                      </div>
                      <div className="admin-cms-field">
                        <label>Tambahan Harga (Rp)</label>
                        <input
                          type="number"
                          step="1000"
                          min="0"
                          value={newMat.extra}
                          onChange={e => setNewMat(m => ({ ...m, extra: e.target.value }))}
                        />
                      </div>
                      <div className="admin-cms-field">
                        <label>Badge</label>
                        <input
                          type="text"
                          placeholder="Premium / Outdoor"
                          value={newMat.badge}
                          onChange={e => setNewMat(m => ({ ...m, badge: e.target.value }))}
                        />
                      </div>
                    </div>
                    <div className="admin-cms-row-2">
                      <div className="admin-cms-field">
                        <label>Deskripsi</label>
                        <input
                          type="text"
                          placeholder="Penjelasan keunggulan bahan..."
                          value={newMat.desc}
                          onChange={e => setNewMat(m => ({ ...m, desc: e.target.value }))}
                        />
                      </div>
                      <div className="admin-cms-field">
                        <label>Spesifikasi (pisahkan koma)</label>
                        <input
                          type="text"
                          placeholder="Tahan Cuaca, Serat Tebal, Anti Sobek"
                          value={newMat.specsText}
                          onChange={e => setNewMat(m => ({ ...m, specsText: e.target.value }))}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAddMaterialForm(false)}>
                        Batal
                      </button>
                      <button type="submit" className="btn btn-primary btn-sm">
                        <Icon name="check" size="sm" /> Simpan Material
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
                            {Number(mat.extra) > 0 ? `+${formatIDR(mat.extra)}` : 'Termasuk (Rp 0)'}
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
                          <label>Subjudul</label>
                          <input
                            type="text"
                            value={mat.subtitle || ''}
                            onChange={e => handleUpdateMaterial(idx, 'subtitle', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Tambahan Harga (Rp)</label>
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
                          <label>Deskripsi</label>
                          <input
                            type="text"
                            value={mat.desc}
                            onChange={e => handleUpdateMaterial(idx, 'desc', e.target.value)}
                          />
                        </div>
                        <div className="admin-cms-field">
                          <label>Spesifikasi (pisahkan koma)</label>
                          <input
                            type="text"
                            value={(mat.specs || []).join(', ')}
                            onChange={e => handleUpdateMaterial(idx, 'specsText', e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* SUB-TAB B: GROMMETS */}
            {matSubTab === 'grommets' && (
              <>
                <form onSubmit={handleAddGrommet} className="admin-cms-inline-form" style={{ marginBottom: 16 }}>
                  <input
                    type="text"
                    placeholder="Nama Opsi Finishing Baru (contoh: Selongsong Bambu Kiri-Kanan)"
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
                    placeholder="Biaya Tambahan (Rp)"
                    style={{ maxWidth: 180 }}
                    value={newGrommet.extra}
                    onChange={e => setNewGrommet(g => ({ ...g, extra: e.target.value }))}
                  />
                  <button type="submit" className="btn btn-primary btn-sm">+ Tambah Finishing</button>
                </form>

                <div className="admin-sizes-clean-grid">
                  {grommets.map((g, idx) => (
                    <div key={g.id || idx} className="admin-size-clean-card">
                      <div className="admin-size-clean-top">
                        <span className="admin-size-dimension-badge">{g.name}</span>
                        {grommets.length > 1 && (
                          <button
                            type="button"
                            className="admin-icon-del-btn"
                            onClick={() => handleDeleteGrommet(idx)}
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                      <div className="admin-cms-row-2 compact">
                        <div className="admin-cms-field">
                          <label>Nama Finishing</label>
                          <input
                            type="text"
                            value={g.name}
                            onChange={e => handleUpdateGrommet(idx, 'name', e.target.value)}
                          />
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
                        <input
                          type="text"
                          value={g.desc}
                          onChange={e => handleUpdateGrommet(idx, 'desc', e.target.value)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* SUB-TAB C: TURNAROUNDS */}
            {matSubTab === 'turnarounds' && (
              <div className="admin-sizes-clean-grid">
                {turnarounds.map((t, idx) => (
                  <div key={t.key || idx} className="admin-size-clean-card">
                    <div className="admin-size-clean-top">
                      <span className="admin-size-dimension-badge">{t.name}</span>
                      <span className="admin-size-price-preview">
                        {Number(t.fee) > 0 ? `+${formatIDR(t.fee)}` : 'Gratis (Rp 0)'}
                      </span>
                    </div>
                    <div className="admin-cms-row-2 compact">
                      <div className="admin-cms-field">
                        <label>Nama Layanan Kecepatan</label>
                        <input
                          type="text"
                          value={t.name}
                          onChange={e => handleUpdateTurnaround(idx, 'name', e.target.value)}
                        />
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
                      <input
                        type="text"
                        value={t.detail || ''}
                        onChange={e => handleUpdateTurnaround(idx, 'detail', e.target.value)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════
            TAB 4: WEBSITE TEXT CMS EDITOR (ORGANIZED BY SECTION)
        ═══════════════════════════════════════════════════════════════ */}
        {activeTab === 'text' && (
          <form onSubmit={handleSaveSiteText} className="admin-cms-card">
            <div className="admin-cms-card-head">
              <div className="admin-subtab-group">
                <button
                  type="button"
                  className={`admin-subtab-btn ${textSubTab === 'hero' ? 'active' : ''}`}
                  onClick={() => setTextSubTab('hero')}
                >
                  Brand &amp; Hero Utama
                </button>
                <button
                  type="button"
                  className={`admin-subtab-btn ${textSubTab === 'steps' ? 'active' : ''}`}
                  onClick={() => setTextSubTab('steps')}
                >
                  Statistik &amp; 4 Langkah
                </button>
                <button
                  type="button"
                  className={`admin-subtab-btn ${textSubTab === 'sections' ? 'active' : ''}`}
                  onClick={() => setTextSubTab('sections')}
                >
                  Judul Katalog &amp; Material
                </button>
                <button
                  type="button"
                  className={`admin-subtab-btn ${textSubTab === 'cta' ? 'active' : ''}`}
                  onClick={() => setTextSubTab('cta')}
                >
                  Banner CTA &amp; Garansi
                </button>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    resetCmsToDefault()
                    setTextDraft({ ...DEFAULT_SITE_TEXT })
                    showToast('Seluruh pengaturan dikembalikan ke default.')
                  }}
                >
                  Reset Default
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Icon name="check" size="sm" /> Simpan Teks
                </button>
              </div>
            </div>

            {textSubTab === 'hero' && (
              <div className="admin-cms-form">
                <div className="admin-cms-row-2">
                  <div className="admin-cms-field">
                    <label>Nama Brand di Navbar</label>
                    <input
                      type="text"
                      value={textDraft.brandName || ''}
                      onChange={e => setTextDraft(d => ({ ...d, brandName: e.target.value }))}
                    />
                  </div>
                  <div className="admin-cms-field">
                    <label>Nomor Kontak di Navbar</label>
                    <input
                      type="text"
                      value={textDraft.phone || ''}
                      onChange={e => setTextDraft(d => ({ ...d, phone: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="admin-cms-row-2">
                  <div className="admin-cms-field">
                    <label>Tag Pill Hero</label>
                    <input
                      type="text"
                      value={textDraft.heroPillTag || ''}
                      onChange={e => setTextDraft(d => ({ ...d, heroPillTag: e.target.value }))}
                    />
                  </div>
                  <div className="admin-cms-field">
                    <label>Teks Pill Hero</label>
                    <input
                      type="text"
                      value={textDraft.heroPillText || ''}
                      onChange={e => setTextDraft(d => ({ ...d, heroPillText: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="admin-cms-row-2">
                  <div className="admin-cms-field">
                    <label>Judul Utama Hero</label>
                    <input
                      type="text"
                      value={textDraft.heroTitleMain || ''}
                      onChange={e => setTextDraft(d => ({ ...d, heroTitleMain: e.target.value }))}
                    />
                  </div>
                  <div className="admin-cms-field">
                    <label>Judul Highlight (Ungu)</label>
                    <input
                      type="text"
                      value={textDraft.heroTitleHighlight || ''}
                      onChange={e => setTextDraft(d => ({ ...d, heroTitleHighlight: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="admin-cms-field">
                  <label>Deskripsi Subjudul Hero</label>
                  <textarea
                    rows={2}
                    value={textDraft.heroSubtitle || ''}
                    onChange={e => setTextDraft(d => ({ ...d, heroSubtitle: e.target.value }))}
                  />
                </div>

                <div className="admin-cms-row-2">
                  <div className="admin-cms-field">
                    <label>Teks Tombol Utama Hero</label>
                    <input
                      type="text"
                      value={textDraft.heroBtnPrimary || ''}
                      onChange={e => setTextDraft(d => ({ ...d, heroBtnPrimary: e.target.value }))}
                    />
                  </div>
                  <div className="admin-cms-field">
                    <label>Teks Tombol Kedua Hero</label>
                    <input
                      type="text"
                      value={textDraft.heroBtnSecondary || ''}
                      onChange={e => setTextDraft(d => ({ ...d, heroBtnSecondary: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
            )}

            {textSubTab === 'steps' && (
              <div className="admin-cms-form">
                <div className="admin-cms-row-4">
                  {(textDraft.stats || DEFAULT_SITE_TEXT.stats).map((st, idx) => (
                    <div key={idx} className="admin-cms-field">
                      <label>Statistik Hero #{idx + 1}</label>
                      <input
                        type="text"
                        value={st.value || ''}
                        onChange={e => handleUpdateStat(idx, 'value', e.target.value)}
                      />
                      <input
                        type="text"
                        style={{ marginTop: 6 }}
                        value={st.label || ''}
                        onChange={e => handleUpdateStat(idx, 'label', e.target.value)}
                      />
                    </div>
                  ))}
                </div>

                <div className="admin-cms-row-3">
                  <div className="admin-cms-field">
                    <label>Eyebrow Cara Kerja</label>
                    <input
                      type="text"
                      value={textDraft.stepsEyebrow || ''}
                      onChange={e => setTextDraft(d => ({ ...d, stepsEyebrow: e.target.value }))}
                    />
                  </div>
                  <div className="admin-cms-field">
                    <label>Judul Cara Kerja</label>
                    <input
                      type="text"
                      value={textDraft.stepsTitle || ''}
                      onChange={e => setTextDraft(d => ({ ...d, stepsTitle: e.target.value }))}
                    />
                  </div>
                  <div className="admin-cms-field">
                    <label>Deskripsi Cara Kerja</label>
                    <input
                      type="text"
                      value={textDraft.stepsDesc || ''}
                      onChange={e => setTextDraft(d => ({ ...d, stepsDesc: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="admin-cms-row-4">
                  {(textDraft.steps || DEFAULT_SITE_TEXT.steps).map((step, idx) => (
                    <div key={idx} className="admin-cms-field">
                      <label>Langkah 0{idx + 1}</label>
                      <input
                        type="text"
                        value={step.title || ''}
                        onChange={e => handleUpdateStep(idx, 'title', e.target.value)}
                      />
                      <input
                        type="text"
                        style={{ marginTop: 6 }}
                        value={step.sub || ''}
                        onChange={e => handleUpdateStep(idx, 'sub', e.target.value)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {textSubTab === 'sections' && (
              <div className="admin-cms-row-2">
                <div className="admin-cms-field">
                  <label>Section Katalog Ukuran (Eyebrow, Judul, Deskripsi)</label>
                  <input
                    type="text"
                    value={textDraft.sizeSectionEyebrow || ''}
                    onChange={e => setTextDraft(d => ({ ...d, sizeSectionEyebrow: e.target.value }))}
                  />
                  <input
                    type="text"
                    style={{ marginTop: 8 }}
                    value={textDraft.sizeSectionTitle || ''}
                    onChange={e => setTextDraft(d => ({ ...d, sizeSectionTitle: e.target.value }))}
                  />
                  <textarea
                    rows={3}
                    style={{ marginTop: 8 }}
                    value={textDraft.sizeSectionDesc || ''}
                    onChange={e => setTextDraft(d => ({ ...d, sizeSectionDesc: e.target.value }))}
                  />
                </div>
                <div className="admin-cms-field">
                  <label>Section Spesifikasi Material (Eyebrow, Judul, Deskripsi)</label>
                  <input
                    type="text"
                    value={textDraft.materialSectionEyebrow || ''}
                    onChange={e => setTextDraft(d => ({ ...d, materialSectionEyebrow: e.target.value }))}
                  />
                  <input
                    type="text"
                    style={{ marginTop: 8 }}
                    value={textDraft.materialSectionTitle || ''}
                    onChange={e => setTextDraft(d => ({ ...d, materialSectionTitle: e.target.value }))}
                  />
                  <textarea
                    rows={3}
                    style={{ marginTop: 8 }}
                    value={textDraft.materialSectionDesc || ''}
                    onChange={e => setTextDraft(d => ({ ...d, materialSectionDesc: e.target.value }))}
                  />
                </div>
              </div>
            )}

            {textSubTab === 'cta' && (
              <div className="admin-cms-form">
                <div className="admin-cms-row-4">
                  <div className="admin-cms-field">
                    <label>Judul CTA</label>
                    <input
                      type="text"
                      value={textDraft.ctaTitleMain || ''}
                      onChange={e => setTextDraft(d => ({ ...d, ctaTitleMain: e.target.value }))}
                    />
                  </div>
                  <div className="admin-cms-field">
                    <label>Highlight CTA</label>
                    <input
                      type="text"
                      value={textDraft.ctaTitleHighlight || ''}
                      onChange={e => setTextDraft(d => ({ ...d, ctaTitleHighlight: e.target.value }))}
                    />
                  </div>
                  <div className="admin-cms-field">
                    <label>Tombol Utama CTA</label>
                    <input
                      type="text"
                      value={textDraft.ctaBtnPrimary || ''}
                      onChange={e => setTextDraft(d => ({ ...d, ctaBtnPrimary: e.target.value }))}
                    />
                  </div>
                  <div className="admin-cms-field">
                    <label>Tombol Kedua CTA</label>
                    <input
                      type="text"
                      value={textDraft.ctaBtnSecondary || ''}
                      onChange={e => setTextDraft(d => ({ ...d, ctaBtnSecondary: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="admin-cms-field">
                  <label>Deskripsi CTA</label>
                  <input
                    type="text"
                    value={textDraft.ctaDesc || ''}
                    onChange={e => setTextDraft(d => ({ ...d, ctaDesc: e.target.value }))}
                  />
                </div>
                <div className="admin-cms-row-4">
                  {(textDraft.trustItems || DEFAULT_SITE_TEXT.trustItems).map((item, idx) => (
                    <div key={idx} className="admin-cms-field">
                      <label>Trust Poin #{idx + 1}</label>
                      <input
                        type="text"
                        value={item.title || ''}
                        onChange={e => handleUpdateTrustItem(idx, 'title', e.target.value)}
                      />
                      <input
                        type="text"
                        style={{ marginTop: 6 }}
                        value={item.desc || ''}
                        onChange={e => handleUpdateTrustItem(idx, 'desc', e.target.value)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </form>
        )}

        {/* ═══════════════════════════════════════════════════════════════
            TAB 5: CUSTOM SIZE PRICE DATABASE & PENDING REQUESTS
        ═══════════════════════════════════════════════════════════════ */}
        {activeTab === 'custom_prices' && (
          <div className="admin-clean-split">
            {/* Left Column: Pending Customer Price Requests */}
            <div className="admin-cms-card">
              <div className="admin-cms-card-head">
                <div>
                  <h3>
                    <Icon name="sparkle" size="sm" /> Antrean &ldquo;Cek Harga&rdquo; Pelanggan
                  </h3>
                  <p>
                    Konfirmasi harga ukuran custom yang diminta pelanggan. Setelah dikonfirmasi, ukuran tersebut otomatis tersimpan permanen.
                  </p>
                </div>
                <span className={`admin-subtle-pill ${pendingPriceRequests.length > 0 ? 'warn' : ''}`}>
                  {pendingPriceRequests.length} Menunggu
                </span>
              </div>

              {pendingPriceRequests.length === 0 ? (
                <div className="admin-cms-empty">
                  Tidak ada antrean permintaan cek harga custom yang menunggu konfirmasi saat ini.
                </div>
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
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleConfirmPendingCustom(req)}
                          >
                            <Icon name="check" size="sm" /> Konfirmasi
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Right Column: Permanent Custom Price Memory + Quick Add */}
            <div className="admin-cms-card">
              <div className="admin-cms-card-head">
                <div>
                  <h3><Icon name="shieldCheck" size="sm" /> Database Memori Harga Custom ({savedCustomPricesList.length})</h3>
                  <p>Pelanggan yang mengetik dimensi di bawah ini akan otomatis langsung melihat harganya.</p>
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
                <button type="submit" className="btn btn-primary btn-sm">
                  + Simpan Harga
                </button>
              </form>

              {savedCustomPricesList.length === 0 ? (
                <div className="admin-cms-empty">
                  Belum ada ukuran custom yang disimpan di memori harga.
                </div>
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
                            showToast(`Harga custom ${item.w}×${item.h} cm dihapus dari memori.`)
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
      </div>
    </div>
  )
}
