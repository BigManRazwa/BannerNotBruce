import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../components/Icons'
import LightRays from '../components/LightRays'
import { useOrder } from '../context/OrderContext'
import { useAuth } from '../context/AuthContext'

function getPreviewBox(w, h) {
  const safeW = Math.max(20, Number(w) || 100)
  const safeH = Math.max(20, Number(h) || 100)
  const aspect = safeW / safeH
  const maxW = 156
  const maxH = 74
  let fitW = maxH * aspect
  let fitH = maxH
  if (fitW > maxW) {
    fitW = maxW
    fitH = maxW / aspect
  }
  const longest = Math.max(safeW, safeH)
  const scale = Math.min(1, Math.max(0.5, 0.42 + (longest / 300) * 0.58))
  return {
    iw: Math.max(16, Math.round(fitW * scale)),
    ih: Math.max(16, Math.round(fitH * scale)),
  }
}

function SizeCard({ size, index, isPopular }) {
  const navigate = useNavigate()
  const { user, profile } = useAuth()
  const {
    order,
    updateOrder,
    getConfirmedCustomPrice,
    requestCustomSizePrice,
    priceRequests,
  } = useOrder()
  const [requestToast, setRequestToast] = useState(false)

  const handleSelect = () => {
    updateOrder({ selectedSize: index })
    navigate('/order')
  }

  const w = size.isCustom ? (order.customWidth || 100) : size.w
  const h = size.isCustom ? (order.customHeight || 200) : size.h
  const { iw, ih } = getPreviewBox(w, h)

  const confirmedCustomPrice = size.isCustom ? getConfirmedCustomPrice(w, h) : null
  const displayPrice = size.isCustom ? confirmedCustomPrice : size.price
  const sizeKey = `${Math.max(20, Math.round(Number(w) || 100))}x${Math.max(20, Math.round(Number(h) || 200))}`
  const pendingReq = size.isCustom
    ? priceRequests.find(r => r.sizeKey === sizeKey && r.status === 'pending')
    : null

  const handleCheckPrice = async (e) => {
    e.stopPropagation()
    await requestCustomSizePrice({ w, h, user, profile })
    setRequestToast(true)
    setTimeout(() => setRequestToast(false), 3500)
  }

  return (
    <div className={`size-card hover-lift ${isPopular ? 'popular' : ''}`} onClick={handleSelect}>
      <div className="size-card-preview">
        {size.tag && !size.isCustom && (
          <span className="badge badge-purple badge-sm" style={{ position: 'absolute', top: 10, left: 10, zIndex: 2 }}>
            {size.tag}
          </span>
        )}
        <div
          className="size-illustration"
          style={{
            width: iw,
            height: ih,
            borderStyle: 'dashed',
            position: 'relative',
            transition: 'width 0.2s ease, height 0.2s ease',
          }}
        />
        <span className="size-preview-dim">{w} × {h} cm</span>
      </div>
      <h4>{size.isCustom ? `Ukuran Custom (${w} × ${h} cm)` : size.name}</h4>

      {size.isCustom ? (
        <div className="size-custom-inline" onClick={e => e.stopPropagation()}>
          <label className="size-custom-field">
            <span>Lebar (cm)</span>
            <input
              type="number"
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
          </label>
          <span className="size-custom-sep">×</span>
          <label className="size-custom-field">
            <span>Tinggi (cm)</span>
            <input
              type="number"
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
          </label>
        </div>
      ) : (
        <p className="size-desc">{size.desc}</p>
      )}

      {size.isCustom ? (
        displayPrice !== null ? (
          <div className="size-price">
            <span className="label" style={{ color: 'var(--green)', fontWeight: 600 }}>Harga Tersedia</span>
            <span className="currency">Rp</span>
            <span className="amount">{Number(displayPrice).toLocaleString('id-ID')}</span>
          </div>
        ) : (
          <div className="custom-price-unconfirmed" onClick={e => e.stopPropagation()}>
            {pendingReq || requestToast ? (
              <div className="custom-price-waiting-pill">
                <Icon name="clock" size="sm" />
                <span>Menunggu konfirmasi harga Staff ({w}×{h} cm)</span>
              </div>
            ) : (
              <div className="custom-price-waiting-pill unasked">
                <span>Ukuran {w}×{h} cm belum memiliki harga tetap</span>
              </div>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ width: '100%', marginBottom: 6 }}
              onClick={handleCheckPrice}
            >
              <Icon name="zap" size="sm" />
              {pendingReq ? 'Kirim Ulang Cek Harga ke Staff' : `Cek Harga (${w} × ${h} cm)`}
            </button>
          </div>
        )
      ) : (
        <div className="size-price">
          <span className="label">Mulai dari</span>
          <span className="currency">Rp</span>
          <span className="amount">{Number(displayPrice || 0).toLocaleString('id-ID')}</span>
        </div>
      )}

      <button className={`btn ${isPopular ? 'btn-primary' : size.isCustom ? 'btn-outline' : 'btn-secondary'} btn-sm`}>
        {size.isCustom ? 'Atur Pesanan Custom' : 'Pilih Ukuran & Konfigurasi'}
        <Icon name="arrowRight" size="sm" />
      </button>
    </div>
  )
}

function MaterialSpecCard({ title, subtitle, desc, badge, specs = [], variant = 'vinyl', extra = 0 }) {
  return (
    <div className="material-card hover-lift">
      <div className={`material-card-img material-${variant || 'vinyl'}`}>
        {badge && <span className="badge badge-blue" style={{ position: 'absolute', top: 12, left: 12 }}>{badge}</span>}
        <span className="badge badge-purple" style={{ position: 'absolute', top: 12, right: 12 }}>
          {Number(extra) > 0 ? `+Rp ${Number(extra).toLocaleString('id-ID')}` : 'Termasuk'}
        </span>
      </div>
      <div className="material-card-body">
        <h4>{title}</h4>
        <div className="subtitle">{subtitle || 'Material Berkualitas Tinggi'}</div>
        <p>{desc}</p>
        <div className="specs-list">
          {(specs || []).map((s, i) => (
            <div key={i} className="spec-item">
              <Icon name="check" size="sm" />
              {s}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function HomePage() {
  const navigate = useNavigate()
  const {
    sizes,
    sizeCategories,
    materials,
    siteText,
    updateOrder,
  } = useOrder()
  const [filterIdx, setFilterIdx] = useState(0)

  const scrollToSizes = () => document.getElementById('size-section')?.scrollIntoView({ behavior: 'smooth' })
  const handleCustomHeroClick = () => {
    const customIdx = sizes.findIndex(s => s.isCustom)
    if (customIdx !== -1) updateOrder({ selectedSize: customIdx })
    navigate('/order')
  }

  const activeCategory = sizeCategories[filterIdx] || 'Semua Populer'
  const visibleSizes = sizes
    .map((size, index) => ({ size, index }))
    .filter(({ size }) => {
      if (activeCategory === 'Semua Populer') return true
      if (activeCategory === 'Ukuran Custom') return Boolean(size.isCustom)
      if (Array.isArray(size.categories) && size.categories.includes(activeCategory)) return true
      if (size.tag && size.tag.toLowerCase() === activeCategory.toLowerCase()) return true
      if (activeCategory === 'Outdoor Besar') return !size.isCustom && size.w * size.h >= 120 * 240
      if (activeCategory === 'Spanduk & Horizontal') return !size.isCustom && (size.w > size.h || size.h / size.w >= 4)
      return false
    })

  return (
    <div className="page active">
      {/* Hero */}
      <section className="lp-hero">
        <div className="lp-hero-rays">
          <LightRays
            raysOrigin="top-center"
            raysColor="#8b5cf6"
            raysSpeed={0.7}
            lightSpread={0.55}
            rayLength={1.8}
            glow={0.3}
            haze={0.5}
            followMouse
            mouseInfluence={0.1}
            rayDensity={1}
            raySharpness={0.2}
            atmosphere={0.4}
            intensity={0.75}
            fadeDistance={0.8}
            saturation={1}
            opacity={0.5}
            cursorShadow
            clickPulse
            intro
          />
        </div>
        <div className="lp-hero-grid" />
        <div className="lp-hero-fade" />

        <div className="container lp-hero-inner">
          <span className="lp-pill">
            <span className="lp-pill-tag"><Icon name="zap" size="sm" /> {siteText.heroPillTag}</span>
            {siteText.heroPillText}
          </span>

          <h1 className="lp-title">
            {siteText.heroTitleMain}{' '}
            <span className="text-gradient">{siteText.heroTitleHighlight}</span>
          </h1>

          <p className="lp-subtitle">{siteText.heroSubtitle}</p>

          <div className="lp-cta">
            <button className="btn btn-primary btn-lg" onClick={scrollToSizes}>
              {siteText.heroBtnPrimary}
              <Icon name="arrowRight" size="sm" />
            </button>
            <button className="btn btn-glass btn-lg" onClick={handleCustomHeroClick}>
              <Icon name="edit" size="sm" />
              {siteText.heroBtnSecondary}
            </button>
          </div>

          <div className="lp-stats">
            {(siteText.stats || []).map((stat, idx) => (
              <div key={idx} className="lp-stat">
                <strong>{stat.value}</strong>
                <span>{stat.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="section">
        <div className="container">
          <div className="lp-section-header">
            <div className="section-eyebrow">{siteText.stepsEyebrow}</div>
            <h2 className="section-title">{siteText.stepsTitle}</h2>
          </div>
          <div className="lp-steps">
            {(siteText.steps || []).map((step, i) => (
              <div
                key={i}
                className="lp-step"
                onClick={() => (step.to === '/' ? scrollToSizes() : navigate(step.to || '/order'))}
              >
                <span className="lp-step-num">0{i + 1}</span>
                <div className="lp-step-icon"><Icon name={step.icon || 'grid'} /></div>
                <h4>{step.title}</h4>
                <p>{step.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Size Selection */}
      <section className="section" id="size-section">
        <div className="container">
          <div className="lp-section-header">
            <div className="section-eyebrow">{siteText.sizeSectionEyebrow}</div>
            <h2 className="section-title">
              {siteText.sizeSectionTitle === 'Pilih Ukuran Banner Anda'
                ? 'Ukuran Banner'
                : (siteText.sizeSectionTitle || 'Ukuran Banner')}
            </h2>
            <div className="section-filters">
              {sizeCategories.map((catLabel, i) => (
                <button
                  key={catLabel}
                  className={`filter-tab ${i === filterIdx ? 'active' : ''}`}
                  onClick={() => setFilterIdx(i)}
                >
                  {catLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="size-grid">
            {visibleSizes.map(({ size, index }) => (
              <SizeCard key={size.id || index} size={size} index={index} isPopular={size.tag === 'Terpopuler'} />
            ))}
          </div>
        </div>
      </section>

      {/* Material Specs */}
      <section className="section">
        <div className="container">
          <div className="lp-section-header">
            <div className="section-eyebrow">{siteText.materialSectionEyebrow}</div>
            <h2 className="section-title">{siteText.materialSectionTitle}</h2>
            <p className="section-desc">{siteText.materialSectionDesc}</p>
          </div>
          <div className="material-grid">
            {materials.map((mat, i) => (
              <MaterialSpecCard
                key={mat.id || i}
                variant={mat.variant || (i % 3 === 0 ? 'vinyl' : i % 3 === 1 ? 'blockout' : 'mesh')}
                title={mat.name}
                subtitle={mat.subtitle}
                desc={mat.desc}
                badge={mat.badge}
                extra={mat.extra}
                specs={mat.specs || ['Kualitas cetak resolusi tinggi', 'Tahan cuaca & anti-pudar']}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Trust Bar */}
      <section className="trust-bar">
        <div className="container">
          <div className="trust-grid">
            {(siteText.trustItems || []).map((item, i) => (
              <div key={i} className="trust-item">
                <div className="trust-icon"><Icon name={item.icon || 'shieldCheck'} size="lg" /></div>
                <div>
                  <h5>{item.title}</h5>
                  <p>{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
