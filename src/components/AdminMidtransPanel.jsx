import { useState, useEffect, useCallback } from 'react'
import Icon from './Icons'
import PaymentMethodLogo from './PaymentMethodLogo'
import { formatIDR } from '../context/OrderContext'
import {
  PAYMENT_METHODS,
  PAYMENT_STATUS_META,
  getPaymentStatusMeta,
  getPaymentMethodMeta,
  fetchAdminMidtransSettings,
  saveAdminMidtransSettings,
  testAdminMidtransKey,
  checkMidtransPaymentStatus,
} from '../lib/payments'

export default function AdminMidtransPanel({ orders = [], onRefreshOrders, showToast }) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [sqlMissing, setSqlMissing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [testingMode, setTestingMode] = useState('')
  const [testResult, setTestResult] = useState(null)
  const [showSandboxKey, setShowSandboxKey] = useState(false)
  const [showProdKey, setShowProdKey] = useState(false)
  const [copiedWebhook, setCopiedWebhook] = useState(false)
  const [syncingOrderCode, setSyncingOrderCode] = useState('')

  const [form, setForm] = useState({
    mode: 'sandbox',
    enabled: true,
    merchant_name: 'CetakBanner',
    sandbox_server_key: '',
    sandbox_client_key: '',
    production_server_key: '',
    production_client_key: '',
    enabled_methods: PAYMENT_METHODS.map(m => m.id),
    db_has_sandbox_key: false,
    db_has_production_key: false,
    env_has_sandbox_key: false,
    has_service_role_key: false,
  })

  const loadSettings = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const res = await fetchAdminMidtransSettings()
      if (res?.settings) {
        setForm(prev => ({
          ...prev,
          ...res.settings,
          enabled_methods: Array.isArray(res.settings.enabled_methods) && res.settings.enabled_methods.length > 0
            ? res.settings.enabled_methods
            : PAYMENT_METHODS.map(m => m.id),
        }))
        setSqlMissing(false)
      }
    } catch (err) {
      if (err?.payload?.sql_missing) {
        setSqlMissing(true)
      }
      setLoadError(err.message || 'Gagal memuat pengaturan Midtrans.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSettings()
  }, [loadSettings])

  const handleToggleMethod = (methodId) => {
    setForm(prev => {
      const exists = prev.enabled_methods.includes(methodId)
      const next = exists
        ? prev.enabled_methods.filter(m => m !== methodId)
        : [...prev.enabled_methods, methodId]
      return {
        ...prev,
        enabled_methods: next.length > 0 ? next : [methodId],
      }
    })
  }

  const handleSave = async (e) => {
    if (e) e.preventDefault()
    if (saving) return
    setSaving(true)
    setTestResult(null)
    try {
      await saveAdminMidtransSettings({
        mode: form.mode,
        enabled: form.enabled,
        merchant_name: form.merchant_name,
        sandbox_server_key: form.sandbox_server_key,
        sandbox_client_key: form.sandbox_client_key,
        production_server_key: form.production_server_key,
        production_client_key: form.production_client_key,
        enabled_methods: form.enabled_methods,
      })
      showToast?.(`Pengaturan Midtrans (${form.mode.toUpperCase()}) tersimpan ke database!`)
      await loadSettings()
    } catch (err) {
      showToast?.(err.message || 'Gagal menyimpan pengaturan Midtrans.', 'error')
      setTestResult({ ok: false, message: err.message })
    } finally {
      setSaving(false)
    }
  }

  const handleTestKey = async (targetMode) => {
    if (testingMode) return
    const keyToTest = targetMode === 'production'
      ? form.production_server_key
      : form.sandbox_server_key
    setTestingMode(targetMode)
    setTestResult(null)
    try {
      const res = await testAdminMidtransKey(targetMode, keyToTest)
      setTestResult({ ok: true, mode: targetMode, message: res.message })
      showToast?.(res.message)
    } catch (err) {
      setTestResult({ ok: false, mode: targetMode, message: err.message })
    } finally {
      setTestingMode('')
    }
  }

  const handleSyncOrder = async (orderCode) => {
    if (syncingOrderCode) return
    setSyncingOrderCode(orderCode)
    try {
      const res = await checkMidtransPaymentStatus(orderCode)
      const stMeta = getPaymentStatusMeta(res.payment_status)
      showToast?.(`${orderCode} → ${stMeta.label}`)
      onRefreshOrders?.()
    } catch (err) {
      showToast?.(err.message || 'Gagal menyinkronkan status.', 'error')
    } finally {
      setSyncingOrderCode('')
    }
  }

  const webhookUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/api/midtrans-webhook`
    : '/api/midtrans-webhook'

  const paidOrders = orders.filter(o => o.payment_status === 'pembayaran_berhasil')
  const pendingOrders = orders.filter(o => o.payment_status === 'pembayaran_tertunda')
  const waitingOrders = orders.filter(o => !o.payment_status || o.payment_status === 'menunggu_pembayaran')
  const paidVolume = paidOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0)

  const needsInitialDbSync = !sqlMissing && form.env_has_sandbox_key && !form.db_has_sandbox_key && Boolean(form.sandbox_server_key)

  return (
    <div className="mt-admin-wrap">
      {/* KPI Strip */}
      <div className="admin-kpi-strip staff-kpi-3" style={{ marginBottom: 18 }}>
        <div className="admin-kpi-card">
          <div className="admin-kpi-icon green"><Icon name="checkCircle" size="md" /></div>
          <div>
            <div className="admin-kpi-val">{formatIDR(paidVolume)}</div>
            <div className="admin-kpi-lbl">{paidOrders.length} Pembayaran Berhasil</div>
          </div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-icon amber"><Icon name="clock" size="md" /></div>
          <div>
            <div className="admin-kpi-val">{pendingOrders.length} Tertunda</div>
            <div className="admin-kpi-lbl">Kode VA / QRIS Aktif</div>
          </div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-icon purple"><Icon name="creditCard" size="md" /></div>
          <div>
            <div className="admin-kpi-val">
              {form.mode === 'production' ? 'PRODUCTION' : 'SANDBOX'}
            </div>
            <div className="admin-kpi-lbl">
              {waitingOrders.length} Menunggu Pembayaran
            </div>
          </div>
        </div>
      </div>

      {sqlMissing && (
        <div className="mt-alert-box warn">
          <Icon name="alertTriangle" size="md" />
          <div>
            <strong>Langkah Pertama: Jalankan SQL Migration di Supabase</strong>
            <p>
              Buka <strong>Supabase Dashboard → SQL Editor</strong>, salin isi file{' '}
              <code>supabase/midtrans_setup.sql</code>, lalu klik <strong>Run</strong>. Setelah itu klik tombol Muat Ulang di bawah.
            </p>
            <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 8 }} onClick={loadSettings}>
              <Icon name="refreshCw" size="sm" /> Muat Ulang Setelah Run SQL
            </button>
          </div>
        </div>
      )}

      {!sqlMissing && loadError && (
        <div className="mt-alert-box danger">
          <Icon name="x" size="md" />
          <div>
            <strong>Gagal memuat konfigurasi</strong>
            <p>{loadError}</p>
          </div>
        </div>
      )}

      {needsInitialDbSync && (
        <div className="mt-alert-box info">
          <Icon name="zap" size="md" />
          <div style={{ flex: 1 }}>
            <strong>Kunci Sandbox dari .env Terdeteksi!</strong>
            <p>
              Sandbox Server Key sudah dimuat otomatis ke kolom di bawah. Klik <strong>Simpan ke Database</strong> sekali agar tersimpan di tabel terkunci <code>payment_settings</code> Supabase.
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={handleSave}>
            <Icon name="check" size="sm" /> {saving ? 'Menyimpan...' : 'Simpan ke Database'}
          </button>
        </div>
      )}

      {/* Main Settings Form */}
      <form onSubmit={handleSave} className="admin-cms-card">
        <div className="admin-cms-card-head">
          <div>
            <h3><Icon name="creditCard" size="sm" /> Midtrans Core API — Sandbox &amp; Production Switcher</h3>
            <p>
              Semua kunci disimpan terenkripsi aksesnya oleh RLS di satu database Supabase (tidak pernah bocor ke browser publik).
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label className="mt-enable-switch">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={e => setForm(prev => ({ ...prev, enabled: e.target.checked }))}
              />
              <span>{form.enabled ? 'Gateway Aktif' : 'Nonaktif'}</span>
            </label>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving || loading || sqlMissing}>
              <Icon name="check" size="sm" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </div>

        {/* Mode Switcher Cards */}
        <div className="mt-mode-grid">
          <button
            type="button"
            className={`mt-mode-card ${form.mode === 'sandbox' ? 'active sandbox' : ''}`}
            onClick={() => setForm(prev => ({ ...prev, mode: 'sandbox' }))}
          >
            <div className="mt-mode-card-top">
              <span className="mt-mode-dot sandbox" />
              <strong>Mode Sandbox (Testing)</strong>
              {form.mode === 'sandbox' && <span className="badge badge-sm badge-yellow">AKTIF</span>}
            </div>
            <p>
              Untuk uji coba developer menggunakan Midtrans Payment Simulator. Tidak memotong saldo uang asli &amp; tanpa verifikasi KTP/NPWP.
            </p>
          </button>

          <button
            type="button"
            className={`mt-mode-card ${form.mode === 'production' ? 'active production' : ''}`}
            onClick={() => setForm(prev => ({ ...prev, mode: 'production' }))}
          >
            <div className="mt-mode-card-top">
              <span className="mt-mode-dot production" />
              <strong>Mode Production (Live Toko)</strong>
              {form.mode === 'production' && <span className="badge badge-sm badge-green">LIVE</span>}
            </div>
            <p>
              Transaksi nyata pelanggan (QRIS, GoPay &amp; Virtual Account Bank asli). Aktifkan setelah pemilik toko memasukkan Production Server Key.
            </p>
          </button>
        </div>

        {/* Key Credentials Split */}
        <div className="mt-keys-grid">
          {/* Sandbox Box */}
          <div className={`mt-key-panel ${form.mode === 'sandbox' ? 'is-current' : ''}`}>
            <div className="mt-key-panel-head">
              <div>
                <h4>Kredensial Sandbox</h4>
                <span>dashboard.sandbox.midtrans.com</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={Boolean(testingMode) || !form.sandbox_server_key}
                onClick={() => handleTestKey('sandbox')}
              >
                <Icon name="zap" size="sm" />
                {testingMode === 'sandbox' ? 'Mengetes...' : 'Tes Kunci'}
              </button>
            </div>

            <div className="admin-cms-field">
              <label>Sandbox Server Key *</label>
              <div className="mt-secret-input-wrap">
                <input
                  type={showSandboxKey ? 'text' : 'password'}
                  placeholder="SB-Mid-server-xxxxxxxxxxxxxxxxxxxx"
                  value={form.sandbox_server_key}
                  onChange={e => setForm(prev => ({ ...prev, sandbox_server_key: e.target.value }))}
                  autoComplete="off"
                />
                <button
                  type="button"
                  className="mt-eye-btn"
                  onClick={() => setShowSandboxKey(v => !v)}
                  title={showSandboxKey ? 'Sembunyikan' : 'Tampilkan'}
                >
                  <Icon name="eye" size="sm" />
                </button>
              </div>
            </div>

            <div className="admin-cms-field" style={{ marginTop: 10 }}>
              <label>Sandbox Client Key (Opsional untuk Core API)</label>
              <input
                type="text"
                placeholder="SB-Mid-client-xxxxxxxxxxxxxxxx"
                value={form.sandbox_client_key}
                onChange={e => setForm(prev => ({ ...prev, sandbox_client_key: e.target.value }))}
                autoComplete="off"
              />
            </div>
          </div>

          {/* Production Box */}
          <div className={`mt-key-panel ${form.mode === 'production' ? 'is-current prod' : ''}`}>
            <div className="mt-key-panel-head">
              <div>
                <h4>Kredensial Production (Pemilik Situs)</h4>
                <span>dashboard.midtrans.com</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={Boolean(testingMode) || !form.production_server_key}
                onClick={() => handleTestKey('production')}
              >
                <Icon name="shieldCheck" size="sm" />
                {testingMode === 'production' ? 'Mengetes...' : 'Tes Kunci'}
              </button>
            </div>

            <div className="admin-cms-field">
              <label>Production Server Key *</label>
              <div className="mt-secret-input-wrap">
                <input
                  type={showProdKey ? 'text' : 'password'}
                  placeholder="Mid-server-xxxxxxxxxxxxxxxxxxxx"
                  value={form.production_server_key}
                  onChange={e => setForm(prev => ({ ...prev, production_server_key: e.target.value }))}
                  autoComplete="off"
                />
                <button
                  type="button"
                  className="mt-eye-btn"
                  onClick={() => setShowProdKey(v => !v)}
                  title={showProdKey ? 'Sembunyikan' : 'Tampilkan'}
                >
                  <Icon name="eye" size="sm" />
                </button>
              </div>
            </div>

            <div className="admin-cms-field" style={{ marginTop: 10 }}>
              <label>Production Client Key (Opsional untuk Core API)</label>
              <input
                type="text"
                placeholder="Mid-client-xxxxxxxxxxxxxxxx"
                value={form.production_client_key}
                onChange={e => setForm(prev => ({ ...prev, production_client_key: e.target.value }))}
                autoComplete="off"
              />
            </div>
          </div>
        </div>

        {testResult && (
          <div className={`mt-alert-box ${testResult.ok ? 'success' : 'danger'}`} style={{ marginTop: 14 }}>
            <Icon name={testResult.ok ? 'checkCircle' : 'x'} size="sm" />
            <span>{testResult.message}</span>
          </div>
        )}

        {/* Enabled Channels & Webhook */}
        <div className="mt-methods-config">
          <div className="admin-cms-field">
            <label>Metode Pembayaran Aktif di Custom UI</label>
            <div className="mt-method-toggles">
              {PAYMENT_METHODS.map(m => {
                const checked = form.enabled_methods.includes(m.id)
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`mt-method-toggle-chip ${checked ? 'active' : ''}`}
                    onClick={() => handleToggleMethod(m.id)}
                  >
                    <Icon name={checked ? 'checkCircle' : 'plus'} size="sm" />
                    <PaymentMethodLogo method={m.id} size="xs" />
                    <span>{m.name}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-webhook-box">
            <div>
              <span className="mt-webhook-lbl">Payment Notification Webhook URL (Midtrans Dashboard → Settings → Payment)</span>
              <code>{webhookUrl}</code>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                navigator.clipboard?.writeText(webhookUrl)
                setCopiedWebhook(true)
                setTimeout(() => setCopiedWebhook(false), 2000)
              }}
            >
              <Icon name={copiedWebhook ? 'check' : 'copy'} size="sm" />
              {copiedWebhook ? 'Tersalin' : 'Salin URL'}
            </button>
          </div>
        </div>
      </form>

      {/* Live Transaction Feed in Admin */}
      <div className="admin-cms-card" style={{ marginTop: 18 }}>
        <div className="admin-cms-card-head">
          <div>
            <h3><Icon name="history" size="sm" /> Monitor Riwayat Transaksi Pembayaran ({orders.length})</h3>
            <p>
              Status pembayaran dibatasi pada 3 tahap: <strong>{PAYMENT_STATUS_META.menunggu_pembayaran.label}</strong>,{' '}
              <strong>{PAYMENT_STATUS_META.pembayaran_tertunda.label}</strong>, dan{' '}
              <strong>{PAYMENT_STATUS_META.pembayaran_berhasil.label}</strong>.
            </p>
          </div>
          {onRefreshOrders && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRefreshOrders}>
              <Icon name="refreshCw" size="sm" /> Refresh
            </button>
          )}
        </div>

        {orders.length === 0 ? (
          <div className="admin-cms-empty">Belum ada transaksi tercatat di database.</div>
        ) : (
          <div className="mt-tx-admin-table">
            {orders.slice(0, 20).map(ord => {
              const pMeta = getPaymentStatusMeta(ord.payment_status)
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
                    </div>
                    <div className="mt-tx-admin-sub">
                      <span>{ord.contact?.full_name || 'Pelanggan'}</span>
                      <span>•</span>
                      <span>Banner {ord.width_cm}×{ord.height_cm} cm ({ord.quantity} Pcs)</span>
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
                    {ord.midtrans_order_id && ord.payment_status !== 'pembayaran_berhasil' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={syncingOrderCode === ord.order_code}
                        onClick={() => handleSyncOrder(ord.order_code)}
                      >
                        <Icon name="refreshCw" size="sm" />
                        {syncingOrderCode === ord.order_code ? 'Cek...' : 'Cek Midtrans'}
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
}
