import { useState, useEffect, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icons'
import PaymentMethodLogo from './PaymentMethodLogo'
import { useOrder } from '../context/OrderContext'

/**
 * High-precision miniature page "screenshots" with dimmed surroundings and an
 * illuminated spotlight highlight ring around the exact UI section being explained.
 */
function SlideVisual({ slideId, brandName }) {
  switch (slideId) {
    case 'catalog':
      return (
        <div className="tcar-screen">
          <div className="tcar-browser-bar">
            <div className="tcar-dots"><span /><span /><span /></div>
            <div className="tcar-url">{brandName.toLowerCase().replace(/\s+/g, '')}.com / <strong>#size-section</strong></div>
          </div>
          <div className="tcar-canvas is-dimmed">
            {/* Mini Navbar */}
            <div className="tcar-mini-nav">
              <span className="tcar-mini-brand"><i /> {brandName}</span>
              <div className="tcar-mini-links">
                <b className="active">Ukuran Banner</b>
                <b>Pesan Custom</b>
                <b>Pesanan Saya</b>
                <b>Transaksi</b>
              </div>
            </div>

            {/* Mini Section Header */}
            <div className="tcar-mini-head">
              <span>UKURAN BANNER</span>
              <div className="tcar-mini-pills">
                <em className="active">Semua Populer</em>
                <em>Outdoor</em>
                <em>Ukuran Custom</em>
              </div>
            </div>

            {/* Highlighted Size Cards Grid */}
            <div className="tcar-spotlight-zone">
              <span className="tcar-callout-tag">1 · Pilih Ukuran atau Ketik Custom cm</span>
              <div className="tcar-mini-size-grid">
                <div className="tcar-mini-size-card">
                  <div className="tcar-mini-frame"><span className="box s1" /></div>
                  <strong>60 × 120 cm</strong>
                  <small>Rp 85.000</small>
                  <div className="tcar-mini-btn">Pilih Ukuran →</div>
                </div>
                <div className="tcar-mini-size-card featured">
                  <span className="tcar-mini-tag">TERPOPULER</span>
                  <div className="tcar-mini-frame"><span className="box s2" /></div>
                  <strong>90 × 180 cm</strong>
                  <small>Rp 150.000</small>
                  <div className="tcar-mini-btn primary">Pilih Ukuran →</div>
                </div>
                <div className="tcar-mini-size-card custom">
                  <div className="tcar-mini-frame"><span className="box s3" /></div>
                  <strong>Custom (cm)</strong>
                  <div className="tcar-mini-inputs"><span>100</span>×<span>200</span></div>
                  <div className="tcar-mini-btn outline">Cek Harga / Atur</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )

    case 'config':
      return (
        <div className="tcar-screen">
          <div className="tcar-browser-bar">
            <div className="tcar-dots"><span /><span /><span /></div>
            <div className="tcar-url">{brandName.toLowerCase().replace(/\s+/g, '')}.com / <strong>order</strong></div>
          </div>
          <div className="tcar-canvas is-dimmed">
            <div className="tcar-two-col">
              {/* Highlighted Specs Column */}
              <div className="tcar-spotlight-zone" style={{ flex: 1.35 }}>
                <span className="tcar-callout-tag">2 · Pilih Material, Mata Ayam &amp; Kecepatan</span>
                <div className="tcar-mini-panel">
                  <div className="tcar-mini-label">MATERIAL SUBSTRAT</div>
                  <div className="tcar-mini-opt active">
                    <span className="radio on" />
                    <div>
                      <strong>13oz Scrim Matte Vinyl</strong>
                      <small>Tahan cuaca indoor &amp; outdoor • Termasuk</small>
                    </div>
                  </div>
                  <div className="tcar-mini-opt">
                    <span className="radio" />
                    <div>
                      <strong>18oz Heavy Blockout Matte</strong>
                      <small>Tebal anti-tembus cahaya • +Rp 35.000</small>
                    </div>
                  </div>
                  <div className="tcar-mini-row-chips">
                    <span className="chip on">Mata Ayam Tiap 60cm</span>
                    <span className="chip">Express 1 Hari</span>
                    <span className="chip">Qty: 2 Pcs</span>
                  </div>
                </div>
              </div>

              {/* Dimmed Right Summary */}
              <div className="tcar-mini-side-faded">
                <div className="tcar-mini-sum-title">Ringkasan</div>
                <div className="tcar-mini-line"><span /><b>Rp 300.000</b></div>
                <div className="tcar-mini-line"><span /><b>Termasuk</b></div>
                <div className="tcar-mini-btn primary" style={{ marginTop: 'auto' }}>Lanjut Preview →</div>
              </div>
            </div>
          </div>
        </div>
      )

    case 'preview':
      return (
        <div className="tcar-screen">
          <div className="tcar-browser-bar">
            <div className="tcar-dots"><span /><span /><span /></div>
            <div className="tcar-url">{brandName.toLowerCase().replace(/\s+/g, '')}.com / <strong>preview</strong></div>
          </div>
          <div className="tcar-canvas is-dimmed">
            <div className="tcar-preview-layout">
              {/* Highlighted Proof Canvas & Crop Controls */}
              <div className="tcar-spotlight-zone" style={{ flex: 1.4 }}>
                <span className="tcar-callout-tag">3 · Geser Gambar, Crop Manual &amp; Cek Bleed</span>
                <div className="tcar-art-stage">
                  <div className="tcar-art-bleed">
                    <i className="grom g-tl" /><i className="grom g-tr" />
                    <i className="grom g-bl" /><i className="grom g-br" />
                    <div className="tcar-art-safe">
                      <strong>PROMO GRAND OPENING</strong>
                      <span>Area Aman Cetak 100%</span>
                    </div>
                  </div>
                  <div className="tcar-crop-bar">
                    <span className="active">Crop Manual</span>
                    <span>100%</span>
                    <span>Putar 90°</span>
                    <span>Isi Penuh</span>
                  </div>
                </div>
              </div>

              {/* Guide toggles highlight */}
              <div className="tcar-mini-guides">
                <div className="tcar-mini-label">OVERLAY PANDUAN</div>
                <div className="tcar-toggle-row"><span>Garis Potong &amp; Bleed</span><i className="sw on" /></div>
                <div className="tcar-toggle-row"><span>Mata Ayam (Grommet)</span><i className="sw on" /></div>
                <div className="tcar-toggle-row"><span>Area Luar Transparan</span><i className="sw on" /></div>
                <div className="tcar-cert-pill">✓ Proof Certified</div>
              </div>
            </div>
          </div>
        </div>
      )

    case 'checkout':
      return (
        <div className="tcar-screen">
          <div className="tcar-browser-bar">
            <div className="tcar-dots"><span /><span /><span /></div>
            <div className="tcar-url">{brandName.toLowerCase().replace(/\s+/g, '')}.com / <strong>checkout</strong></div>
          </div>
          <div className="tcar-canvas is-dimmed">
            <div className="tcar-spotlight-zone">
              <span className="tcar-callout-tag">4 · Pilih Kupon Diskon &amp; Metode Bayar</span>
              <div className="tcar-checkout-stack">
                <div className="tcar-coupon-row">
                  <span className="radio on" />
                  <code>HEMAT25</code>
                  <span className="tcar-discount-chip">25% OFF</span>
                  <strong className="tcar-save-amt">−Rp 75.000</strong>
                </div>

                <div className="tcar-pay-logos-grid">
                  <div className="tcar-pay-tile selected">
                    <PaymentMethodLogo method="qris" size="xs" />
                    <span>QRIS Instan</span>
                  </div>
                  <div className="tcar-pay-tile">
                    <PaymentMethodLogo method="gopay" size="xs" />
                    <span>GoPay</span>
                  </div>
                  <div className="tcar-pay-tile">
                    <PaymentMethodLogo method="bca_va" size="xs" />
                    <span>BCA VA</span>
                  </div>
                  <div className="tcar-pay-tile">
                    <PaymentMethodLogo method="mandiri_bill" size="xs" />
                    <span>Mandiri</span>
                  </div>
                </div>

                <div className="tcar-checkout-bar">
                  <div>
                    <small>Total Akhir</small>
                    <strong>Rp 249.750</strong>
                  </div>
                  <div className="tcar-mini-btn primary lg">✓ Pesan</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )

    case 'payment':
      return (
        <div className="tcar-screen">
          <div className="tcar-browser-bar">
            <div className="tcar-dots"><span /><span /><span /></div>
            <div className="tcar-url">{brandName.toLowerCase().replace(/\s+/g, '')}.com / <strong>pesanan/CB-261215</strong> &amp; <strong>/transaksi</strong></div>
          </div>
          <div className="tcar-canvas is-dimmed">
            <div className="tcar-spotlight-zone">
              <span className="tcar-callout-tag">5 · Scan QR / Salin VA → Masuk Antrean Cetak</span>
              <div className="tcar-pay-card-mock">
                <div className="tcar-pay-status-strip">
                  <span className="st waiting">Menunggu Pembayaran</span>
                  <span>→</span>
                  <span className="st pending">Pembayaran Tertunda</span>
                  <span>→</span>
                  <span className="st paid">✓ Pembayaran Berhasil</span>
                </div>
                <div className="tcar-pay-split">
                  <div className="tcar-qr-mini">
                    <div className="tcar-qr-grid">
                      <i /><i /><i /><i /><i /><i /><i /><i /><i />
                    </div>
                  </div>
                  <div className="tcar-va-mini">
                    <small>Nomor Virtual Account / QRIS</small>
                    <strong>8277 0812 9940 1120</strong>
                    <div className="tcar-va-btns">
                      <span className="tcar-mini-btn primary">Saya Sudah Bayar — Cek Status</span>
                      <span className="tcar-mini-btn">Unduh Invoice</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )

    case 'tracking':
    default:
      return (
        <div className="tcar-screen">
          <div className="tcar-browser-bar">
            <div className="tcar-dots"><span /><span /><span /></div>
            <div className="tcar-url">{brandName.toLowerCase().replace(/\s+/g, '')}.com / <strong>pesanan</strong> &amp; <strong>/bantuan</strong></div>
          </div>
          <div className="tcar-canvas is-dimmed">
            {/* Highlighted Navbar Shortcuts + Live Order Progress */}
            <div className="tcar-spotlight-zone">
              <span className="tcar-callout-tag">6 · Lacak Tahap Cetak, Notifikasi &amp; Chat CS</span>
              <div className="tcar-nav-highlight-strip">
                <span className="pill active"><Icon name="clock" size="sm" /> Pesanan Saya</span>
                <span className="pill"><Icon name="creditCard" size="sm" /> Transaksi</span>
                <span className="pill"><Icon name="messageCircle" size="sm" /> Customer Service</span>
                <span className="pill"><Icon name="bell" size="sm" /> Notifikasi</span>
              </div>

              <div className="tcar-track-card">
                <div className="tcar-track-top">
                  <strong>#CB-261215-A9F21</strong>
                  <span className="tcar-paid-badge">Pembayaran Berhasil</span>
                  <em>75%</em>
                </div>
                <div className="tcar-track-bar"><div style={{ width: '75%' }} /></div>
                <div className="tcar-track-stages">
                  <span className="done">✓ Diterima</span>
                  <span className="done">✓ Preflight</span>
                  <span className="active">● Sedang Dicetak</span>
                  <span>Pengiriman</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )
  }
}

const CAROUSEL_SLIDES = [
  {
    id: 'catalog',
    step: '01',
    title: 'Pilih Ukuran Standar atau Custom (cm)',
    desc: 'Di halaman utama, pilih ukuran populer siap cetak atau masukkan Lebar × Tinggi (20–600 cm) pada kartu Ukuran Custom. Jika ukuran baru belum memiliki harga tetap, klik Cek Harga agar Staff mengonfirmasinya.',
  },
  {
    id: 'config',
    step: '02',
    title: 'Atur Material, Finishing & Kecepatan Cetak',
    desc: 'Sesuaikan bahan banner (Vinyl Matte, Heavy Blockout, atau Mesh), jarak mata ayam (grommet), jumlah cetak, serta paket waktu pengerjaan (Standar, Express, atau Same-Day).',
  },
  {
    id: 'preview',
    step: '03',
    title: 'Upload Desain, Crop Manual & Cek Garis Bleed',
    desc: 'Geser posisi desain langsung di kanvas, gunakan Crop Manual / Putar 90°, dan nyalakan toggle Garis Potong, Bleed, serta Grommet untuk memastikan tidak ada teks penting yang terpotong.',
  },
  {
    id: 'checkout',
    step: '04',
    title: 'Gunakan Kupon Diskon & Pilih Metode Pembayaran',
    desc: 'Pada halaman Checkout, pilih voucher diskon yang Anda miliki (atau klaim kode kupon), lalu pilih metode pembayaran QRIS, GoPay, atau Virtual Account Bank dan tekan Pesan.',
  },
  {
    id: 'payment',
    step: '05',
    title: 'Selesaikan Pembayaran & Buka Antrean Cetak',
    desc: 'Scan kode QRIS atau salin Nomor Virtual Account. Begitu status berubah menjadi Pembayaran Berhasil, pesanan otomatis masuk ke Antrean Cetak dan struk tercatat di menu Transaksi.',
  },
  {
    id: 'tracking',
    step: '06',
    title: 'Pantau Produksi Real-Time & Chat Customer Service',
    desc: 'Cek progres pengerjaan banner di Pesanan Saya, terima info promo/status lewat Lonceng Notifikasi, atau hubungi tim desain & produksi kapan saja melalui halaman Customer Service.',
  },
]

export default function TutorialCarouselModal({ open, onClose }) {
  const { siteText } = useOrder()
  const brandName = (siteText?.brandName || 'CetakBanner').trim() || 'CetakBanner'
  const [activeIdx, setActiveIdx] = useState(0)
  const dragStartXRef = useRef(null)

  const total = CAROUSEL_SLIDES.length

  const goPrev = useCallback(() => {
    setActiveIdx(i => (i - 1 + total) % total)
  }, [total])

  const goNext = useCallback(() => {
    setActiveIdx(i => (i + 1) % total)
  }, [total])

  useEffect(() => {
    if (open) setActiveIdx(0)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.()
      else if (e.key === 'ArrowRight') goNext()
      else if (e.key === 'ArrowLeft') goPrev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose, goNext, goPrev])

  if (!open) return null

  const current = CAROUSEL_SLIDES[activeIdx]

  const getSlideOffset = (idx) => {
    let diff = idx - activeIdx
    if (diff > total / 2) diff -= total
    if (diff < -total / 2) diff += total
    return diff
  }

  const handlePointerDown = (e) => {
    dragStartXRef.current = e.clientX
  }

  const handlePointerUp = (e) => {
    if (dragStartXRef.current === null) return
    const delta = e.clientX - dragStartXRef.current
    dragStartXRef.current = null
    if (delta < -42) goNext()
    else if (delta > 42) goPrev()
  }

  return (
    <div className="tour-help-backdrop" onClick={onClose}>
      <div
        className="tcar-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Tutorial"
        onClick={e => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="tcar-header">
          <div className="tcar-header-left">
            <span className="tcar-step-badge">LANGKAH {activeIdx + 1} / {total}</span>
            <h3>Tutorial {brandName}</h3>
          </div>
          <button
            type="button"
            className="tour-welcome-close static"
            onClick={onClose}
            aria-label="Tutup Tutorial"
          >
            <Icon name="x" size="sm" />
          </button>
        </div>

        {/* Depth Carousel Stage */}
        <div
          className="tcar-stage"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
        >
          <button
            type="button"
            className="tcar-nav-arrow left"
            onClick={goPrev}
            aria-label="Slide sebelumnya"
          >
            <Icon name="arrowLeft" size="sm" />
          </button>

          <div className="tcar-track">
            {CAROUSEL_SLIDES.map((slide, idx) => {
              const offset = getSlideOffset(idx)
              const isCenter = offset === 0
              const isLeft = offset === -1
              const isRight = offset === 1
              const isVisible = Math.abs(offset) <= 1

              const cls = isCenter
                ? 'is-active'
                : isLeft
                  ? 'is-prev'
                  : isRight
                    ? 'is-next'
                    : offset < 0
                      ? 'is-hidden-left'
                      : 'is-hidden-right'

              return (
                <div
                  key={slide.id}
                  className={`tcar-slide ${cls}`}
                  aria-hidden={!isCenter}
                  onClick={() => {
                    if (!isCenter && isVisible) setActiveIdx(idx)
                  }}
                >
                  <SlideVisual slideId={slide.id} brandName={brandName} />
                </div>
              )
            })}
          </div>

          <button
            type="button"
            className="tcar-nav-arrow right"
            onClick={goNext}
            aria-label="Slide berikutnya"
          >
            <Icon name="arrowRight" size="sm" />
          </button>
        </div>

        {/* Caption & Controls */}
        <div className="tcar-caption-box">
          <h4>{current.title}</h4>
          <p>{current.desc}</p>
        </div>

        <div className="tcar-footer">
          <Link to="/bantuan" className="my-quiet-btn" onClick={onClose}>
            <Icon name="messageCircle" size="sm" /> Butuh bantuan CS?
          </Link>

          <div className="tcar-dots-nav" role="tablist">
            {CAROUSEL_SLIDES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                className={`tour-dot ${idx === activeIdx ? 'active' : ''}`}
                onClick={() => setActiveIdx(idx)}
                aria-label={`Slide ${idx + 1}`}
              />
            ))}
          </div>

          <div className="tcar-footer-btns">
            <button type="button" className="btn btn-secondary btn-sm" onClick={goPrev}>
              <Icon name="arrowLeft" size="sm" /> Sebelumnya
            </button>
            {activeIdx < total - 1 ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={goNext}>
                Selanjutnya <Icon name="arrowRight" size="sm" />
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
                <Icon name="check" size="sm" /> Selesai
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
