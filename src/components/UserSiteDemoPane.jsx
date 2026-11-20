import { useState, useRef, useEffect } from 'react'
import Icon from './Icons'
import StorefrontView from './StorefrontView'

const SECTION_PILLS = [
  { key: 'navbar', label: 'Navbar' },
  { key: 'hero', label: 'Hero' },
  { key: 'steps', label: '4 Langkah' },
  { key: 'sizes', label: 'Ukuran Depan' },
  { key: 'materials', label: 'Material' },
  { key: 'footer', label: 'Trust Bar' },
]

export default function UserSiteDemoPane({
  demoConfig,
  focusSection,
  onSelectSection,
  hasUnsavedText,
  onPublishText,
  onOpenLiveSite,
}) {
  const [viewport, setViewport] = useState('desktop') // 'desktop' | 'mobile'
  const [scale, setScale] = useState(0.55)
  const [contentHeight, setContentHeight] = useState(2200)

  const scrollBodyRef = useRef(null)
  const innerRef = useRef(null)

  const navbarRef = useRef(null)
  const heroRef = useRef(null)
  const stepsRef = useRef(null)
  const sizesRef = useRef(null)
  const materialsRef = useRef(null)
  const footerRef = useRef(null)

  const sectionRefs = {
    navbar: navbarRef,
    hero: heroRef,
    steps: stepsRef,
    sizes: sizesRef,
    materials: materialsRef,
    footer: footerRef,
  }

  const virtualWidth = viewport === 'desktop' ? 1200 : 410

  // Measure panel width & scaled content height
  useEffect(() => {
    const scrollEl = scrollBodyRef.current
    const innerEl = innerRef.current
    if (!scrollEl || !innerEl) return

    const recalc = () => {
      const availW = Math.max(260, scrollEl.clientWidth - 24)
      const nextScale = viewport === 'desktop'
        ? Math.min(0.95, availW / 1200)
        : Math.min(1, availW / 410)
      setScale(nextScale)
      setContentHeight(innerEl.scrollHeight || 2000)
    }

    recalc()
    const ro = new ResizeObserver(recalc)
    ro.observe(scrollEl)
    ro.observe(innerEl)
    return () => ro.disconnect()
  }, [viewport, demoConfig])

  // Auto-scroll demo viewport smoothly when focusSection changes
  const jumpToSection = (sectionKey) => {
    const scrollEl = scrollBodyRef.current
    const innerEl = innerRef.current
    const targetEl = sectionRefs[sectionKey]?.current
    if (!scrollEl || !innerEl || !targetEl) return

    const innerRect = innerEl.getBoundingClientRect()
    const targetRect = targetEl.getBoundingClientRect()
    const topPx = Math.max(0, targetRect.top - innerRect.top - 8)
    scrollEl.scrollTo({ top: topPx, behavior: 'smooth' })
  }

  useEffect(() => {
    if (!focusSection) return
    const timer = setTimeout(() => jumpToSection(focusSection), 60)
    return () => clearTimeout(timer)
  }, [focusSection]) // eslint-disable-line react-hooks/exhaustive-deps

  const scaledW = Math.round(virtualWidth * scale)
  const scaledH = Math.round(contentHeight * scale)

  return (
    <div className="admin-demo-pane">
      {/* Browser Top Chrome */}
      <div className="admin-demo-chrome">
        <div className="admin-demo-dots">
          <span className="dot red" />
          <span className="dot yellow" />
          <span className="dot green" />
        </div>

        <div className="admin-demo-url">
          <Icon name="lock" size="sm" />
          <span>cetakbanner.id</span>
          <span className={`demo-live-badge ${hasUnsavedText ? 'draft' : 'live'}`}>
            {hasUnsavedText ? 'DRAFT LIVE PREVIEW' : 'SYNC REAL-TIME'}
          </span>
        </div>

        <div className="admin-demo-controls">
          <div className="demo-viewport-switch">
            <button
              type="button"
              className={viewport === 'desktop' ? 'active' : ''}
              onClick={() => setViewport('desktop')}
              title="Tampilan Desktop"
            >
              Desktop
            </button>
            <button
              type="button"
              className={viewport === 'mobile' ? 'active' : ''}
              onClick={() => setViewport('mobile')}
              title="Tampilan HP / Mobile"
            >
              Mobile
            </button>
          </div>
          {onOpenLiveSite && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenLiveSite}
              title="Buka halaman pelanggan asli"
            >
              <Icon name="externalLink" size="sm" />
            </button>
          )}
        </div>
      </div>

      {/* Section Quick-Jump Bar */}
      <div className="admin-demo-jumpbar">
        <span className="jumpbar-label">Lihat Bagian:</span>
        <div className="jumpbar-pills">
          {SECTION_PILLS.map(pill => (
            <button
              key={pill.key}
              type="button"
              className={`jumpbar-pill ${focusSection === pill.key ? 'active' : ''}`}
              onClick={() => {
                onSelectSection?.(pill.key)
                jumpToSection(pill.key)
              }}
            >
              {pill.label}
            </button>
          ))}
        </div>
        {hasUnsavedText && onPublishText && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onPublishText}
          >
            <Icon name="check" size="sm" /> Terapkan ke Live
          </button>
        )}
      </div>

      {/* Scrollable Scaled User Site Viewport */}
      <div className="admin-demo-viewport" ref={scrollBodyRef}>
        <div
          className={`admin-demo-stage-box ${viewport}`}
          style={{
            width: scaledW,
            height: scaledH,
          }}
        >
          <div
            ref={innerRef}
            className={`admin-demo-scaled-canvas ${viewport === 'mobile' ? 'demo-mobile-layout' : ''}`}
            style={{
              width: virtualWidth,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          >
            <StorefrontView
              isDemo
              demoConfig={demoConfig}
              activeFocusSection={focusSection}
              onSelectDemoSection={(secKey) => {
                onSelectSection?.(secKey)
              }}
              sectionRefs={sectionRefs}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
