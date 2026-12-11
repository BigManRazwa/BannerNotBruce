import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icons'
import PaymentMethodLogo from './PaymentMethodLogo'
import { formatIDR } from '../context/OrderContext'
import { formatDateTime } from '../lib/orderStatus'
import {
  PAYMENT_METHODS,
  getPaymentStatusMeta,
  getPaymentMethodMeta,
  getPublicPaymentConfig,
  createMidtransCharge,
  checkMidtransPaymentStatus,
  resetMidtransPaymentMethod,
} from '../lib/payments'

const BANK_GUIDE_STEPS = {
  qris: [
    'Buka aplikasi M-Banking (BCA, Mandiri, BRI, BNI, dll.) atau E-Wallet (GoPay, OVO, DANA, ShopeePay).',
    'Pilih menu Scan QRIS lalu arahkan kamera ke kode QR di samping (atau unggah gambar QR).',
    'Pastikan nominal sesuai tagihan lalu konfirmasi PIN. Status akan berubah menjadi Pembayaran Berhasil secara otomatis.',
  ],
  gopay: [
    'Buka aplikasi Gojek di ponsel Anda dan pilih menu Bayar (Scan QR) — atau klik tombol Buka GoPay di perangkat mobile.',
    'Periksa detail tagihan CetakBanner lalu konfirmasi dengan PIN GoPay Anda.',
    'Status pesanan langsung diperbarui menjadi Pembayaran Berhasil.',
  ],
  bca_va: [
    'Buka myBCA / BCA mobile → m-Transfer → BCA Virtual Account (atau ATM BCA → Transaksi Lainnya → Transfer → ke Rek BCA Virtual Account).',
    'Tempel Nomor Virtual Account BCA yang tertera di atas.',
    'Periksa nominal tagihan yang muncul otomatis, lalu konfirmasi pembayaran.',
  ],
  bni_va: [
    'Buka Wondr by BNI / BNI Mobile Banking → Transfer → Virtual Account Billing.',
    'Masukkan Nomor Virtual Account BNI di atas pada tab Input Baru.',
    'Pastikan total tagihan sesuai, masukkan MPIN, dan selesaikan transaksi.',
  ],
  bri_va: [
    'Buka aplikasi BRImo → pilih menu BRIVA → Pembayaran Baru.',
    'Tempel Nomor BRIVA (Virtual Account BRI) di atas.',
    'Konfirmasi nominal tagihan yang tampil dan masukkan PIN BRImo.',
  ],
  mandiri_bill: [
    'Buka aplikasi Livin\' by Mandiri → pilih menu Bayar → Multipayment.',
    'Cari penyedia jasa dengan Kode Perusahaan (70012 / Midtrans), lalu masukkan Kode Bayar (Bill Key) di atas.',
    'Periksa rincian tagihan dan konfirmasi dengan PIN Livin\'.',
  ],
  permata_va: [
    'Buka PermataME / ATM Bersama / jaringan Prima → Pembayaran Tagihan → Virtual Account.',
    'Masukkan Nomor Virtual Account Permata di atas.',
    'Periksa nominal yang tampil lalu selesaikan pembayaran.',
  ],
}

function formatCountdown(expiryTime) {
  if (!expiryTime) return null
  // Midtrans expiry_time format is typically "YYYY-MM-DD HH:mm:ss" in WIB (+07:00)
  const normalized = String(expiryTime).includes('T')
    ? expiryTime
    : `${String(expiryTime).trim().replace(' ', 'T')}+07:00`
  const targetMs = new Date(normalized).getTime()
  if (Number.isNaN(targetMs)) return null
  const diffSec = Math.floor((targetMs - Date.now()) / 1000)
  if (diffSec <= 0) return { expired: true, text: 'Waktu habis' }

  const hrs = Math.floor(diffSec / 3600)
  const mins = Math.floor((diffSec % 3600) / 60)
  const secs = diffSec % 60
  const pad = n => String(n).padStart(2, '0')
  return {
    expired: false,
    text: hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`,
  }
}

export default function PaymentGatewayCard({ order, onOrderUpdated }) {
  const [publicCfg, setPublicCfg] = useState(null)
  const [selectedMethod, setSelectedMethod] = useState(order?.payment_method || 'qris')
  const [charging, setCharging] = useState(false)
  const [checking, setChecking] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [switchingMethod, setSwitchingMethod] = useState(false)
  const [error, setError] = useState('')
  const [statusNotice, setStatusNotice] = useState('')
  const [copiedField, setCopiedField] = useState('')
  const [countdown, setCountdown] = useState(null)

  const paymentStatus = order?.payment_status || 'menunggu_pembayaran'
  const statusMeta = getPaymentStatusMeta(paymentStatus)
  const payload = order?.payment_payload || {}
  const activeMethodId = order?.payment_method || selectedMethod
  const activeMethodMeta = getPaymentMethodMeta(activeMethodId)

  useEffect(() => {
    let cancelled = false
    getPublicPaymentConfig()
      .then(cfg => {
        if (!cancelled && cfg) setPublicCfg(cfg)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (order?.payment_method) {
      setSelectedMethod(order.payment_method)
    }
  }, [order?.payment_method])

  const availableMethods = useMemo(() => {
    const enabledIds = Array.isArray(publicCfg?.enabled_methods) && publicCfg.enabled_methods.length > 0
      ? publicCfg.enabled_methods
      : PAYMENT_METHODS.map(m => m.id)
    const filtered = PAYMENT_METHODS.filter(m => enabledIds.includes(m.id))
    return filtered.length > 0 ? filtered : PAYMENT_METHODS
  }, [publicCfg])

  // Live countdown timer while payment is pending
  useEffect(() => {
    if (paymentStatus !== 'pembayaran_tertunda' || !payload?.expiry_time) {
      setCountdown(null)
      return
    }
    const tick = () => setCountdown(formatCountdown(payload.expiry_time))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [paymentStatus, payload?.expiry_time])

  const handleCheckStatus = useCallback(async (silent = false) => {
    if (!order?.order_code || checking) return
    if (!silent) {
      setChecking(true)
      setError('')
      setStatusNotice('')
    }
    try {
      const res = await checkMidtransPaymentStatus(order.order_code)
      if (res?.payment_status && res.payment_status !== order.payment_status) {
        await onOrderUpdated?.()
        if (!silent) {
          setStatusNotice(`Status diperbarui: ${getPaymentStatusMeta(res.payment_status).label}`)
        }
      } else if (!silent) {
        setStatusNotice(
          res?.payment_status === 'pembayaran_berhasil'
            ? 'Pembayaran telah terverifikasi lunas!'
            : 'Pembayaran masih menunggu penyelesaian dari bank / e-wallet.'
        )
      }
    } catch (err) {
      if (!silent) setError(err.message || 'Gagal memeriksa status pembayaran.')
    } finally {
      if (!silent) setChecking(false)
    }
  }, [order?.order_code, order?.payment_status, checking, onOrderUpdated])

  // Gentle auto-poll every 9 seconds while pending and browser tab is visible
  useEffect(() => {
    if (paymentStatus !== 'pembayaran_tertunda' || !order?.midtrans_order_id) return
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      handleCheckStatus(true)
    }, 9000)
    return () => clearInterval(timer)
  }, [paymentStatus, order?.midtrans_order_id, handleCheckStatus])

  if (!order || order.status === 'cancelled') return null

  const copyText = (key, value) => {
    if (!value) return
    navigator.clipboard?.writeText(String(value))
    setCopiedField(key)
    setTimeout(() => setCopiedField(''), 2000)
  }

  const handleCreateCharge = async (methodOverride = null) => {
    const methodToUse = methodOverride || selectedMethod
    if (!methodToUse || charging) return
    setCharging(true)
    setError('')
    setStatusNotice('')
    try {
      await createMidtransCharge(order.order_code, methodToUse)
      setSwitchingMethod(false)
      await onOrderUpdated?.()
    } catch (err) {
      setError(err.message || 'Gagal membuat kode pembayaran Midtrans.')
    } finally {
      setCharging(false)
    }
  }

  const handleOpenMethodSwitcher = async () => {
    if (paymentStatus === 'pembayaran_tertunda') {
      setSwitchingMethod(true)
      setError('')
      setStatusNotice('')
      return
    }
    setResetting(true)
    try {
      await resetMidtransPaymentMethod(order.order_code)
      await onOrderUpdated?.()
    } catch (err) {
      setError(err.message || 'Gagal mereset metode pembayaran.')
    } finally {
      setResetting(false)
    }
  }

  const currentMode = order.payment_mode || publicCfg?.mode || 'sandbox'
  const isSandbox = currentMode === 'sandbox'
  const prevRawExpired = paymentStatus === 'menunggu_pembayaran' &&
    ['expire', 'cancel', 'deny', 'failure'].includes(String(payload?.raw_status || '').toLowerCase())

  const showPicker = paymentStatus === 'menunggu_pembayaran' || switchingMethod
  const guideSteps = BANK_GUIDE_STEPS[activeMethodId] || BANK_GUIDE_STEPS.qris

  return (
    <div className={`mt-pay-shell tone-${statusMeta.tone}`}>
      {/* Header Bar */}
      <div className="mt-pay-header">
        <div className="mt-pay-header-left">
          <div className={`mt-pay-status-icon tone-${statusMeta.tone}`}>
            <Icon
              name={
                paymentStatus === 'pembayaran_berhasil'
                  ? 'checkCircle'
                  : paymentStatus === 'pembayaran_tertunda'
                    ? 'clock'
                    : 'creditCard'
              }
              size="md"
            />
          </div>
          <div>
            <div className="mt-pay-title-row">
              <h3>Pembayaran Pesanan</h3>
              {isSandbox && (
                <span className="mt-sandbox-pill" title="Transaksi mode uji coba developer (tidak memotong uang asli)">
                  SANDBOX TEST
                </span>
              )}
            </div>
            <p>{statusMeta.desc}</p>
          </div>
        </div>

        <div className="mt-pay-header-right">
          <span className={`mt-3status-pill tone-${statusMeta.tone}`}>
            {paymentStatus === 'pembayaran_tertunda' && <span className="mt-pulse-dot" />}
            {paymentStatus === 'pembayaran_berhasil' && <Icon name="check" size="sm" />}
            {statusMeta.label}
          </span>
          {paymentStatus === 'pembayaran_tertunda' && countdown && (
            <span className={`mt-countdown-chip ${countdown.expired ? 'expired' : ''}`}>
              <Icon name="clock" size="sm" />
              {countdown.text}
            </span>
          )}
        </div>
      </div>

      {/* Previous charge expired/cancelled banner */}
      {prevRawExpired && !switchingMethod && (
        <div className="mt-inline-notice warn">
          <Icon name="alertTriangle" size="sm" />
          <span>Kode pembayaran sebelumnya telah kedaluwarsa atau dibatalkan. Silakan buat kode pembayaran baru di bawah.</span>
        </div>
      )}

      {error && (
        <div className="mt-inline-notice danger">
          <Icon name="x" size="sm" />
          <span>{error}</span>
        </div>
      )}

      {statusNotice && !error && (
        <div className="mt-inline-notice info">
          <Icon name="checkCircle" size="sm" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* =========================================================
          STATE 3: PEMBAYARAN BERHASIL (PAID RECEIPT)
      ========================================================= */}
      {paymentStatus === 'pembayaran_berhasil' && (
        <div className="mt-paid-body">
          <div className="mt-paid-grid">
            <div className="mt-paid-kv">
              <span>Nominal Lunas</span>
              <strong className="emerald">{formatIDR(order.total)}</strong>
            </div>
            <div className="mt-paid-kv">
              <span>Metode Pembayaran</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
                {order.payment_method && <PaymentMethodLogo method={order.payment_method} size="xs" />}
                <strong>{activeMethodMeta?.name || 'Terverifikasi'}</strong>
              </div>
            </div>
            <div className="mt-paid-kv">
              <span>Waktu Pembayaran</span>
              <strong>{formatDateTime(order.paid_at || order.payment_updated_at || order.updated_at)}</strong>
            </div>
            <div className="mt-paid-kv">
              <span>ID Referensi Midtrans</span>
              <code>{order.midtrans_order_id || `#${order.order_code}`}</code>
            </div>
          </div>
          <div className="mt-paid-footer">
            <span className="mt-queue-unlocked-chip">
              <Icon name="printer" size="sm" />
              Antrean Cetak Terbuka — Tim produksi sedang memproses banner Anda
            </span>
            <Link to="/transaksi" className="btn btn-secondary btn-sm">
              <Icon name="history" size="sm" /> Lihat Riwayat Transaksi
            </Link>
          </div>
        </div>
      )}

      {/* =========================================================
          STATE 1 (OR SWITCHING): METHOD PICKER (MENUNGGU PEMBAYARAN)
      ========================================================= */}
      {paymentStatus !== 'pembayaran_berhasil' && showPicker && (
        <div className="mt-picker-body">
          <div className="mt-amount-banner">
            <div>
              <span>Total Tagihan Pesanan #{order.order_code}</span>
              <strong>{formatIDR(order.total)}</strong>
            </div>
            {switchingMethod && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSwitchingMethod(false)}
              >
                Kembali ke Kode Aktif
              </button>
            )}
          </div>

          <div className="mt-method-grid">
            {availableMethods.map(m => {
              const isSelected = selectedMethod === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`mt-method-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedMethod(m.id)}
                >
                  <div className="mt-method-card-top">
                    <PaymentMethodLogo method={m.id} size="md" />
                    <span className="mt-method-tag">{m.tag}</span>
                  </div>
                  <strong className="mt-method-name">{m.name}</strong>
                  <span className="mt-method-sub">{m.subtitle}</span>
                </button>
              )
            })}
          </div>

          <div className="mt-picker-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={charging}
              onClick={() => handleCreateCharge(selectedMethod)}
            >
              {charging ? (
                <>
                  <span className="login-spinner" style={{ width: 16, height: 16 }} />
                  Membuat Kode Pembayaran...
                </>
              ) : (
                <>
                  <Icon name="zap" size="sm" />
                  Bayar dengan {getPaymentMethodMeta(selectedMethod)?.name || 'Metode Terpilih'} ({formatIDR(order.total)})
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* =========================================================
          STATE 2: PEMBAYARAN TERTUNDA (ACTIVE QRIS / GOPAY / VA)
      ========================================================= */}
      {paymentStatus === 'pembayaran_tertunda' && !switchingMethod && (
        <div className="mt-pending-body">
          <div className="mt-pending-layout">
            {/* Left: Payment Credential (QR or VA Box) */}
            <div className="mt-credential-panel">
              <div className="mt-cred-method-bar">
                <PaymentMethodLogo method={activeMethodId} size="lg" />
                <div>
                  <strong>{activeMethodMeta?.name}</strong>
                  {order.midtrans_order_id && <code>Ref: {order.midtrans_order_id}</code>}
                </div>
              </div>

              {/* QRIS / GoPay QR Renderer */}
              {(activeMethodId === 'qris' || activeMethodId === 'gopay') && (
                <div className="mt-qr-stage">
                  {payload.qr_url ? (
                    <div className="mt-qr-frame">
                      <img src={payload.qr_url} alt={`QR ${activeMethodMeta?.name}`} />
                    </div>
                  ) : (
                    <div className="mt-qr-fallback">
                      <Icon name="maximize" size="xl" />
                      <span>QR Code siap digunakan</span>
                    </div>
                  )}

                  <div className="mt-qr-actions">
                    {payload.qr_url && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => copyText('qr_url', payload.qr_url)}
                      >
                        <Icon name={copiedField === 'qr_url' ? 'check' : 'copy'} size="sm" />
                        {copiedField === 'qr_url' ? 'URL QR Tersalin' : 'Salin URL QR'}
                      </button>
                    )}
                    {payload.qr_url && (
                      <a
                        href={payload.qr_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                      >
                        <Icon name="externalLink" size="sm" /> Buka Gambar QR
                      </a>
                    )}
                    {payload.deeplink_url && (
                      <a
                        href={payload.deeplink_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-primary btn-sm"
                      >
                        Buka Aplikasi GoPay ↗
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* Mandiri Bill Payment (Company Code + Bill Key) */}
              {activeMethodId === 'mandiri_bill' && (
                <div className="mt-va-stack">
                  <div className="mt-va-box">
                    <span className="mt-va-lbl">Kode Perusahaan (Biller Code)</span>
                    <div className="mt-va-row">
                      <strong className="mt-va-code">{payload.biller_code || '70012'}</strong>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => copyText('biller', payload.biller_code || '70012')}
                      >
                        <Icon name={copiedField === 'biller' ? 'check' : 'copy'} size="sm" />
                        {copiedField === 'biller' ? 'Tersalin' : 'Salin'}
                      </button>
                    </div>
                  </div>

                  <div className="mt-va-box">
                    <span className="mt-va-lbl">Kode Bayar (Bill Key)</span>
                    <div className="mt-va-row">
                      <strong className="mt-va-code">{payload.bill_key || '—'}</strong>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => copyText('bill_key', payload.bill_key)}
                      >
                        <Icon name={copiedField === 'bill_key' ? 'check' : 'copy'} size="sm" />
                        {copiedField === 'bill_key' ? 'Tersalin!' : 'Salin Kode'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Standard Bank Virtual Account (BCA / BNI / BRI / Permata) */}
              {activeMethodId !== 'qris' && activeMethodId !== 'gopay' && activeMethodId !== 'mandiri_bill' && (
                <div className="mt-va-stack">
                  <div className="mt-va-box">
                    <span className="mt-va-lbl">Nomor Virtual Account {payload.bank || activeMethodMeta?.shortCode}</span>
                    <div className="mt-va-row">
                      <strong className="mt-va-code">{payload.va_number || '—'}</strong>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => copyText('va', payload.va_number)}
                      >
                        <Icon name={copiedField === 'va' ? 'check' : 'copy'} size="sm" />
                        {copiedField === 'va' ? 'VA Tersalin!' : 'Salin Nomor VA'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Copyable Exact Total */}
              <div className="mt-va-box compact">
                <span className="mt-va-lbl">Total Nominal Pembayaran</span>
                <div className="mt-va-row">
                  <strong className="mt-va-amount">{formatIDR(order.total)}</strong>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => copyText('amount', Math.round(Number(order.total) || 0))}
                  >
                    <Icon name={copiedField === 'amount' ? 'check' : 'copy'} size="sm" />
                    {copiedField === 'amount' ? 'Nominal Tersalin' : 'Salin Angka'}
                  </button>
                </div>
              </div>

              {/* Sandbox Simulator Quick Helper */}
              {isSandbox && (
                <div className="mt-sandbox-helper">
                  <div>
                    <strong>Mode Uji Coba Sandbox Aktif</strong>
                    <span>
                      {activeMethodId === 'qris' || activeMethodId === 'gopay'
                        ? 'Salin URL QR di atas lalu tempel di Midtrans Simulator untuk menyimulasikan pembayaran lunas.'
                        : 'Salin Nomor VA / Kode Bayar di atas lalu bayar melalui Midtrans Payment Simulator.'}
                    </span>
                  </div>
                  <a
                    href="https://simulator.sandbox.midtrans.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    <Icon name="externalLink" size="sm" /> Buka Simulator
                  </a>
                </div>
              )}
            </div>

            {/* Right: Step-by-Step Guide & Status Controls */}
            <div className="mt-guide-panel">
              <h4>Cara Membayar ({activeMethodMeta?.shortCode})</h4>
              <ol className="mt-guide-list">
                {guideSteps.map((step, idx) => (
                  <li key={idx}>
                    <span className="mt-guide-num">{idx + 1}</span>
                    <p>{step}</p>
                  </li>
                ))}
              </ol>

              {payload.expiry_time && (
                <div className="mt-expiry-meta">
                  <Icon name="clock" size="sm" />
                  <span>Batas waktu pembayaran: <strong>{payload.expiry_time} WIB</strong></span>
                </div>
              )}

              <div className="mt-pending-controls">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={checking}
                  onClick={() => handleCheckStatus(false)}
                >
                  <Icon name="refreshCw" size="sm" />
                  {checking ? 'Memeriksa ke Midtrans...' : 'Saya Sudah Bayar — Cek Status'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={resetting || charging}
                  onClick={handleOpenMethodSwitcher}
                >
                  Ganti Metode Pembayaran
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
