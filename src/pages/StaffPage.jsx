import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '../components/Icons'
import PaymentMethodLogo from '../components/PaymentMethodLogo'
import { PageLoader } from '../components/RequireAuth'
import StaffSupportInbox from '../components/StaffSupportInbox'
import DiscountCouponStudio from '../components/DiscountCouponStudio'
import { useAuth } from '../context/AuthContext'
import { useOrder, formatIDR } from '../context/OrderContext'
import {
  listAllOrders,
  updateOrderStatus,
  deleteOrder,
  getDesignUrl,
  subscribeToAllOrders,
  buildArrivalConfirmationEmail,
  archiveOrderToDrive,
  checkDriveHealth,
} from '../lib/orders'
import {
  listAllSupportTickets,
  subscribeToSupportTickets,
} from '../lib/support'
import {
  ORDER_STAGES,
  STATUS_META,
  ALL_STATUSES,
  stageIndex,
  turnaroundLabel,
  formatDateTime,
} from '../lib/orderStatus'
import {
  getPaymentStatusMeta,
  getPaymentMethodMeta,
  isOrderPaid,
  checkMidtransPaymentStatus,
} from '../lib/payments'

const ACTIVE_PROD_STATUSES = ['received', 'preflight', 'printing', 'finishing']
const DELIVERY_STATUSES = ['ready', 'shipped', 'delivered']
const ARCHIVE_STATUSES = ['completed', 'cancelled']

const STAFF_NAV_GROUPS = [
  {
    group: 'PRODUKSI HARIAN',
    items: [
      { id: 'production', label: 'Antrean Cetak', icon: 'printer' },
      { id: 'transactions', label: 'Transaksi & Pembayaran', icon: 'creditCard' },
      { id: 'shipping', label: 'Kirim & Konfirmasi', icon: 'truck' },
      { id: 'completed', label: 'Selesai & Riwayat', icon: 'checkCircle' },
      { id: 'support', label: 'Customer Service', icon: 'messageCircle' },
    ],
  },
  {
    group: 'ARSIP & HARGA',
    items: [
      { id: 'folders', label: 'Folder Harian (.txt)', icon: 'folder' },
      { id: 'custom_price', label: 'Cek Harga Custom', icon: 'zap' },
    ],
  },
  {
    group: 'PROMO & DISKON',
    items: [
      { id: 'discounts', label: 'Diskon & Sale', icon: 'tag' },
      { id: 'coupons', label: 'Generate Kupon', icon: 'zap' },
    ],
  },
]

function makeDemoBannerSvg(title, subtitle, bg1, bg2, dims) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="600" height="360" fill="url(#g)"/>
    <rect x="18" y="18" width="564" height="324" rx="10" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2" stroke-dasharray="8 6"/>
    <text x="300" y="145" text-anchor="middle" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="32" font-weight="800">${title}</text>
    <text x="300" y="188" text-anchor="middle" fill="#e9d5ff" font-family="Inter, Arial, sans-serif" font-size="17" font-weight="600">${subtitle}</text>
    <rect x="210" y="224" width="180" height="40" rx="20" fill="rgba(0,0,0,0.45)" stroke="rgba(255,255,255,0.4)"/>
    <text x="300" y="249" text-anchor="middle" fill="#ffffff" font-family="monospace" font-size="15" font-weight="700">${dims}</text>
  </svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

const DEMO_ORDERS = [
  {
    id: 'demo-3',
    isDemo: true,
    order_code: 'BCP-849215',
    status: 'received',
    size_name: '120 × 240 cm',
    width_cm: 120,
    height_cm: 240,
    is_custom: false,
    material: '18oz Heavy Blockout Matte',
    grommet: 'Brass Grommet (Setiap 60 cm)',
    turnaround: 'same_day',
    quantity: 3,
    unit_price: 285000,
    subtotal: 855000,
    turnaround_fee: 95000,
    tax: 94050,
    total: 1044050,
    production_notes: 'URGENT untuk acara pembukaan besok pagi, warna merah logo pastikan cerah dan tidak patah.',
    design_path: 'demo/expo-booth-120x240cm.jpg',
    design_name: 'expo-booth-nusantara-120x240cm.jpg',
    design_mime: 'image/jpeg',
    design_size: 8420000,
    demo_image_url: makeDemoBannerSvg('NUSANTARA EXPO', 'Main Booth Banner • Prioritas Hari Ini', '#311042', '#9333ea', '120 × 240 cm'),
    created_at: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    contact: {
      full_name: 'Andi Wijaya',
      company: 'Kopi Nusantara Group',
      phone: '081122334455',
      email: 'andi@kopinusantara.co.id',
      address: 'Jl. Kemang Raya No. 12',
      city: 'Jakarta Selatan',
      province: 'DKI Jakarta',
      postal_code: '12730',
      address_notes: 'Ruko sebelah apotek',
    },
    order_events: [
      { id: 'e0', status: 'received', note: 'Pesanan masuk — menunggu preflight & cetak', created_at: new Date(Date.now() - 1000 * 60 * 18).toISOString() },
    ],
  },
  {
    id: 'demo-4',
    isDemo: true,
    order_code: 'BCP-849209',
    status: 'printing',
    size_name: '60 × 300 cm',
    width_cm: 60,
    height_cm: 300,
    is_custom: false,
    material: '9oz Mesh Tahan Angin',
    grommet: 'Pole Pocket (Atas & Bawah)',
    turnaround: 'express',
    quantity: 4,
    unit_price: 220000,
    subtotal: 880000,
    turnaround_fee: 50000,
    tax: 96800,
    total: 1026800,
    production_notes: 'Spanduk dipasang di jalan raya berangin, kantong tiang sisi kiri dan kanan.',
    design_path: 'demo/spanduk-festival-60x300cm.jpg',
    design_name: 'festival-kuliner-60x300cm.jpg',
    design_mime: 'image/jpeg',
    design_size: 5190000,
    demo_image_url: makeDemoBannerSvg('FESTIVAL KULINER', 'Diskon Tenant 30% • Akhir Pekan Ini', '#172554', '#7c3aed', '60 × 300 cm'),
    created_at: new Date(Date.now() - 1000 * 60 * 52).toISOString(),
    contact: {
      full_name: 'Rina Marlina',
      company: 'Pasar Kreatif JKT',
      phone: '085611223344',
      email: 'rina@pasarkreatif.id',
      address: 'Jl. Asia Afrika No. 10',
      city: 'Bandung',
      province: 'Jawa Barat',
      postal_code: '40111',
      address_notes: 'Kantor pengelola lantai 1',
    },
    order_events: [
      { id: 'e0a', status: 'received', note: 'Pesanan diterima', created_at: new Date(Date.now() - 1000 * 60 * 52).toISOString() },
      { id: 'e0b', status: 'printing', note: 'Sedang proses cetak di mesin UV #1', created_at: new Date(Date.now() - 1000 * 60 * 20).toISOString() },
    ],
  },
  {
    id: 'demo-1',
    isDemo: true,
    order_code: 'BCP-849201',
    status: 'shipped',
    size_name: '90 × 180 cm',
    width_cm: 90,
    height_cm: 180,
    is_custom: false,
    material: '13oz Scrim Matte Vinyl',
    grommet: 'Brass Grommet (Setiap 60 cm)',
    turnaround: 'express',
    quantity: 2,
    unit_price: 150000,
    subtotal: 300000,
    turnaround_fee: 50000,
    tax: 33000,
    total: 383000,
    production_notes: 'Tolong beri margin aman 3 cm di bagian atas untuk tiang penyangga, warna ungu dibuat pekat.',
    design_path: 'demo/grand-opening-90x180cm.jpg',
    design_name: 'grand-opening-cetak-90x180cm.jpg',
    design_mime: 'image/jpeg',
    design_size: 4280000,
    demo_image_url: makeDemoBannerSvg('GRAND OPENING', 'Diskon 50% Semua Produk • Cabang Sudirman', '#4c1d95', '#7c3aed', '90 × 180 cm'),
    created_at: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
    contact: {
      full_name: 'Budi Santoso',
      company: 'PT Maju Jaya Retail',
      phone: '081234567890',
      email: 'budi.santoso@majujaya.co.id',
      address: 'Jl. Jend. Sudirman Kav. 45',
      city: 'Jakarta Selatan',
      province: 'DKI Jakarta',
      postal_code: '12190',
      address_notes: 'Lobby Menara B Lantai 2',
    },
    order_events: [
      { id: 'e1', status: 'received', note: 'Pesanan diterima', created_at: new Date(Date.now() - 1000 * 60 * 95).toISOString() },
      { id: 'e2', status: 'printing', note: 'Selesai dicetak di mesin Roland UV #2', created_at: new Date(Date.now() - 1000 * 60 * 45).toISOString() },
      { id: 'e3', status: 'shipped', note: 'Sedang dikirim oleh kurir menuju lokasi pelanggan', created_at: new Date(Date.now() - 1000 * 60 * 15).toISOString() },
    ],
  },
  {
    id: 'demo-2',
    isDemo: true,
    order_code: 'BCP-849188',
    status: 'delivered',
    size_name: 'Ukuran Custom',
    width_cm: 240,
    height_cm: 120,
    is_custom: true,
    material: '18oz Heavy Blockout Matte',
    grommet: 'Nickel Grommet (Hanya Sudut)',
    turnaround: 'same_day',
    quantity: 1,
    unit_price: 295000,
    subtotal: 295000,
    turnaround_fee: 95000,
    tax: 32450,
    total: 422450,
    production_notes: 'Dipakai untuk backdrop panggung sore ini, pastikan ring sudut kuat.',
    design_path: 'demo/backdrop-event-240x120cm.jpg',
    design_name: 'backdrop-tech-summit-240x120cm.jpg',
    design_mime: 'image/jpeg',
    design_size: 6850000,
    demo_image_url: makeDemoBannerSvg('INDONESIA TECH SUMMIT', 'Main Stage Backdrop • Hall A', '#1e1b4b', '#6d28d9', '240 × 120 cm'),
    created_at: new Date(Date.now() - 1000 * 60 * 240).toISOString(),
    contact: {
      full_name: 'Siti Rahmawati',
      company: 'EventKreasi Indonesia',
      phone: '081398765432',
      email: 'siti@eventkreasi.id',
      address: 'Jl. Gatot Subroto No. 88',
      city: 'Jakarta Pusat',
      province: 'DKI Jakarta',
      postal_code: '10270',
      address_notes: 'Loading dock pintu barat',
    },
    order_events: [
      { id: 'e4', status: 'received', note: 'Pesanan diterima (Prioritas Same-Day)', created_at: new Date(Date.now() - 1000 * 60 * 240).toISOString() },
      { id: 'e4b', status: 'delivered', note: 'Tiba di lokasi pelanggan — email konfirmasi telah dikirim', created_at: new Date(Date.now() - 1000 * 60 * 10).toISOString() },
    ],
  },
]

function formatFolderDateKey(isoString) {
  if (!isoString) return 'Tanpa-Tanggal'
  const d = new Date(isoString)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function formatReadableDateHeader(dateKey) {
  try {
    const [y, m, d] = dateKey.split('-').map(Number)
    const dt = new Date(y, m - 1, d)
    const todayKey = formatFolderDateKey(new Date().toISOString())
    const yesterdayKey = formatFolderDateKey(new Date(Date.now() - 86400000).toISOString())
    const full = dt.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    if (dateKey === todayKey) return `${full} (Hari Ini)`
    if (dateKey === yesterdayKey) return `${full} (Kemarin)`
    return full
  } catch {
    return dateKey
  }
}

function getOrderFolderName(order) {
  const customerName = (order.contact?.full_name || 'Pelanggan').replace(/[^\w\s-]/g, '').trim()
  return `${order.order_code} - ${customerName}`
}

function getNextWorkflowStep(order) {
  if (!order || order.status === 'cancelled' || order.status === 'completed') return null
  if (order.status === 'received') return { key: 'preflight', btnLabel: 'Mulai Preflight', hint: 'Cek file & resolusi' }
  if (order.status === 'preflight') return { key: 'printing', btnLabel: 'Mulai Cetak', hint: 'Kirim ke mesin printer' }
  if (order.status === 'printing') return { key: 'finishing', btnLabel: 'Masuk Finishing', hint: 'Potong & grommet' }
  if (order.status === 'finishing') return { key: 'ready', btnLabel: 'Siap Kirim', hint: 'Pindahkan ke antrean kurir' }
  if (order.status === 'ready') return { key: 'shipped', btnLabel: 'Kirim Kurir', hint: 'Barang berangkat ke lokasi' }
  if (order.status === 'shipped') return { key: 'delivered', btnLabel: 'Tiba & Kirim Email', hint: 'Konfirmasi tiba ke pelanggan' }
  if (order.status === 'delivered') return { key: 'completed', btnLabel: 'Tandai Selesai', hint: 'Order selesai diterima' }
  return null
}

function priorityWeight(turnaround) {
  if (turnaround === 'same_day') return 0
  if (turnaround === 'express') return 1
  return 2
}

export function buildOrderDescriptionTxt(order) {
  const c = order.contact || {}
  const meta = STATUS_META[order.status] || STATUS_META.received
  const dateKey = formatFolderDateKey(order.created_at)
  const folderName = getOrderFolderName(order)

  return [
    '================================================================',
    'CETAKBANNER — DOKUMEN DESKRIPSI & SPESIFIKASI PESANAN',
    '================================================================',
    `Path Folder Drive : /${dateKey}/${folderName}/`,
    `Kode Pesanan      : ${order.order_code}`,
    `Tanggal Masuk     : ${formatDateTime(order.created_at)}`,
    `Status Produksi   : ${meta.label}`,
    `Prioritas Kerja   : ${turnaroundLabel(order.turnaround)}`,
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
    `Orientasi         : ${order.width_cm >= order.height_cm ? 'Horizontal (Landscape)' : 'Vertikal (Portrait)'}`,
    `Material Substrat : ${order.material || '-'}`,
    `Finishing Grommet : ${order.grommet || '-'}`,
    `Jumlah Cetak      : ${order.quantity} Pcs`,
    `Nama File Gambar  : ${order.design_name || 'desain-banner.jpg'}`,
    `Ukuran File       : ${order.design_size ? `${(order.design_size / (1024 * 1024)).toFixed(2)} MB` : '-'}`,
    '',
    '----------------------------------------------------------------',
    '3. INSTRUKSI PRODUKSI / CATATAN KHUSUS PELANGGAN',
    '----------------------------------------------------------------',
    order.production_notes ? order.production_notes : '(Tidak ada catatan khusus dari pelanggan)',
    '',
    '----------------------------------------------------------------',
    '4. RINCIAN BIAYA PESANAN',
    '----------------------------------------------------------------',
    `Harga Satuan      : ${formatIDR(order.unit_price || 0)}`,
    `Subtotal (${order.quantity} pcs)  : ${formatIDR(order.subtotal || (order.unit_price || 0) * (order.quantity || 1))}`,
    `Biaya Express     : ${order.turnaround_fee ? formatIDR(order.turnaround_fee) : 'Gratis'}`,
    `PPN (11%)         : ${formatIDR(order.tax || 0)}`,
    `TOTAL BAYAR       : ${formatIDR(order.total || 0)}`,
    '================================================================',
  ].join('\n')
}

function useOrderDesignUrl(order) {
  const [designUrl, setDesignUrl] = useState(order?.demo_image_url || null)
  const [loadingImg, setLoadingImg] = useState(false)

  useEffect(() => {
    if (!order) {
      setDesignUrl(null)
      return
    }
    if (order.demo_image_url) {
      setDesignUrl(order.demo_image_url)
      return
    }
    if (!order.design_path) {
      setDesignUrl(null)
      return
    }
    let cancelled = false
    setLoadingImg(true)
    getDesignUrl(order.design_path)
      .then(url => {
        if (!cancelled) setDesignUrl(url || null)
      })
      .finally(() => {
        if (!cancelled) setLoadingImg(false)
      })
    return () => { cancelled = true }
  }, [order?.id, order?.design_path, order?.demo_image_url]) // eslint-disable-line react-hooks/exhaustive-deps

  return { designUrl, loadingImg }
}

/* Clean, scannable order row */
function CleanQueueRow({ order, isSelected, onSelect, permissions, onQuickAdvance, busyOrderId }) {
  const { designUrl } = useOrderDesignUrl(order)
  const meta = STATUS_META[order.status] || STATUS_META.received
  const nextStep = getNextWorkflowStep(order)
  const canManageOrders = permissions?.manage_orders !== false
  const isBusy = busyOrderId === order.id

  return (
    <div
      className={`staff-clean-row ${isSelected ? 'selected' : ''} ${order.turnaround === 'same_day' ? 'urgent' : ''}`}
      onClick={() => onSelect(order.id)}
    >
      <div className="staff-clean-thumb" title={order.gdrive_synced_at && !designUrl ? 'File telah diarsipkan di Google Drive' : undefined}>
        {designUrl ? (
          <img src={designUrl} alt={order.order_code} />
        ) : order.gdrive_synced_at ? (
          <Icon name="cloud" size="md" />
        ) : (
          <Icon name="image" size="md" />
        )}
      </div>

      <div className="staff-clean-info">
        <div className="staff-clean-line1">
          <strong className="staff-clean-code">{order.order_code}</strong>
          <span className="staff-clean-name">{order.contact?.full_name || 'Pelanggan'}</span>
          {order.turnaround === 'same_day' && <span className="badge badge-sm badge-red">Urgent</span>}
          {order.turnaround === 'express' && <span className="badge badge-sm badge-yellow">Express</span>}
          <span className={`badge badge-sm ${meta.badge}`}>{meta.label}</span>
          {order.gdrive_synced_at && <span className="badge badge-sm badge-green">Drive ✓</span>}
        </div>

        <div className="staff-clean-line2">
          <span><strong>{order.width_cm} × {order.height_cm} cm</strong></span>
          <span>•</span>
          <span>{order.quantity} Pcs</span>
          <span>•</span>
          <span>{order.material}</span>
          <span>•</span>
          <span>{formatDateTime(order.created_at)}</span>
        </div>

        {order.production_notes && (
          <div className="staff-clean-note">
            <Icon name="alertTriangle" size="sm" />
            <span>{order.production_notes}</span>
          </div>
        )}
      </div>

      <div className="staff-clean-action" onClick={e => e.stopPropagation()}>
        {canManageOrders && nextStep && (
          <button
            type="button"
            className={`btn btn-sm ${nextStep.key === 'delivered' ? 'btn-green' : 'btn-primary'}`}
            disabled={isBusy}
            onClick={() => onQuickAdvance(order, nextStep.key)}
            title={nextStep.hint}
          >
            {isBusy ? '...' : nextStep.btnLabel}
            <Icon name="arrowRight" size="sm" />
          </button>
        )}
      </div>
    </div>
  )
}

/* Clean Sticky Inspector Drawer */
function OrderInspectorPanel({ order, permissions, onRefresh, onQuickAdvance, busyOrderId }) {
  const navigate = useNavigate()
  const { designUrl, loadingImg } = useOrderDesignUrl(order)
  const [inspTab, setInspTab] = useState('workflow') // 'workflow' | 'files'
  const [note, setNote] = useState('')
  const [showTxtRaw, setShowTxtRaw] = useState(false)
  const [copiedTxt, setCopiedTxt] = useState(false)
  const [copiedConfirmLink, setCopiedConfirmLink] = useState(false)
  const [busyLocal, setBusyLocal] = useState(false)
  const [archivingDrive, setArchivingDrive] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setNote('')
    setShowTxtRaw(false)
    setError('')
    setArchivingDrive(false)
  }, [order?.id])

  const txtContent = useMemo(() => (order ? buildOrderDescriptionTxt(order) : ''), [order])
  const emailData = useMemo(() => (order ? buildArrivalConfirmationEmail(order) : {}), [order])

  if (!order) {
    return (
      <div className="staff-inspector-empty">
        <Icon name="folder" size="xl" />
        <h4>Pilih Pesanan</h4>
        <p>Klik kartu pesanan di sebelah kiri untuk melihat file desain, `.txt`, dan kontrol tahap cetak.</p>
      </div>
    )
  }

  const canManageOrders = permissions?.manage_orders !== false
  const canDownloadFiles = permissions?.download_files !== false
  const canDeleteOrders = Boolean(permissions?.delete_orders)

  const dateKey = formatFolderDateKey(order.created_at)
  const folderName = getOrderFolderName(order)
  const txtFileName = `detail-pesanan-${order.order_code}.txt`
  const imgFileName = order.design_name || `desain-${order.order_code}-${order.width_cm}x${order.height_cm}cm.jpg`
  const meta = STATUS_META[order.status] || STATUS_META.received
  const currentIdx = stageIndex(order.status)
  const isCancelled = order.status === 'cancelled'
  const isCompleted = order.status === 'completed'
  const nextStep = getNextWorkflowStep(order)
  const contact = order.contact || {}

  const cleanPhone = (contact.phone || '').replace(/\D/g, '').replace(/^0/, '62')
  const waUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
        order.status === 'delivered'
          ? `Halo ${contact.full_name || ''}, pesanan CetakBanner *${order.order_code}* telah tiba di lokasi Anda. Mohon konfirmasi penerimaan barang melalui tautan ini: ${emailData.confirmUrl}`
          : `Halo ${contact.full_name || ''}, update pesanan CetakBanner *${order.order_code}*: status saat ini *${meta.label}*.`
      )}`
    : null

  const handleStageClick = async (targetStatus, customNote = null) => {
    if (!canManageOrders) return
    const finalNote = customNote !== null ? customNote : note
    if (order.isDemo) {
      onRefresh(order.id, targetStatus, finalNote)
      setNote('')
      return
    }
    if (busyLocal || targetStatus === order.status) return
    setBusyLocal(true)
    setError('')
    try {
      await updateOrderStatus(order.id, targetStatus, finalNote)
      setNote('')
      await onRefresh()
    } catch (err) {
      setError(err.message || 'Gagal memperbarui status.')
    } finally {
      setBusyLocal(false)
    }
  }

  const handleDownloadTxt = () => {
    if (!canDownloadFiles) return
    const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = txtFileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleCopyTxt = async () => {
    try {
      await navigator.clipboard.writeText(txtContent)
      setCopiedTxt(true)
      setTimeout(() => setCopiedTxt(false), 2000)
    } catch { /* ignore */ }
  }

  const handleCopyConfirmLink = async () => {
    try {
      await navigator.clipboard.writeText(emailData.confirmUrl)
      setCopiedConfirmLink(true)
      setTimeout(() => setCopiedConfirmLink(false), 2000)
    } catch { /* ignore */ }
  }

  const handleDelete = async () => {
    if (!canDeleteOrders && !order.isDemo) return
    if (!window.confirm(`Hapus pesanan ${order.order_code} secara permanen?`)) return
    if (order.isDemo) {
      onRefresh(order.id, 'DELETE_DEMO')
      return
    }
    setBusyLocal(true)
    try {
      await deleteOrder(order.id, order.design_path)
      await onRefresh()
    } catch (err) {
      setError(err.message || 'Gagal menghapus pesanan.')
    } finally {
      setBusyLocal(false)
    }
  }

  const handleArchiveDrive = async () => {
    if (order.isDemo || archivingDrive) return
    setArchivingDrive(true)
    setError('')
    try {
      await archiveOrderToDrive(order.id)
      await onRefresh()
    } catch (err) {
      setError(err.message || 'Gagal mengarsipkan ke Google Drive.')
    } finally {
      setArchivingDrive(false)
    }
  }

  const isBusy = busyLocal || busyOrderId === order.id

  return (
    <div className="staff-inspector-card">
      {/* Header */}
      <div className="staff-insp-head">
        <div>
          <div className="staff-insp-code-row">
            <strong>{order.order_code}</strong>
            <span className={`badge badge-sm ${meta.badge}`}>{meta.label}</span>
          </div>
          <div className="staff-insp-drive-path">
            {contact.full_name || 'Pelanggan'} • {order.width_cm}×{order.height_cm} cm ({order.quantity} Pcs)
          </div>
        </div>
        <div className="staff-insp-head-right">
          {!order.isDemo && (
            <Link
              to={`/pesanan/${order.order_code}`}
              className="btn btn-secondary btn-sm"
            >
              <Icon name="eye" size="sm" />
            </Link>
          )}
          {(canDeleteOrders || order.isDemo) && (
            <button
              type="button"
              className="btn btn-secondary btn-sm admin-delete-btn"
              disabled={isBusy}
              onClick={handleDelete}
              title="Hapus Pesanan"
            >
              <Icon name="trash" size="sm" />
            </button>
          )}
        </div>
      </div>

      {/* Prominent Next Step */}
      {canManageOrders && nextStep && (
        <div className="staff-insp-next-banner">
          <div>
            <strong>{nextStep.btnLabel}</strong>
            <span>{nextStep.hint}</span>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${nextStep.key === 'delivered' ? 'btn-green' : 'btn-primary'}`}
            disabled={isBusy}
            onClick={() => onQuickAdvance(order, nextStep.key, note)}
          >
            {isBusy ? '...' : 'Lanjut →'}
          </button>
        </div>
      )}

      {/* Clean Inspector Tabs */}
      <div className="admin-subtab-group">
        <button
          type="button"
          className={`admin-subtab-btn ${inspTab === 'workflow' ? 'active' : ''}`}
          onClick={() => setInspTab('workflow')}
        >
          <Icon name="image" size="sm" /> Desain &amp; Progres
        </button>
        <button
          type="button"
          className={`admin-subtab-btn ${inspTab === 'files' ? 'active' : ''}`}
          onClick={() => setInspTab('files')}
        >
          <Icon name="fileText" size="sm" /> Detail .txt &amp; Alamat
        </button>
      </div>

      {/* TAB A: DESIGN & WORKFLOW */}
      {inspTab === 'workflow' && (
        <>
          <div className="staff-insp-section" style={{ paddingTop: 4, borderTop: 'none' }}>
            <div className="staff-insp-img-box">
              {loadingImg ? (
                <div className="staff-img-placeholder">Memuat preview desain...</div>
              ) : designUrl ? (
                <img
                  src={designUrl}
                  alt={imgFileName}
                  onClick={() => window.open(designUrl, '_blank', 'noopener,noreferrer')}
                />
              ) : order.gdrive_synced_at ? (
                <div className="staff-img-placeholder" style={{ color: 'var(--green)' }}>
                  <Icon name="cloud" size="lg" />
                  <span>File Desain Diarsipkan di Google Drive</span>
                  <span style={{ fontSize: 11, opacity: 0.8 }}>{imgFileName}</span>
                </div>
              ) : (
                <div className="staff-img-placeholder">
                  <Icon name="image" size="lg" />
                  <span>{imgFileName}</span>
                </div>
              )}
            </div>

            {designUrl && canDownloadFiles && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => window.open(designUrl, '_blank', 'noopener,noreferrer')}
                >
                  <Icon name="externalLink" size="sm" /> Zoom Gambar
                </button>
                <a
                  href={designUrl}
                  download={imgFileName}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary btn-sm"
                  style={{ flex: 1 }}
                >
                  <Icon name="download" size="sm" /> Unduh Gambar
                </a>
              </div>
            )}
          </div>

          {isCompleted && !order.isDemo && (
            <div className={`staff-delivery-flow-card ${order.gdrive_synced_at ? 'status-completed' : 'status-delivered'}`}>
              <div className="staff-delivery-title">
                <Icon name="cloud" size="sm" />
                <div>
                  <h4>
                    {order.gdrive_synced_at ? 'Arsip Google Drive Tersimpan ✓' : 'Arsipkan ke Google Drive'}
                  </h4>
                  <p>
                    {order.gdrive_synced_at
                      ? `Tersimpan (${dateKey}/${folderName}) • File Supabase telah dibersihkan`
                      : order.gdrive_error && order.gdrive_error !== '__SYNCING__'
                        ? `Sync tertunda: ${order.gdrive_error}`
                        : order.gdrive_error === '__SYNCING__'
                          ? 'Sedang mengunggah file ke Google Drive...'
                          : 'Pindahkan file desain & .txt ke Google Drive agar Supabase tetap ringan.'}
                  </p>
                </div>
              </div>
              <div className="staff-delivery-actions">
                {order.gdrive_synced_at ? (
                  <>
                    {order.gdrive_folder_url && (
                      <a
                        href={order.gdrive_folder_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-green btn-sm"
                      >
                        <Icon name="folder" size="sm" /> Buka Folder Drive
                      </a>
                    )}
                    {order.gdrive_file_url && (
                      <a
                        href={order.gdrive_file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                      >
                        <Icon name="externalLink" size="sm" /> Lihat File
                      </a>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={archivingDrive || isBusy}
                    onClick={handleArchiveDrive}
                  >
                    <Icon name="cloud" size="sm" />
                    {archivingDrive ? 'Mengunggah...' : 'Arsipkan & Bersihkan Supabase'}
                  </button>
                )}
              </div>
            </div>
          )}

          {['shipped', 'delivered', 'completed'].includes(order.status) && (
            <div className={`staff-delivery-flow-card status-${order.status}`}>
              <div className="staff-delivery-title">
                <Icon name={order.status === 'completed' ? 'checkCircle' : 'mail'} size="sm" />
                <div>
                  <h4>
                    {order.status === 'shipped' && 'Dalam Perjalanan Kurir'}
                    {order.status === 'delivered' && 'Menunggu Konfirmasi Customer'}
                    {order.status === 'completed' && 'Dikonfirmasi Diterima Customer'}
                  </h4>
                  <p>Email: <strong>{contact.email || '—'}</strong></p>
                </div>
              </div>
              <div className="staff-delivery-actions">
                {emailData.mailtoUrl && (
                  <a href={emailData.mailtoUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
                    <Icon name="mail" size="sm" /> Email
                  </a>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyConfirmLink}>
                  <Icon name={copiedConfirmLink ? 'check' : 'copy'} size="sm" />
                  {copiedConfirmLink ? 'Tersalin' : 'Salin Link'}
                </button>
                {waUrl && (
                  <a href={waUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
                    <Icon name="phone" size="sm" /> WA
                  </a>
                )}
              </div>
            </div>
          )}

          {canManageOrders && (
            <div className="staff-insp-section">
              <div className="staff-insp-section-head">
                <span><Icon name="clock" size="sm" /> Tahapan Produksi</span>
                {waUrl && (
                  <a href={waUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
                    <Icon name="phone" size="sm" /> WA Customer
                  </a>
                )}
              </div>

              <div className="staff-mini-stages">
                {ORDER_STAGES.map((st, idx) => {
                  const done = !isCancelled && (isCompleted || idx < currentIdx)
                  const active = !isCancelled && !isCompleted && idx === currentIdx
                  return (
                    <button
                      key={st.key}
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStageClick(st.key)}
                      className={`staff-mini-stage-pill ${done ? 'done' : ''} ${active ? 'active' : ''}`}
                    >
                      {done ? '✓ ' : `${idx + 1}. `}{st.title}
                    </button>
                  )
                })}
              </div>

              <div className="staff-insp-note-row">
                <input
                  type="text"
                  className="form-input"
                  placeholder="Tambah catatan kerja..."
                  value={note}
                  onChange={e => setNote(e.target.value)}
                />
                <select
                  className="form-select admin-status-select"
                  value={order.status}
                  disabled={isBusy}
                  onChange={e => handleStageClick(e.target.value)}
                >
                  {ALL_STATUSES.map(st => (
                    <option key={st} value={st}>{STATUS_META[st]?.label || st}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB B: DETAIL SPECS, ADDRESS & .TXT */}
      {inspTab === 'files' && (
        <div className="staff-insp-section" style={{ paddingTop: 4, borderTop: 'none' }}>
          <div className="staff-insp-drive-path" style={{ marginBottom: 4 }}>
            <Icon name="folder" size="sm" /> Folder Drive: <code>/{dateKey}/{folderName}/</code>
          </div>

          <div className="staff-insp-kv">
            <div><span>Pemesan</span><strong>{contact.full_name || '—'}{contact.company ? ` (${contact.company})` : ''}</strong></div>
            <div><span>WhatsApp / Email</span><strong>{contact.phone || '—'} • {contact.email || '—'}</strong></div>
            <div><span>Alamat</span><strong>{contact.address || '—'}{contact.city ? `, ${contact.city}` : ''}</strong></div>
            <div><span>Bahan</span><strong>{order.material}</strong></div>
            <div><span>Finishing</span><strong>{order.grommet}</strong></div>
            <div><span>File Gambar</span><strong>{imgFileName}</strong></div>
            <div><span>Total Bayar</span><strong>{formatIDR(order.total)}</strong></div>
          </div>

          {order.production_notes && (
            <div className="admin-prod-note">
              <strong>Catatan Cetak:</strong> {order.production_notes}
            </div>
          )}

          {canDownloadFiles && (
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button type="button" className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={handleCopyTxt}>
                <Icon name={copiedTxt ? 'check' : 'copy'} size="sm" /> {copiedTxt ? 'Tersalin!' : 'Salin Teks'}
              </button>
              <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={handleDownloadTxt}>
                <Icon name="download" size="sm" /> Unduh .txt
              </button>
            </div>
          )}

          <button
            type="button"
            className="staff-txt-toggle-btn"
            style={{ alignSelf: 'flex-start', marginTop: 2 }}
            onClick={() => setShowTxtRaw(v => !v)}
          >
            {showTxtRaw ? 'Tutup preview .txt' : `Preview isi ${txtFileName}`}
          </button>

          {showTxtRaw && (
            <pre className="staff-txt-code expanded" style={{ borderRadius: 8, border: '1px solid var(--border)' }}>
              {txtContent}
            </pre>
          )}
        </div>
      )}

      {error && (
        <div className="login-error" style={{ marginTop: 8, marginBottom: 0 }}>
          <Icon name="x" size="sm" />
          <span>{error}</span>
        </div>
      )}
    </div>
  )
}

export default function StaffPage() {
  const navigate = useNavigate()
  const { user, profile, isStaff, isAdmin, staffPermissions, signOut } = useAuth()
  const {
    siteText,
    priceRequests,
    customPrices,
    discountConfig,
    coupons,
    confirmCustomSizePrice,
    dismissPriceRequest,
  } = useOrder()

  const [orders, setOrders] = useState([])
  const [demoOrders, setDemoOrders] = useState(DEMO_ORDERS)
  const [showDemo, setShowDemo] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [activeNav, setActiveNav] = useState('production') // 'production' | 'shipping' | 'completed' | 'folders' | 'custom_price'
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [selectedOrderId, setSelectedOrderId] = useState(null)
  const [busyOrderId, setBusyOrderId] = useState(null)
  const [search, setSearch] = useState('')
  const [selectedDate, setSelectedDate] = useState('all')
  const [collapsedDates, setCollapsedDates] = useState({})
  const [toastMsg, setToastMsg] = useState('')
  const [driveHealth, setDriveHealth] = useState(null)
  const [checkingDrive, setCheckingDrive] = useState(false)
  const [driveHealthErr, setDriveHealthErr] = useState('')
  const [supportTickets, setSupportTickets] = useState([])
  const [supportTableMissing, setSupportTableMissing] = useState(false)
  const [txFilter, setTxFilter] = useState('all') // 'all' | 'menunggu_pembayaran' | 'pembayaran_tertunda' | 'pembayaran_berhasil'
  const [syncingPaymentCode, setSyncingPaymentCode] = useState('')

  const loadSupportTickets = useCallback(async () => {
    try {
      const { items, tableMissing } = await listAllSupportTickets()
      setSupportTickets(items)
      setSupportTableMissing(tableMissing)
    } catch { /* ignore */ }
  }, [])

  const handleRunDriveHealth = async (writeTest = false) => {
    if (checkingDrive) return
    setCheckingDrive(true)
    setDriveHealthErr('')
    try {
      const report = await checkDriveHealth(writeTest)
      setDriveHealth(report)
      showToast(report.ok ? 'Semua koneksi Google Drive & Supabase OK!' : 'Ada bagian yang perlu dicek — lihat detail.')
    } catch (err) {
      setDriveHealthErr(err.message || 'Gagal menjalankan diagnosa sistem.')
    } finally {
      setCheckingDrive(false)
    }
  }

  const [priceInputs, setPriceInputs] = useState({})
  const [manualCustomW, setManualCustomW] = useState('')
  const [manualCustomH, setManualCustomH] = useState('')
  const [manualCustomPrice, setManualCustomPrice] = useState('')

  // Clear "viewing site" flag once inside /staff
  useEffect(() => {
    if (isStaff && !isAdmin) {
      try { sessionStorage.removeItem('cetakbanner:staff_viewing_site') } catch { /* ignore */ }
    }
  }, [isStaff, isAdmin])

  const showToast = (msg) => {
    setToastMsg(msg)
    setTimeout(() => setToastMsg(''), 3500)
  }

  const load = useCallback(async () => {
    try {
      const data = await listAllOrders()
      setOrders(data)
      setError('')
    } catch (err) {
      setError(err.message || '')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!isStaff) {
      setLoading(false)
      return
    }
    load()
    loadSupportTickets()
  }, [isStaff, load, loadSupportTickets])

  useEffect(() => {
    if (!isStaff) return
    const unsubOrders = subscribeToAllOrders(() => load())
    const unsubSupport = subscribeToSupportTickets(null, () => loadSupportTickets())
    return () => {
      unsubOrders()
      unsubSupport()
    }
  }, [isStaff, load, loadSupportTickets])

  const effectiveShowDemo = showDemo || orders.length === 0
  const activeOrdersList = useMemo(() => {
    if (orders.length > 0 && !showDemo) return orders
    if (orders.length > 0 && showDemo) return [...orders, ...demoOrders]
    return demoOrders
  }, [orders, demoOrders, showDemo])

  const handleRefreshOrDemoMutate = useCallback(async (demoId, newStatus, noteText) => {
    if (demoId && String(demoId).startsWith('demo-')) {
      if (newStatus === 'DELETE_DEMO') {
        setDemoOrders(prev => prev.filter(o => o.id !== demoId))
        return
      }
      setDemoOrders(prev =>
        prev.map(o => {
          if (o.id !== demoId) return o
          const ev = {
            id: `ev-${Date.now()}`,
            status: newStatus,
            note: noteText?.trim() || `Status diubah ke ${STATUS_META[newStatus]?.label || newStatus}`,
            created_at: new Date().toISOString(),
          }
          return {
            ...o,
            status: newStatus,
            order_events: [...(o.order_events || []), ev],
          }
        })
      )
      return
    }
    await load()
  }, [load])

  const handleQuickAdvance = async (order, targetStatus, customNote = '') => {
    if (staffPermissions?.manage_orders === false) return
    const statusLabel = STATUS_META[targetStatus]?.label || targetStatus
    const finalNote = targetStatus === 'delivered'
      ? (customNote?.trim() || `Pesanan tiba di lokasi pelanggan — notifikasi konfirmasi dikirim ke ${order.contact?.email || 'pelanggan'}`)
      : customNote

    if (order.isDemo) {
      handleRefreshOrDemoMutate(order.id, targetStatus, finalNote)
      showToast(`${order.order_code} → ${statusLabel}`)
      if (targetStatus === 'delivered') {
        const emailData = buildArrivalConfirmationEmail(order)
        if (emailData.mailtoUrl) window.open(emailData.mailtoUrl, '_blank')
      }
      return
    }

    setBusyOrderId(order.id)
    try {
      await updateOrderStatus(order.id, targetStatus, finalNote)
      showToast(`${order.order_code} → ${statusLabel}`)
      if (targetStatus === 'delivered') {
        const emailData = buildArrivalConfirmationEmail(order)
        if (emailData.mailtoUrl) window.open(emailData.mailtoUrl, '_blank')
      }
      await load()
    } catch (err) {
      setError(err.message || 'Gagal memperbarui status.')
    } finally {
      setBusyOrderId(null)
    }
  }

  const q = search.trim().toLowerCase()
  const matchesSearch = useCallback((o) => {
    if (!q) return true
    const c = o.contact || {}
    return (
      o.order_code?.toLowerCase().includes(q) ||
      o.material?.toLowerCase().includes(q) ||
      o.design_name?.toLowerCase().includes(q) ||
      c.full_name?.toLowerCase().includes(q) ||
      c.company?.toLowerCase().includes(q) ||
      c.phone?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q) ||
      c.city?.toLowerCase().includes(q)
    )
  }, [q])

  const awaitingPaymentOrders = useMemo(() => {
    return activeOrdersList
      .filter(o => o.status !== 'cancelled' && !isOrderPaid(o) && matchesSearch(o))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  }, [activeOrdersList, matchesSearch])

  const productionQueue = useMemo(() => {
    return activeOrdersList
      .filter(o => ACTIVE_PROD_STATUSES.includes(o.status) && isOrderPaid(o) && matchesSearch(o))
      .sort((a, b) => {
        const pDiff = priorityWeight(a.turnaround) - priorityWeight(b.turnaround)
        if (pDiff !== 0) return pDiff
        return new Date(a.created_at) - new Date(b.created_at)
      })
  }, [activeOrdersList, matchesSearch])

  const shippingQueue = useMemo(() => {
    return activeOrdersList
      .filter(o => DELIVERY_STATUSES.includes(o.status) && matchesSearch(o))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  }, [activeOrdersList, matchesSearch])

  const completedQueue = useMemo(() => {
    return activeOrdersList
      .filter(o => ARCHIVE_STATUSES.includes(o.status) && matchesSearch(o))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  }, [activeOrdersList, matchesSearch])

  const allDateKeys = useMemo(() => {
    const set = new Set()
    for (const o of activeOrdersList) set.add(formatFolderDateKey(o.created_at))
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [activeOrdersList])

  const archiveGroupedByDate = useMemo(() => {
    const filtered = activeOrdersList.filter(o => {
      const dKey = formatFolderDateKey(o.created_at)
      if (selectedDate !== 'all' && dKey !== selectedDate) return false
      return matchesSearch(o)
    })
    const map = new Map()
    for (const o of filtered) {
      const dateKey = formatFolderDateKey(o.created_at)
      if (!map.has(dateKey)) map.set(dateKey, [])
      map.get(dateKey).push(o)
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]))
  }, [activeOrdersList, selectedDate, matchesSearch])

  const currentList = useMemo(() => {
    if (activeNav === 'production') return productionQueue
    if (activeNav === 'shipping') return shippingQueue
    if (activeNav === 'completed') return completedQueue
    return activeOrdersList.filter(matchesSearch)
  }, [activeNav, productionQueue, shippingQueue, completedQueue, activeOrdersList, matchesSearch])

  useEffect(() => {
    if (activeNav === 'custom_price') return
    if (currentList.length === 0) {
      setSelectedOrderId(null)
      return
    }
    if (!currentList.some(o => o.id === selectedOrderId)) {
      setSelectedOrderId(currentList[0].id)
    }
  }, [activeNav, currentList, selectedOrderId])

  const selectedOrder = activeOrdersList.find(o => o.id === selectedOrderId) || currentList[0] || null

  if (loading) return <PageLoader />

  if (!isStaff) {
    return (
      <div className="page active">
        <div className="container">
          <div className="empty-state">
            <Icon name="lock" size="xl" />
            <h3>Akses Terbatas (Khusus Staff &amp; Admin)</h3>
            <p>
              Dashboard Staff Produksi ini hanya dapat dibuka oleh akun Staff atau Admin.
            </p>
            <Link to="/?view=site" className="btn btn-primary">
              Kembali ke Beranda
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const pendingPriceRequests = priceRequests.filter(r => r.status === 'pending')
  const openSupportCount = supportTickets.filter(t => t.status === 'open').length
  const savedCustomPricesList = Object.entries(customPrices || {}).map(([key, val]) => ({ key, ...val }))

  const handleConfirmRequestPrice = async (req) => {
    const rawVal = priceInputs[req.id]
    const numPrice = Number(String(rawVal || '').replace(/\D/g, ''))
    if (!numPrice || numPrice < 1000) return
    await confirmCustomSizePrice({
      w: req.w,
      h: req.h,
      price: numPrice,
      confirmedBy: user?.email || 'Staff',
    })
    showToast(`Harga custom ${req.w}×${req.h} cm (${formatIDR(numPrice)}) dikonfirmasi!`)
  }

  const handleAddManualCustomPrice = async (e) => {
    e.preventDefault()
    const w = Number(manualCustomW)
    const h = Number(manualCustomH)
    const p = Number(String(manualCustomPrice).replace(/\D/g, ''))
    if (w < 20 || h < 20 || p < 1000) return
    await confirmCustomSizePrice({
      w,
      h,
      price: p,
      confirmedBy: user?.email || 'Staff',
    })
    setManualCustomW('')
    setManualCustomH('')
    setManualCustomPrice('')
    showToast(`Harga custom ${w}×${h} cm (${formatIDR(p)}) disimpan!`)
  }

  const staffName = profile?.full_name || user?.email?.split('@')[0] || 'Staff'
  const staffEmail = user?.email || ''
  const currentMeta = STAFF_NAV_GROUPS.flatMap(g => g.items).find(i => i.id === activeNav)

  const badgeForNav = (id) => {
    if (id === 'production') return productionQueue.length
    if (id === 'transactions') return awaitingPaymentOrders.length > 0 ? awaitingPaymentOrders.length : null
    if (id === 'shipping') return shippingQueue.length
    if (id === 'completed') return completedQueue.length
    if (id === 'support') return openSupportCount
    if (id === 'folders') return allDateKeys.length
    if (id === 'custom_price') return pendingPriceRequests.length
    if (id === 'discounts') return discountConfig?.globalSale?.enabled ? 'ON' : (discountConfig?.itemSales?.filter(s => s.enabled).length || null)
    if (id === 'coupons') return coupons.length
    return null
  }

  return (
    <div className="admin-os-shell">
      {mobileSidebarOpen && (
        <div className="admin-sidebar-backdrop" onClick={() => setMobileSidebarOpen(false)} />
      )}

      {/* ═══════════════════════════════════════════════════════════════
          LEFT SIDEBAR — CLEAN STAFF DASHBOARD NAVIGATION
      ═══════════════════════════════════════════════════════════════ */}
      <aside className={`admin-sidebar ${mobileSidebarOpen ? 'open' : ''}`}>
        <div className="admin-sidebar-brand">
          <div className="admin-sidebar-logo staff-logo">
            <Icon name="shieldCheck" size="md" />
          </div>
          <div>
            <strong>{siteText?.brandName || 'CetakBanner'}</strong>
            <span style={{ color: '#6ee7b7' }}>STAFF WORKSTATION</span>
          </div>
        </div>

        <nav className="admin-sidebar-nav">
          {STAFF_NAV_GROUPS.map(group => (
            <div key={group.group} className="admin-nav-group">
              <div className="admin-nav-group-label">{group.group}</div>
              {group.items.map(item => {
                const cnt = badgeForNav(item.id)
                const isWarn = (item.id === 'custom_price' || item.id === 'support' || item.id === 'transactions') && cnt > 0
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`admin-sidebar-link ${activeNav === item.id ? 'active' : ''}`}
                    onClick={() => {
                      setActiveNav(item.id)
                      setMobileSidebarOpen(false)
                    }}
                  >
                    <Icon name={item.icon} size="sm" />
                    <span className="link-label">{item.label}</span>
                    {cnt !== null && (
                      <span className={`sidebar-badge ${isWarn ? 'warn' : ''}`}>{cnt}</span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}

          <div className="admin-nav-group">
            <div className="admin-nav-group-label">NAVIGASI CEPAT</div>
            {isAdmin && (
              <Link to="/admin" className="admin-sidebar-link">
                <Icon name="shield" size="sm" />
                <span className="link-label">Dashboard Admin</span>
              </Link>
            )}
            <Link
              to="/?view=site"
              className="admin-sidebar-link"
              onClick={() => {
                try {
                  sessionStorage.setItem('cetakbanner:staff_viewing_site', '1')
                  if (isAdmin) sessionStorage.setItem('cetakbanner:admin_viewing_site', '1')
                } catch { /* ignore */ }
              }}
            >
              <Icon name="externalLink" size="sm" />
              <span className="link-label">Buka Situs Pelanggan</span>
            </Link>
          </div>
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-user-pill">
            <div className="admin-user-avatar staff-avatar">{staffName.charAt(0).toUpperCase()}</div>
            <div className="admin-user-meta">
              <strong>{staffName}</strong>
              <span>{staffEmail}</span>
            </div>
          </div>
          <button
            type="button"
            className="admin-logout-btn"
            onClick={async () => {
              await signOut()
              navigate('/login')
            }}
          >
            <Icon name="logOut" size="sm" /> Keluar
          </button>
        </div>
      </aside>

      {/* ═══════════════════════════════════════════════════════════════
          MAIN WORKSPACE (TOPBAR + STATION CONTENT)
      ═══════════════════════════════════════════════════════════════ */}
      <div className="admin-os-main">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              type="button"
              className="admin-mobile-menu-btn"
              onClick={() => setMobileSidebarOpen(v => !v)}
              aria-label="Toggle Menu Staff"
            >
              <Icon name="grid" size="md" />
            </button>
            <div>
              <div className="admin-topbar-crumb">Staff Dashboard / {currentMeta?.label}</div>
              <h2>{currentMeta?.label}</h2>
            </div>
          </div>

          <div className="admin-topbar-actions">
            {pendingPriceRequests.length > 0 && activeNav !== 'custom_price' && staffPermissions?.confirm_custom_price !== false && (
              <button
                type="button"
                className="staff-topbar-alert-pill"
                onClick={() => setActiveNav('custom_price')}
              >
                <Icon name="zap" size="sm" />
                <span>{pendingPriceRequests.length} Cek Harga Baru</span>
              </button>
            )}

            <div className="staff-ws-search">
              <input
                type="text"
                className="form-input"
                placeholder="Cari kode / pelanggan..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>

            <button
              type="button"
              className={`btn btn-sm ${effectiveShowDemo ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setShowDemo(v => !v)}
            >
              <Icon name="layers" size="sm" />
              {orders.length === 0 ? 'Mode Demo' : showDemo ? 'Tutup Demo' : 'Contoh'}
            </button>

            <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
              <Icon name="refreshCw" size="sm" /> Refresh
            </button>
          </div>
        </header>

        {toastMsg && (
          <div className="admin-os-toast success">
            <Icon name="checkCircle" size="sm" />
            <span>{toastMsg}</span>
          </div>
        )}

        <main className="admin-os-body">
          {error && (
            <div className="login-error" style={{ marginBottom: 16 }}>
              <Icon name="x" size="sm" />
              <span>{error}</span>
            </div>
          )}

          {/* -----------------------------------------------------------
              STATION 1 / 2 / 3: CLEAN MASTER-DETAIL ORDER DASHBOARD
          ----------------------------------------------------------- */}
          {(activeNav === 'production' || activeNav === 'shipping' || activeNav === 'completed') && (
            <>
              {/* Clean 3-Card KPI Strip matching Admin Dashboard feel */}
              {activeNav === 'production' && (
                <div className="admin-kpi-strip staff-kpi-3">
                  <div className="admin-kpi-card">
                    <div className="admin-kpi-icon purple"><Icon name="printer" size="md" /></div>
                    <div>
                      <div className="admin-kpi-val">{productionQueue.length} Order</div>
                      <div className="admin-kpi-lbl">Antrean Produksi Aktif</div>
                    </div>
                  </div>
                  <div className="admin-kpi-card">
                    <div className="admin-kpi-icon amber"><Icon name="zap" size="md" /></div>
                    <div>
                      <div className="admin-kpi-val">
                        {productionQueue.filter(o => o.turnaround === 'same_day').length} Urgent
                      </div>
                      <div className="admin-kpi-lbl">Prioritas Same-Day</div>
                    </div>
                  </div>
                  <div className="admin-kpi-card">
                    <div className="admin-kpi-icon blue"><Icon name="layers" size="md" /></div>
                    <div>
                      <div className="admin-kpi-val">
                        {productionQueue.reduce((a, o) => a + (Number(o.quantity) || 1), 0)} Pcs
                      </div>
                      <div className="admin-kpi-lbl">Total Banner Dicetak</div>
                    </div>
                  </div>
                </div>
              )}

              {activeNav === 'production' && awaitingPaymentOrders.length > 0 && (
                <div className="mt-queue-gate-banner">
                  <div className="mt-queue-gate-left">
                    <Icon name="clock" size="sm" />
                    <span>
                      <strong>{awaitingPaymentOrders.length} pesanan baru</strong> sedang dalam tahap{' '}
                      <em>Menunggu Pembayaran / Pembayaran Tertunda</em> dan ditahan otomatis di luar Antrean Cetak sampai lunas.
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setActiveNav('transactions')}
                  >
                    Monitor Pembayaran <Icon name="arrowRight" size="sm" />
                  </button>
                </div>
              )}

              <div className="staff-ws-split">
                <div className="staff-ws-queue">
                  {currentList.length === 0 ? (
                    <div className="empty-state" style={{ margin: 0 }}>
                      <Icon name={activeNav === 'shipping' ? 'truck' : 'checkCircle'} size="xl" />
                      <h3>
                        {activeNav === 'production'
                          ? 'Antrean cetak bersih!'
                          : activeNav === 'shipping'
                            ? 'Belum ada pengiriman aktif'
                            : 'Belum ada pesanan selesai'}
                      </h3>
                      <p>Pesanan yang sesuai akan muncul otomatis di sini.</p>
                    </div>
                  ) : (
                    currentList.map(order => (
                      <CleanQueueRow
                        key={order.id}
                        order={order}
                        isSelected={selectedOrder?.id === order.id}
                        onSelect={setSelectedOrderId}
                        permissions={staffPermissions}
                        onQuickAdvance={handleQuickAdvance}
                        busyOrderId={busyOrderId}
                      />
                    ))
                  )}
                </div>

                <div className="staff-ws-inspector">
                  <OrderInspectorPanel
                    order={selectedOrder}
                    permissions={staffPermissions}
                    onRefresh={handleRefreshOrDemoMutate}
                    onQuickAdvance={handleQuickAdvance}
                    busyOrderId={busyOrderId}
                  />
                </div>
              </div>
            </>
          )}

          {/* -----------------------------------------------------------
              STATION 4: DAILY DRIVE FOLDERS (.TXT + IMAGE ARCHIVE)
          ----------------------------------------------------------- */}
          {activeNav === 'folders' && (
            <>
              <div className="admin-cms-card" style={{ marginBottom: 16 }}>
                <div className="admin-cms-card-head" style={{ marginBottom: driveHealth || driveHealthErr ? 14 : 0 }}>
                  <div>
                    <h3><Icon name="cloud" size="sm" /> Diagnosa Sistem Google Drive (5 TB) &amp; Supabase</h3>
                    <p>Cek koneksi environment Vercel, kolom database Supabase, bucket `designs`, OAuth token, dan akses folder `Antrean Cetak`.</p>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={checkingDrive}
                      onClick={() => handleRunDriveHealth(false)}
                    >
                      <Icon name="refreshCw" size="sm" />
                      {checkingDrive ? 'Mengecek...' : 'Cek Koneksi'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={checkingDrive}
                      onClick={() => handleRunDriveHealth(true)}
                      title="Sekaligus mengetes buat & hapus 1 file tes sementara di folder Google Drive"
                    >
                      <Icon name="zap" size="sm" />
                      {checkingDrive ? 'Mengetes...' : 'Tes Lengkap (Tulis & Hapus Drive)'}
                    </button>
                  </div>
                </div>

                {driveHealthErr && (
                  <div className="login-error" style={{ marginBottom: 0 }}>
                    <Icon name="alertTriangle" size="sm" />
                    <span>{driveHealthErr}</span>
                  </div>
                )}

                {driveHealth && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {[
                      ['env', 'Vercel Environment Variables'],
                      ['supabaseDb', 'Supabase Orders & Kolom Drive'],
                      ['supabaseStorage', 'Supabase Storage Bucket (designs)'],
                      ['googleOAuth', 'Google OAuth Refresh Token'],
                      ['googleDriveFolder', 'Folder Root Google Drive'],
                      ...(driveHealth.checks?.googleDriveWriteTest ? [['googleDriveWriteTest', 'Tes Tulis & Hapus File Drive']] : []),
                    ].map(([key, label]) => {
                      const item = driveHealth.checks?.[key]
                      if (!item) return null
                      return (
                        <div
                          key={key}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12,
                            padding: '10px 12px',
                            borderRadius: 8,
                            border: '1px solid var(--border)',
                            background: 'rgba(255,255,255,0.02)',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span className={`badge badge-sm ${item.ok ? 'badge-green' : 'badge-red'}`}>
                              {item.ok ? 'OK ✓' : 'GAGAL'}
                            </span>
                            <strong style={{ fontSize: 13 }}>{label}</strong>
                          </div>
                          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{item.message}</span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="staff-ws-split">
              <div className="staff-ws-queue">
                <div className="staff-date-filter-bar" style={{ marginBottom: 12 }}>
                  <span className="staff-date-filter-label">
                    <Icon name="calendar" size="sm" /> Folder Tanggal:
                  </span>
                  <div className="staff-date-pills">
                    <button
                      type="button"
                      className={`staff-date-pill ${selectedDate === 'all' ? 'active' : ''}`}
                      onClick={() => setSelectedDate('all')}
                    >
                      Semua ({activeOrdersList.length})
                    </button>
                    {allDateKeys.map(dKey => (
                      <button
                        key={dKey}
                        type="button"
                        className={`staff-date-pill ${selectedDate === dKey ? 'active' : ''}`}
                        onClick={() => setSelectedDate(dKey)}
                      >
                        <Icon name="folder" size="sm" /> {dKey}
                      </button>
                    ))}
                  </div>
                </div>

                {archiveGroupedByDate.length === 0 ? (
                  <div className="empty-state" style={{ margin: 0 }}>
                    <Icon name="folder" size="xl" />
                    <h3>Folder tanggal kosong</h3>
                  </div>
                ) : (
                  archiveGroupedByDate.map(([dateKey, dayOrders]) => {
                    const isCollapsed = Boolean(collapsedDates[dateKey])
                    const totalPcs = dayOrders.reduce((acc, o) => acc + (Number(o.quantity) || 1), 0)
                    return (
                      <div key={dateKey} className="staff-date-group" style={{ marginBottom: 12 }}>
                        <div
                          className="staff-date-header"
                          onClick={() => setCollapsedDates(prev => ({ ...prev, [dateKey]: !prev[dateKey] }))}
                        >
                          <div className="staff-date-header-left">
                            <div className="staff-date-folder-badge">
                              <Icon name="folder" size="sm" />
                              <span>{dateKey}</span>
                            </div>
                            <div>
                              <h3 className="staff-date-title">{formatReadableDateHeader(dateKey)}</h3>
                              <p className="staff-date-sub">
                                <code>/CetakBanner/{dateKey}/</code> • {dayOrders.length} Folder ({totalPcs} Pcs)
                              </p>
                            </div>
                          </div>
                          <button type="button" className="staff-collapse-btn">
                            <Icon name="chevronDown" size="sm" />
                          </button>
                        </div>

                        {!isCollapsed && (
                          <div className="staff-date-orders-list" style={{ padding: 12, gap: 10 }}>
                            {dayOrders.map(order => (
                              <CleanQueueRow
                                key={order.id}
                                order={order}
                                isSelected={selectedOrder?.id === order.id}
                                onSelect={setSelectedOrderId}
                                permissions={staffPermissions}
                                onQuickAdvance={handleQuickAdvance}
                                busyOrderId={busyOrderId}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>

              <div className="staff-ws-inspector">
                <OrderInspectorPanel
                  order={selectedOrder}
                  permissions={staffPermissions}
                  onRefresh={handleRefreshOrDemoMutate}
                  onQuickAdvance={handleQuickAdvance}
                  busyOrderId={busyOrderId}
                />
              </div>
            </div>
            </>
          )}

          {/* -----------------------------------------------------------
              STATION 5: CUSTOM SIZE CHECK PRICE DASHBOARD
          ----------------------------------------------------------- */}
          {activeNav === 'custom_price' && (
            staffPermissions?.confirm_custom_price === false ? (
              <div className="empty-state">
                <Icon name="lock" size="xl" />
                <h3>Izin Konfirmasi Harga Custom Dinonaktifkan</h3>
                <p>Hubungi Admin jika Anda memerlukan akses untuk menyetujui harga ukuran custom.</p>
              </div>
            ) : (
              <div className="admin-clean-split">
                <div className="admin-cms-card">
                  <div className="admin-cms-card-head">
                    <div>
                      <h3><Icon name="zap" size="sm" /> Permintaan Pelanggan ({pendingPriceRequests.length})</h3>
                      <p>Masukkan harga untuk ukuran custom yang diajukan pelanggan.</p>
                    </div>
                  </div>

                  {pendingPriceRequests.length === 0 ? (
                    <div className="admin-cms-empty">
                      Tidak ada permintaan cek harga yang menunggu saat ini.
                    </div>
                  ) : (
                    <div className="admin-staff-list">
                      {pendingPriceRequests.map(req => (
                        <div key={req.id} className="scp-request-card">
                          <div className="scp-req-top">
                            <span className="scp-req-dim">{req.w} × {req.h} cm</span>
                            <span className="badge badge-yellow badge-sm">Menunggu</span>
                          </div>
                          <div className="scp-req-meta">
                            <div><strong>{req.userName}</strong> ({req.userEmail})</div>
                            <div>{((req.w * req.h) / 10000).toFixed(2)} m² • {formatDateTime(req.createdAt)}</div>
                          </div>
                          <div className="scp-req-actions">
                            <div className="scp-price-field">
                              <span className="scp-rp-prefix">Rp</span>
                              <input
                                type="number"
                                min="1000"
                                step="1000"
                                className="form-input"
                                placeholder="185000"
                                value={priceInputs[req.id] || ''}
                                onChange={e => setPriceInputs(prev => ({ ...prev, [req.id]: e.target.value }))}
                              />
                            </div>
                            <button type="button" className="btn btn-green btn-sm" onClick={() => handleConfirmRequestPrice(req)}>
                              <Icon name="check" size="sm" /> Konfirmasi
                            </button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => dismissPriceRequest(req.id)}>
                              <Icon name="x" size="sm" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="admin-cms-card">
                  <div className="admin-cms-card-head">
                    <div>
                      <h3><Icon name="shieldCheck" size="sm" /> Memori Harga Custom Otomatis ({savedCustomPricesList.length})</h3>
                      <p>Pelanggan dengan dimensi berikut langsung mendapat harga otomatis.</p>
                    </div>
                  </div>

                  <form onSubmit={handleAddManualCustomPrice} className="admin-custom-quick-bar">
                    <div className="admin-custom-dim-inputs">
                      <input
                        type="number"
                        min="20"
                        max="600"
                        placeholder="L (cm)"
                        value={manualCustomW}
                        onChange={e => setManualCustomW(e.target.value)}
                        required
                      />
                      <span>×</span>
                      <input
                        type="number"
                        min="20"
                        max="600"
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
                    <div className="admin-cms-empty">Belum ada ukuran custom tersimpan.</div>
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
                                Oleh {item.confirmedBy || 'Staff'} • {formatDateTime(item.confirmedAt)}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          )}

          {/* -----------------------------------------------------------
              STATION 6: LIVE CUSTOMER SERVICE INBOX
          ----------------------------------------------------------- */}
          {activeNav === 'support' && (
            staffPermissions?.handle_support === false ? (
              <div className="empty-state">
                <Icon name="lock" size="xl" />
                <h3>Izin Customer Service Dinonaktifkan</h3>
                <p>Hubungi Admin jika Anda memerlukan akses untuk membalas chat pelanggan.</p>
              </div>
            ) : (
              <StaffSupportInbox
                tickets={supportTickets}
                tableMissing={supportTableMissing}
                orders={activeOrdersList}
                search={search}
                onRefreshTickets={loadSupportTickets}
                showToast={showToast}
                onSelectOrderInProduction={(ord) => {
                  setSelectedOrderId(ord.id)
                  if (['ready', 'shipped', 'delivered'].includes(ord.status)) setActiveNav('shipping')
                  else if (['completed', 'cancelled'].includes(ord.status)) setActiveNav('completed')
                  else setActiveNav('production')
                }}
              />
            )
          )}

          {/* -----------------------------------------------------------
              STATION 7 & 8: DISKON GLOBAL / ITEM SALE & GENERATE KUPON
              (Requires Admin permission: manage_discounts)
          ----------------------------------------------------------- */}
          {(activeNav === 'discounts' || activeNav === 'coupons') && (
            staffPermissions?.manage_discounts !== true ? (
              <div className="empty-state">
                <Icon name="lock" size="xl" />
                <h3>Izin Kelola Diskon &amp; Kupon Dinonaktifkan</h3>
                <p>
                  Minta Admin mengaktifkan izin <strong>Diskon &amp; Kupon</strong> (<code>manage_discounts</code>) pada akun Anda untuk mengatur sale toko, diskon item, dan generate kupon.
                </p>
              </div>
            ) : (
              <DiscountCouponStudio
                mode={activeNav === 'coupons' ? 'coupons' : 'discounts'}
                showToast={showToast}
              />
            )
          )}

          {/* -----------------------------------------------------------
              STATION 9: TRANSAKSI & PEMBAYARAN MIDTRANS MONITOR
          ----------------------------------------------------------- */}
          {activeNav === 'transactions' && (() => {
            const nonDemoOrders = activeOrdersList.filter(o => !o.isDemo && matchesSearch(o))
            const paidCount = nonDemoOrders.filter(o => isOrderPaid(o)).length
            const pendingCount = nonDemoOrders.filter(o => !isOrderPaid(o) && o.payment_status === 'pembayaran_tertunda').length
            const waitingCount = nonDemoOrders.filter(o => !isOrderPaid(o) && (!o.payment_status || o.payment_status === 'menunggu_pembayaran')).length
            const paidTotal = nonDemoOrders.filter(o => isOrderPaid(o)).reduce((s, o) => s + (Number(o.total) || 0), 0)

            const filteredTx = nonDemoOrders.filter(o => {
              const effStatus = isOrderPaid(o) ? 'pembayaran_berhasil' : (o.payment_status || 'menunggu_pembayaran')
              if (txFilter !== 'all' && effStatus !== txFilter) return false
              return true
            })

            const handleStaffSyncPayment = async (ord) => {
              if (syncingPaymentCode) return
              setSyncingPaymentCode(ord.order_code)
              try {
                const res = await checkMidtransPaymentStatus(ord.order_code)
                const stMeta = getPaymentStatusMeta(res.payment_status)
                showToast(`#${ord.order_code} → ${stMeta.label}`)
                await load()
              } catch (err) {
                setError(err.message || 'Gagal mengecek status pembayaran ke Midtrans.')
              } finally {
                setSyncingPaymentCode('')
              }
            }

            return (
              <div className="mt-staff-tx-wrap">
                <div className="admin-kpi-strip staff-kpi-3" style={{ marginBottom: 18 }}>
                  <div className="admin-kpi-card">
                    <div className="admin-kpi-icon green"><Icon name="checkCircle" size="md" /></div>
                    <div>
                      <div className="admin-kpi-val">{formatIDR(paidTotal)}</div>
                      <div className="admin-kpi-lbl">{paidCount} Pembayaran Berhasil</div>
                    </div>
                  </div>
                  <div className="admin-kpi-card">
                    <div className="admin-kpi-icon amber"><Icon name="clock" size="md" /></div>
                    <div>
                      <div className="admin-kpi-val">{pendingCount} Tertunda</div>
                      <div className="admin-kpi-lbl">Kode Bayar Aktif</div>
                    </div>
                  </div>
                  <div className="admin-kpi-card">
                    <div className="admin-kpi-icon purple"><Icon name="creditCard" size="md" /></div>
                    <div>
                      <div className="admin-kpi-val">{waitingCount} Menunggu</div>
                      <div className="admin-kpi-lbl">Belum Membuat Kode Bayar</div>
                    </div>
                  </div>
                </div>

                <div className="admin-cms-card">
                  <div className="admin-cms-card-head">
                    <div>
                      <h3><Icon name="creditCard" size="sm" /> Monitor Pembayaran &amp; Gate Antrean Cetak</h3>
                      <p>Pesanan baru otomatis masuk ke <strong>Antrean Cetak</strong> setelah status mencapai <strong>Pembayaran Berhasil</strong>.</p>
                    </div>
                  </div>

                  <div className="admin-subtab-group" style={{ marginBottom: 16 }}>
                    {[
                      { id: 'all', label: `Semua (${nonDemoOrders.length})` },
                      { id: 'menunggu_pembayaran', label: `Menunggu Pembayaran (${waitingCount})` },
                      { id: 'pembayaran_tertunda', label: `Pembayaran Tertunda (${pendingCount})` },
                      { id: 'pembayaran_berhasil', label: `Pembayaran Berhasil (${paidCount})` },
                    ].map(tab => (
                      <button
                        key={tab.id}
                        type="button"
                        className={`admin-subtab-btn ${txFilter === tab.id ? 'active' : ''}`}
                        onClick={() => setTxFilter(tab.id)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {filteredTx.length === 0 ? (
                    <div className="admin-cms-empty">Tidak ada transaksi pada kategori ini.</div>
                  ) : (
                    <div className="mt-tx-admin-table">
                      {filteredTx.map(ord => {
                        const effStatus = isOrderPaid(ord) ? 'pembayaran_berhasil' : (ord.payment_status || 'menunggu_pembayaran')
                        const pMeta = getPaymentStatusMeta(effStatus)
                        const mMeta = getPaymentMethodMeta(ord.payment_method)
                        return (
                          <div key={ord.id} className="mt-tx-admin-row">
                            <div className="mt-tx-admin-main">
                              <div className="mt-tx-admin-top">
                                <strong>#{ord.order_code}</strong>
                                <span className={`badge badge-sm ${pMeta.badge}`}>{pMeta.label}</span>
                                {ord.payment_method && <PaymentMethodLogo method={ord.payment_method} size="xs" />}
                                {mMeta && <span className="mt-method-mini-pill">{mMeta.shortCode}</span>}
                                {ord.payment_mode && (
                                  <span className={`mt-env-mini-pill ${ord.payment_mode}`}>
                                    {ord.payment_mode.toUpperCase()}
                                  </span>
                                )}
                                {ord.status === 'cancelled' && (
                                  <span className="badge badge-sm badge-red">Order Batal</span>
                                )}
                              </div>
                              <div className="mt-tx-admin-sub">
                                <span>{ord.contact?.full_name || 'Pelanggan'}</span>
                                <span>•</span>
                                <span>Banner {ord.width_cm}×{ord.height_cm} cm ({ord.quantity} Pcs)</span>
                                <span>•</span>
                                <span>{formatDateTime(ord.created_at)}</span>
                                {ord.midtrans_order_id && (
                                  <>
                                    <span>•</span>
                                    <code>Ref: {ord.midtrans_order_id}</code>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="mt-tx-admin-right">
                              <strong>{formatIDR(ord.total)}</strong>
                              {ord.midtrans_order_id && effStatus !== 'pembayaran_berhasil' && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={syncingPaymentCode === ord.order_code}
                                  onClick={() => handleStaffSyncPayment(ord)}
                                >
                                  <Icon name="refreshCw" size="sm" />
                                  {syncingPaymentCode === ord.order_code ? 'Mengecek...' : 'Cek Midtrans'}
                                </button>
                              )}
                              {effStatus === 'pembayaran_berhasil' && ACTIVE_PROD_STATUSES.includes(ord.status) && (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => {
                                    setSelectedOrderId(ord.id)
                                    setActiveNav('production')
                                  }}
                                >
                                  Buka di Cetak <Icon name="arrowRight" size="sm" />
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )
          })()}
        </main>
      </div>
    </div>
  )
}
