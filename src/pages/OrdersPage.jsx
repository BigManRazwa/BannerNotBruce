import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../components/Icons'
import { PageLoader } from '../components/RequireAuth'
import { useAuth } from '../context/AuthContext'
import { useOrder, formatIDR } from '../context/OrderContext'
import {
  listMyOrders,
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

function CustomerOrderCard({
  order,
  expanded,
  onToggleExpand,
  onConfirmReceipt,
  confirmingId,
  onReorder,
  reorderingId,
}) {
  const navigate = useNavigate()
  const meta = STATUS_META[order.status] || STATUS_META.received
  const pct = progressPercent(order.status)
  const currentIdx = stageIndex(order.status)
  const isCancelled = order.status === 'cancelled'
  const isCompleted = order.status === 'completed'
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
    <div className={`my-order-card ${isDelivered ? 'awaiting-confirm' : ''}`}>
      {/* Card Header */}
      <div className="my-order-card-head">
        <div className="my-order-code-group">
          <strong className="my-order-code">#{order.order_code}</strong>
          <span className={`badge badge-sm ${meta.badge}`}>{meta.label}</span>
          {order.is_custom && <span className="badge badge-sm badge-purple">Custom</span>}
          {order.turnaround === 'same_day' && <span className="badge badge-sm badge-red">Same-Day</span>}
          {order.turnaround === 'express' && <span className="badge badge-sm badge-yellow">Express</span>}
        </div>
        <div className="my-order-date">
          <Icon name="clock" size="sm" />
          <span>{formatDateTime(order.created_at)}</span>
        </div>
      </div>

      {/* Main Content Row */}
      <div className="my-order-body">
        {/* Thumbnail */}
        <div
          className="my-order-thumb"
          onClick={() => order.thumbnail_url && window.open(order.thumbnail_url, '_blank', 'noopener,noreferrer')}
          title={
            order.thumbnail_url
              ? 'Klik untuk melihat gambar ukuran penuh'
              : order.gdrive_synced_at
                ? 'Pesanan selesai — file telah diarsipkan di Google Drive workshop'
                : (order.design_name || 'Desain')
          }
        >
          {order.thumbnail_url ? (
            <img src={order.thumbnail_url} alt={order.design_name || order.order_code} />
          ) : order.gdrive_synced_at ? (
            <Icon name="cloud" size="lg" />
          ) : (
            <Icon name="image" size="lg" />
          )}
        </div>

        {/* Specs & Live Progress */}
        <div className="my-order-info">
          <div className="my-order-title-line">
            <h4>{order.width_cm} × {order.height_cm} cm Banner</h4>
            <span>• {order.quantity} Pcs</span>
            <span>• {order.material}</span>
          </div>

          <div className="my-order-sub-line">
            {order.grommet && <span><Icon name="check" size="sm" /> {order.grommet}</span>}
            {order.design_name && (
              <span title={order.design_name}>
                <Icon name="file" size="sm" /> {order.design_name}
              </span>
            )}
            {order.gdrive_synced_at && !order.design_path && (
              <span className="badge badge-sm badge-green">Arsip Drive ✓</span>
            )}
          </div>

          {/* Mini 7-Step Visual Track */}
          {!isCancelled && (
            <div className="my-order-progress-wrap">
              <div className="my-order-step-dots">
                {ORDER_STAGES.map((st, idx) => {
                  const done = isCompleted || idx < currentIdx
                  const active = !isCompleted && idx === currentIdx
                  return (
                    <div
                      key={st.key}
                      className={`my-order-step-seg ${done ? 'done' : ''} ${active ? 'active' : ''}`}
                      title={st.title}
                    />
                  )
                })}
              </div>
              <span className="my-order-pct-label">{pct}%</span>
            </div>
          )}

          {latestEvent?.note && (
            <div className="my-order-latest-note">
              <Icon name="zap" size="sm" />
              <span>
                <strong>Update Terbaru:</strong> {latestEvent.note}
              </span>
            </div>
          )}
        </div>

        {/* Price & Action Column */}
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

      {/* Expandable Full Breakdown (Price + Shipping Address + Notes) */}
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
            <div className="exp-kv"><span>Subtotal ({order.quantity} Pcs):</span><strong>{formatIDR(order.subtotal || 0)}</strong></div>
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
            className="btn btn-secondary btn-sm"
            onClick={onToggleExpand}
          >
            <Icon name="chevronDown" size="sm" />
            {expanded ? 'Sembunyikan Rincian' : 'Rincian Biaya & Alamat'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleDownloadReceipt}
            title="Unduh bukti spesifikasi & biaya (.txt)"
          >
            <Icon name="download" size="sm" /> Struk (.txt)
          </button>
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
              {confirmingId === order.id ? 'Mengonfirmasi...' : 'Konfirmasi Barang Diterima'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={reorderingId === order.id}
            onClick={() => onReorder(order)}
          >
            <Icon name="refreshCw" size="sm" />
            {reorderingId === order.id ? 'Menyiapkan...' : 'Pesan Ulang'}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => navigate(`/pesanan/${order.order_code}`)}
          >
            Lacak Detail <Icon name="arrowRight" size="sm" />
          </button>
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

  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toastMsg, setToastMsg] = useState('')

  const [filterTab, setFilterTab] = useState('all') // 'all' | 'production' | 'shipping' | 'completed' | 'cancelled'
  const [search, setSearch] = useState('')
  const [expandedIds, setExpandedIds] = useState({})
  const [confirmingId, setConfirmingId] = useState(null)
  const [reorderingId, setReorderingId] = useState(null)

  const showToast = (msg) => {
    setToastMsg(msg)
    setTimeout(() => setToastMsg(''), 3500)
  }

  const load = useCallback(async () => {
    if (!user?.id) return
    try {
      setOrders(await listMyOrders(user.id))
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!user?.id) return
    return subscribeToMyOrders(user.id, () => load())
  }, [user?.id, load])

  // User's custom size price requests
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
    return orders.filter(o => {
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
  }, [orders, filterTab, q])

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
    navigate('/order')
  }

  if (loading) return <PageLoader />

  return (
    <div className="page active">
      <div className="container my-orders-shell">
        {/* Header */}
        <div className="my-orders-header">
          <div>
            <div className="breadcrumb">AKUN SAYA • PELACAKAN REAL-TIME</div>
            <h2>Pesanan Saya</h2>
            <p className="checkout-desc">
              Pantau status cetak secara langsung, konfirmasi kedatangan paket, cek harga custom, dan pesan ulang desain Anda.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" onClick={load}>
              <Icon name="refreshCw" size="sm" /> Refresh
            </button>
            <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>
              <Icon name="plus" size="sm" /> Pesanan Baru
            </button>
          </div>
        </div>

        {/* Summary KPI Cards */}
        <div className="my-orders-kpis">
          <div className="my-kpi-card" onClick={() => setFilterTab('all')}>
            <div className="my-kpi-icon purple"><Icon name="fileText" size="md" /></div>
            <div>
              <strong>{counts.all} Pesanan</strong>
              <span>Total Belanja: {formatIDR(totalSpent)}</span>
            </div>
          </div>

          <div className="my-kpi-card" onClick={() => setFilterTab('production')}>
            <div className="my-kpi-icon blue"><Icon name="printer" size="md" /></div>
            <div>
              <strong>{counts.production + counts.shipping} Berjalan</strong>
              <span>{counts.production} cetak • {counts.shipping} pengiriman</span>
            </div>
          </div>

          <div
            className={`my-kpi-card ${deliveredOrders.length > 0 ? 'highlight-amber' : ''}`}
            onClick={() => setFilterTab('shipping')}
          >
            <div className={`my-kpi-icon ${deliveredOrders.length > 0 ? 'amber' : 'green'}`}>
              <Icon name={deliveredOrders.length > 0 ? 'truck' : 'checkCircle'} size="md" />
            </div>
            <div>
              <strong>{deliveredOrders.length > 0 ? `${deliveredOrders.length} Paket Tiba` : `${counts.completed} Selesai`}</strong>
              <span>
                {deliveredOrders.length > 0 ? 'Menunggu konfirmasi Anda' : 'Semua pesanan selesai diterima'}
              </span>
            </div>
          </div>

          <div className="my-kpi-card">
            <div className="my-kpi-icon purple"><Icon name="zap" size="md" /></div>
            <div>
              <strong>{myPriceRequests.length} Cek Harga</strong>
              <span>Permintaan ukuran custom Anda</span>
            </div>
          </div>
        </div>

        {/* Toast Feedback */}
        {toastMsg && (
          <div className="status-banner success" style={{ marginBottom: 18 }}>
            <Icon name="checkCircle" />
            <div><strong>Berhasil!</strong><p>{toastMsg}</p></div>
          </div>
        )}

        {error && (
          <div className="login-error" style={{ marginBottom: 18 }}>
            <Icon name="x" size="sm" /><span>{error}</span>
          </div>
        )}

        {/* Arrival Confirmation Alert if any order has arrived */}
        {deliveredOrders.length > 0 && (
          <div className="customer-arrival-confirm-card">
            <div className="arrival-confirm-header">
              <div className="arrival-confirm-icon">
                <Icon name="truck" size="lg" />
              </div>
              <div>
                <h3>{deliveredOrders.length} Pesanan Telah Tiba di Lokasi Anda!</h3>
                <p>
                  Silakan periksa paket Anda dan klik konfirmasi penerimaan agar pesanan ditandai selesai.
                </p>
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
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => navigate(`/pesanan/${dOrder.order_code}`)}
                    >
                      Lihat Detail
                    </button>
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

        {/* Custom Size "Cek Harga" Requests Section */}
        {myPriceRequests.length > 0 && (
          <div className="my-custom-requests-panel">
            <div className="my-custom-req-head">
              <div>
                <h3><Icon name="zap" size="sm" /> Status Permintaan &ldquo;Cek Harga&rdquo; Ukuran Custom</h3>
                <p>Pantau penawaran harga ukuran custom Anda. Begitu disetujui Staff, klik Pesan untuk langsung memesan.</p>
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
                          Sedang dihitung oleh tim Staff...
                        </span>
                      )}
                      <small style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                        Diajukan {formatDateTime(req.createdAt)}
                      </small>
                    </div>
                    <div className="my-custom-req-actions">
                      {isConfirmed ? (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ flex: 1 }}
                          onClick={() => handleOrderCustomPriceReq(req)}
                        >
                          Pesan Ukuran Ini <Icon name="arrowRight" size="sm" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ flex: 1 }}
                          onClick={() => handleOrderCustomPriceReq(req)}
                        >
                          Lihat di Halaman Order
                        </button>
                      )}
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

        {/* Filter & Search Toolbar */}
        {orders.length > 0 && (
          <div className="my-orders-toolbar">
            <div className="my-orders-filters">
              {[
                { key: 'all', label: `Semua (${counts.all})` },
                { key: 'production', label: `Produksi (${counts.production})` },
                { key: 'shipping', label: `Dikirim & Tiba (${counts.shipping})` },
                { key: 'completed', label: `Selesai (${counts.completed})` },
                { key: 'cancelled', label: `Dibatalkan (${counts.cancelled})` },
              ].map(t => (
                <button
                  key={t.key}
                  type="button"
                  className={`filter-tab ${filterTab === t.key ? 'active' : ''}`}
                  onClick={() => setFilterTab(t.key)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="my-orders-search">
              <input
                type="text"
                className="form-input"
                placeholder="Cari kode order, bahan, ukuran..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* Empty State or Order List */}
        {!error && orders.length === 0 ? (
          <div className="empty-state">
            <Icon name="fileText" size="xl" />
            <h3>Belum ada pesanan</h3>
            <p>Pilih ukuran banner, upload desain, dan pantau setiap tahap produksinya langsung di halaman ini.</p>
            <button className="btn btn-primary" onClick={() => navigate('/')}>
              Mulai Pesan Sekarang
            </button>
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
