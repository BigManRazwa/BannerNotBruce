import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icons'
import PaymentMethodLogo from '../components/PaymentMethodLogo'
import { useAuth } from '../context/AuthContext'
import { formatIDR } from '../context/OrderContext'
import {
  listMyOrders,
  getCachedMyOrders,
  subscribeToMyOrders,
} from '../lib/orders'
import { STATUS_META, formatDateTime, turnaroundLabel } from '../lib/orderStatus'
import {
  getPaymentStatusMeta,
  getPaymentMethodMeta,
  isOrderPaid,
  checkMidtransPaymentStatus,
} from '../lib/payments'

function buildTransactionInvoiceTxt(order) {
  const c = order.contact || {}
  const effStatus = isOrderPaid(order) ? 'pembayaran_berhasil' : (order.payment_status || 'menunggu_pembayaran')
  const payMeta = getPaymentStatusMeta(effStatus)
  const methodMeta = getPaymentMethodMeta(order.payment_method)
  const orderMeta = STATUS_META[order.status] || STATUS_META.received

  return [
    '================================================',
    'CETAKBANNER — INVOICE & BUKTI TRANSAKSI',
    '================================================',
    `No. Pesanan       : #${order.order_code}`,
    order.midtrans_order_id ? `ID Transaksi      : ${order.midtrans_order_id}` : '',
    `Status Pembayaran : ${payMeta.label.toUpperCase()}`,
    `Metode Pembayaran : ${methodMeta ? methodMeta.name : 'Belum dipilih'}`,
    order.payment_mode ? `Environment       : ${order.payment_mode.toUpperCase()}` : '',
    `Waktu Pesanan     : ${formatDateTime(order.created_at)}`,
    order.paid_at ? `Waktu Lunas       : ${formatDateTime(order.paid_at)}` : '',
    `Status Produksi   : ${orderMeta.label}`,
    '',
    'DETAIL PRODUK:',
    `Item              : Banner ${order.width_cm} × ${order.height_cm} cm${order.is_custom ? ' (Custom)' : ''}`,
    `Jumlah            : ${order.quantity} Pcs`,
    `Material          : ${order.material}`,
    `Finishing         : ${order.grommet || '-'}`,
    `Paket Produksi    : ${turnaroundLabel(order.turnaround)}`,
    '',
    'PEMESAN:',
    `Nama              : ${c.full_name || '-'}${c.company ? ` (${c.company})` : ''}`,
    `Kontak            : ${c.phone || '-'} / ${c.email || '-'}`,
    '',
    'RINCIAN TAGIHAN:',
    `Harga Satuan      : ${formatIDR(order.unit_price || 0)}`,
    `Subtotal Produk   : ${formatIDR((Number(order.unit_price) || 0) * (Number(order.quantity) || 1))}`,
    Number(order.sale_discount) > 0 ? `Diskon Sale       : -${formatIDR(order.sale_discount)}` : '',
    Number(order.coupon_discount) > 0 ? `Diskon Kupon      : -${formatIDR(order.coupon_discount)} (${order.coupon_code || 'KUPON'})` : '',
    `Biaya Percepatan  : ${order.turnaround_fee ? formatIDR(order.turnaround_fee) : 'Gratis'}`,
    `PPN (11%)         : ${formatIDR(order.tax || 0)}`,
    `TOTAL TRANSAKSI   : ${formatIDR(order.total || 0)}`,
    '================================================',
  ].filter(Boolean).join('\n')
}

export default function TransactionsPage() {
  const { user } = useAuth()
  const [orders, setOrders] = useState(() => getCachedMyOrders(user?.id) || [])
  const [loading, setLoading] = useState(() => !(getCachedMyOrders(user?.id)?.length))
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [toastMsg, setToastMsg] = useState('')
  const [filterTab, setFilterTab] = useState('all') // 'all' | 'menunggu_pembayaran' | 'pembayaran_tertunda' | 'pembayaran_berhasil'
  const [search, setSearch] = useState('')
  const [syncingCode, setSyncingCode] = useState('')

  const showToast = (msg) => {
    setToastMsg(msg)
    setTimeout(() => setToastMsg(''), 3500)
  }

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!user?.id) return
    if (!silent) setRefreshing(true)
    try {
      const fresh = await listMyOrders(user.id)
      setOrders(fresh)
      setError('')
    } catch (err) {
      setError(err.message || 'Gagal memuat riwayat transaksi.')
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

  const normalizedTx = useMemo(() => {
    return orders.map(o => ({
      ...o,
      effectivePaymentStatus: isOrderPaid(o)
        ? 'pembayaran_berhasil'
        : (o.payment_status || 'menunggu_pembayaran'),
    }))
  }, [orders])

  const counts = useMemo(() => {
    const active = normalizedTx.filter(o => o.status !== 'cancelled')
    return {
      all: normalizedTx.length,
      menunggu_pembayaran: active.filter(o => o.effectivePaymentStatus === 'menunggu_pembayaran').length,
      pembayaran_tertunda: active.filter(o => o.effectivePaymentStatus === 'pembayaran_tertunda').length,
      pembayaran_berhasil: normalizedTx.filter(o => o.effectivePaymentStatus === 'pembayaran_berhasil').length,
    }
  }, [normalizedTx])

  const paidTotal = useMemo(() => (
    normalizedTx
      .filter(o => o.effectivePaymentStatus === 'pembayaran_berhasil')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0)
  ), [normalizedTx])

  const unpaidTotal = useMemo(() => (
    normalizedTx
      .filter(o => o.status !== 'cancelled' && o.effectivePaymentStatus !== 'pembayaran_berhasil')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0)
  ), [normalizedTx])

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase()
    return normalizedTx.filter(o => {
      if (filterTab !== 'all') {
        if (filterTab !== 'pembayaran_berhasil' && o.status === 'cancelled') return false
        if (o.effectivePaymentStatus !== filterTab) return false
      }
      if (!q) return true
      return (
        o.order_code?.toLowerCase().includes(q) ||
        o.midtrans_order_id?.toLowerCase().includes(q) ||
        o.payment_method?.toLowerCase().includes(q) ||
        o.material?.toLowerCase().includes(q) ||
        `${o.width_cm}x${o.height_cm}`.includes(q)
      )
    })
  }, [normalizedTx, filterTab, search])

  const handleSyncSingle = async (ord) => {
    if (syncingCode) return
    setSyncingCode(ord.order_code)
    try {
      const res = await checkMidtransPaymentStatus(ord.order_code)
      const meta = getPaymentStatusMeta(res.payment_status)
      showToast(`#${ord.order_code} → ${meta.label}`)
      await load({ silent: true })
    } catch (err) {
      showToast(err.message || 'Gagal memeriksa status transaksi.')
    } finally {
      setSyncingCode('')
    }
  }

  const handleDownloadInvoice = (ord) => {
    const txt = buildTransactionInvoiceTxt(ord)
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `invoice-${ord.order_code}.txt`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="page active">
      <div className="container my-orders-shell">
        {/* Clean Editorial Header matching Pesanan Saya */}
        <div className="my-orders-open-header">
          <div>
            <div className="user-hero-eyebrow">
              <span className={`live-sync-dot ${refreshing ? 'syncing' : ''}`} />
              {refreshing ? 'MENYINKRONKAN TRANSAKSI...' : 'PEMBAYARAN & INVOICE • MIDTRANS CORE API'}
            </div>
            <h2>Riwayat Transaksi</h2>
            <p className="my-orders-inline-stats">
              {loading ? (
                'Loading, please wait... Sedang mengambil buku transaksi Anda.'
              ) : (
                <>
                  <strong>{counts.all}</strong> Transaksi · Lunas <strong style={{ color: '#6ee7b7' }}>{formatIDR(paidTotal)}</strong>
                  {unpaidTotal > 0 && (
                    <> · Tagihan aktif <strong style={{ color: '#fbbf24' }}>{formatIDR(unpaidTotal)}</strong></>
                  )}
                </>
              )}
            </p>
          </div>

          <div className="user-page-hero-actions">
            <Link to="/pesanan" className="btn btn-secondary btn-sm">
              <Icon name="clock" size="sm" /> Pesanan Saya
            </Link>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => load()} disabled={refreshing}>
              <Icon name="refreshCw" size="sm" /> {refreshing ? 'Memuat...' : 'Refresh'}
            </button>
          </div>
        </div>

        {toastMsg && (
          <div className="status-banner success" style={{ marginBottom: 16 }}>
            <Icon name="checkCircle" size="sm" />
            <div><strong>{toastMsg}</strong></div>
          </div>
        )}

        {error && (
          <div className="login-error" style={{ marginBottom: 16 }}>
            <Icon name="x" size="sm" />
            <span>{error}</span>
          </div>
        )}

        {/* Single Clean Filter & Search Toolbar */}
        <div className="my-orders-clean-toolbar">
          <div className="my-orders-underline-tabs" role="tablist">
            {[
              { id: 'all', label: 'Semua', count: counts.all },
              { id: 'menunggu_pembayaran', label: 'Menunggu Pembayaran', count: counts.menunggu_pembayaran },
              { id: 'pembayaran_tertunda', label: 'Pembayaran Tertunda', count: counts.pembayaran_tertunda },
              { id: 'pembayaran_berhasil', label: 'Pembayaran Berhasil', count: counts.pembayaran_berhasil },
            ].map(t => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={filterTab === t.id}
                className={`my-underline-tab ${filterTab === t.id ? 'active' : ''}`}
                onClick={() => setFilterTab(t.id)}
              >
                <span>{t.label}</span>
                <em>{t.count}</em>
              </button>
            ))}
          </div>

          <div className="my-orders-toolbar-right">
            <input
              type="text"
              className="my-clean-search"
              placeholder="Cari kode order, ref Midtrans, bank..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Ledger Content */}
        {loading ? (
          <div className="my-orders-skeleton-wrap">
            <div className="my-orders-loading-pill">
              <span className="login-spinner" style={{ width: 16, height: 16 }} />
              <span><strong>Loading, please wait...</strong> Sedang memuat riwayat pembayaran Anda.</span>
            </div>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="empty-state">
            <Icon name="creditCard" size="xl" />
            <h3>Belum ada transaksi di kategori ini</h3>
            <p>Setiap pembayaran QRIS, GoPay, dan Virtual Account pesanan Anda akan tercatat rapi di sini.</p>
            <Link to="/" className="btn btn-primary">Mulai Pesan Banner</Link>
          </div>
        ) : (
          <div className="mt-ledger-list">
            {filteredList.map(tx => {
              const pMeta = getPaymentStatusMeta(tx.effectivePaymentStatus)
              const mMeta = getPaymentMethodMeta(tx.payment_method)
              const ordMeta = STATUS_META[tx.status] || STATUS_META.received
              const isCancelled = tx.status === 'cancelled'
              const isPaid = tx.effectivePaymentStatus === 'pembayaran_berhasil'
              const payload = tx.payment_payload || {}

              return (
                <div key={tx.id} className={`mt-ledger-row tone-${pMeta.tone} ${isCancelled ? 'is-cancelled' : ''}`}>
                  <div className="mt-ledger-left">
                    <div className={`mt-ledger-icon tone-${pMeta.tone}`}>
                      <Icon
                        name={
                          isPaid
                            ? 'checkCircle'
                            : tx.effectivePaymentStatus === 'pembayaran_tertunda'
                              ? 'clock'
                              : 'creditCard'
                        }
                        size="md"
                      />
                    </div>

                    <div className="mt-ledger-info">
                      <div className="mt-ledger-top">
                        <Link to={`/pesanan/${tx.order_code}`} className="mt-ledger-code">
                          #{tx.order_code}
                        </Link>
                        {!isCancelled ? (
                          <span className={`mt-3status-pill sm tone-${pMeta.tone}`}>
                            {tx.effectivePaymentStatus === 'pembayaran_tertunda' && <span className="mt-pulse-dot" />}
                            {isPaid && <Icon name="check" size="sm" />}
                            {pMeta.label}
                          </span>
                        ) : (
                          <span className="badge badge-sm badge-red">Pesanan Dibatalkan</span>
                        )}
                        {mMeta && (
                          <span className="mt-method-mini-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {tx.payment_method && <PaymentMethodLogo method={tx.payment_method} size="xs" />}
                            <span>{mMeta.name}</span>
                          </span>
                        )}
                        {tx.payment_mode === 'sandbox' && (
                          <span className="mt-env-mini-pill sandbox">SANDBOX</span>
                        )}
                      </div>

                      <div className="mt-ledger-spec">
                        <strong>Banner {tx.width_cm} × {tx.height_cm} cm</strong>
                        <span>·</span>
                        <span>{tx.quantity} Pcs</span>
                        <span>·</span>
                        <span>{tx.material}</span>
                        <span>·</span>
                        <span>Produksi: {ordMeta.label}</span>
                      </div>

                      <div className="mt-ledger-meta">
                        <span>Dibuat {formatDateTime(tx.created_at)}</span>
                        {isPaid && tx.paid_at && (
                          <>
                            <span>•</span>
                            <span className="emerald">Lunas {formatDateTime(tx.paid_at)}</span>
                          </>
                        )}
                        {tx.midtrans_order_id && (
                          <>
                            <span>•</span>
                            <code>Ref: {tx.midtrans_order_id}</code>
                          </>
                        )}
                        {!isPaid && payload.va_number && (
                          <>
                            <span>•</span>
                            <code>VA {payload.bank || ''}: {payload.va_number}</code>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-ledger-right">
                    <div className="mt-ledger-amount-col">
                      <strong className="mt-ledger-amount">{formatIDR(tx.total)}</strong>
                      {(Number(tx.sale_discount) > 0 || Number(tx.coupon_discount) > 0) && (
                        <span className="mt-ledger-discount-note">
                          Hemat {formatIDR((Number(tx.sale_discount) || 0) + (Number(tx.coupon_discount) || 0))}
                        </span>
                      )}
                    </div>

                    <div className="mt-ledger-actions">
                      <button
                        type="button"
                        className="my-quiet-btn"
                        onClick={() => handleDownloadInvoice(tx)}
                        title="Unduh Invoice Transaksi (.txt)"
                      >
                        <Icon name="download" size="sm" /> Invoice
                      </button>

                      {!isCancelled && !isPaid && tx.midtrans_order_id && (
                        <button
                          type="button"
                          className="my-quiet-btn"
                          disabled={syncingCode === tx.order_code}
                          onClick={() => handleSyncSingle(tx)}
                        >
                          <Icon name="refreshCw" size="sm" />
                          {syncingCode === tx.order_code ? 'Cek...' : 'Cek Status'}
                        </button>
                      )}

                      <Link
                        to={`/pesanan/${tx.order_code}`}
                        className={`btn btn-sm ${!isCancelled && !isPaid ? 'btn-primary' : 'btn-secondary'}`}
                      >
                        {!isCancelled && !isPaid ? 'Bayar Sekarang' : 'Detail'}
                        <Icon name="arrowRight" size="sm" />
                      </Link>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
