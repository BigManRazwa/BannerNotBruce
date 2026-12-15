import { useState, useEffect, useCallback, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Icon from './Icons'
import TutorialCarouselModal from './TutorialCarouselModal'
import { useAuth } from '../context/AuthContext'
import { useOrder } from '../context/OrderContext'

const ONBOARDING_STORAGE_PREFIX = 'cetakbanner:tutorial_done_v3:'

export function triggerSpotlightTour() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cetakbanner:start-tour'))
  }
}

export function triggerHelpOverview() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cetakbanner:open-help'))
  }
}

const RAW_TOUR_STEPS = [
  {
    id: 'hero-cta',
    selectors: ['[data-tour="hero-cta"]'],
    icon: 'zap',
    badge: 'MULAI PESAN',
    title: 'Tombol Pilih Ukuran Banner',
    desc: 'Klik tombol ini untuk langsung meluncur ke katalog ukuran banner populer beserta harga real-time.',
    pad: 8,
    isNavbar: false,
  },
  {
    id: 'size-filters',
    selectors: ['[data-tour="size-filters"]'],
    icon: 'ruler',
    badge: 'FILTER CEPAT',
    title: 'Filter Kategori Ukuran',
    desc: 'Gunakan tab ini untuk menyaring ukuran standar populer, spanduk outdoor, atau langsung melompat ke Ukuran Custom.',
    pad: 8,
    isNavbar: false,
  },
  {
    id: 'first-size-card',
    selectors: ['[data-tour="first-size-card"]'],
    icon: 'layers',
    badge: 'KARTU KATALOG',
    title: 'Kartu Ukuran & Konfigurasi Cetak',
    desc: 'Klik kartu ukuran mana saja untuk memilih bahan (Vinyl, Blockout, Mesh), mata ayam/finishing, upload file desain, dan mengecek garis potong & bleed di kanvas Preview.',
    pad: 10,
    isNavbar: false,
  },
  {
    id: 'custom-size',
    selectors: ['[data-tour="custom-size-card"]', '[data-tour="nav-custom"]'],
    icon: 'edit',
    badge: 'UKURAN BEBAS',
    title: 'Pesan Ukuran Custom (20–600 cm)',
    desc: 'Butuh dimensi khusus? Ketik Lebar × Tinggi (cm) sendiri. Jika ukuran baru belum punya harga tetap, klik "Cek Harga" dan Staff akan mengirim konfirmasi harganya ke akun Anda.',
    pad: 8,
    isNavbar: false,
  },
  {
    id: 'nav-orders',
    selectors: ['[data-tour="nav-orders"]'],
    icon: 'clock',
    badge: 'PELACAKAN LIVE',
    title: 'Menu "Pesanan Saya"',
    desc: 'Pantau progres produksi banner Anda secara real-time (Preflight → Cetak → Finishing → Dikirim), unduh rincian pesanan, konfirmasi barang tiba, atau pesan ulang 1 klik.',
    pad: 6,
    isNavbar: true,
  },
  {
    id: 'nav-transactions',
    selectors: ['[data-tour="nav-transactions"]'],
    icon: 'creditCard',
    badge: 'PEMBAYARAN & INVOICE',
    title: 'Menu "Transaksi"',
    desc: 'Lihat seluruh status pembayaran QRIS, GoPay, & Virtual Account Bank Anda (Menunggu Pembayaran, Pembayaran Tertunda, Pembayaran Berhasil) serta unduh bukti invoice.',
    pad: 6,
    isNavbar: true,
  },
  {
    id: 'nav-cs',
    selectors: ['[data-tour="nav-cs"]', '[data-tour="nav-cs-mobile"]'],
    icon: 'messageCircle',
    badge: 'BANTUAN LANGSUNG',
    title: 'Tombol "Customer Service"',
    desc: 'Buka ruang chat penuh dengan tim desain & produksi kami. Anda juga bisa melampirkan kode pesanan tertentu untuk konsultasi revisi warna atau jadwal kirim.',
    pad: 6,
    isNavbar: true,
  },
  {
    id: 'nav-notif',
    selectors: ['[data-tour="nav-notif"]'],
    icon: 'bell',
    badge: 'INFO & KUPON',
    title: 'Lonceng Notifikasi & Promo',
    desc: 'Semua kabar pembayaran lunas, update tahap cetak, balasan CS, konfirmasi harga custom, hingga kiriman kupon diskon khusus muncul langsung di sini.',
    pad: 7,
    isNavbar: true,
  },
  {
    id: 'nav-profile',
    selectors: ['[data-tour="nav-profile"]'],
    icon: 'user',
    badge: 'AKUN & ALAMAT',
    title: 'Menu Profil & Alamat Pengiriman',
    desc: 'Atur nama penerima, nomor WhatsApp, dan alamat pengiriman default Anda agar setiap proses checkout berikutnya selesai dalam hitungan detik.',
    pad: 7,
    isNavbar: true,
  },
  {
    id: 'nav-help',
    selectors: ['[data-tour="nav-help"]'],
    icon: 'helpCircle',
    badge: 'TUTORIAL',
    title: 'Tombol Tutorial (?)',
    desc: 'Lupa fungsi salah satu bagian nanti? Klik tombol "?" ini kapan saja untuk melihat carousel tampilan halaman & penjelasannya.',
    pad: 7,
    isNavbar: true,
  },
]

function findVisibleElement(selectors) {
  if (typeof document === 'undefined') return null
  for (const sel of selectors) {
    const el = document.querySelector(sel)
    if (!el) continue
    const r = el.getBoundingClientRect()
    const style = window.getComputedStyle(el)
    if (r.width > 0 && r.height > 0 && style.display !== 'none' && style.visibility !== 'hidden') {
      return el
    }
  }
  return null
}

export default function SiteOnboardingTour({ disabled = false }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { user, loading, isNewUserSetupPending, isAdmin, isStaff } = useAuth()
  const { siteText } = useOrder()

  const brandName = (siteText?.brandName || 'CetakBanner').trim() || 'CetakBanner'
  const rawWelcomeTitle = (siteText?.tutorialWelcomeTitle || 'Baru di {brand}?').trim()
  const welcomeTitle = rawWelcomeTitle.replace(/\{brand\}/gi, brandName)
  const welcomeDesc = (siteText?.tutorialWelcomeDesc || 'Apakah Anda ingin melihat tutorial singkat penggunaan situs ini?').trim()
  const skipLabel = (siteText?.tutorialSkipLabel || 'Lewati Tutorial').trim()
  const startLabel = (siteText?.tutorialStartLabel || 'Ya').trim()

  const [showWelcomePrompt, setShowWelcomePrompt] = useState(false)
  const [showHelpModal, setShowHelpModal] = useState(false)
  const [tourActive, setTourActive] = useState(false)
  const [activeSteps, setActiveSteps] = useState([])
  const [stepIdx, setStepIdx] = useState(0)
  const [spotRect, setSpotRect] = useState(null)
  const [viewportSize, setViewportSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }))

  const pendingStartRef = useRef(false)

  const markOnboardingSeen = useCallback(() => {
    if (!user?.id) return
    try {
      localStorage.setItem(ONBOARDING_STORAGE_PREFIX + user.id, '1')
    } catch { /* ignore */ }
  }, [user?.id])

  // Show first-time Tutorial prompt once initial account setup has been completed OR skipped
  useEffect(() => {
    if (disabled || loading || !user?.id || isNewUserSetupPending || isAdmin || isStaff) {
      setShowWelcomePrompt(false)
      return
    }
    if (pathname !== '/') return
    if (tourActive || showHelpModal) return

    try {
      const alreadySeen = localStorage.getItem(ONBOARDING_STORAGE_PREFIX + user.id)
      if (!alreadySeen) {
        const timer = setTimeout(() => setShowWelcomePrompt(true), 650)
        return () => clearTimeout(timer)
      }
    } catch { /* ignore */ }
  }, [disabled, loading, user?.id, isNewUserSetupPending, isAdmin, isStaff, pathname, tourActive, showHelpModal])

  const collectAndBeginSteps = useCallback(() => {
    const resolved = RAW_TOUR_STEPS.filter(s => Boolean(findVisibleElement(s.selectors)))
    if (resolved.length === 0) return false
    setActiveSteps(resolved)
    setStepIdx(0)
    setShowWelcomePrompt(false)
    setShowHelpModal(false)
    setTourActive(true)
    return true
  }, [])

  const startTour = useCallback(() => {
    markOnboardingSeen()
    setShowWelcomePrompt(false)
    setShowHelpModal(false)

    // Ensure navbar is unhidden immediately before measuring targets
    if (typeof document !== 'undefined') {
      document.body.dataset.tourActive = '1'
    }

    if (pathname !== '/') {
      pendingStartRef.current = true
      navigate('/')
      return
    }

    // Small RAF delay so pinned navbar transition settles before measuring
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (!collectAndBeginSteps()) {
          delete document.body.dataset.tourActive
        }
      }, 90)
    })
  }, [pathname, navigate, markOnboardingSeen, collectAndBeginSteps])

  // Complete deferred tour launch once navigation to '/' finishes
  useEffect(() => {
    if (!pendingStartRef.current || pathname !== '/') return
    const timer = setTimeout(() => {
      pendingStartRef.current = false
      if (!collectAndBeginSteps() && typeof document !== 'undefined') {
        delete document.body.dataset.tourActive
      }
    }, 220)
    return () => clearTimeout(timer)
  }, [pathname, collectAndBeginSteps])

  // Global custom events so Navbar '?' button can open Help or launch Spotlight directly
  useEffect(() => {
    const onStartTour = () => startTour()
    const onOpenHelp = () => {
      setShowWelcomePrompt(false)
      setTourActive(false)
      if (typeof document !== 'undefined') delete document.body.dataset.tourActive
      setShowHelpModal(true)
    }
    window.addEventListener('cetakbanner:start-tour', onStartTour)
    window.addEventListener('cetakbanner:open-help', onOpenHelp)
    return () => {
      window.removeEventListener('cetakbanner:start-tour', onStartTour)
      window.removeEventListener('cetakbanner:open-help', onOpenHelp)
    }
  }, [startTour])

  const stopTour = useCallback(() => {
    setTourActive(false)
    setSpotRect(null)
    if (typeof document !== 'undefined') {
      delete document.body.dataset.tourActive
    }
  }, [])

  // Keep body attributes synced so Navbar stays visible mid-tour & background blurs deeply during Welcome Prompt
  useEffect(() => {
    if (typeof document === 'undefined') return
    if (tourActive) {
      document.body.dataset.tourActive = '1'
    } else {
      delete document.body.dataset.tourActive
    }
    return () => {
      delete document.body.dataset.tourActive
    }
  }, [tourActive])

  const isHeavyBlurOpen = Boolean((showWelcomePrompt || showHelpModal) && !tourActive)
  useEffect(() => {
    if (typeof document === 'undefined') return
    if (isHeavyBlurOpen) {
      document.body.dataset.welcomeBlur = '1'
    } else {
      delete document.body.dataset.welcomeBlur
    }
    return () => {
      delete document.body.dataset.welcomeBlur
    }
  }, [isHeavyBlurOpen])

  const currentStep = tourActive ? activeSteps[stepIdx] : null

  // Measure target rect & auto-scroll target smoothly into view on step change
  const updateTargetRect = useCallback(() => {
    if (!currentStep) return
    const el = findVisibleElement(currentStep.selectors)
    if (!el) return
    const r = el.getBoundingClientRect()
    const pad = currentStep.pad ?? 8
    setSpotRect({
      x: Math.max(4, r.left - pad),
      y: Math.max(4, r.top - pad),
      w: r.width + pad * 2,
      h: r.height + pad * 2,
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
    })
  }, [currentStep])

  useEffect(() => {
    if (!tourActive || !currentStep) return
    const el = findVisibleElement(currentStep.selectors)
    if (!el) return

    const isFixedInNavbar = currentStep.isNavbar || Boolean(el.closest('.navbar'))
    if (isFixedInNavbar) {
      if (window.scrollY > 120) {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    } else {
      const r = el.getBoundingClientRect()
      const margin = 130
      if (r.top < margin || r.bottom > window.innerHeight - margin) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }

    updateTargetRect()
    const t1 = setTimeout(updateTargetRect, 180)
    const t2 = setTimeout(updateTargetRect, 420)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [tourActive, currentStep, updateTargetRect])

  // Continuously track scroll, resize, and layout shifts while tour is open
  useEffect(() => {
    if (!tourActive) return
    let rafId = 0
    const schedule = () => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        setViewportSize({ w: window.innerWidth, h: window.innerHeight })
        updateTargetRect()
      })
    }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [tourActive, updateTargetRect])

  // Keyboard navigation for Spotlight Tour & Help Modal
  useEffect(() => {
    if (!tourActive && !showHelpModal) return
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (tourActive) stopTour()
        if (showHelpModal) setShowHelpModal(false)
        return
      }
      if (!tourActive) return
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault()
        if (stepIdx < activeSteps.length - 1) setStepIdx(i => i + 1)
        else stopTour()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        if (stepIdx > 0) setStepIdx(i => i - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tourActive, showHelpModal, stepIdx, activeSteps.length, stopTour])

  if (disabled) return null

  // Compute anchored Coachmark Tooltip coordinates clamped inside viewport
  const computeCoachmarkStyle = () => {
    const cardW = Math.min(370, viewportSize.w - 28)
    if (!spotRect) {
      return {
        style: {
          width: cardW,
          left: Math.max(14, (viewportSize.w - cardW) / 2),
          top: Math.max(80, viewportSize.h / 2 - 110),
        },
        placement: 'bottom',
        arrowLeft: cardW / 2,
      }
    }

    const gap = 16
    const estimatedCardH = 238
    const spaceBelow = viewportSize.h - (spotRect.y + spotRect.h)
    const spaceAbove = spotRect.y

    const placeBelow = spaceBelow >= estimatedCardH + gap || spaceBelow >= spaceAbove
    let top = placeBelow
      ? spotRect.y + spotRect.h + gap
      : spotRect.y - estimatedCardH - gap

    top = Math.max(14, Math.min(viewportSize.h - estimatedCardH - 14, top))

    let left = spotRect.cx - cardW / 2
    left = Math.max(14, Math.min(viewportSize.w - cardW - 14, left))

    const arrowLeft = Math.max(24, Math.min(cardW - 24, spotRect.cx - left))

    return {
      style: { width: cardW, left, top },
      placement: placeBelow ? 'below' : 'above',
      arrowLeft,
    }
  }

  const coachPos = tourActive ? computeCoachmarkStyle() : null

  return (
    <>
      {/* =================================================================
          1. FIRST-TIME LOGIN CENTERED WELCOME PROMPT (BLURRED BACKDROP)
      ================================================================= */}
      {showWelcomePrompt && !tourActive && !showHelpModal && (
        <div className="tour-welcome-backdrop" role="dialog" aria-modal="true" aria-label="Tutorial">
          <div className="tour-welcome-center">
            <h2>{welcomeTitle}</h2>
            {welcomeDesc && <p>{welcomeDesc}</p>}
            <div className="tour-welcome-center-actions">
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                onClick={() => {
                  markOnboardingSeen()
                  setShowWelcomePrompt(false)
                }}
              >
                {skipLabel}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={startTour}
              >
                {startLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          2. NAVBAR '?' VISUAL PAGE-HIGHLIGHT DEPTH CAROUSEL MODAL
      ================================================================= */}
      <TutorialCarouselModal
        open={showHelpModal && !tourActive}
        onClose={() => setShowHelpModal(false)}
      />

      {/* =================================================================
          3. LIVE DOM SPOTLIGHT HIGHLIGHT OVERLAY + COACHMARK TOOLTIP
      ================================================================= */}
      {tourActive && currentStep && (
        <div className="tour-spotlight-layer" role="dialog" aria-modal="true" aria-label="Tutorial">
          {/* Full-screen SVG Mask with crystal-clear rounded cutout around the target button */}
          <svg
            className="tour-spotlight-svg"
            width={viewportSize.w}
            height={viewportSize.h}
            viewBox={`0 0 ${viewportSize.w} ${viewportSize.h}`}
            onClick={stopTour}
          >
            <defs>
              <mask id="cb-tour-spotlight-mask">
                <rect x="0" y="0" width={viewportSize.w} height={viewportSize.h} fill="white" />
                {spotRect && (
                  <rect
                    x={spotRect.x}
                    y={spotRect.y}
                    width={spotRect.w}
                    height={spotRect.h}
                    rx="13"
                    ry="13"
                    fill="black"
                  />
                )}
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width={viewportSize.w}
              height={viewportSize.h}
              fill="rgba(4, 2, 11, 0.78)"
              mask="url(#cb-tour-spotlight-mask)"
            />
          </svg>

          {/* Animated Electric Violet Highlight Frame around the live button */}
          {spotRect && (
            <div
              className="tour-spotlight-ring"
              style={{
                left: spotRect.x,
                top: spotRect.y,
                width: spotRect.w,
                height: spotRect.h,
              }}
            />
          )}

          {/* Anchored Coachmark Tooltip Card */}
          <div
            className={`tour-coachmark placement-${coachPos?.placement || 'below'}`}
            style={coachPos?.style}
            onClick={e => e.stopPropagation()}
          >
            {spotRect && (
              <span
                className={`tour-coachmark-arrow ${coachPos?.placement || 'below'}`}
                style={{ left: coachPos?.arrowLeft }}
              />
            )}

            <div className="tour-coachmark-top">
              <div className="tour-coachmark-badge-row">
                <span className="tour-step-pill">
                  <Icon name={currentStep.icon} size="sm" />
                  {currentStep.badge}
                </span>
                <span className="tour-step-counter">
                  {stepIdx + 1} / {activeSteps.length}
                </span>
              </div>
              <button
                type="button"
                className="tour-coachmark-close"
                onClick={stopTour}
                title="Akhiri tutorial (Esc)"
                aria-label="Tutup tutorial"
              >
                <Icon name="x" size="sm" />
              </button>
            </div>

            <h4 className="tour-coachmark-title">{currentStep.title}</h4>
            <p className="tour-coachmark-desc">{currentStep.desc}</p>

            <div className="tour-coachmark-footer">
              {/* Clickable Progress Dots */}
              <div className="tour-progress-dots" role="tablist">
                {activeSteps.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`tour-dot ${idx === stepIdx ? 'active' : idx < stepIdx ? 'done' : ''}`}
                    onClick={() => setStepIdx(idx)}
                    aria-label={`Langkah ${idx + 1}`}
                  />
                ))}
              </div>

              <div className="tour-coachmark-btns">
                {stepIdx > 0 ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setStepIdx(i => Math.max(0, i - 1))}
                  >
                    <Icon name="arrowLeft" size="sm" /> Kembali
                  </button>
                ) : (
                  <button
                    type="button"
                    className="my-quiet-btn"
                    onClick={stopTour}
                  >
                    Lewati
                  </button>
                )}

                {stepIdx < activeSteps.length - 1 ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setStepIdx(i => i + 1)}
                  >
                    Lanjut <Icon name="arrowRight" size="sm" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={stopTour}
                  >
                    <Icon name="check" size="sm" /> Selesai
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
