import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icons'
import LightRays from './LightRays'
import { useOrder } from '../context/OrderContext'
import { useAuth } from '../context/AuthContext'
import { computeUnitSale } from '../lib/discounts'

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

function SizeCard({ size, index, isPopular, isDemo, siteText, customPrices, discountConfig, order, updateOrder, requestCustomSizePrice, priceRequests, getConfirmedCustomPrice, user, profile }) {
  const [requestToast, setRequestToast] = useState(false)

  const handleSelect = () => {
    if (isDemo) return
    updateOrder({ selectedSize: index })
  }

  const w = size.isCustom ? (order?.customWidth || 100) : size.w
  const h = size.isCustom ? (order?.customHeight || 200) : size.h
  const targetUrl = size.isCustom
    ? `/order?size=custom&w=${encodeURIComponent(w)}&h=${encodeURIComponent(h)}`
    : `/order?size=${encodeURIComponent(size.id || index)}`
  const { iw, ih } = getPreviewBox(w, h)

  const sizeKey = `${Math.max(20, Math.round(Number(w) || 100))}x${Math.max(20, Math.round(Number(h) || 200))}`
  const confirmedCustomPrice = size.isCustom
    ? (isDemo ? (customPrices?.[sizeKey]?.price ?? null) : getConfirmedCustomPrice(w, h))
    : null

  const displayPrice = size.isCustom ? confirmedCustomPrice : size.price
  const saleInfo = displayPrice !== null && Number(displayPrice) > 0
    ? computeUnitSale({
        discountConfig,
        rawUnitPrice: displayPrice,
        sizeObj: size,
        isCustom: Boolean(size.isCustom),
        customKey: sizeKey,
      })
    : { hasSale: false, finalUnitPrice: displayPrice, badgeText: '', saleLabel: '' }
  const pendingReq = size.isCustom && !isDemo
    ? priceRequests.find(r => r.sizeKey === sizeKey && r.status === 'pending')
    : null

  const handleCheckPrice = async (e) => {
    e.stopPropagation()
    if (isDemo) return
    await requestCustomSizePrice({ w, h, user, profile })
    setRequestToast(true)
    setTimeout(() => setRequestToast(false), 3500)
  }

  return (
    <div className={`size-card hover-lift ${isPopular ? 'popular' : ''}`}>
      {!isDemo && (
        <Link
          to={targetUrl}
          className="size-card-overlay-link"
          aria-label={size.isCustom ? `Ukuran Custom (${w} × ${h} cm)` : size.name}
          onClick={handleSelect}
        />
      )}
      <div className="size-card-preview">
        {size.tag && !size.isCustom && (
          <span className="badge badge-purple badge-sm" style={{ position: 'absolute', top: 10, left: 10, zIndex: 2 }}>
            {size.tag}
          </span>
        )}
        {saleInfo.hasSale && (
          <span className="size-sale-badge" title={saleInfo.saleLabel}>
            SALE {saleInfo.badgeText}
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
        <div className="size-custom-inline size-card-interactive" onClick={e => e.stopPropagation()}>
          <label className="size-custom-field">
            <span>Lebar (cm)</span>
            <input
              type="number"
              min="20"
              max="600"
              readOnly={isDemo}
              value={order?.customWidth || 100}
              placeholder="100"
              onChange={e => {
                if (isDemo) return
                const raw = parseInt(e.target.value, 10)
                updateOrder({ customWidth: isNaN(raw) ? 0 : Math.min(600, Math.max(1, raw)) })
              }}
              onBlur={() => {
                if (isDemo) return
                if (!order?.customWidth || order.customWidth < 20) updateOrder({ customWidth: 20 })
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
              readOnly={isDemo}
              value={order?.customHeight || 200}
              placeholder="200"
              onChange={e => {
                if (isDemo) return
                const raw = parseInt(e.target.value, 10)
                updateOrder({ customHeight: isNaN(raw) ? 0 : Math.min(600, Math.max(1, raw)) })
              }}
              onBlur={() => {
                if (isDemo) return
                if (!order?.customHeight || order.customHeight < 20) updateOrder({ customHeight: 20 })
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
            <span className="label" style={{ color: 'var(--green)', fontWeight: 600 }}>
              {saleInfo.hasSale ? (saleInfo.saleLabel || 'Harga Sale') : (siteText.sizeCardCustomPriceLabel || 'Harga Tersedia')}
            </span>
            {saleInfo.hasSale && (
              <del className="size-price-old">Rp {Number(displayPrice).toLocaleString('id-ID')}</del>
            )}
            <span className="currency">Rp</span>
            <span className="amount">{Number(saleInfo.finalUnitPrice).toLocaleString('id-ID')}</span>
          </div>
        ) : (
          <div className="custom-price-unconfirmed size-card-interactive" onClick={e => e.stopPropagation()}>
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
          <span className="label">{saleInfo.hasSale ? (saleInfo.saleLabel || 'Sale') : (siteText.sizeCardPricePrefix || 'Mulai dari')}</span>
          {saleInfo.hasSale && (
            <del className="size-price-old">Rp {Number(displayPrice || 0).toLocaleString('id-ID')}</del>
          )}
          <span className="currency">Rp</span>
          <span className="amount">{Number(saleInfo.finalUnitPrice || 0).toLocaleString('id-ID')}</span>
        </div>
      )}

      {isDemo ? (
        <button
          type="button"
          className={`btn ${size.isCustom ? 'btn-outline' : 'btn-secondary'} btn-sm`}
        >
          {size.isCustom
            ? (siteText.sizeCardCustomBtnLabel || 'Atur Pesanan Custom')
            : (siteText.sizeCardBtnLabel || 'Pilih Ukuran & Konfigurasi')}
          <Icon name="arrowRight" size="sm" />
        </button>
      ) : (
        <Link
          to={targetUrl}
          onClick={handleSelect}
          className={`btn ${size.isCustom ? 'btn-outline' : 'btn-secondary'} btn-sm`}
          style={{ position: 'relative', zIndex: 2 }}
        >
          {size.isCustom
            ? (siteText.sizeCardCustomBtnLabel || 'Atur Pesanan Custom')
            : (siteText.sizeCardBtnLabel || 'Pilih Ukuran & Konfigurasi')}
          <Icon name="arrowRight" size="sm" />
        </Link>
      )}
    </div>
  )
}

function MaterialSpecCard({ title, subtitle, desc, badge, saleBadge = '', specs = [], variant = 'vinyl', extra = 0, includedLabel = 'Termasuk', isDraftPreview = false }) {
  return (
    <div className={`material-card hover-lift ${isDraftPreview ? 'demo-draft-highlight' : ''}`}>
      <div className={`material-card-img material-${variant || 'vinyl'}`}>
        {badge && <span className="badge badge-blue" style={{ position: 'absolute', top: 12, left: 12 }}>{badge}</span>}
        {saleBadge && (
          <span className="size-sale-badge" style={{ top: 44, right: 12 }}>
            SALE {saleBadge}
          </span>
        )}
        <span className="badge badge-purple" style={{ position: 'absolute', top: 12, right: 12 }}>
          {Number(extra) > 0 ? `+Rp ${Number(extra).toLocaleString('id-ID')}` : includedLabel}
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

export default function StorefrontView({
  isDemo = false,
  demoConfig = null,
  activeFocusSection = null,
  onSelectDemoSection = null,
  sectionRefs = null,
}) {
  const { user, profile } = useAuth()
  const liveOrderCtx = useOrder()

  useEffect(() => {
    if (isDemo) return
    if (window.location.hash === '#size-section') {
      document.getElementById('size-section')?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [isDemo])

  const sizes = demoConfig?.sizes || liveOrderCtx.sizes
  const sizeCategories = demoConfig?.sizeCategories || liveOrderCtx.sizeCategories
  const materials = demoConfig?.materials || liveOrderCtx.materials
  const siteText = demoConfig?.siteText || liveOrderCtx.siteText
  const customPrices = demoConfig?.customPrices || liveOrderCtx.customPrices
  const discountConfig = demoConfig?.discountConfig || liveOrderCtx.discountConfig
  const orderState = demoConfig?.order || liveOrderCtx.order

  const [filterIdx, setFilterIdx] = useState(0)

  const scrollToSizes = () => {
    if (isDemo && sectionRefs?.sizes?.current) {
      sectionRefs.sizes.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    document.getElementById('size-section')?.scrollIntoView({ behavior: 'smooth' })
  }

  const handleCustomHeroClick = () => {
    if (isDemo) return
    const customIdx = sizes.findIndex(s => s.isCustom)
    if (customIdx !== -1) liveOrderCtx.updateOrder({ selectedSize: customIdx })
  }

  const activeCategory = sizeCategories[filterIdx] || sizeCategories[0] || 'Semua Populer'
  const frontSizes = sizes
    .map((size, index) => ({ size, index }))
    .filter(({ size }) => size.featuredOnFront !== false)

  const visibleSizes = frontSizes.filter(({ size }) => {
    if (activeCategory === 'Semua Populer') return true
    if (activeCategory === 'Ukuran Custom') return Boolean(size.isCustom)
    if (Array.isArray(size.categories) && size.categories.includes(activeCategory)) return true
    if (size.tag && size.tag.toLowerCase() === activeCategory.toLowerCase()) return true
    if (activeCategory === 'Outdoor Besar') return !size.isCustom && size.w * size.h >= 120 * 240
    if (activeCategory === 'Spanduk & Horizontal') return !size.isCustom && (size.w > size.h || size.h / size.w >= 4)
    return false
  })

  const sectionFocusProps = (key) => {
    if (!isDemo) return {}
    const isFocused = activeFocusSection === key
    return {
      ref: sectionRefs?.[key] || undefined,
      'data-demo-section': key,
      className: isFocused ? 'demo-section-focused' : '',
      onClick: (e) => {
        if (onSelectDemoSection && !e.target.closest('button, input')) {
          onSelectDemoSection(key)
        }
      },
    }
  }

  const rawTitle = siteText.sizeSectionTitle === 'Pilih Ukuran Banner Anda'
    ? 'Ukuran Banner'
    : (siteText.sizeSectionTitle || 'Ukuran Banner')

  return (
    <div className={isDemo ? 'demo-storefront-root' : 'page active'}>
      {/* Simulated Navbar shown ONLY in Admin Live Demo */}
      {isDemo && (
        <div
          ref={sectionRefs?.navbar}
          onClick={() => onSelectDemoSection?.('navbar')}
          className={`demo-site-navbar ${activeFocusSection === 'navbar' ? 'demo-section-focused' : ''}`}
        >
          {activeFocusSection === 'navbar' && <span className="demo-edit-tag">Navbar Live</span>}
          <div className="demo-navbar-inner">
            <div className="navbar-logo">
              <div className="logo-icon"><Icon name="grid" size="sm" /></div>
              {siteText.brandName || 'CetakBanner'}
            </div>
            <div className="demo-navbar-links">
              <span className="active"><Icon name="ruler" size="sm" /> {siteText.navSizesLabel || 'Ukuran Banner'}</span>
              <span><Icon name="edit" size="sm" /> {siteText.navCustomLabel || 'Pesan Custom'}</span>
              <span><Icon name="clock" size="sm" /> {siteText.navOrdersLabel || 'Pesanan Saya'}</span>
              <span><Icon name="messageCircle" size="sm" /> Customer Service</span>
            </div>
            <div className="navbar-phone">
              <Icon name="phone" size="sm" />
              {siteText.phone || '0812-BANNER-ID'}
            </div>
          </div>
        </div>
      )}

      {/* Hero */}
      <section
        {...sectionFocusProps('hero')}
        className={`lp-hero ${isDemo ? 'demo-lp-hero' : ''} ${isDemo && activeFocusSection === 'hero' ? 'demo-section-focused' : ''}`}
      >
        {isDemo && activeFocusSection === 'hero' && <span className="demo-edit-tag">Hero Section</span>}
        {!isDemo ? (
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
        ) : (
          <div className="demo-hero-ambient" />
        )}
        <div className="lp-hero-grid" />
        <div className="lp-hero-fade" />

        <div className="container lp-hero-inner">
          {discountConfig?.globalSale?.enabled ? (
            <span className="lp-pill lp-pill-sale">
              <span className="lp-pill-tag"><Icon name="tag" size="sm" /> SALE</span>
              {discountConfig.globalSale.title || 'Promo Spesial'} — Diskon{' '}
              {discountConfig.globalSale.type === 'percent'
                ? `${discountConfig.globalSale.value}%`
                : `Rp ${Number(discountConfig.globalSale.value || 0).toLocaleString('id-ID')}`}{' '}
              semua banner!
            </span>
          ) : (
            <span className="lp-pill">
              <span className="lp-pill-tag"><Icon name="zap" size="sm" /> {siteText.heroPillTag}</span>
              {siteText.heroPillText}
            </span>
          )}

          <h1 className="lp-title">
            {siteText.heroTitleMain}{' '}
            <span className="text-gradient">{siteText.heroTitleHighlight}</span>
          </h1>

          <p className="lp-subtitle">{siteText.heroSubtitle}</p>

          <div className="lp-cta">
            {isDemo ? (
              <>
                <button type="button" className="btn btn-primary btn-lg" onClick={scrollToSizes}>
                  {siteText.heroBtnPrimary}
                  <Icon name="arrowRight" size="sm" />
                </button>
                <button type="button" className="btn btn-glass btn-lg" onClick={handleCustomHeroClick}>
                  <Icon name="edit" size="sm" />
                  {siteText.heroBtnSecondary}
                </button>
              </>
            ) : (
              <>
                <a
                  href="#size-section"
                  className="btn btn-primary btn-lg"
                  onClick={e => { e.preventDefault(); scrollToSizes() }}
                >
                  {siteText.heroBtnPrimary}
                  <Icon name="arrowRight" size="sm" />
                </a>
                <Link
                  to="/order?size=custom"
                  className="btn btn-glass btn-lg"
                  onClick={handleCustomHeroClick}
                >
                  <Icon name="edit" size="sm" />
                  {siteText.heroBtnSecondary}
                </Link>
              </>
            )}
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
      <section
        {...sectionFocusProps('steps')}
        className={`section ${isDemo && activeFocusSection === 'steps' ? 'demo-section-focused' : ''}`}
      >
        {isDemo && activeFocusSection === 'steps' && <span className="demo-edit-tag">Cara Kerja</span>}
        <div className="container">
          <div className="lp-section-header">
            <div className="section-eyebrow">{siteText.stepsEyebrow}</div>
            <h2 className="section-title">{siteText.stepsTitle}</h2>
            {siteText.stepsDesc && <p className="section-desc">{siteText.stepsDesc}</p>}
          </div>
          <div className="lp-steps">
            {(siteText.steps || []).map((step, i) => {
              const inner = (
                <>
                  <span className="lp-step-num">0{i + 1}</span>
                  <div className="lp-step-icon"><Icon name={step.icon || 'grid'} /></div>
                  <h4>{step.title}</h4>
                  <p>{step.sub}</p>
                </>
              )
              if (isDemo) {
                return (
                  <div key={i} className="lp-step">
                    {inner}
                  </div>
                )
              }
              const stepTo = step.to === '/' ? '/#size-section' : (step.to || '/order')
              return (
                <Link
                  key={i}
                  to={stepTo}
                  className="lp-step"
                  onClick={e => {
                    if (step.to === '/') {
                      e.preventDefault()
                      scrollToSizes()
                    }
                  }}
                >
                  {inner}
                </Link>
              )
            })}
          </div>
        </div>
      </section>

      {/* Size Selection (Front Page Featured Sizes) */}
      <section
        id={isDemo ? undefined : 'size-section'}
        {...sectionFocusProps('sizes')}
        className={`section ${isDemo && activeFocusSection === 'sizes' ? 'demo-section-focused' : ''}`}
      >
        {isDemo && activeFocusSection === 'sizes' && <span className="demo-edit-tag">Ukuran Unggulan Beranda</span>}
        <div className="container">
          <div className="lp-section-header">
            <div className="section-eyebrow">{siteText.sizeSectionEyebrow}</div>
            <h2 className="section-title">{rawTitle}</h2>
            {siteText.sizeSectionDesc && <p className="section-desc">{siteText.sizeSectionDesc}</p>}
            <div className="section-filters">
              {sizeCategories.map((catLabel, i) => (
                <button
                  key={catLabel}
                  type="button"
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
              <SizeCard
                key={size.id || index}
                size={size}
                index={index}
                isPopular={size.tag === 'Terpopuler' || size.tag === 'Unggulan'}
                isDemo={isDemo}
                siteText={siteText}
                customPrices={customPrices}
                discountConfig={discountConfig}
                order={orderState}
                updateOrder={liveOrderCtx.updateOrder}
                requestCustomSizePrice={liveOrderCtx.requestCustomSizePrice}
                priceRequests={liveOrderCtx.priceRequests}
                getConfirmedCustomPrice={liveOrderCtx.getConfirmedCustomPrice}
                user={user}
                profile={profile}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Material Specs */}
      <section
        {...sectionFocusProps('materials')}
        className={`section ${isDemo && activeFocusSection === 'materials' ? 'demo-section-focused' : ''}`}
      >
        {isDemo && activeFocusSection === 'materials' && <span className="demo-edit-tag">Material Banner</span>}
        <div className="container">
          <div className="lp-section-header">
            <div className="section-eyebrow">{siteText.materialSectionEyebrow}</div>
            <h2 className="section-title">{siteText.materialSectionTitle}</h2>
            {siteText.materialSectionDesc && <p className="section-desc">{siteText.materialSectionDesc}</p>}
          </div>
          <div className="material-grid">
            {materials.map((mat, i) => {
              const matchingMatRule = (discountConfig?.itemSales || []).find(r => (
                r.enabled && r.targetType === 'material' && Array.isArray(r.targetIds) &&
                (r.targetIds.includes(String(mat.id)) || r.targetIds.includes(String(mat.name)))
              ))
              const matSaleBadge = matchingMatRule
                ? (matchingMatRule.discountType === 'percent'
                    ? `-${matchingMatRule.discountValue}%`
                    : `-Rp ${Number(matchingMatRule.discountValue || 0).toLocaleString('id-ID')}`)
                : ''
              return (
                <MaterialSpecCard
                  key={mat.id || i}
                  variant={mat.variant || (i % 3 === 0 ? 'vinyl' : i % 3 === 1 ? 'blockout' : 'mesh')}
                  title={mat.name}
                  subtitle={mat.subtitle}
                  desc={mat.desc}
                  badge={mat.badge}
                  saleBadge={matSaleBadge}
                  extra={mat.extra}
                  includedLabel={siteText.materialIncludedLabel || 'Termasuk'}
                  specs={mat.specs || ['Kualitas cetak resolusi tinggi', 'Tahan cuaca & anti-pudar']}
                  isDraftPreview={Boolean(mat._isDraftPreview)}
                />
              )
            })}
          </div>
        </div>
      </section>

      {/* Trust Bar */}
      <section
        {...sectionFocusProps('footer')}
        className={`trust-bar ${isDemo && activeFocusSection === 'footer' ? 'demo-section-focused' : ''}`}
      >
        {isDemo && activeFocusSection === 'footer' && <span className="demo-edit-tag">Trust Bar / Footer</span>}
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
