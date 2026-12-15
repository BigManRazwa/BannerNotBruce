import { Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom'
import Navbar from './components/Navbar'
import SiteOnboardingTour from './components/SiteOnboardingTour'
import GradualBlur from './components/GradualBlur'
import RequireAuth from './components/RequireAuth'
import HomePage from './pages/HomePage'
import OrderPage from './pages/OrderPage'
import PreviewPage from './pages/PreviewPage'
import CheckoutPage from './pages/CheckoutPage'
import LoginPage from './pages/LoginPage'
import OnboardingSetupPage from './pages/OnboardingSetupPage'
import ProfilePage from './pages/ProfilePage'
import OrdersPage from './pages/OrdersPage'
import OrderStatusPage from './pages/OrderStatusPage'
import TransactionsPage from './pages/TransactionsPage'
import SupportPage from './pages/SupportPage'
import AdminPage from './pages/AdminPage'
import StaffPage from './pages/StaffPage'
import Icon from './components/Icons'
import { useAuth } from './context/AuthContext'
import { useOrder } from './context/OrderContext'
import { useNotifications } from './context/NotificationContext'
import { consumeReturnTo } from './lib/returnTo'
import { useEffect } from 'react'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'smooth' }) }, [pathname])
  return null
}

// Routes exempt from the one-time brand-new-user /setup-akun redirect
const SETUP_EXEMPT = ['/setup-akun', '/login', '/signup', '/admin', '/staff']

export default function App() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const { user, loading, isNewUserSetupPending, isAdmin, isStaff } = useAuth()
  const { priceRequests, siteText } = useOrder()

  useEffect(() => {
    const brand = (siteText?.brandName || 'CetakBanner').trim() || 'CetakBanner'
    document.title = `${brand} — Pesan Banner Custom`
  }, [siteText?.brandName])
  const { liveToast, dismissLiveToast, markAsRead } = useNotifications()
  const isAuthPage = pathname === '/login' || pathname === '/signup'
  const isInitialSetupPage = pathname === '/setup-akun'
  const isAdminDashboard = pathname === '/admin'
  const isStaffDashboard = pathname === '/staff'
  const hideChrome = isAuthPage || isInitialSetupPage || isAdminDashboard || isStaffDashboard

  let isAdminViewingSite = false
  let isStaffViewingSite = false
  try {
    const viewParam = new URLSearchParams(search).get('view') === 'site'
    let openedFromStorefront = false
    if (typeof document !== 'undefined' && document.referrer) {
      try {
        const refUrl = new URL(document.referrer)
        if (refUrl.origin === window.location.origin) {
          const refPath = refUrl.pathname
          if (refPath !== '/admin' && refPath !== '/staff' && refPath !== '/login' && refPath !== '/signup') {
            openedFromStorefront = true
          }
        }
      } catch { /* ignore */ }
    }
    if (viewParam || openedFromStorefront) {
      sessionStorage.setItem('cetakbanner:admin_viewing_site', '1')
      sessionStorage.setItem('cetakbanner:staff_viewing_site', '1')
    }
    isAdminViewingSite = sessionStorage.getItem('cetakbanner:admin_viewing_site') === '1'
    isStaffViewingSite = sessionStorage.getItem('cetakbanner:staff_viewing_site') === '1'
  } catch { /* ignore */ }

  // Redirect Admin to /admin and Staff to /staff on fresh session unless explicitly browsing the storefront
  const shouldRedirectAdmin = !loading && user && isAdmin && !isAdminDashboard && !isAdminViewingSite
  const shouldRedirectStaff = !loading && user && isStaff && !isAdmin && !isStaffDashboard && !isStaffViewingSite

  // Brand-new user who hasn't filled or skipped initial setup yet → sent once to /setup-akun (never /profil)
  const shouldGoInitialSetup = !loading && user && isNewUserSetupPending && !SETUP_EXEMPT.includes(pathname)

  // After Google sign-in the browser lands on "/", so send the user back to where they were headed
  useEffect(() => {
    if (!user || isNewUserSetupPending) return
    if (isAdmin && !isAdminViewingSite) {
      consumeReturnTo()
      if (pathname !== '/admin') navigate('/admin', { replace: true })
      return
    }
    if (isStaff && !isAdmin && !isStaffViewingSite) {
      consumeReturnTo()
      if (pathname !== '/staff') navigate('/staff', { replace: true })
      return
    }
    const returnTo = consumeReturnTo()
    if (returnTo && returnTo !== pathname && returnTo !== '/setup-akun') navigate(returnTo, { replace: true })
  }, [user, isNewUserSetupPending, isAdmin, isStaff]) // eslint-disable-line react-hooks/exhaustive-deps

  const pendingCustomCount = (priceRequests || []).filter(r => r.status === 'pending').length

  return (
    <>
      <ScrollToTop />
      {!hideChrome && <Navbar />}
      <SiteOnboardingTour disabled={hideChrome} />

      {shouldRedirectAdmin ? (
        <Navigate to="/admin" replace />
      ) : shouldRedirectStaff ? (
        <Navigate to="/staff" replace />
      ) : shouldGoInitialSetup ? (
        <Navigate to="/setup-akun" replace />
      ) : (
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<LoginPage />} />
          <Route path="/setup-akun" element={<OnboardingSetupPage />} />
          <Route path="/" element={<HomePage />} />
          <Route path="/profil" element={<RequireAuth><ProfilePage /></RequireAuth>} />
          <Route path="/order" element={<RequireAuth><OrderPage /></RequireAuth>} />
          <Route path="/preview" element={<RequireAuth><PreviewPage /></RequireAuth>} />
          <Route path="/checkout" element={<RequireAuth><CheckoutPage /></RequireAuth>} />
          <Route path="/pesanan" element={<RequireAuth><OrdersPage /></RequireAuth>} />
          <Route path="/pesanan/:code" element={<RequireAuth><OrderStatusPage /></RequireAuth>} />
          <Route path="/transaksi" element={<RequireAuth><TransactionsPage /></RequireAuth>} />
          <Route path="/bantuan" element={<SupportPage />} />
          <Route path="/cs" element={<Navigate to="/bantuan" replace />} />
          <Route path="/admin" element={<RequireAuth requireProfile={false}><AdminPage /></RequireAuth>} />
          <Route path="/staff" element={<RequireAuth requireProfile={false}><StaffPage /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}

      {!hideChrome && (
        <>
          {/* Top edge: sits under the navbar, shows once you scroll and the navbar slides away */}
          <GradualBlur
            target="page"
            position="top"
            height="4.5rem"
            strength={1.5}
            layers={6}
            curve="bezier"
            exponential
            tint="rgba(5, 3, 10, 0.55)"
            autoHide
            zIndex={90}
          />
          {/* Bottom edge: content melts into the page, fades out at the very bottom */}
          <GradualBlur
            target="page"
            position="bottom"
            height="6rem"
            strength={2}
            layers={8}
            curve="linear"
            exponential
            tint="rgba(10, 5, 20, 0.6)"
            autoHide
            opacity={1}
            saturation={1}
            hoverIntensity={1}
            zIndex={90}
          />
        </>
      )}
      {/* Live Cross-Device Notification Toast */}
      {liveToast && !hideChrome && (() => {
        const rawLink = liveToast.link
        const toastTo = rawLink === '#cs:new'
          ? '/bantuan?new=1'
          : rawLink?.startsWith('#cs:')
            ? `/bantuan?ticket=${encodeURIComponent(rawLink.slice(4))}`
            : (rawLink || '/pesanan')
        return (
          <Link
            to={toastTo}
            className={`live-notif-toast type-${liveToast.type || 'system'}`}
            role="status"
            onClick={() => {
              markAsRead(liveToast.id)
              dismissLiveToast()
            }}
          >
            <div className="live-notif-toast-icon">
              <Icon name={liveToast.type === 'sale_promo' ? 'tag' : liveToast.type === 'cs_reply' ? 'messageCircle' : 'bell'} size="sm" />
            </div>
            <div className="live-notif-toast-body">
              <strong>{liveToast.title}</strong>
              <span>{liveToast.message}</span>
            </div>
            <button
              type="button"
              className="live-notif-toast-close"
              onClick={e => { e.preventDefault(); e.stopPropagation(); dismissLiveToast() }}
              aria-label="Tutup notifikasi"
            >
              <Icon name="x" size="sm" />
            </button>
          </Link>
        )
      })()}

      {/* Chrome-style bottom-right floating bubbles — Admin sees Admin + Staff bubbles; Staff sees Staff bubble */}
      {(isAdmin || isStaff) && !hideChrome && (
        <div className="floating-role-bubbles">
          {isStaff && (
            <Link
              id="staff-floating-bubble"
              to="/staff?view=site"
              className="admin-floating-bubble staff-bubble"
              onClick={() => {
                try {
                  sessionStorage.removeItem('cetakbanner:staff_viewing_site')
                } catch { /* ignore */ }
              }}
              aria-label="Buka Panel Staff"
              title="Buka Panel Staff"
            >
              <Icon name="shieldCheck" size="md" />
              {pendingCustomCount > 0 && (
                <span className="bubble-notif-dot">{pendingCustomCount}</span>
              )}
              <span className="admin-bubble-tooltip">Panel Staff</span>
            </Link>
          )}

          {isAdmin && (
            <Link
              id="admin-floating-bubble"
              to="/admin"
              className="admin-floating-bubble"
              onClick={() => {
                try { sessionStorage.removeItem('cetakbanner:admin_viewing_site') } catch { /* ignore */ }
              }}
              aria-label="Buka Dashboard Admin"
              title="Buka Dashboard Admin"
            >
              <Icon name="shield" size="md" />
              <span className="admin-bubble-tooltip">Dashboard Admin</span>
            </Link>
          )}
        </div>
      )}
    </>
  )
}
