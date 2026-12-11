import { useState, useRef, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import Icon from '../components/Icons'
import { useOrder, formatIDR } from '../context/OrderContext'
import { useAuth } from '../context/AuthContext'

export default function OrderPage() {
  const location = useLocation()
  const { user, profile } = useAuth()
  const {
    order,
    updateOrder,
    getPrice,
    sizes,
    materials,
    grommets,
    turnarounds,
    siteText,
    priceRequests,
    discountConfig,
    requestCustomSizePrice,
  } = useOrder()
  const fileInputRef = useRef(null)
  const lastAppliedSearchRef = useRef('')
  const [dragOver, setDragOver] = useState(false)
  const [priceRequestSent, setPriceRequestSent] = useState(false)

  const customSizeIdx = sizes.findIndex(s => s.isCustom)

  // Support middle-clicked / deep-linked URL query params (?size=...&w=...&h=...)
  useEffect(() => {
    if (!location.search) return
    if (lastAppliedSearchRef.current === location.search) return
    const params = new URLSearchParams(location.search)
    if (!params.has('size')) return
    const sParam = params.get('size')
    const patch = {}
    if (sParam === 'custom' && customSizeIdx >= 0) {
      patch.selectedSize = customSizeIdx
    } else {
      const idxById = sizes.findIndex(s => String(s.id) === sParam)
      if (idxById >= 0) patch.selectedSize = idxById
      else if (/^\d+$/.test(sParam) && sizes[Number(sParam)]) patch.selectedSize = Number(sParam)
    }
    const wParam = parseInt(params.get('w'), 10)
    const hParam = parseInt(params.get('h'), 10)
    if (!isNaN(wParam) && wParam >= 20) patch.customWidth = Math.min(600, wParam)
    if (!isNaN(hParam) && hParam >= 20) patch.customHeight = Math.min(600, hParam)
    if (Object.keys(patch).length > 0) {
      updateOrder(patch)
    }
    lastAppliedSearchRef.current = location.search
  }, [location.search, sizes, customSizeIdx, updateOrder])

  useEffect(() => {
    if (order.selectedSize === null && customSizeIdx >= 0 && !new URLSearchParams(location.search).has('size')) {
      updateOrder({ selectedSize: customSizeIdx })
    }
  }, [order.selectedSize, customSizeIdx, updateOrder, location.search])

  const price = getPrice()
  const size = order.selectedSize !== null
    ? (sizes[order.selectedSize] || sizes[customSizeIdx] || sizes[1])
    : (sizes[customSizeIdx] || sizes[1])

  const bannerW = size?.isCustom ? (order.customWidth || 100) : (size?.w || 90)
  const bannerH = size?.isCustom ? (order.customHeight || 200) : (size?.h || 180)
  const sizeLabel = size?.isCustom ? `${bannerW} × ${bannerH} cm (Custom)` : (size?.name || `${bannerW} × ${bannerH} cm`)
  const sizeKey = `${Math.max(20, Math.round(Number(bannerW) || 100))}x${Math.max(20, Math.round(Number(bannerH) || 200))}`
  const pendingReq = size?.isCustom
    ? priceRequests.find(r => r.sizeKey === sizeKey && r.status === 'pending')
    : null

  // Proportional preview box for custom / sidebar preview
  const aspect = Math.max(20, bannerW) / Math.max(20, bannerH)
  const previewMaxW = 140
  const previewMaxH = 76
  let pW = previewMaxH * aspect
  let pH = previewMaxH
  if (pW > previewMaxW) {
    pW = previewMaxW
    pH = previewMaxW / aspect
  }
  const scaleFactor = Math.min(1, Math.max(0.5, 0.42 + (Math.max(bannerW, bannerH) / 300) * 0.58))
  const boxW = Math.max(18, Math.round(pW * scaleFactor))
  const boxH = Math.max(18, Math.round(pH * scaleFactor))

  const handleFile = (file) => {
    if (file) {
      updateOrder({ uploadedFile: { name: file.name, size: file.size, type: file.type }, designTransform: null })
      const reader = new FileReader()
      reader.onload = (e) => {
        updateOrder({ uploadedFileUrl: e.target.result })
      }
      reader.readAsDataURL(file)
    }
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files?.[0]) handleFile(e.dataTransfer.files[0])
  }

  const handleCheckCustomPrice = async () => {
    await requestCustomSizePrice({
      w: bannerW,
      h: bannerH,
      user,
      profile,
      note: order.productionNotes || '',
    })
    setPriceRequestSent(true)
    setTimeout(() => setPriceRequestSent(false), 4000)
  }

  return (
    <div className="page active">
      <div className="container">
        <div className="page-header">
          <div className="breadcrumb">{siteText?.orderPageEyebrow || 'LANGKAH 2 DARI 4 — KUSTOMISASI PESANAN'}</div>
          <h2>Terpilih: {sizeLabel} {siteText?.orderPageTitleSuffix || 'Banner Vinyl Premium'}</h2>
        </div>

        <div className="order-layout">
          <div className="order-main">

            {/* Custom Size Dimensions & Check Price Flow */}
            {size?.isCustom && (
              <div className="card">
                <div className="card-header">
                  <div className="card-title"><span className="step-num"><Icon name="ruler" size="sm" /></span>Dimensi Ukuran Custom &amp; Cek Harga</div>
                  <span className={`badge ${price.isPriceConfirmed ? 'badge-green' : 'badge-yellow'}`}>
                    {price.isPriceConfirmed ? `Harga Tersedia: ${formatIDR(price.basePrice)}` : `${bannerW} × ${bannerH} cm (Perlu Cek Harga)`}
                  </span>
                </div>
                <div className="order-custom-size-grid">
                  <div className="order-custom-inputs">
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
                      Masukkan lebar dan tinggi banner sesuai kebutuhan Anda. Jika ukuran ini sudah pernah dikonfirmasi sebelumnya, harga akan otomatis muncul. Jika belum, klik <strong>Cek Harga</strong> agar Staff menentukan harganya.
                    </p>
                    <div className="input-row">
                      <div className="form-group">
                        <label className="form-label">Lebar Banner (cm)</label>
                        <input
                          type="number"
                          className="form-input"
                          min="20"
                          max="600"
                          value={order.customWidth || ''}
                          placeholder="100"
                          onChange={e => {
                            const raw = parseInt(e.target.value, 10)
                            updateOrder({ customWidth: isNaN(raw) ? 0 : Math.min(600, Math.max(1, raw)) })
                          }}
                          onBlur={() => {
                            if (!order.customWidth || order.customWidth < 20) updateOrder({ customWidth: 20 })
                          }}
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Tinggi Banner (cm)</label>
                        <input
                          type="number"
                          className="form-input"
                          min="20"
                          max="600"
                          value={order.customHeight || ''}
                          placeholder="200"
                          onChange={e => {
                            const raw = parseInt(e.target.value, 10)
                            updateOrder({ customHeight: isNaN(raw) ? 0 : Math.min(600, Math.max(1, raw)) })
                          }}
                          onBlur={() => {
                            if (!order.customHeight || order.customHeight < 20) updateOrder({ customHeight: 20 })
                          }}
                        />
                      </div>
                    </div>

                    {/* Check Price Status & Action Box */}
                    {price.isPriceConfirmed ? (
                      <div className="custom-price-confirmed-box">
                        <Icon name="checkCircle" size="sm" />
                        <div>
                          <strong>Harga Otomatis Tersedia untuk {bannerW} × {bannerH} cm: {formatIDR(price.basePrice)}</strong>
                          <p>Ukuran custom ini sudah terdaftar di database harga kami. Anda dapat langsung melanjutkan pesanan!</p>
                        </div>
                      </div>
                    ) : (
                      <div className="custom-price-request-box">
                        <div className="cpr-info">
                          <Icon name="clock" size="sm" />
                          <div>
                            {pendingReq || priceRequestSent ? (
                              <>
                                <strong>Permintaan Cek Harga ({bannerW} × {bannerH} cm) Sedang Diproses Staff</strong>
                                <p>Anda akan otomatis mendapat notifikasi dan harga akan langsung aktif di halaman ini begitu Staff mengonfirmasi harga.</p>
                              </>
                            ) : (
                              <>
                                <strong>Ukuran {bannerW} × {bannerH} cm Belum Memiliki Harga Tetap</strong>
                                <p>Klik tombol <b>Cek Harga</b> di samping untuk meminta konfirmasi harga dari Staff. Setelah dikonfirmasi, ukuran ini akan otomatis menyimpan harga tersebut.</p>
                              </>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={handleCheckCustomPrice}
                        >
                          <Icon name="zap" size="sm" />
                          {pendingReq ? 'Kirim Ulang Cek Harga' : `Cek Harga (${bannerW} × ${bannerH} cm)`}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="size-card-preview" style={{ margin: 0, height: 120 }}>
                    <div
                      className="size-illustration"
                      style={{
                        width: boxW,
                        height: boxH,
                        borderStyle: 'dashed',
                        position: 'relative',
                        transition: 'width 0.2s ease, height 0.2s ease',
                      }}
                    />
                    <span className="size-preview-dim">
                      {bannerW} × {bannerH} cm ({bannerW >= bannerH ? 'Horizontal' : 'Vertikal'})
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* 1. Quantity */}
            <div className="card">
              <div className="card-header">
                <div className="card-title"><span className="step-num">1</span>Jumlah &amp; Diskon Volume</div>
                <span className="badge badge-blue">Tier 1 Aktif</span>
              </div>
              <div className="qty-options">
                {[
                  { range: '1-2 PCS', price: price.basePrice, label: 'Harga Standar', color: 'badge-blue', qty: 1 },
                  { range: '3-9 PCS', price: Math.round(price.basePrice * 0.9), label: 'Hemat 10%', color: 'badge-green', qty: 5, save: Math.round(price.basePrice * 0.1) },
                  { range: '10+ PCS', price: Math.round(price.basePrice * 0.8), label: 'Harga Grosir', color: 'badge-purple', qty: 10, save: Math.round(price.basePrice * 0.2) },
                ].map((opt, i) => (
                  <div
                    key={i}
                    className={`qty-option ${order.quantity >= opt.qty && (i === 2 || (i === 1 && order.quantity < 10) || (i === 0 && order.quantity < 3)) ? 'selected' : ''}`}
                    onClick={() => updateOrder({ quantity: opt.qty })}
                  >
                    <span className={`badge badge-sm ${opt.color} qty-badge`}>{opt.range}</span>
                    <span className="qty-price">{price.isPriceConfirmed ? formatIDR(opt.price) : 'Cek Harga'}</span>
                    <span className="qty-per">/pcs</span>
                    <span className="qty-label">{opt.label}</span>
                    {opt.save > 0 && price.isPriceConfirmed && <span className="qty-save">Hemat {formatIDR(opt.save)}</span>}
                  </div>
                ))}
              </div>
              <div className="qty-input-row">
                <label>Masukkan Jumlah Pasti</label>
                <div className="qty-counter">
                  <button onClick={() => updateOrder({ quantity: Math.max(1, order.quantity - 1) })}>−</button>
                  <input
                    type="number"
                    className="qty-value"
                    value={order.quantity}
                    min="1"
                    onChange={e => {
                      const v = parseInt(e.target.value, 10)
                      if (!isNaN(v) && v >= 1) updateOrder({ quantity: v })
                    }}
                  />
                  <button onClick={() => updateOrder({ quantity: order.quantity + 1 })}>+</button>
                </div>
              </div>
            </div>

            {/* 2. Material */}
            <div className="card">
              <div className="card-header">
                <div className="card-title"><span className="step-num">2</span>Material &amp; Substrat</div>
                <span className="badge badge-green badge-sm"><Icon name="check" size="sm" /> ISO 9001 Teruji</span>
              </div>
              <div className="material-options">
                {materials.map((mat, i) => {
                  const matSale = (discountConfig?.itemSales || []).find(r => (
                    r.enabled && r.targetType === 'material' && Array.isArray(r.targetIds) &&
                    (r.targetIds.includes(String(mat.id)) || r.targetIds.includes(String(mat.name)))
                  ))
                  return (
                    <div
                      key={mat.id || i}
                      className={`material-option ${order.selectedMaterial === i ? 'selected' : ''}`}
                      onClick={() => updateOrder({ selectedMaterial: i })}
                    >
                      <h5>
                        {mat.name}
                        {matSale && (
                          <span className="badge badge-sm badge-green" style={{ marginLeft: 6 }}>
                            SALE {matSale.discountType === 'percent' ? `-${matSale.discountValue}%` : `-${formatIDR(matSale.discountValue)}`}
                          </span>
                        )}
                      </h5>
                      <p className="mat-price">{mat.extra > 0 ? `+${formatIDR(mat.extra)}` : 'Termasuk'}</p>
                      <p>{mat.desc}</p>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* 3. Grommet */}
            <div className="card">
              <div className="card-header">
                <div className="card-title"><span className="step-num">3</span>Konfigurasi Pemasangan &amp; Grommet</div>
              </div>
              <div className="grommet-grid">
                {grommets.map((g, i) => (
                  <div
                    key={g.id || i}
                    className={`grommet-option ${order.selectedGrommet === i ? 'selected' : ''}`}
                    onClick={() => updateOrder({ selectedGrommet: i })}
                  >
                    <div className="grommet-radio" />
                    <div>
                      <h5>{g.name} {g.extra > 0 ? `(+${formatIDR(g.extra)})` : ''}</h5>
                      <p>{g.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 4. File Upload */}
            <div className="card">
              <div className="card-header">
                <div className="card-title"><span className="step-num">4</span>Upload Desain &amp; Preflight</div>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Maks 50MB</span>
              </div>
              <div
                className={`upload-zone ${dragOver ? 'dragover' : ''}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
              >
                <div className="upload-icon"><Icon name="upload" size="lg" /></div>
                <p className="upload-text">Seret &amp; Lepas file di sini, atau <a>telusuri file</a></p>
                <p className="upload-formats">Format: PDF, AI, PSD, TIFF, SVG, EPS, JPG/PNG (CMYK/Profil ICC)</p>
                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  accept=".pdf,.ai,.psd,.tiff,.svg,.eps,.jpg,.jpeg,.png"
                  onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])}
                />
              </div>

              {order.uploadedFile && (
                <>
                  <div className="uploaded-file">
                    <div className="file-icon"><Icon name="file" /></div>
                    <div className="file-info">
                      <div className="file-name">{order.uploadedFile.name}</div>
                      <div className="file-meta">{(order.uploadedFile.size / (1024 * 1024)).toFixed(1)} MB</div>
                    </div>
                    <div className="file-status validated"><Icon name="check" size="sm" /> Tervalidasi</div>
                  </div>
                  <div className="preview-btn-row">
                    <Icon name="eye" size="lg" />
                    <p>Periksa zona potong, garis bleed, dan kalibrasi warna pada canvas interaktif.</p>
                    <Link to="/preview" className="btn btn-primary btn-sm">Preview Desain Saya</Link>
                  </div>
                </>
              )}
            </div>

            {/* 5. Production Instructions */}
            <div className="card">
              <div className="card-header">
                <div className="card-title"><span className="step-num">5</span>Instruksi Produksi &amp; Catatan Cetak</div>
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
                Berikan catatan spesifik untuk proses produksi: posisi logo, margin, penyesuaian warna, dll.
              </p>
              <textarea
                className="form-textarea"
                placeholder="Contoh: Tolong beri margin 5 cm di sisi kiri untuk logo, sesuaikan warna Pantone 2965C..."
                value={order.productionNotes}
                onChange={e => updateOrder({ productionNotes: e.target.value })}
              />
            </div>

            {/* 6. Turnaround */}
            <div className="card">
              <div className="card-header">
                <div className="card-title"><span className="step-num">6</span>Kecepatan Produksi &amp; Pengerjaan</div>
              </div>
              <div className="turnaround-options">
                {turnarounds.map((opt, i) => (
                  <div
                    key={opt.key || i}
                    className={`turnaround-option ${order.selectedTurnaround === i ? 'selected' : ''}`}
                    onClick={() => updateOrder({ selectedTurnaround: i })}
                  >
                    <div className="turn-icon" />
                    <h5>{opt.name}</h5>
                    <div className="turn-detail">{opt.detail}</div>
                    <div className="turn-price" style={opt.fee === 0 ? { color: 'var(--green)' } : {}}>
                      {opt.fee > 0 ? `+${formatIDR(opt.fee)}` : 'Termasuk (Gratis)'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ORDER SUMMARY SIDEBAR */}
          <div className="order-sidebar">
            <div className="summary-card">
              <div className="summary-header">
                <h3><Icon name="cart" size="sm" /> Ringkasan Pesanan</h3>
                <span className="badge badge-sm badge-blue">JOB #BCP-0924</span>
              </div>
              <div className="summary-body">
                <div className="summary-product">
                  <div className="product-thumb">
                    <div
                      className="size-illustration"
                      style={{
                        width: Math.max(12, Math.round(boxW * 0.42)),
                        height: Math.max(12, Math.round(boxH * 0.42)),
                        borderStyle: 'dashed',
                        transition: 'width 0.2s ease, height 0.2s ease',
                      }}
                    />
                  </div>
                  <div className="product-info">
                    <h4>Banner Vinyl Custom</h4>
                    <p>Ukuran: <strong>{sizeLabel}</strong></p>
                    <p>Material: {(materials[order.selectedMaterial] || materials[0])?.name}</p>
                  </div>
                </div>

                <div className="summary-lines">
                  <div className="summary-line">
                    <span className="label">Harga Dasar Banner</span>
                    <span className="value">
                      {price.isPriceConfirmed ? formatIDR(price.basePrice) : 'Menunggu Konfirmasi Staff'}
                    </span>
                  </div>
                  <div className="summary-line">
                    <span className="label">Upgrade Material</span>
                    <span className={`value ${price.matExtra === 0 ? 'free' : ''}`}>
                      {price.matExtra > 0 ? formatIDR(price.matExtra) : 'Gratis'}
                    </span>
                  </div>
                  <div className="summary-line">
                    <span className="label">Finishing &amp; Grommet</span>
                    <span className={`value ${(price.grommetExtra || 0) === 0 ? 'free' : ''}`}>
                      {price.grommetExtra > 0 ? formatIDR(price.grommetExtra) : 'Gratis'}
                    </span>
                  </div>
                  <div className="summary-line qty">
                    <span className="label">Jumlah</span>
                    <span className="value">× {order.quantity}</span>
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
                    <span className="label">Percepatan Produksi</span>
                    <span className={`value ${price.turnExtra === 0 ? 'free' : ''}`}>
                      {price.turnExtra > 0 ? formatIDR(price.turnExtra) : 'Gratis'}
                    </span>
                  </div>
                  {price.isPriceConfirmed && (
                    <div className="summary-line">
                      <span className="label">Pajak (PPN 11%)</span>
                      <span className="value">{formatIDR(price.tax)}</span>
                    </div>
                  )}
                </div>

                <hr className="summary-divider" />
                <div className="summary-total">
                  <span className="label">Total Estimasi</span>
                  <span className="amount" style={!price.isPriceConfirmed ? { fontSize: 16, color: 'var(--yellow)' } : {}}>
                    {price.isPriceConfirmed ? formatIDR(price.total) : 'Perlu Cek Harga'}
                  </span>
                </div>
              </div>
              <div className="summary-actions">
                <Link to="/preview" className="btn btn-primary btn-lg">
                  <Icon name="eye" /> Preview Desain
                </Link>
                {price.isPriceConfirmed ? (
                  <Link to="/checkout" className="btn btn-green btn-lg">
                    Lanjut ke Konfirmasi <Icon name="arrowRight" />
                  </Link>
                ) : (
                  <button className="btn btn-outline btn-lg" onClick={handleCheckCustomPrice}>
                    <Icon name="zap" /> {pendingReq ? 'Menunggu Konfirmasi Harga Staff...' : `Cek Harga (${bannerW}×${bannerH} cm)`}
                  </button>
                )}
                <div className="summary-note">
                  <Icon name="clock" size="sm" />
                  Estimasi selesai cetak <strong style={{ color: 'var(--text-white)', marginLeft: 4 }}>Besok, 14:00 WIB</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
