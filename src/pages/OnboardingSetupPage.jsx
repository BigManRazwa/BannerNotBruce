import { useState, useEffect, useRef } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import Icon from '../components/Icons'
import { useAuth } from '../context/AuthContext'
import { useOrder } from '../context/OrderContext'
import { consumeReturnTo } from '../lib/returnTo'

export const PROVINCES = [
  'Aceh', 'Sumatera Utara', 'Sumatera Barat', 'Riau', 'Kepulauan Riau', 'Jambi', 'Sumatera Selatan',
  'Kepulauan Bangka Belitung', 'Bengkulu', 'Lampung', 'DKI Jakarta', 'Banten', 'Jawa Barat',
  'Jawa Tengah', 'DI Yogyakarta', 'Jawa Timur', 'Bali', 'Nusa Tenggara Barat', 'Nusa Tenggara Timur',
  'Kalimantan Barat', 'Kalimantan Tengah', 'Kalimantan Selatan', 'Kalimantan Timur', 'Kalimantan Utara',
  'Sulawesi Utara', 'Gorontalo', 'Sulawesi Tengah', 'Sulawesi Barat', 'Sulawesi Selatan',
  'Sulawesi Tenggara', 'Maluku', 'Maluku Utara', 'Papua', 'Papua Barat', 'Papua Barat Daya',
  'Papua Selatan', 'Papua Tengah', 'Papua Pegunungan',
]

function validate(values) {
  const errors = {}
  if (values.full_name.trim().length < 3) errors.full_name = 'Nama lengkap minimal 3 karakter.'
  const phone = values.phone.replace(/[\s-]/g, '')
  if (!/^(\+62|62|0)8\d{7,12}$/.test(phone)) errors.phone = 'Masukkan nomor WhatsApp yang valid, contoh 0812 3456 7890.'
  if (values.address.trim().length < 10) errors.address = 'Tulis alamat lengkap (jalan, nomor, RT/RW).'
  if (values.city.trim().length < 3) errors.city = 'Kota / kabupaten wajib diisi.'
  if (!values.province) errors.province = 'Pilih provinsi.'
  if (!/^\d{5}$/.test(values.postal_code.trim())) errors.postal_code = 'Kode pos harus 5 angka.'
  return errors
}

/**
 * Dedicated First-Login Credentials Setup Page (/setup-akun).
 * - Strictly accessible ONLY when the user is brand-new (`isNewUserSetupPending`).
 * - Opens with a Tutorial-style heavy-blurred centered prompt over the credentials fields
 *   so the user can either skip ("Isi Nanti") or fill it right away ("Ya, Isi Sekarang").
 */
export default function OnboardingSetupPage() {
  const navigate = useNavigate()
  const {
    user,
    loading,
    profile,
    isNewUserSetupPending,
    updateProfile,
    skipInitialSetup,
    signOut,
  } = useAuth()
  const { siteText } = useOrder()
  const brandName = (siteText?.brandName || 'CetakBanner').trim() || 'CetakBanner'

  const [showIntroPrompt, setShowIntroPrompt] = useState(true)
  // 0 = closed, 1 = spotlight Contact card, 2 = spotlight Shipping Address card
  const [guideStep, setGuideStep] = useState(0)
  const contactCardRef = useRef(null)
  const addressCardRef = useRef(null)
  const [values, setValues] = useState(profile)
  const [errors, setErrors] = useState({})
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [skipping, setSkipping] = useState(false)
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    setValues(profile)
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Guard: this page can ONLY be accessed by a brand-new user who hasn't completed or skipped setup
  if (!loading && (!user || !isNewUserSetupPending)) {
    return <Navigate to="/" replace />
  }

  const setField = (key) => (e) => {
    const next = { ...values, [key]: e.target.value }
    setValues(next)
    if (touched) setErrors(validate(next))
  }

  const handleSkipForLater = async () => {
    if (skipping || saving) return
    setSkipping(true)
    const target = consumeReturnTo() || '/'
    await skipInitialSetup()
    navigate(target === '/setup-akun' || target === '/profil' ? '/' : target, { replace: true })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setTouched(true)
    setSaveError('')
    const found = validate(values)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      document.querySelector('.form-input.has-error, .form-select.has-error, .form-textarea.has-error')?.focus()
      return
    }

    const target = consumeReturnTo() || '/'
    setSaving(true)
    const cleaned = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v).trim()]))
    const { error } = await updateProfile(cleaned)
    setSaving(false)

    if (error) {
      setSaveError(error.message || 'Gagal menyimpan data. Silakan coba lagi.')
      return
    }

    navigate(target === '/setup-akun' || target === '/profil' ? '/' : target, { replace: true })
  }

  const handleSignOut = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  const fieldClass = (base, key) => `${base} ${errors[key] ? 'has-error' : ''}`

  return (
    <div className="setup-account-shell">
      {/* Credentials Form Surface (heavily blurred underneath while the intro prompt is up!) */}
      <div className={`setup-account-content ${showIntroPrompt ? 'is-prompt-blurred' : ''}`}>
        <div className="container">
          <div className="profile-layout">
            <div className="setup-brand-topbar">
              <div className="navbar-logo" style={{ pointerEvents: 'none' }}>
                <div className="logo-icon"><Icon name="grid" size="sm" /></div>
                {brandName}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {guideStep === 0 && !showIntroPrompt && (
                  <button
                    type="button"
                    className="my-quiet-btn"
                    onClick={() => {
                      setGuideStep(1)
                      contactCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    }}
                  >
                    <Icon name="helpCircle" size="sm" /> Panduan Kolom
                  </button>
                )}
                <button type="button" className="my-quiet-btn" onClick={handleSignOut}>
                  <Icon name="logOut" size="sm" /> Ganti Akun
                </button>
              </div>
            </div>

            <div className="page-header" style={{ borderBottom: 'none', paddingBottom: 0 }}>
              <div className="breadcrumb">PENYIAPAN AKUN BARU</div>
              <h2>Data Kontak &amp; Pengiriman Awal</h2>
              <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 6 }}>
                Isi alamat default pengiriman banner Anda sekarang, atau klik <strong>Isi Nanti</strong> jika ingin melihat-lihat katalog terlebih dahulu.
              </p>
            </div>

            <div className="profile-alert">
              <Icon name="shieldCheck" size="sm" />
              <span>Login baru sebagai <strong>{user?.email}</strong>. Anda dapat mengubah data ini kapan saja di halaman Profil.</span>
            </div>

            <form onSubmit={handleSubmit} noValidate className={`profile-form ${guideStep > 0 ? 'has-field-guide' : ''}`}>
              <div
                ref={contactCardRef}
                className={`card setup-field-card ${guideStep === 1 ? 'is-guided-focus' : guideStep > 0 ? 'is-guided-dim' : ''}`}
              >
                {guideStep === 1 && (
                  <div className="setup-field-coachmark">
                    <div className="setup-field-coachmark-text">
                      <span className="tour-step-pill">LANGKAH 1 / 2 · KONTAK PENERIMA</span>
                      <strong>Isi Nama &amp; Nomor WhatsApp Aktif</strong>
                      <p>Digunakan oleh tim produksi &amp; kurir saat mengirimkan banner pesanan Anda.</p>
                    </div>
                    <div className="setup-field-coachmark-actions">
                      <button
                        type="button"
                        className="my-quiet-btn"
                        onClick={() => setGuideStep(0)}
                      >
                        Tutup
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setGuideStep(2)
                          addressCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                        }}
                      >
                        Lanjut <Icon name="arrowRight" size="sm" />
                      </button>
                    </div>
                  </div>
                )}
                <div className="card-header">
                  <div className="card-title"><span className="step-num">1</span>Informasi Kontak</div>
                </div>
                <div className="input-row">
                  <div className="form-group">
                    <label className="form-label" htmlFor="ob-name">Nama Lengkap *</label>
                    <input
                      id="ob-name"
                      className={fieldClass('form-input', 'full_name')}
                      type="text"
                      placeholder="Nama penerima pesanan"
                      autoComplete="name"
                      value={values.full_name}
                      onChange={setField('full_name')}
                    />
                    {errors.full_name && <span className="field-error">{errors.full_name}</span>}
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="ob-phone">Nomor WhatsApp *</label>
                    <input
                      id="ob-phone"
                      className={fieldClass('form-input', 'phone')}
                      type="tel"
                      placeholder="0812 3456 7890"
                      autoComplete="tel"
                      value={values.phone}
                      onChange={setField('phone')}
                    />
                    {errors.phone && <span className="field-error">{errors.phone}</span>}
                  </div>
                </div>
                <div className="input-row" style={{ marginTop: 14 }}>
                  <div className="form-group">
                    <label className="form-label" htmlFor="ob-email">Email Akun</label>
                    <input id="ob-email" className="form-input" type="email" value={user?.email || ''} disabled />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="ob-company">Perusahaan / Organisasi</label>
                    <input
                      id="ob-company"
                      className="form-input"
                      type="text"
                      placeholder="Opsional — PT / CV / Toko"
                      autoComplete="organization"
                      value={values.company}
                      onChange={setField('company')}
                    />
                  </div>
                </div>
              </div>

              <div
                ref={addressCardRef}
                className={`card setup-field-card ${guideStep === 2 ? 'is-guided-focus' : guideStep > 0 ? 'is-guided-dim' : ''}`}
              >
                {guideStep === 2 && (
                  <div className="setup-field-coachmark">
                    <div className="setup-field-coachmark-text">
                      <span className="tour-step-pill">LANGKAH 2 / 2 · TUJUAN PENGIRIMAN</span>
                      <strong>Lengkapi Alamat, Kota, Provinsi &amp; Kode Pos</strong>
                      <p>Menjadi alamat tujuan otomatis saat Checkout (tetap bisa diubah kapan saja di halaman Profil).</p>
                    </div>
                    <div className="setup-field-coachmark-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setGuideStep(1)
                          contactCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                        }}
                      >
                        <Icon name="arrowLeft" size="sm" /> Kembali
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setGuideStep(0)}
                      >
                        <Icon name="check" size="sm" /> Mengerti
                      </button>
                    </div>
                  </div>
                )}
                <div className="card-header">
                  <div className="card-title"><span className="step-num">2</span>Alamat Pengiriman</div>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="ob-address">Alamat Lengkap *</label>
                  <textarea
                    id="ob-address"
                    className={fieldClass('form-textarea', 'address')}
                    style={{ minHeight: 84 }}
                    placeholder="Nama jalan, nomor rumah/ruko, RT/RW, kelurahan, kecamatan"
                    autoComplete="street-address"
                    value={values.address}
                    onChange={setField('address')}
                  />
                  {errors.address && <span className="field-error">{errors.address}</span>}
                </div>
                <div className="input-row" style={{ marginTop: 14 }}>
                  <div className="form-group">
                    <label className="form-label" htmlFor="ob-city">Kota / Kabupaten *</label>
                    <input
                      id="ob-city"
                      className={fieldClass('form-input', 'city')}
                      type="text"
                      placeholder="Contoh: Bogor"
                      autoComplete="address-level2"
                      value={values.city}
                      onChange={setField('city')}
                    />
                    {errors.city && <span className="field-error">{errors.city}</span>}
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="ob-province">Provinsi *</label>
                    <select
                      id="ob-province"
                      className={fieldClass('form-select', 'province')}
                      value={values.province}
                      onChange={setField('province')}
                    >
                      <option value="">Pilih provinsi</option>
                      {PROVINCES.map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                    {errors.province && <span className="field-error">{errors.province}</span>}
                  </div>
                </div>
                <div className="input-row" style={{ marginTop: 14 }}>
                  <div className="form-group">
                    <label className="form-label" htmlFor="ob-postal">Kode Pos *</label>
                    <input
                      id="ob-postal"
                      className={fieldClass('form-input', 'postal_code')}
                      type="text"
                      inputMode="numeric"
                      maxLength={5}
                      placeholder="12345"
                      autoComplete="postal-code"
                      value={values.postal_code}
                      onChange={e => setField('postal_code')({ target: { value: e.target.value.replace(/\D/g, '') } })}
                    />
                    {errors.postal_code && <span className="field-error">{errors.postal_code}</span>}
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="ob-notes">Patokan / Catatan Alamat</label>
                    <input
                      id="ob-notes"
                      className="form-input"
                      type="text"
                      placeholder="Opsional — Gedung, lantai, warna pagar"
                      value={values.address_notes}
                      onChange={setField('address_notes')}
                    />
                  </div>
                </div>
              </div>

              {saveError && (
                <div className="login-error" style={{ marginBottom: 0 }}>
                  <Icon name="x" size="sm" />
                  <span>{saveError}</span>
                </div>
              )}

              <div className="profile-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={skipping || saving}
                  onClick={handleSkipForLater}
                >
                  {skipping ? 'Melewati...' : 'Isi Nanti (Lewati)'}
                </button>

                <button type="submit" className="btn btn-primary btn-lg" disabled={saving || skipping}>
                  {saving ? <span className="login-spinner" /> : (
                    <>
                      <Icon name="check" size="sm" /> Simpan &amp; Lanjutkan
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* Tutorial-Style Centered Heavy-Blurred Popup right over the Credentials Fields */}
      {showIntroPrompt && (
        <div className="tour-welcome-backdrop" role="dialog" aria-modal="true" aria-label="Penyiapan Akun Baru">
          <div className="tour-welcome-center">
            <h2>Isi Data Pengiriman Sekarang?</h2>
            <p>
              Lengkapi kontak &amp; alamat Anda agar proses pemesanan lebih cepat, atau lewati dulu dan isi nanti di menu Profil.
            </p>
            <div className="tour-welcome-center-actions">
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                disabled={skipping}
                onClick={handleSkipForLater}
              >
                {skipping ? 'Melewati...' : 'Isi Nanti'}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => {
                  setShowIntroPrompt(false)
                  setGuideStep(1)
                }}
              >
                Ya
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
