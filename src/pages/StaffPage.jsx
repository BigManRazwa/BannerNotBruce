import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../components/Icons'
import { PageLoader } from '../components/RequireAuth'
import { useAuth } from '../context/AuthContext'
import { useOrder, formatIDR } from '../context/OrderContext'
import {
  listAllOrders,
  updateOrderStatus,
  deleteOrder,
  getDesignUrl,
  subscribeToAllOrders,
  buildArrivalConfirmationEmail,
} from '../lib/orders'
import {
  ORDER_STAGES,
  STATUS_META,
  ALL_STATUSES,
  stageIndex,
  turnaroundLabel,
  formatDateTime,
} from '../lib/orderStatus'

const FILTER_TABS = [
  { key: 'all', label: 'Semua' },
  { key: 'received', label: 'Diterima' },
  { key: 'preflight', label: 'Preflight' },
  { key: 'printing', label: 'Sedang Dicetak' },
  { key: 'finishing', label: 'Finishing' },
  { key: 'ready', label: 'Siap Dikirim' },
  { key: 'shipped', label: 'Sedang Dikirim' },
  { key: 'delivered', label: 'Tiba di Lokasi (Konfirmasi)' },
  { key: 'completed', label: 'Selesai' },
  { key: 'cancelled', label: 'Dibatalkan' },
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
    <text x="300" y="145" text-anchor="middle" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="34" font-weight="800">${title}</text>
    <text x="300" y="190" text-anchor="middle" fill="#e9d5ff" font-family="Inter, Arial, sans-serif" font-size="18" font-weight="600">${subtitle}</text>
    <rect x="210" y="225" width="180" height="40" rx="20" fill="rgba(0,0,0,0.45)" stroke="rgba(255,255,255,0.4)"/>
    <text x="300" y="250" text-anchor="middle" fill="#ffffff" font-family="monospace" font-size="15" font-weight="700">${dims}</text>
  </svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

const DEMO_ORDERS = [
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

function StaffOrderFolderCard({ order, dateKey, permissions, onRefresh }) {
  const navigate = useNavigate()
  const [expanded, setExpanded] = useState(true)
  const [showFullTxt, setShowFullTxt] = useState(false)
  const [copiedTxt, setCopiedTxt] = useState(false)
  const [copiedConfirmLink, setCopiedConfirmLink] = useState(false)
  const [emailSentToast, setEmailSentToast] = useState(false)
  const [note, setNote] = useState('')
  const [busyStatus, setBusyStatus] = useState(null)
  const [error, setError] = useState('')
  const [designUrl, setDesignUrl] = useState(order.demo_image_url || null)
  const [loadingImg, setLoadingImg] = useState(false)

  const canManageOrders = permissions?.manage_orders !== false
  const canDownloadFiles = permissions?.download_files !== false
  const canDeleteOrders = Boolean(permissions?.delete_orders)

  const meta = STATUS_META[order.status] || STATUS_META.received
  const currentIdx = stageIndex(order.status)
  const isCancelled = order.status === 'cancelled'
  const isCompleted = order.status === 'completed'
  const folderName = getOrderFolderName(order)
  const txtFileName = `detail-pesanan-${order.order_code}.txt`
  const imgFileName = order.design_name || `desain-${order.order_code}-${order.width_cm}x${order.height_cm}cm.jpg`
  const txtContent = useMemo(() => buildOrderDescriptionTxt(order), [order])
  const emailData = useMemo(() => buildArrivalConfirmationEmail(order), [order])

  useEffect(() => {
    if (order.demo_image_url) {
      setDesignUrl(order.demo_image_url)
      return
    }
    if (!order.design_path) return
    let cancelled = false
    setLoadingImg(true)
    getDesignUrl(order.design_path)
      .then(url => {
        if (!cancelled && url) setDesignUrl(url)
      })
      .finally(() => {
        if (!cancelled) setLoadingImg(false)
      })
    return () => { cancelled = true }
  }, [order.design_path, order.demo_image_url])

  let nextStageKey = null
  let nextStageLabel = null
  if (!isCancelled && !isCompleted) {
    if (order.status === 'ready') {
      nextStageKey = 'shipped'
      nextStageLabel = 'Kirim Pesanan (Sedang Dikirim)'
    } else if (order.status === 'shipped') {
      nextStageKey = 'delivered'
      nextStageLabel = 'Tiba di Lokasi & Minta Konfirmasi Customer'
    } else if (order.status === 'delivered') {
      nextStageKey = 'completed'
      nextStageLabel = 'Konfirmasi Selesai'
    } else if (currentIdx >= 0 && currentIdx < ORDER_STAGES.length - 1) {
      nextStageKey = ORDER_STAGES[currentIdx + 1].key
      nextStageLabel = ORDER_STAGES[currentIdx + 1].title
    }
  }

  const handleStatusChange = async (targetStatus, customNote = null) => {
    if (!canManageOrders) {
      setError('Akun Staff Anda tidak memiliki izin untuk mengubah status pesanan.')
      return
    }
    const finalNote = customNote !== null ? customNote : note
    if (order.isDemo) {
      onRefresh(order.id, targetStatus, finalNote)
      setNote('')
      if (targetStatus === 'delivered') {
        setEmailSentToast(true)
        setTimeout(() => setEmailSentToast(false), 4000)
      }
      return
    }
    if (busyStatus || targetStatus === order.status) return
    setBusyStatus(targetStatus)
    setError('')
    try {
      await updateOrderStatus(order.id, targetStatus, finalNote)
      setNote('')
      if (targetStatus === 'delivered') {
        setEmailSentToast(true)
        setTimeout(() => setEmailSentToast(false), 4000)
      }
      await onRefresh()
    } catch (err) {
      setError(err.message || 'Gagal memperbarui status.')
    } finally {
      setBusyStatus(null)
    }
  }

  const handleArrivedAndNotify = async () => {
    await handleStatusChange(
      'delivered',
      note?.trim() || `Pesanan tiba di lokasi pelanggan — notifikasi konfirmasi dikirim ke ${order.contact?.email || 'pelanggan'}`
    )
    if (emailData.mailtoUrl) {
      window.open(emailData.mailtoUrl, '_blank')
    }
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
    setBusyStatus('delete')
    setError('')
    try {
      await deleteOrder(order.id, order.design_path)
      await onRefresh()
    } catch (err) {
      setError(err.message || 'Gagal menghapus pesanan.')
      setBusyStatus(null)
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

  const handleOpenDesign = () => {
    if (!designUrl || !canDownloadFiles) return
    window.open(designUrl, '_blank', 'noopener,noreferrer')
  }

  const contact = order.contact || {}
  const cleanPhone = (contact.phone || '').replace(/\D/g, '').replace(/^0/, '62')
  const waUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
        order.status === 'delivered'
          ? `Halo ${contact.full_name || ''}, pesanan CetakBanner *${order.order_code}* telah tiba di lokasi Anda. Mohon konfirmasi penerimaan barang melalui tautan ini: ${emailData.confirmUrl}`
          : `Halo ${contact.full_name || ''}, update pesanan CetakBanner *${order.order_code}*: status saat ini *${meta.label}*.`
      )}`
    : null

  const turnaroundBadge =
    order.turnaround === 'same_day'
      ? 'badge-red'
      : order.turnaround === 'express'
      ? 'badge-yellow'
      : 'badge-blue'

  const latestEvent = order.order_events?.[order.order_events.length - 1]

  return (
    <div className={`staff-order-folder ${expanded ? 'expanded' : ''}`}>
      <div className="staff-order-folder-bar" onClick={() => setExpanded(v => !v)}>
        <div className="staff-folder-left">
          <span className="staff-folder-icon">
            <Icon name="folder" size="md" />
          </span>
          <div className="staff-folder-title-wrap">
            <div className="staff-folder-name-row">
              <span className="staff-folder-name">{folderName}</span>
              <span className={`badge ${meta.badge}`}>{meta.label}</span>
              <span className={`badge badge-sm ${turnaroundBadge}`}>{turnaroundLabel(order.turnaround)}</span>
              {order.isDemo && <span className="badge badge-sm badge-purple">Contoh Order</span>}
            </div>
            <div className="staff-folder-meta-row">
              <span>
                <Icon name="clock" size="sm" /> Ditambahkan: <strong>{formatDateTime(order.created_at)}</strong>
              </span>
              <span>•</span>
              <span>
                Ukuran: <strong>{order.width_cm} × {order.height_cm} cm</strong> ({order.quantity} Pcs)
              </span>
              <span>•</span>
              <span>
                Path Drive: <code>/{dateKey}/{folderName}/</code>
              </span>
            </div>
          </div>
        </div>

        <div className="staff-folder-right" onClick={e => e.stopPropagation()}>
          <div className="admin-order-total">{formatIDR(order.total)}</div>
          {!order.isDemo && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => navigate(`/pesanan/${order.order_code}`)}
              title="Lihat halaman tracking pelanggan"
            >
              <Icon name="eye" size="sm" /> Tracking
            </button>
          )}
          <button
            type="button"
            className="staff-collapse-btn"
            onClick={() => setExpanded(v => !v)}
            title={expanded ? 'Tutup Folder' : 'Buka Folder'}
          >
            <Icon name="chevronDown" size="sm" />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="staff-order-folder-body">
          <div className="admin-stage-track">
            {ORDER_STAGES.map((stage, idx) => {
              const done = !isCancelled && (isCompleted || idx < currentIdx)
              const active = !isCancelled && !isCompleted && idx === currentIdx
              return (
                <button
                  key={stage.key}
                  type="button"
                  disabled={!!busyStatus || !canManageOrders}
                  onClick={() => handleStatusChange(stage.key)}
                  className={`admin-stage-step ${done ? 'done' : ''} ${active ? 'active' : ''}`}
                  title={`Ubah status ke: ${stage.title}`}
                >
                  <span className="admin-stage-num">
                    {done ? <Icon name="check" size="sm" /> : idx + 1}
                  </span>
                  <span className="admin-stage-name">{stage.title}</span>
                </button>
              )
            })}
          </div>

          {['ready', 'shipped', 'delivered', 'completed'].includes(order.status) && (
            <div className={`staff-delivery-flow-card status-${order.status}`}>
              <div className="staff-delivery-flow-top">
                <div className="staff-delivery-title">
                  <Icon name={order.status === 'completed' ? 'checkCircle' : 'truck'} size="md" />
                  <div>
                    <h4>
                      {order.status === 'ready' && 'Pesanan Siap Dikirim ke Lokasi Pelanggan'}
                      {order.status === 'shipped' && 'Sedang Dikirim — Konfirmasi Jika Sudah Tiba di Lokasi Pelanggan'}
                      {order.status === 'delivered' && 'Barang Tiba di Lokasi — Menunggu Konfirmasi Penerimaan dari Pelanggan'}
                      {order.status === 'completed' && 'Selesai — Barang Telah Dikonfirmasi di Tangan Pelanggan'}
                    </h4>
                    <p>
                      Alur Pengiriman: <strong>Dikirim</strong> &rarr; <strong>Tiba di Lokasi Customer</strong> &rarr; <strong>Notifikasi Email Terkirim</strong> &rarr; <strong>Konfirmasi Customer</strong> &rarr; <strong>Selesai</strong>
                    </p>
                  </div>
                </div>

                {canManageOrders && (
                  <div className="staff-delivery-actions">
                    {order.status === 'ready' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!!busyStatus}
                        onClick={() => handleStatusChange('shipped', 'Pesanan diserahkan ke kurir dan sedang menuju lokasi pelanggan')}
                      >
                        <Icon name="truck" size="sm" /> Tandai Sedang Dikirim
                      </button>
                    )}

                    {order.status === 'shipped' && (
                      <button
                        type="button"
                        className="btn btn-green btn-sm"
                        disabled={!!busyStatus}
                        onClick={handleArrivedAndNotify}
                      >
                        <Icon name="mail" size="sm" /> Tiba di Lokasi &amp; Kirim Email Konfirmasi
                      </button>
                    )}

                    {order.status === 'delivered' && (
                      <>
                        {emailData.mailtoUrl && (
                          <a
                            href={emailData.mailtoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-primary btn-sm"
                          >
                            <Icon name="mail" size="sm" /> Kirim Email Konfirmasi ({contact.email})
                          </a>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={handleCopyConfirmLink}
                        >
                          <Icon name={copiedConfirmLink ? 'check' : 'copy'} size="sm" />
                          {copiedConfirmLink ? 'Link Tersalin!' : 'Salin Link Konfirmasi'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-green btn-sm"
                          disabled={!!busyStatus}
                          onClick={() => handleStatusChange('completed', 'Dikonfirmasi selesai (barang telah diterima pelanggan)')}
                        >
                          <Icon name="checkCircle" size="sm" /> Konfirmasi Selesai
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {(order.status === 'delivered' || emailSentToast) && (
                <div className="staff-email-confirm-preview">
                  <div className="email-preview-meta">
                    <span><Icon name="mail" size="sm" /> Tujuan Email: <strong>{contact.email || '—'}</strong></span>
                    <span>•</span>
                    <span>Link Konfirmasi Pelanggan: <code>{emailData.confirmUrl}</code></span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="staff-drive-files-grid">
            <div className="staff-file-card txt-file-card">
              <div className="staff-file-card-header">
                <div className="staff-file-title">
                  <div className="staff-file-badge txt">
                    <Icon name="fileText" size="sm" />
                  </div>
                  <div>
                    <div className="staff-file-name">{txtFileName}</div>
                    <div className="staff-file-sub">File Teks Deskripsi Pesanan &amp; Alamat Pengiriman</div>
                  </div>
                </div>
                {canDownloadFiles && (
                  <div className="staff-file-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyTxt}>
                      <Icon name={copiedTxt ? 'check' : 'copy'} size="sm" />
                      {copiedTxt ? 'Tersalin!' : 'Salin'}
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={handleDownloadTxt}>
                      <Icon name="download" size="sm" /> Download .txt
                    </button>
                  </div>
                )}
              </div>

              <div className="staff-txt-highlights">
                <div className="txt-hl-item">
                  <span>Pemesan:</span>
                  <strong>{contact.full_name || '—'}{contact.company ? ` (${contact.company})` : ''}</strong>
                </div>
                <div className="txt-hl-item">
                  <span>Kontak WA:</span>
                  <strong>{contact.phone || '—'} • {contact.email || '—'}</strong>
                </div>
                <div className="txt-hl-item">
                  <span>Alamat:</span>
                  <strong>
                    {contact.address || '—'}
                    {contact.city ? `, ${contact.city}` : ''}
                    {contact.province ? `, ${contact.province}` : ''} {contact.postal_code || ''}
                  </strong>
                </div>
                <div className="txt-hl-item">
                  <span>Spesifikasi:</span>
                  <strong>{order.width_cm}×{order.height_cm} cm • {order.material} • {order.grommet}</strong>
                </div>
                {order.production_notes && (
                  <div className="admin-prod-note" style={{ marginTop: 4 }}>
                    <strong>Catatan Cetak Pelanggan:</strong> {order.production_notes}
                  </div>
                )}
              </div>

              <div className="staff-txt-preview-wrap">
                <div className="staff-txt-preview-bar">
                  <span>Isi File <code>{txtFileName}</code></span>
                  <button
                    type="button"
                    className="staff-txt-toggle-btn"
                    onClick={() => setShowFullTxt(v => !v)}
                  >
                    {showFullTxt ? 'Sembunyikan Teks Lengkap' : 'Lihat Isi .txt Lengkap'}
                  </button>
                </div>
                <pre className={`staff-txt-code ${showFullTxt ? 'expanded' : ''}`}>
                  {txtContent}
                </pre>
              </div>
            </div>

            <div className="staff-file-card img-file-card">
              <div className="staff-file-card-header">
                <div className="staff-file-title">
                  <div className="staff-file-badge img">
                    <Icon name="image" size="sm" />
                  </div>
                  <div>
                    <div className="staff-file-name" title={imgFileName}>{imgFileName}</div>
                    <div className="staff-file-sub">
                      File Gambar Cetak ({order.width_cm} × {order.height_cm} cm • {order.quantity} Pcs)
                    </div>
                  </div>
                </div>
                {designUrl && canDownloadFiles && (
                  <div className="staff-file-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={handleOpenDesign}>
                      <Icon name="externalLink" size="sm" /> Buka Penuh
                    </button>
                    <a
                      href={designUrl}
                      download={imgFileName}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-primary btn-sm"
                    >
                      <Icon name="download" size="sm" /> Download Gambar
                    </a>
                  </div>
                )}
              </div>

              <div className="staff-img-preview-box">
                {loadingImg ? (
                  <div className="staff-img-placeholder">Memuat preview desain dari storage...</div>
                ) : designUrl ? (
                  <img
                    src={designUrl}
                    alt={imgFileName}
                    className="staff-img-thumb"
                    onClick={handleOpenDesign}
                  />
                ) : (
                  <div className="staff-img-placeholder">
                    <Icon name="image" size="xl" />
                    <span>Preview gambar siap diunduh ({imgFileName})</span>
                  </div>
                )}
              </div>

              <div className="staff-img-meta-footer">
                <span>Dimensi Cetak: <strong>{order.width_cm} × {order.height_cm} cm</strong></span>
                <span>Format: <strong>{order.design_mime || 'image/jpeg'}</strong></span>
                <span>Ukuran File: <strong>{order.design_size ? `${(order.design_size / (1024 * 1024)).toFixed(2)} MB` : 'Siap Cetak'}</strong></span>
              </div>
            </div>
          </div>

          {canManageOrders && (
            <div className="admin-action-bar">
              <input
                type="text"
                className="form-input admin-note-input"
                placeholder="Tambahkan catatan progres staff..."
                value={note}
                onChange={e => setNote(e.target.value)}
              />

              <div className="admin-action-buttons">
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    <Icon name="phone" size="sm" /> WA Customer
                  </a>
                )}

                {nextStageKey && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!!busyStatus}
                    onClick={() =>
                      nextStageKey === 'delivered'
                        ? handleArrivedAndNotify()
                        : handleStatusChange(nextStageKey)
                    }
                  >
                    {busyStatus === nextStageKey ? 'Menyimpan...' : `Lanjut: ${nextStageLabel}`}
                    <Icon name="arrowRight" size="sm" />
                  </button>
                )}

                <select
                  className="form-select admin-status-select"
                  value={order.status}
                  disabled={!!busyStatus}
                  onChange={e => handleStatusChange(e.target.value)}
                >
                  {ALL_STATUSES.map(st => (
                    <option key={st} value={st}>
                      Status: {STATUS_META[st]?.label || st}
                    </option>
                  ))}
                </select>

                {(canDeleteOrders || order.isDemo) && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm admin-delete-btn"
                    disabled={!!busyStatus}
                    onClick={handleDelete}
                    title="Hapus pesanan"
                  >
                    <Icon name="trash" size="sm" />
                  </button>
                )}
              </div>
            </div>
          )}

          {latestEvent?.note && (
            <div className="admin-last-note">
              <Icon name="clock" size="sm" />
              <span>
                Log Terakhir ({formatDateTime(latestEvent.created_at)}): <strong>{latestEvent.note}</strong>
              </span>
            </div>
          )}

          {error && (
            <div className="login-error" style={{ marginTop: 10, marginBottom: 0 }}>
              <Icon name="x" size="sm" />
              <span>{error}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function StaffPage() {
  const navigate = useNavigate()
  const { user, isStaff, isAdmin, staffPermissions } = useAuth()
  const {
    priceRequests,
    customPrices,
    confirmCustomSizePrice,
    dismissPriceRequest,
  } = useOrder()

  const [orders, setOrders] = useState([])
  const [demoOrders, setDemoOrders] = useState(DEMO_ORDERS)
  const [showDemo, setShowDemo] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [selectedDate, setSelectedDate] = useState('all')
  const [search, setSearch] = useState('')
  const [collapsedDates, setCollapsedDates] = useState({})
  const [priceInputs, setPriceInputs] = useState({})
  const [manualCustomW, setManualCustomW] = useState('')
  const [manualCustomH, setManualCustomH] = useState('')
  const [manualCustomPrice, setManualCustomPrice] = useState('')
  const [confirmSuccessMsg, setConfirmSuccessMsg] = useState('')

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
  }, [isStaff, load])

  useEffect(() => {
    if (!isStaff) return
    return subscribeToAllOrders(() => load())
  }, [isStaff, load])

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

  const allDateKeys = useMemo(() => {
    const set = new Set()
    for (const o of activeOrdersList) {
      set.add(formatFolderDateKey(o.created_at))
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [activeOrdersList])

  const q = search.trim().toLowerCase()
  const filteredOrders = useMemo(() => {
    return activeOrdersList.filter(o => {
      if (filter !== 'all' && o.status !== filter) return false
      const dKey = formatFolderDateKey(o.created_at)
      if (selectedDate !== 'all' && dKey !== selectedDate) return false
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
    })
  }, [activeOrdersList, filter, selectedDate, q])

  const groupedByDate = useMemo(() => {
    const map = new Map()
    for (const o of filteredOrders) {
      const dateKey = formatFolderDateKey(o.created_at)
      if (!map.has(dateKey)) map.set(dateKey, [])
      map.get(dateKey).push(o)
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]))
  }, [filteredOrders])

  if (loading) return <PageLoader />

  if (!isStaff) {
    return (
      <div className="page active">
        <div className="container">
          <div className="empty-state">
            <Icon name="lock" size="xl" />
            <h3>Akses Terbatas (Khusus Staff &amp; Admin)</h3>
            <p>
              Halaman ini hanya dapat diakses oleh akun Staff Produksi atau Admin.
              Akun Anda saat ini (<strong>{user?.email || 'Tamu'}</strong>) tidak memiliki izin akses.
            </p>
            <button className="btn btn-primary" onClick={() => navigate('/')}>
              Kembali ke Beranda
            </button>
          </div>
        </div>
      </div>
    )
  }

  const pendingPriceRequests = priceRequests.filter(r => r.status === 'pending')
  const savedCustomPricesCount = Object.keys(customPrices || {}).length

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
    setConfirmSuccessMsg(`Harga ukuran custom ${req.w} × ${req.h} cm (${formatIDR(numPrice)}) berhasil dikonfirmasi & disimpan otomatis!`)
    setTimeout(() => setConfirmSuccessMsg(''), 4500)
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
    setConfirmSuccessMsg(`Harga ukuran custom ${w} × ${h} cm (${formatIDR(p)}) berhasil ditambahkan ke database otomatis!`)
    setTimeout(() => setConfirmSuccessMsg(''), 4500)
  }

  const activeCount = activeOrdersList.filter(o => ['received', 'preflight', 'printing', 'finishing'].includes(o.status)).length
  const shippingCount = activeOrdersList.filter(o => ['ready', 'shipped', 'delivered'].includes(o.status)).length

  const countForTab = (key) =>
    key === 'all' ? activeOrdersList.length : activeOrdersList.filter(o => o.status === key).length

  const toggleDateCollapse = (dateKey) => {
    setCollapsedDates(prev => ({ ...prev, [dateKey]: !prev[dateKey] }))
  }

  return (
    <div className="page active">
      <div className="container">

        {/* PAGE HEADER */}
        <div className="checkout-header">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <div className="preflight-badge">
                <Icon name="printer" size="sm" /> PANEL STAFF PRODUKSI &amp; KONFIRMASI HARGA CUSTOM
              </div>
              <h2>Antrean Cetak, Konfirmasi Harga Custom &amp; Folder Harian</h2>
              <p className="checkout-desc">
                Konfirmasi permintaan harga ukuran custom dari pelanggan dan kelola folder pesanan harian (<strong>Tanggal &gt; Order User &gt; .txt &amp; Gambar</strong>).
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {isAdmin && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => navigate('/admin')}
                >
                  <Icon name="shieldCheck" size="sm" /> Buka Dashboard Admin &amp; CMS
                </button>
              )}
              <button
                type="button"
                className={`btn btn-sm ${effectiveShowDemo ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setShowDemo(v => !v)}
              >
                <Icon name="layers" size="sm" />
                {orders.length === 0 ? 'Mode Contoh Data Aktif' : showDemo ? 'Sembunyikan Contoh' : 'Tampilkan Contoh Order'}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
                <Icon name="refreshCw" size="sm" /> Muat Ulang
              </button>
            </div>
          </div>
        </div>

        {/* SECTION 1: CUSTOM SIZE PRICE REQUESTS FROM CUSTOMERS */}
        {staffPermissions?.confirm_custom_price !== false && (
          <div className="staff-custom-price-panel">
            <div className="scp-header">
              <div>
                <div className="scp-title-row">
                  <Icon name="zap" size="md" />
                  <h3>Permintaan Cek Harga Ukuran Custom</h3>
                  <span className={`badge ${pendingPriceRequests.length > 0 ? 'badge-yellow' : 'badge-green'}`}>
                    {pendingPriceRequests.length} Menunggu Konfirmasi
                  </span>
                  <span className="badge badge-purple">
                    {savedCustomPricesCount} Ukuran Custom Tersimpan Otomatis
                  </span>
                </div>
                <p className="scp-sub">
                  Saat Anda mengonfirmasi harga suatu ukuran custom, pelanggan akan langsung mendapat notifikasi dan ukuran tersebut <strong>otomatis menyimpan harga itu</strong> untuk semua pelanggan berikutnya.
                </p>
              </div>

              {/* Quick form for staff to pre-register a custom size price */}
              <form className="scp-quick-add" onSubmit={handleAddManualCustomPrice}>
                <input
                  type="number"
                  min="20"
                  max="600"
                  placeholder="Lebar (cm)"
                  className="form-input scp-input-sm"
                  value={manualCustomW}
                  onChange={e => setManualCustomW(e.target.value)}
                />
                <span>×</span>
                <input
                  type="number"
                  min="20"
                  max="600"
                  placeholder="Tinggi (cm)"
                  className="form-input scp-input-sm"
                  value={manualCustomH}
                  onChange={e => setManualCustomH(e.target.value)}
                />
                <input
                  type="number"
                  min="1000"
                  step="1000"
                  placeholder="Harga (Rp)"
                  className="form-input scp-input-price"
                  value={manualCustomPrice}
                  onChange={e => setManualCustomPrice(e.target.value)}
                />
                <button type="submit" className="btn btn-secondary btn-sm">
                  <Icon name="plus" size="sm" /> Simpan Harga Custom
                </button>
              </form>
            </div>

            {confirmSuccessMsg && (
              <div className="status-banner success" style={{ marginBottom: 12 }}>
                <Icon name="checkCircle" />
                <div><strong>Berhasil!</strong> <p>{confirmSuccessMsg}</p></div>
              </div>
            )}

            {pendingPriceRequests.length === 0 ? (
              <div className="scp-empty">
                Tidak ada permintaan cek harga ukuran custom yang menunggu saat ini.
              </div>
            ) : (
              <div className="scp-requests-grid">
                {pendingPriceRequests.map(req => (
                  <div key={req.id} className="scp-request-card">
                    <div className="scp-req-top">
                      <span className="scp-req-dim">{req.w} × {req.h} cm</span>
                      <span className="badge badge-yellow badge-sm">Menunggu Harga</span>
                    </div>
                    <div className="scp-req-meta">
                      <div>Pemesan: <strong>{req.userName}</strong> ({req.userEmail})</div>
                      {req.userPhone && <div>WhatsApp: <strong>{req.userPhone}</strong></div>}
                      <div>Waktu Request: {formatDateTime(req.createdAt)}</div>
                      {req.note && <div>Catatan: <em>"{req.note}"</em></div>}
                    </div>
                    <div className="scp-req-action">
                      <input
                        type="number"
                        min="1000"
                        step="1000"
                        className="form-input"
                        placeholder="Masukkan Harga Dasar (Rp)..."
                        value={priceInputs[req.id] || ''}
                        onChange={e => setPriceInputs(prev => ({ ...prev, [req.id]: e.target.value }))}
                      />
                      <button
                        type="button"
                        className="btn btn-green btn-sm"
                        onClick={() => handleConfirmRequestPrice(req)}
                      >
                        <Icon name="check" size="sm" /> Konfirmasi
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => dismissPriceRequest(req.id)}
                        title="Hapus permintaan"
                      >
                        <Icon name="x" size="sm" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Overview Stats */}
        <div className="admin-stats-grid">
          <div className="admin-stat-card">
            <span className="admin-stat-label">Total Pesanan</span>
            <strong className="admin-stat-value">{activeOrdersList.length}</strong>
            <span className="admin-stat-sub">Terbagi dalam {allDateKeys.length} folder tanggal</span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Sedang Diproduksi</span>
            <strong className="admin-stat-value">{activeCount}</strong>
            <span className="admin-stat-sub">Diterima → Finishing</span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Pengiriman &amp; Konfirmasi</span>
            <strong className="admin-stat-value" style={{ color: 'var(--yellow)' }}>{shippingCount}</strong>
            <span className="admin-stat-sub">Siap Kirim → Tiba di Lokasi</span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Ukuran Custom Terdaftar</span>
            <strong className="admin-stat-value" style={{ color: 'var(--accent-light)' }}>{savedCustomPricesCount}</strong>
            <span className="admin-stat-sub">Otomatis punya harga tetap</span>
          </div>
        </div>

        {/* Date Folder Filter Pills */}
        <div className="staff-date-filter-bar">
          <span className="staff-date-filter-label">
            <Icon name="calendar" size="sm" /> Filter Folder Tanggal:
          </span>
          <div className="staff-date-pills">
            <button
              type="button"
              className={`staff-date-pill ${selectedDate === 'all' ? 'active' : ''}`}
              onClick={() => setSelectedDate('all')}
            >
              Semua Tanggal ({activeOrdersList.length})
            </button>
            {allDateKeys.map(dKey => {
              const cnt = activeOrdersList.filter(o => formatFolderDateKey(o.created_at) === dKey).length
              return (
                <button
                  key={dKey}
                  type="button"
                  className={`staff-date-pill ${selectedDate === dKey ? 'active' : ''}`}
                  onClick={() => setSelectedDate(dKey)}
                >
                  <Icon name="folder" size="sm" /> {dKey} ({cnt})
                </button>
              )
            })}
          </div>
        </div>

        {/* Status Filter Tabs & Search */}
        <div className="admin-toolbar">
          <div className="admin-filter-tabs">
            {FILTER_TABS.map(tab => (
              <button
                key={tab.key}
                type="button"
                className={`filter-tab ${filter === tab.key ? 'active' : ''}`}
                onClick={() => setFilter(tab.key)}
              >
                {tab.label} ({countForTab(tab.key)})
              </button>
            ))}
          </div>
          <div className="admin-search-box">
            <input
              type="text"
              className="form-input"
              placeholder="Cari kode order, nama pelanggan, WA, nama file..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <div className="login-error" style={{ marginBottom: 20 }}>
            <Icon name="x" size="sm" />
            <span>{error}</span>
          </div>
        )}

        {/* DATE FOLDERS > USER ORDER FOLDERS > .TXT & IMAGE FILES */}
        <div className="staff-date-groups">
          {groupedByDate.length === 0 ? (
            <div className="empty-state">
              <Icon name="folder" size="xl" />
              <h3>Tidak ada pesanan pada filter ini</h3>
              <p>Coba ubah filter tanggal atau status di atas untuk melihat folder pesanan lainnya.</p>
            </div>
          ) : (
            groupedByDate.map(([dateKey, dayOrders]) => {
              const isDateCollapsed = !!collapsedDates[dateKey]
              const totalPcs = dayOrders.reduce((acc, o) => acc + (Number(o.quantity) || 1), 0)
              return (
                <div key={dateKey} className="staff-date-group">
                  <div
                    className="staff-date-header"
                    onClick={() => toggleDateCollapse(dateKey)}
                  >
                    <div className="staff-date-header-left">
                      <div className="staff-date-folder-badge">
                        <Icon name="folder" size="md" />
                        <span>{dateKey}</span>
                      </div>
                      <div>
                        <h3 className="staff-date-title">{formatReadableDateHeader(dateKey)}</h3>
                        <p className="staff-date-sub">
                          Folder Tanggal Google Drive: <code>/CetakBanner/{dateKey}/</code>
                        </p>
                      </div>
                    </div>

                    <div className="staff-date-header-right">
                      <span className="badge badge-purple">{dayOrders.length} Folder Order</span>
                      <span className="badge badge-blue">{totalPcs} Pcs Banner</span>
                      <button
                        type="button"
                        className="staff-collapse-btn"
                        title={isDateCollapsed ? 'Buka Folder Tanggal' : 'Tutup Folder Tanggal'}
                      >
                        <Icon name="chevronDown" size="sm" />
                      </button>
                    </div>
                  </div>

                  {!isDateCollapsed && (
                    <div className="staff-date-orders-list">
                      {dayOrders.map(order => (
                        <StaffOrderFolderCard
                          key={order.id}
                          order={order}
                          dateKey={dateKey}
                          permissions={staffPermissions}
                          onRefresh={handleRefreshOrDemoMutate}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

