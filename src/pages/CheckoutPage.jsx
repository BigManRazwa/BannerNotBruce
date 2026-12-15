import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import Icon from '../components/Icons'
import PaymentMethodLogo from '../components/PaymentMethodLogo'
import { useOrder, formatIDR } from '../context/OrderContext'
import { useAuth } from '../context/AuthContext'
import { createOrder } from '../lib/orders'
import { TURNAROUNDS } from '../lib/orderStatus'
import {
  getCouponRemainingQty,
  hasUserRedeemedCoupon,
  normalizeCouponCode,
  evaluateCoupon,
} from '../lib/discounts'
import {
  PAYMENT_METHODS,
  getPublicPaymentConfig,
  createMidtransCharge,
} from '../lib/payments'

export default function CheckoutPage() {
  const navigate = useNavigate()
  const {
    order,
    updateOrder,
    getPrice,
    resetOrder,
    sizes,
    materials,
    grommets,
    turnarounds,
    siteText,
    requestCustomSizePrice,
    coupons,
    claimCouponCode,
    consumeCouponOnOrder,
  } = useOrder()
  const { user, profile, isProfileComplete } = useAuth()
  const price = getPrice()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [priceReqSent, setPriceReqSent] = useState(false)
  const [couponInput, setCouponInput] = useState(order.couponCode || '')
  const [couponBusy, setCouponBusy] = useState(false)
  const [couponFeedback, setCouponFeedback] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('qris')
  const [paymentCfg, setPaymentCfg] = useState(null)

  useEffect(() => {
    let cancelled = false
    getPublicPaymentConfig()
      .then(cfg => {
        if (!cancelled && cfg) {
          setPaymentCfg(cfg)
          if (Array.isArray(cfg.enabled_methods) && cfg.enabled_methods.length > 0 && !cfg.enabled_methods.includes('qris')) {
            setPaymentMethod(cfg.enabled_methods[0])
          }
        }
      })
      .catch(() => { })
    return () => { cancelled = true }
  }, [])

  const enabledPaymentMethods = PAYMENT_METHODS.filter(m =>
    !Array.isArray(paymentCfg?.enabled_methods) ||
    paymentCfg.enabled_methods.length === 0 ||
    paymentCfg.enabled_methods.includes(m.id)
  )

  const size = order.selectedSize !== null ? (sizes[order.selectedSize] || sizes[1]) : sizes[1]
  const material = materials[order.selectedMaterial] || materials[0]
  const grommet = grommets[order.selectedGrommet] || grommets[0]
  const turnaround = turnarounds[order.selectedTurnaround] || turnarounds[0] || TURNAROUNDS[0]
  const hasDesign = !!(order.uploadedFile && order.uploadedFileUrl)
  const isImage = order.uploadedFile?.type?.startsWith('image/')

  const bannerDim = size.isCustom
    ? `${order.customWidth || 100} × ${order.customHeight || 200} cm (Custom)`
    : size.name

  const myOwnedCoupons = (coupons || []).filter(c => (
    c.enabled !== false &&
    getCouponRemainingQty(c) > 0 &&
    hasUserRedeemedCoupon(c, user) &&
    (!c.expiresAt || new Date(c.expiresAt).getTime() >= Date.now())
  ))

  const handleSelectOwnedCoupon = (couponObj) => {
    const code = normalizeCouponCode(couponObj.code)
    const isCurrentlySelected = normalizeCouponCode(order.couponCode) === code
    setCouponFeedback('')
    if (isCurrentlySelected) {
      updateOrder({ couponCode: '' })
      setCouponInput('')
      return
    }
    updateOrder({ couponCode: code })
    setCouponInput(code)
  }

  const handleApplyCoupon = async (e, overrideCode = null) => {
    e?.preventDefault?.()
    const targetCode = normalizeCouponCode(overrideCode ?? couponInput)
    if (!targetCode || couponBusy) return
    setCouponBusy(true)
    setCouponFeedback('')
    try {
      await claimCouponCode(targetCode, user)
      updateOrder({ couponCode: targetCode })
      setCouponInput(targetCode)
    } catch (err) {
      setCouponFeedback(err.message || 'Kupon tidak valid atau tidak dapat diklaim.')
    } finally {
      setCouponBusy(false)
    }
  }

  const handleSubmit = async () => {
    if (!hasDesign || submitting) return
    if (!isProfileComplete) {
      navigate('/profil?from=/checkout', { state: { from: '/checkout' } })
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const created = await createOrder({
        order,
        profile,
        user,
        sizes,
        materials,
        grommets,
        turnarounds,
        priceSnapshot: price,
      })
      if (price.couponCode && price.couponDiscount > 0) {
        try {
          await consumeCouponOnOrder(price.couponCode, user)
        } catch { /* order created cleanly; don't block completion */ }
      }
      if (paymentCfg?.enabled !== false && paymentMethod) {
        try {
          await createMidtransCharge(created.order_code, paymentMethod)
        } catch {
          // Order is already created; customer can retry or switch payment method on /pesanan/:code
        }
      }
      resetOrder()
      navigate(`/pesanan/${created.order_code}`, { replace: true, state: { justCreated: true } })
    } catch (err) {
      setError(err.message || 'Gagal mengirim pesanan. Silakan coba lagi.')
      setSubmitting(false)
    }
  }

  return (
    <div className="page active">
      <div className="container">
        <div className="checkout-header">
          <div className="preflight-badge"><Icon name="checkCircle" size="sm" /> {siteText?.checkoutPageEyebrow || 'LANGKAH 4 DARI 4 — KONFIRMASI'}</div>
          <h2>{siteText?.checkoutPageTitle || 'Konfirmasi Pesanan'}</h2>
          <p className="checkout-desc">
            {siteText?.checkoutPageDesc || 'Periksa kembali spesifikasi, file desain, dan alamat Anda. Setelah dikirim, pesanan langsung masuk ke antrean produksi.'}
          </p>
        </div>

        <div className="checkout-layout">
          <div className="checkout-main">

            {!hasDesign && (
              <div className="print-notes" style={{ alignItems: 'center' }}>
                <Icon name="upload" size="sm" />
                <span style={{ flex: 1 }}>
                  Belum ada file desain. Upload desain Anda terlebih dahulu sebelum mengirim pesanan.
                  {order.selectedSize !== null && ' (File perlu diupload ulang jika halaman sempat dimuat ulang.)'}
                </span>
                <Link to="/preview" className="btn btn-outline btn-sm">Upload Desain</Link>
              </div>
            )}

            {/* 1. Specs */}
            <div className="card">
              <div className="card-header">
                <div className="card-title"><span className="step-num">1</span>Spesifikasi Banner</div>
                <Link to="/order" className="btn btn-secondary btn-sm">
                  <Icon name="edit" size="sm" /> Ubah
                </Link>
              </div>
              <div className="status-spec-grid">
                <div className="status-spec-item"><span className="spec-k">Dimensi Banner</span><strong className="spec-v">{bannerDim}</strong></div>
                <div className="status-spec-item"><span className="spec-k">Jumlah Cetak</span><strong className="spec-v">{order.quantity} Pcs</strong></div>
                <div className="status-spec-item"><span className="spec-k">Material</span><strong className="spec-v">{material.name}</strong></div>
                <div className="status-spec-item"><span className="spec-k">Finishing &amp; Grommet</span><strong className="spec-v">{grommet.name}</strong></div>
                <div className="status-spec-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="spec-k">Kecepatan Produksi</span><strong className="spec-v">{turnaround.label || turnaround.name}</strong>
                </div>
              </div>
              {order.productionNotes && (
                <div className="print-notes" style={{ marginTop: 14 }}>
                  <Icon name="fileText" size="sm" />
                  <span><strong>Catatan Produksi:</strong> {order.productionNotes}</span>
                </div>
              )}
            </div>

            {/* 2. Design */}
            <div className="card">
              <div className="card-header">
                <div className="card-title"><span className="step-num">2</span>File Desain</div>
                <Link to="/preview" className="btn btn-secondary btn-sm">
                  <Icon name={hasDesign ? 'refreshCw' : 'upload'} size="sm" /> {hasDesign ? 'Ganti' : 'Upload'}
                </Link>
              </div>
              {hasDesign ? (
                <div className="uploaded-file" style={{ marginTop: 0 }}>
                  <div className="file-icon" style={isImage ? { padding: 0, overflow: 'hidden' } : undefined}>
                    {isImage
                      ? <img src={order.uploadedFileUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <Icon name="file" />}
                  </div>
                  <div className="file-info">
                    <div className="file-name">{order.uploadedFile.name}</div>
                    <div className="file-meta">{(order.uploadedFile.size / (1024 * 1024)).toFixed(1)} MB</div>
                  </div>
                  <div className="file-status validated"><Icon name="check" size="sm" /> Siap dikirim</div>
                </div>
              ) : (
                <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Belum ada file.</p>
              )}
            </div>

            {/* 3. Contact & shipping */}
            <div className="card">
              <div className="card-header">
                <div className="card-title"><span className="step-num">3</span>Kontak &amp; Alamat Pengiriman</div>
                <Link to="/profil?from=/checkout" state={{ from: '/checkout' }} className="btn btn-secondary btn-sm">
                  <Icon name="edit" size="sm" /> {isProfileComplete ? 'Ubah' : 'Isi Alamat'}
                </Link>
              </div>
              {isProfileComplete ? (
                <div className="status-spec-grid">
                  <div className="status-spec-item">
                    <span className="spec-k">Nama Pemesan</span>
                    <strong className="spec-v">{profile.full_name}</strong>
                    {profile.company && <span className="spec-sub">{profile.company}</span>}
                  </div>
                  <div className="status-spec-item">
                    <span className="spec-k">WhatsApp &amp; Email</span>
                    <strong className="spec-v">{profile.phone}</strong>
                    <span className="spec-sub">{user?.email}</span>
                  </div>
                  <div className="status-spec-item" style={{ gridColumn: '1 / -1' }}>
                    <span className="spec-k">Alamat Pengiriman</span>
                    <strong className="spec-v">{profile.address}</strong>
                    <span className="spec-sub">
                      {profile.city}, {profile.province} {profile.postal_code}
                      {profile.address_notes && ` — ${profile.address_notes}`}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="mt-inline-notice warn" style={{ marginTop: 0, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Icon name="alertTriangle" size="sm" />
                    <span>Data kontak &amp; alamat pengiriman Anda belum diisi. Lengkapi terlebih dahulu sebelum memesan.</span>
                  </div>
                  <Link to="/profil?from=/checkout" state={{ from: '/checkout' }} className="btn btn-primary btn-sm">
                    Lengkapi Alamat →
                  </Link>
                </div>
              )}
            </div>

            {/* 4. Discount Coupon */}
            <div className="card">
              <div className="card-header">
                <div className="card-title"><span className="step-num">4</span>Kupon Diskon &amp; Promo</div>
                {price.couponCode && price.couponDiscount > 0 && (
                  <span className="badge badge-green badge-sm">Kupon Aktif: {price.couponCode}</span>
                )}
              </div>

              <form className="checkout-coupon-form" onSubmit={handleApplyCoupon}>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Masukkan kode kupon (mis. BLACKFRIDAY100K)..."
                  value={couponInput}
                  onChange={e => setCouponInput(normalizeCouponCode(e.target.value))}
                  style={{ fontFamily: 'ui-monospace, monospace', fontWeight: 700, letterSpacing: '0.04em' }}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={couponBusy || !couponInput.trim()}>
                  {couponBusy ? 'Mengecek...' : 'Klaim & Pakai'}
                </button>
                {order.couponCode && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      updateOrder({ couponCode: '' })
                      setCouponInput('')
                      setCouponFeedback('')
                    }}
                  >
                    Hapus
                  </button>
                )}
              </form>

              {myOwnedCoupons.length > 0 ? (
                <div className="checkout-coupon-wallet">
                  <div className="checkout-wallet-head">
                    <span>Pilih dari Kupon yang Anda Miliki ({myOwnedCoupons.length})</span>
                    {order.couponCode && (
                      <button
                        type="button"
                        className="checkout-wallet-clear"
                        onClick={() => {
                          updateOrder({ couponCode: '' })
                          setCouponInput('')
                          setCouponFeedback('')
                        }}
                      >
                        Batalkan pilihan
                      </button>
                    )}
                  </div>

                  <div className="checkout-wallet-list">
                    {myOwnedCoupons.map(c => {
                      const code = normalizeCouponCode(c.code)
                      const isSelected = normalizeCouponCode(order.couponCode) === code
                      const evalRes = price.isPriceConfirmed
                        ? evaluateCoupon(c, {
                          user,
                          saleSubtotal: price.subtotalAfterSale,
                          quantity: order.quantity,
                          unitPriceAfterSale: price.unitPrice,
                        })
                        : { valid: true, discountAmount: 0, error: '' }
                      const canUse = evalRes.valid

                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={!canUse}
                          onClick={() => canUse && handleSelectOwnedCoupon(c)}
                          className={`checkout-wallet-item ${isSelected ? 'selected' : ''} ${!canUse ? 'disabled' : ''}`}
                        >
                          <div className={`checkout-wallet-radio ${isSelected ? 'checked' : ''}`}>
                            {isSelected && <Icon name="check" size="sm" />}
                          </div>

                          <div className="checkout-wallet-info">
                            <div className="checkout-wallet-top">
                              <code className="coupon-code-pill">{c.code}</code>
                              <span className="badge badge-sm badge-purple">
                                {c.discountType === 'percent' ? `${c.discountValue}% OFF` : `${formatIDR(c.discountValue)} OFF`}
                              </span>
                              {c.assignedOnly && (
                                <span className="badge badge-sm badge-green">Khusus Anda</span>
                              )}
                            </div>
                            <div className="checkout-wallet-desc">
                              {c.description || 'Voucher diskon CetakBanner'}
                            </div>
                            <div className="checkout-wallet-meta">
                              <span>Maks {c.maxItemsCovered || 1} item</span>
                              <span>•</span>
                              <span>{Number(c.minPurchase) > 0 ? `Min. ${formatIDR(c.minPurchase)}` : 'Tanpa min. belanja'}</span>
                              <span>•</span>
                              <span>Sisa kuota {getCouponRemainingQty(c)}</span>
                            </div>
                            {!canUse && evalRes.error && (
                              <div className="checkout-wallet-warn">{evalRes.error}</div>
                            )}
                          </div>

                          <div className="checkout-wallet-right">
                            {canUse ? (
                              <>
                                {price.isPriceConfirmed && (
                                  <strong className="checkout-wallet-save">
                                    −{formatIDR(evalRes.discountAmount)}
                                  </strong>
                                )}
                                <span className={`checkout-wallet-pick ${isSelected ? 'active' : ''}`}>
                                  {isSelected ? 'Dipakai' : 'Pilih'}
                                </span>
                              </>
                            ) : (
                              <span className="checkout-wallet-pick muted">Belum Memenuhi</span>
                            )}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div className="checkout-wallet-empty">
                  <Icon name="tag" size="sm" />
                  <span>Belum ada kupon tersimpan di akun Anda. Masukkan kode kupon di atas untuk mengklaim.</span>
                </div>
              )}

              {couponFeedback && (
                <div className="login-error" style={{ marginTop: 10, marginBottom: 0 }}>
                  <Icon name="x" size="sm" /><span>{couponFeedback}</span>
                </div>
              )}

              {!couponFeedback && order.couponCode && (
                price.couponEval?.valid ? (
                  <div className="checkout-coupon-applied">
                    <Icon name="checkCircle" size="sm" />
                    <div>
                      <strong>Kupon {price.couponCode} diterapkan (−{formatIDR(price.couponDiscount)})</strong>
                      <span>
                        Menanggung diskon untuk {price.couponEval.coveredItems} item
                        {price.couponEval.maxItemsCovered > 1 ? ` (maks ${price.couponEval.maxItemsCovered} item)` : ''}.
                      </span>
                    </div>
                  </div>
                ) : price.couponEval?.error ? (
                  <div className="login-error" style={{ marginTop: 10, marginBottom: 0 }}>
                    <Icon name="alertTriangle" size="sm" /><span>{price.couponEval.error}</span>
                  </div>
                ) : null
              )}
            </div>

            {/* 5. Custom Midtrans Core API Payment Method Picker */}
            {price.isPriceConfirmed && paymentCfg?.enabled !== false && (
              <div className="card">
                <div className="card-header">
                  <div className="card-title"><span className="step-num">5</span>Metode Pembayaran</div>
                  {paymentCfg?.mode === 'sandbox' && (
                    <span className="mt-sandbox-pill">SANDBOX TEST</span>
                  )}
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>
                  Pilih metode pembayaran yang Anda inginkan. Kode bayar QRIS / Virtual Account akan langsung dibuat otomatis setelah Anda menekan tombol <strong>Pesan</strong>.
                </p>
                <div className="mt-method-grid">
                  {enabledPaymentMethods.map(m => {
                    const isSelected = paymentMethod === m.id
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`mt-method-card ${isSelected ? 'selected' : ''}`}
                        onClick={() => setPaymentMethod(m.id)}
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
              </div>
            )}
          </div>

          {/* SIDEBAR */}
          <div className="checkout-sidebar">
            <div className="summary-card">
              <div className="summary-header">
                <h3><Icon name="fileText" size="sm" /> Ringkasan Biaya</h3>
                <span className="badge badge-sm badge-purple">{order.quantity} Item</span>
              </div>
              <div className="summary-body">
                <div className="summary-lines">
                  <div className="summary-line">
                    <span className="label">Harga per Pcs</span>
                    <span className="value">
                      {price.isPriceConfirmed ? (
                        price.hasSale ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <del style={{ color: 'var(--text-dim)', fontSize: 12 }}>{formatIDR(price.rawUnitPrice)}</del>
                            <strong style={{ color: '#6ee7b7' }}>{formatIDR(price.unitPrice)}</strong>
                          </span>
                        ) : formatIDR(price.rawUnitPrice)
                      ) : 'Menunggu Staff'}
                    </span>
                  </div>
                  <div className="summary-line">
                    <span className="label">Subtotal Produk ({order.quantity} Pcs)</span>
                    <span className="value">{price.isPriceConfirmed ? formatIDR(price.rawSubtotal) : '—'}</span>
                  </div>
                  {price.saleDiscountTotal > 0 && (
                    <div className="summary-line">
                      <span className="label" style={{ color: '#6ee7b7' }}>Sale ({price.saleLabel || 'Promo'})</span>
                      <span className="value" style={{ color: '#6ee7b7', fontWeight: 700 }}>−{formatIDR(price.saleDiscountTotal)}</span>
                    </div>
                  )}
                  {price.couponDiscount > 0 && (
                    <div className="summary-line">
                      <span className="label" style={{ color: '#6ee7b7' }}>Kupon ({price.couponCode})</span>
                      <span className="value" style={{ color: '#6ee7b7', fontWeight: 700 }}>−{formatIDR(price.couponDiscount)}</span>
                    </div>
                  )}
                  <div className="summary-line">
                    <span className="label">Finishing &amp; Grommet</span>
                    <span className="value free">{price.grommetExtra > 0 ? formatIDR(price.grommetExtra) : 'Termasuk'}</span>
                  </div>
                  {price.turnExtra > 0 && (
                    <div className="summary-line"><span className="label">Percepatan Produksi</span><span className="value">{formatIDR(price.turnExtra)}</span></div>
                  )}
                  <div className="summary-line">
                    <span className="label">Pajak (PPN 11%)</span>
                    <span className="value">{price.isPriceConfirmed ? formatIDR(price.tax) : '—'}</span>
                  </div>
                </div>
                <hr className="summary-divider" />
                <div className="summary-total" style={{ marginBottom: 4 }}>
                  <span className="label">Total</span>
                  <span className="amount" style={!price.isPriceConfirmed ? { fontSize: 16, color: 'var(--yellow)' } : {}}>
                    {price.isPriceConfirmed ? formatIDR(price.total) : 'Perlu Cek Harga'}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-dim)', textAlign: 'right' }}>
                  {price.isPriceConfirmed
                    ? 'Pembayaran otomatis via QRIS, GoPay & Virtual Account Bank'
                    : 'Klik Cek Harga agar Staff menentukan harga ukuran custom ini'}
                </div>
              </div>

              <div className="summary-actions">
                {error && (
                  <div className="login-error" style={{ marginBottom: 0 }}>
                    <Icon name="x" size="sm" /><span>{error}</span>
                  </div>
                )}
                {!price.isPriceConfirmed ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={async () => {
                      await requestCustomSizePrice({
                        w: order.customWidth || 100,
                        h: order.customHeight || 200,
                        user,
                        profile,
                      })
                      setPriceReqSent(true)
                    }}
                  >
                    <Icon name="zap" />
                    {priceReqSent
                      ? 'Menunggu Konfirmasi Harga Staff...'
                      : `Cek Harga (${order.customWidth || 100}×${order.customHeight || 200} cm)`}
                  </button>
                ) : (
                  <button
                    className="btn btn-primary btn-lg"
                    onClick={handleSubmit}
                    disabled={!hasDesign || submitting}
                    style={!hasDesign ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
                  >
                    {submitting
                      ? <><span className="login-spinner" style={{ width: 18, height: 18 }} /> Memesan...</>
                      : <><Icon name="checkCircle" /> Pesan</>}
                  </button>
                )}
                {submitting ? (
                  <button className="btn btn-secondary" disabled>
                    <Icon name="arrowLeft" size="sm" /> Kembali ke Preview
                  </button>
                ) : (
                  <Link to="/preview" className="btn btn-secondary">
                    <Icon name="arrowLeft" size="sm" /> Kembali ke Preview
                  </Link>
                )}
              </div>
            </div>

            <div className="guarantee-list" style={{ marginTop: 16 }}>
              {[
                { icon: 'checkCircle', title: '100% Garansi Warna CMYK', desc: 'Jika hasil cetak menyimpang dari proof, kami cetak ulang gratis.' },
                { icon: 'clock', title: 'Status Real-Time', desc: 'Pantau setiap tahapan produksi langsung dari halaman pesanan Anda.' },
                { icon: 'shieldCheck', title: 'File Desain Aman', desc: 'File disimpan privat dan hanya bisa diakses oleh Anda dan tim produksi.' },
              ].map((g, i) => (
                <div key={i} className="guarantee-item">
                  <Icon name={g.icon} size="sm" />
                  <div className="guar-text"><h5>{g.title}</h5><p>{g.desc}</p></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
