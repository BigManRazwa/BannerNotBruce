import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import Icon from '../components/Icons'
import { useAuth } from '../context/AuthContext'
import { useOrder, formatIDR } from '../context/OrderContext'
import {
  listMyOrders,
  getCachedMyOrders,
  subscribeToMyOrders,
  confirmOrderReceived,
  downloadDesign,
} from '../lib/orders'
import {
  ORDER_STAGES,
  STATUS_META,
  stageIndex,
  progressPercent,
  turnaroundLabel,
  formatDateTime,
} from '../lib/orderStatus'
import { getPaymentStatusMeta, isOrderPaid } from '../lib/payments'

const PROD_STATUSES = ['received', 'preflight', 'printing', 'finishing']
const SHIP_STATUSES = ['ready', 'shipped', 'delivered']

function buildCustomerReceiptTxt(order) {
  const c = order.contact || {}
  const meta = STATUS_META[order.status] || STATUS_META.received
  return [
    '================================================',
    'CETAKBANNER — RINGKASAN & BUKTI PESANAN',
    '================================================',
    `Kode Pesanan   : ${order.order_code}`,
    `Tanggal Pesan  : ${formatDateTime(order.created_at)}`,
    `Status Terkini : ${meta.label}`,
    '',
    'SPESIFIKASI BANNER:',
    `Ukuran         : ${order.width_cm} × ${order.height_cm} cm${order.is_custom ? ' (Custom)' : ''}`,
    `Jumlah Cetak   : ${order.quantity} Pcs`,
    `Material       : ${order.material}`,
    `Finishing      : ${order.grommet || '-'}`,
    `Kecepatan      : ${turnaroundLabel(order.turnaround)}`,
    `File Desain    : ${order.design_name || '-'}`,
    order.production_notes ? `Catatan        : ${order.production_notes}` : '',
    '',
    'ALAMAT PENGIRIMAN:',
    `Penerima       : ${c.full_name || '-'}${c.company ? ` (${c.company})` : ''}`,
    `Kontak         : ${c.phone || '-'} / ${c.email || '-'}`,
    `Alamat         : ${c.address || '-'}, ${c.city || '-'}, ${c.province || '-'} ${c.postal_code || ''}`,
    '',
    'RINCIAN BIAYA:',
    `Harga Satuan   : ${formatIDR(order.unit_price || 0)}`,
    `Subtotal       : ${formatIDR(order.subtotal || 0)}`,
    `Biaya Express  : ${order.turnaround_fee ? formatIDR(order.turnaround_fee) : 'Gratis'}`,
    `PPN (11%)      : ${formatIDR(order.tax || 0)}`,
    `TOTAL BAYAR    : ${formatIDR(order.total || 0)}`,
    '================================================',
  ].filter(Boolean).join('\n')
}

function OrdersSkeletonList() {
  return (
    <div className="my-orders-skeleton-wrap">
      <div className="my-orders-loading-pill">
        <span className="login-spinner" style={{ width: 16, height: 16 }} />
        <span><strong>Loading, please wait...</strong> Sedang mengambil riwayat &amp; status cetak pesanan Anda.</span>
      </div>
      {[1, 2, 3].map(n => (
        <div key={n} className="my-order-card skeleton-card" aria-hidden="true">
          <div className="skeleton-row-top">
            <div className="skeleton-block w-32 h-5" />
            <div className="skeleton-block w-24 h-4" />
          </div>
          <div className="skeleton-row-body">
            <div className="skeleton-block thumb" />
            <div className="skeleton-col">
              <div className="skeleton-block w-60 h-5" />
              <div className="skeleton-block w-45 h-4" />
              <div className="skeleton-block w-full h-3" />
            </div>
            <div className="skeleton-block w-28 h-12" />
          </div>
        </div>
      ))}
    </div>
  )
}

function CustomerOrderCard({
  order,
  expanded,
  onToggleExpand,
  onConfirmReceipt,
  confirmingId,
  onReorder,
  reorderingId,
}) {
  const meta = STATUS_META[order.status] || STATUS_META.received
  const payMeta = getPaymentStatusMeta(order.payment_status)
  const paid = isOrderPaid(order)
  const pct = progressPercent(order.status)
  const currentIdx = stageIndex(order.status)
  const isCancelled = order.status === 'cancelled'
  const isCompleted = order.status === 'completed'
  const currentStageObj = ORDER_STAGES[Math.min(Math.max(currentIdx, 0), ORDER_STAGES.length - 1)]
  const contact = order.contact || {}
  const latestEvent = order.order_events?.[order.order_events.length - 1]
  const isDelivered = order.status === 'delivered'

  const handleDownloadReceipt = () => {
    const txt = buildCustomerReceiptTxt(order)
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `pesanan-${order.order_code}.txt`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className={`my-order-card ${isDelivered ? 'awaiting-confirm' : ''} ${isCompleted ? 'is-completed' : ''}`}>
      {/* Card Header */}
      <div className="my-order-card-head">
        <div className="my-order-code-group">
          <strong className="my-order-code">#{order.order_code}</strong>
          <span className={`badge badge-sm ${meta.badge}`}>{meta.label}</span>
          {!isCancelled && (
            <span className={`badge badge-sm ${payMeta.badge}`}>{payMeta.label}</span>
          )}
          {order.is_custom && <span className="badge badge-sm badge-purple">Custom</span>}
          {order.turnaround === 'same_day' && <span className="badge badge-sm badge-red">Same-Day</span>}
          {order.turnaround === 'express' && <span className="badge badge-sm badge-yellow">Express</span>}
          {order.gdrive_synced_at && !order.design_path && (
            <span className="badge badge-sm badge-green">Arsip Drive ✓</span>
          )}
        </div>
        <div className="my-order-date">
          <Icon name="clock" size="sm" />
          <span>{formatDateTime(order.created_at)}</span>
        </div>
      </div>

      {/* Main Content Row */}
      <div className="my-order-body">
        {/* Framed Proof Thumbnail */}
        <div
          className={`my-order-thumb ${order.thumbnail_url ? 'clickable' : ''}`}
          onClick={() => order.thumbnail_url && window.open(order.thumbnail_url, '_blank', 'noopener,noreferrer')}
          title={
            order.thumbnail_url
              ? 'Klik untuk melihat gambar ukuran penuh'
              : order.gdrive_synced_at
                ? 'Pesanan selesai — desain diarsipkan dengan aman'
                : (order.design_name || 'Desain')
          }
        >
          {order.thumbnail_url ? (
            <img src={order.thumbnail_url} alt={order.design_name || order.order_code} />
          ) : order.gdrive_synced_at ? (
            <div className="my-thumb-archive-fallback">
              <Icon name="cloud" size="md" />
              <span>Arsip Drive</span>
            </div>
          ) : (
            <Icon name="image" size="lg" />
          )}
          <span className="my-thumb-dim-chip">{order.width_cm}×{order.height_cm}</span>
        </div>

        {/* Specs & Live Progress */}
        <div className="my-order-info">
          <div className="my-order-title-line">
            <h4>Banner {order.width_cm} × {order.height_cm} cm</h4>
            <span className="my-qty-pill">{order.quantity} Pcs</span>
          </div>

          <div className="my-order-spec-line">
            <span>{order.material}</span>
            {order.grommet && <><span>·</span><span>{order.grommet}</span></>}
            {order.design_name && (
              <>
                <span>·</span>
                <span className="my-order-file-text" title={order.design_name}>{order.design_name}</span>
              </>
            )}
          </div>

          {/* Smooth Continuous Progress Track */}
          {!isCancelled && (
            <div className="my-order-progress-panel">
              <div className="my-order-progress-top">
                <span className="my-stage-label">
                  {isCompleted ? 'Pesanan Selesai Diterima' : `${currentStageObj?.title || meta.label}`}
                </span>
                <strong className="my-order-pct-label">{pct}%</strong>
              </div>
              <div className="my-smooth-progress-track">
                <div
                  className={`my-smooth-progress-fill ${isCompleted ? 'done' : ''}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          {latestEvent?.note && (
            <div className="my-order-latest-note-clean">
              <Icon name="zap" size="sm" />
              <span>{latestEvent.note}</span>
            </div>
          )}
        </div>

        {/* Price Column */}
        <div className="my-order-side">
          <div className="my-order-price-box">
            <span className="price-lbl">Total Pesanan</span>
            <strong className="price-val">{formatIDR(order.total)}</strong>
            {order.unit_price > 0 && (
              <span className="price-sub">{order.quantity} × {formatIDR(order.unit_price)}</span>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Full Breakdown */}
      {expanded && (
        <div className="my-order-expanded-box">
          <div className="my-order-exp-col">
            <h5><Icon name="truck" size="sm" /> Info Pengiriman</h5>
            <div className="exp-kv"><span>Penerima:</span><strong>{contact.full_name || '—'}{contact.company ? ` (${contact.company})` : ''}</strong></div>
            <div className="exp-kv"><span>Telepon / WA:</span><strong>{contact.phone || '—'}</strong></div>
            <div className="exp-kv">
              <span>Alamat:</span>
              <strong>
                {contact.address || '—'}
                {contact.city ? `, ${contact.city}` : ''}
                {contact.province ? `, ${contact.province}` : ''} {contact.postal_code || ''}
              </strong>
            </div>
            {order.production_notes && (
              <div className="exp-kv"><span>Catatan Cetak:</span><strong>{order.production_notes}</strong></div>
            )}
          </div>

          <div className="my-order-exp-col">
            <h5><Icon name="fileText" size="sm" /> Rincian Pembayaran</h5>
            <div className="exp-kv"><span>Harga Satuan:</span><strong>{formatIDR(order.unit_price || 0)}</strong></div>
            <div className="exp-kv"><span>Subtotal ({order.quantity} Pcs):</span><strong>{formatIDR((Number(order.unit_price) || 0) * (Number(order.quantity) || 1))}</strong></div>
            {Number(order.sale_discount) > 0 && (
              <div className="exp-kv">
                <span>Sale ({order.sale_label || 'Promo'}):</span>
                <strong style={{ color: '#6ee7b7' }}>−{formatIDR(order.sale_discount)}</strong>
              </div>
            )}
            {Number(order.coupon_discount) > 0 && (
              <div className="exp-kv">
                <span>Kupon ({order.coupon_code || 'PROMO'}):</span>
                <strong style={{ color: '#6ee7b7' }}>−{formatIDR(order.coupon_discount)}</strong>
              </div>
            )}
            <div className="exp-kv">
              <span>Kecepatan ({turnaroundLabel(order.turnaround)}):</span>
              <strong>{order.turnaround_fee ? formatIDR(order.turnaround_fee) : 'Gratis'}</strong>
            </div>
            <div className="exp-kv"><span>PPN (11%):</span><strong>{formatIDR(order.tax || 0)}</strong></div>
            <div className="exp-kv total"><span>Total Bayar:</span><strong>{formatIDR(order.total)}</strong></div>
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div className="my-order-footer">
        <div className="my-order-footer-left">
          <button
            type="button"
            className={`my-quiet-btn ${expanded ? 'active' : ''}`}
            onClick={onToggleExpand}
          >
            <Icon name="chevronDown" size="sm" />
            {expanded ? 'Tutup Rincian' : 'Rincian Biaya'}
          </button>
          <button
            type="button"
            className="my-quiet-btn"
            onClick={handleDownloadReceipt}
            title="Unduh bukti spesifikasi & biaya (.txt)"
          >
            <Icon name="download" size="sm" /> Struk
          </button>
          <Link
            to={`/bantuan?new=1&order=${encodeURIComponent(order.order_code)}&category=order`}
            className="my-quiet-btn"
            title="Tanya Customer Service tentang pesanan ini"
          >
            <Icon name="messageCircle" size="sm" /> Tanya CS
          </Link>
        </div>

        <div className="my-order-footer-right">
          {isDelivered && (
            <button
              type="button"
              className="btn btn-green btn-sm"
              disabled={confirmingId === order.id}
              onClick={() => onConfirmReceipt(order)}
            >
              <Icon name="checkCircle" size="sm" />
              {confirmingId === order.id ? 'Mengonfirmasi...' : 'Konfirmasi Diterima'}
            </button>
          )}
          <button
            type="button"
            className="my-quiet-btn"
            disabled={reorderingId === order.id}
            onClick={() => onReorder(order)}
          >
            <Icon name="refreshCw" size="sm" />
            {reorderingId === order.id ? 'Menyiapkan...' : 'Pesan Ulang'}
          </button>
            <Link
              to={`/pesanan/${order.order_code}`}
              className="btn btn-primary btn-sm"
            >
              {!isCancelled && !paid ? 'Bayar / Detail' : 'Detail'} <Icon name="arrowRight" size="sm" />
            </Link>
        </div>
      </div>
    </div>
  )
}

export default function OrdersPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const {
    sizes,
    materials,
    grommets,
    turnarounds,
    priceRequests,
    dismissPriceRequest,
    updateOrder,
  } = useOrder()

  const [orders, setOrders] = useState(() => getCachedMyOrders(user?.id) || [])
  const [loading, setLoading] = useState(() => !(getCachedMyOrders(user?.id)?.length))
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [toastMsg, setToastMsg] = useState('')

  const [filterTab, setFilterTab] = useState('all') // 'all' | 'production' | 'shipping' | 'completed' | 'cancelled'
  const [sortOrder, setSortOrder] = useState('newest') // 'newest' | 'oldest'
  const [search, setSearch] = useState('')
  const [expandedIds, setExpandedIds] = useState({})
  const [confirmingId, setConfirmingId] = useState(null)
  const [reorderingId, setReorderingId] = useState(null)

  const showToast = (msg) => {
    setToastMsg(msg)
    setTimeout(() => setToastMsg(''), 3500)
  }

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!user?.id) return
    if (!silent) setRefreshing(true)
    try {
      const fresh = await listMyOrders(user.id, {
        onThumbnailsReady: (urlMap) => {
          setOrders(prev => prev.map(row => (
            row.design_path && urlMap[row.design_path]
              ? { ...row, thumbnail_url: urlMap[row.design_path] }
              : row
          )))
        },
      })
      setOrders(fresh)
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [user?.id])

  useEffect(() => {
    if (!user?.id) return
    const cached = getCachedMyOrders(user.id)
    if (cached && cached.length > 0) {
      setOrders(cached)
      setLoading(false)
      load({ silent: true })
    } else {
      load()
    }
  }, [user?.id, load])

  useEffect(() => {
    if (!user?.id) return
    return subscribeToMyOrders(user.id, () => load({ silent: true }))
  }, [user?.id, load])

  const myPriceRequests = useMemo(() => {
    const emailLower = user?.email?.toLowerCase() || ''
    return (priceRequests || []).filter(r => {
      if (user?.id && r.userId === user.id) return true
      if (emailLower && (r.userEmail || r.customerEmail || '').toLowerCase() === emailLower) return true
      return !r.userId && !r.userEmail
    })
  }, [priceRequests, user?.id, user?.email])

  const deliveredOrders = useMemo(
    () => orders.filter(o => o.status === 'delivered'),
    [orders]
  )

  const counts = useMemo(() => ({
    all: orders.length,
    production: orders.filter(o => PROD_STATUSES.includes(o.status)).length,
    shipping: orders.filter(o => SHIP_STATUSES.includes(o.status)).length,
    completed: orders.filter(o => o.status === 'completed').length,
    cancelled: orders.filter(o => o.status === 'cancelled').length,
  }), [orders])

  const totalSpent = useMemo(
    () => orders.reduce((acc, o) => acc + (o.status === 'cancelled' ? 0 : (Number(o.total) || 0)), 0),
    [orders]
  )

  const q = search.trim().toLowerCase()
  const filteredOrders = useMemo(() => {
    const list = orders.filter(o => {
      if (filterTab === 'production' && !PROD_STATUSES.includes(o.status)) return false
      if (filterTab === 'shipping' && !SHIP_STATUSES.includes(o.status)) return false
      if (filterTab === 'completed' && o.status !== 'completed') return false
      if (filterTab === 'cancelled' && o.status !== 'cancelled') return false
      if (!q) return true
      return (
        o.order_code?.toLowerCase().includes(q) ||
        o.material?.toLowerCase().includes(q) ||
        o.design_name?.toLowerCase().includes(q) ||
        `${o.width_cm}x${o.height_cm}`.includes(q) ||
        `${o.width_cm} × ${o.height_cm}`.includes(q)
      )
    })
    return [...list].sort((a, b) => {
      const ta = new Date(a.created_at || 0).getTime()
      const tb = new Date(b.created_at || 0).getTime()
      return sortOrder === 'oldest' ? ta - tb : tb - ta
    })
  }, [orders, filterTab, q, sortOrder])

  const handleConfirmReceipt = async (order) => {
    if (confirmingId) return
    setConfirmingId(order.id)
    try {
      await confirmOrderReceived(order.id, 'Pelanggan mengonfirmasi pesanan sudah diterima dari halaman Pesanan Saya')
      showToast(`Terima kasih! Pesanan #${order.order_code} telah ditandai Selesai.`)
      await load()
    } catch (err) {
      setError(err.message || 'Gagal mengonfirmasi penerimaan barang.')
    } finally {
      setConfirmingId(null)
    }
  }

  const handleReorder = async (o) => {
    if (reorderingId) return
    setReorderingId(o.id)
    try {
      const customIdx = sizes.findIndex(s => s.isCustom)
      const matchedSizeIdx = o.is_custom
        ? (customIdx >= 0 ? customIdx : 0)
        : sizes.findIndex(s => !s.isCustom && Number(s.w) === Number(o.width_cm) && Number(s.h) === Number(o.height_cm))

      const matchedMatIdx = materials.findIndex(m => m.name === o.material)
      const matchedGrommetIdx = grommets.findIndex(g => g.name === o.grommet)
      const matchedTurnIdx = turnarounds.findIndex(t => t.key === o.turnaround)

      let uploadedFile = null
      let uploadedFileUrl = null
      if (o.design_path && (!o.design_mime || o.design_mime.startsWith('image/'))) {
        try {
          const { blob, dataUrl } = await downloadDesign(o.design_path)
          uploadedFile = {
            name: o.design_name || `desain-${o.order_code}.jpg`,
            size: o.design_size || blob.size,
            type: o.design_mime || blob.type || 'image/jpeg',
          }
          uploadedFileUrl = dataUrl
        } catch { /* user can upload fresh file in /order */ }
      }

      updateOrder({
        selectedSize: matchedSizeIdx >= 0 ? matchedSizeIdx : (customIdx >= 0 ? customIdx : 0),
        customWidth: o.width_cm || 100,
        customHeight: o.height_cm || 200,
        selectedMaterial: matchedMatIdx >= 0 ? matchedMatIdx : 0,
        selectedGrommet: matchedGrommetIdx >= 0 ? matchedGrommetIdx : 0,
        selectedTurnaround: matchedTurnIdx >= 0 ? matchedTurnIdx : 0,
        quantity: o.quantity || 1,
        productionNotes: o.production_notes || '',
        uploadedFile,
        uploadedFileUrl,
        designTransform: null,
      })

      navigate('/order')
    } finally {
      setReorderingId(null)
    }
  }

  const handleOrderCustomPriceReq = (req) => {
    const customIdx = sizes.findIndex(s => s.isCustom)
    updateOrder({
      selectedSize: customIdx >= 0 ? customIdx : 0,
      customWidth: req.w,
      customHeight: req.h,
    })
    dismissPriceRequest(req.id)
  }

  return (
    <div className="page active">
      <div className="container my-orders-shell">
        {/* Clean Open Editorial Header (no outer slab box, inline stats summary) */}
        <div className="my-orders-open-header">
          <div>
            <div className="user-hero-eyebrow">
              <span className={`live-sync-dot ${refreshing ? 'syncing' : ''}`} />
              {refreshing ? 'MEMPERBARUI DATA...' : 'AKUN SAYA • STATUS REAL-TIME'}
            </div>
            <h2>Pesanan Saya</h2>
            <p className="my-orders-inline-stats">
              {loading ? (
                'Memuat ringkasan pesanan...'
              ) : (
                <>
                  <strong>{counts.all}</strong> Pesanan · Total <strong>{formatIDR(totalSpent)}</strong>
                  {counts.production > 0 && <> · <strong>{counts.production}</strong> dalam produksi</>}
                  {deliveredOrders.length > 0 && <> · <span style={{ color: '#fbbf24', fontWeight: 700 }}>{deliveredOrders.length} tiba di lokasi</span></>}
                </>
              )}
            </p>
          </div>
          <div className="user-page-hero-actions">
            <Link to="/transaksi" className="btn btn-secondary btn-sm">
              <Icon name="creditCard" size="sm" /> Riwayat Transaksi
            </Link>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => load()} disabled={refreshing}>
              <Icon name="refreshCw" size="sm" /> {refreshing ? 'Memuat...' : 'Refresh'}
            </button>
            <Link to="/" className="btn btn-primary btn-sm">
              <Icon name="plus" size="sm" /> Pesanan Baru
            </Link>
          </div>
        </div>

        {toastMsg && (
          <div className="status-banner success" style={{ marginBottom: 4 }}>
            <Icon name="checkCircle" />
            <div><strong>Berhasil!</strong><p>{toastMsg}</p></div>
          </div>
        )}

        {error && (
          <div className="login-error" style={{ marginBottom: 4 }}>
            <Icon name="x" size="sm" /><span>{error}</span>
          </div>
        )}

        {/* Arrival Confirmation Alert */}
        {deliveredOrders.length > 0 && (
          <div className="customer-arrival-confirm-card">
            <div className="arrival-confirm-header">
              <div className="arrival-confirm-icon">
                <Icon name="truck" size="lg" />
              </div>
              <div>
                <h3>{deliveredOrders.length} Pesanan Telah Tiba di Lokasi Anda!</h3>
                <p>Periksa paket Anda dan klik konfirmasi penerimaan agar pesanan selesai.</p>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {deliveredOrders.map(dOrder => (
                <div key={dOrder.id} className="my-arrival-item-row">
                  <div>
                    <strong>#{dOrder.order_code}</strong>
                    <span> • {dOrder.width_cm} × {dOrder.height_cm} cm ({dOrder.quantity} Pcs) • {dOrder.material}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Link
                      to={`/pesanan/${dOrder.order_code}`}
                      className="btn btn-secondary btn-sm"
                    >
                      Detail
                    </Link>
                    <button
                      type="button"
                      className="btn btn-green btn-sm"
                      disabled={confirmingId === dOrder.id}
                      onClick={() => handleConfirmReceipt(dOrder)}
                    >
                      <Icon name="checkCircle" size="sm" />
                      {confirmingId === dOrder.id ? 'Menyimpan...' : 'Ya, Sudah Diterima'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Custom Size Requests */}
        {myPriceRequests.length > 0 && (
          <div className="my-custom-requests-panel">
            <div className="my-custom-req-head">
              <div>
                <h3><Icon name="zap" size="sm" /> Penawaran Harga Ukuran Custom</h3>
                <p>Begitu harga disetujui Staff, klik Pesan untuk melanjutkan checkout.</p>
              </div>
            </div>
            <div className="my-custom-req-grid">
              {myPriceRequests.map(req => {
                const isConfirmed = req.status === 'confirmed' && Number(req.confirmedPrice) > 0
                return (
                  <div key={req.id} className={`my-custom-req-card ${isConfirmed ? 'confirmed' : 'pending'}`}>
                    <div className="my-custom-req-top">
                      <span className="staff-custom-dim-badge">{req.w} × {req.h} cm</span>
                      <span className={`badge badge-sm ${isConfirmed ? 'badge-green' : 'badge-yellow'}`}>
                        {isConfirmed ? 'Harga Disetujui' : 'Menunggu Staff'}
                      </span>
                    </div>
                    <div className="my-custom-req-mid">
                      {isConfirmed ? (
                        <strong style={{ color: '#6ee7b7', fontSize: 16 }}>{formatIDR(req.confirmedPrice)}</strong>
                      ) : (
                        <span style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                          Sedang dihitung tim Staff...
                        </span>
                      )}
                      <small style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                        Diajukan {formatDateTime(req.createdAt)}
                      </small>
                    </div>
                    <div className="my-custom-req-actions">
                      <Link
                        to={`/order?size=custom&w=${encodeURIComponent(req.w)}&h=${encodeURIComponent(req.h)}`}
                        className={`btn ${isConfirmed ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                        style={{ flex: 1 }}
                        onClick={() => handleOrderCustomPriceReq(req)}
                      >
                        {isConfirmed ? <>Pesan Sekarang <Icon name="arrowRight" size="sm" /></> : 'Buka di Halaman Order'}
                      </Link>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => dismissPriceRequest(req.id)}
                        title="Hapus dari daftar"
                      >
                        <Icon name="x" size="sm" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Single Clean Filter Underline Bar & Sort/Search */}
        {!loading && orders.length > 0 && (
          <div className="my-orders-clean-bar">
            <div className="my-orders-underline-tabs">
              {[
                { key: 'all', label: 'Semua', count: counts.all },
                { key: 'production', label: 'Produksi', count: counts.production },
                { key: 'shipping', label: 'Pengiriman', count: counts.shipping },
                { key: 'completed', label: 'Selesai', count: counts.completed },
                ...(counts.cancelled > 0 ? [{ key: 'cancelled', label: 'Batal', count: counts.cancelled }] : []),
              ].map(t => (
                <button
                  key={t.key}
                  type="button"
                  className={`my-underline-tab ${filterTab === t.key ? 'active' : ''}`}
                  onClick={() => setFilterTab(t.key)}
                >
                  <span>{t.label}</span>
                  <span className="tab-cnt">{t.count}</span>
                </button>
              ))}
            </div>
            <div className="my-orders-bar-right">
              <select
                className="form-input my-sort-select"
                value={sortOrder}
                onChange={e => setSortOrder(e.target.value)}
                aria-label="Urutkan pesanan"
              >
                <option value="newest">Terbaru</option>
                <option value="oldest">Terlama</option>
              </select>
              <input
                type="text"
                className="form-input my-search-input"
                placeholder="Cari kode, bahan, ukuran..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* Skeleton Loading / Empty State / Order List */}
        {loading ? (
          <OrdersSkeletonList />
        ) : !error && orders.length === 0 ? (
          <div className="empty-state">
            <Icon name="fileText" size="xl" />
            <h3>Belum ada pesanan</h3>
            <p>Pilih ukuran banner, upload desain, dan pantau proses cetaknya langsung di sini.</p>
            <Link to="/" className="btn btn-primary">
              Mulai Pesan Sekarang
            </Link>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="empty-state">
            <Icon name="fileText" size="xl" />
            <h3>Tidak ada pesanan yang cocok</h3>
            <p>Coba ganti filter status atau kata kunci pencarian Anda.</p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => { setFilterTab('all'); setSearch('') }}
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="my-orders-list">
            {filteredOrders.map(o => (
              <CustomerOrderCard
                key={o.id}
                order={o}
                expanded={Boolean(expandedIds[o.id])}
                onToggleExpand={() => setExpandedIds(prev => ({ ...prev, [o.id]: !prev[o.id] }))}
                onConfirmReceipt={handleConfirmReceipt}
                confirmingId={confirmingId}
                onReorder={handleReorder}
                reorderingId={reorderingId}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
