import { useState, useEffect, useRef } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useOrder, formatRp } from '../context/OrderContext'
import Icon from './Icons'

const navItems = [
  { path: '/', icon: 'ruler', label: 'Ukuran Banner' },
  { path: '/order', icon: 'edit', label: 'Pesan Custom', forceCustom: true },
  { path: '/preview', icon: 'eye', label: 'Preview Desain' },
]

export default function Navbar() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, profile, isStaff, isAdmin, signOut } = useAuth()
  const {
    sizes,
    siteText,
    priceRequests,
    dismissPriceRequest,
    updateOrder,
  } = useOrder()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)

  const customSizeIndex = sizes.findIndex(s => s.isCustom)

  // Close the dropdown on outside click, Escape, or route change
  useEffect(() => {
    if (!menuOpen) return
    const onClick = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  useEffect(() => { setMenuOpen(false) }, [location.pathname])

  // Hide the navbar while scrolling down, reveal it again on any scroll up
  const [hidden, setHidden] = useState(false)
  const [popping, setPopping] = useState(false)
  const wasHiddenRef = useRef(false)

  useEffect(() => {
    let lastY = window.scrollY
    let ticking = false
    const update = () => {
      ticking = false
      const y = Math.max(window.scrollY, 0)
      const delta = y - lastY
      if (Math.abs(delta) < 6) return
      const shouldHide = delta > 0 && y > 80
      setHidden(shouldHide)
      if (!shouldHide && wasHiddenRef.current) {
        setPopping(true)
      }
      wasHiddenRef.current = shouldHide
      lastY = y
    }
    const onScroll = () => {
      if (!ticking) { ticking = true; requestAnimationFrame(update) }
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => { setHidden(false) }, [location.pathname])
  useEffect(() => { if (hidden) setMenuOpen(false) }, [hidden])

  const handleAvatarClick = () => {
    if (user) setMenuOpen(open => !open)
    else navigate('/login')
  }

  const handleSignOut = async () => {
    setMenuOpen(false)
    await signOut()
    navigate('/')
  }

  const displayName = profile?.full_name || user?.email?.split('@')[0] || ''
  const initial = displayName.charAt(0).toUpperCase()

  // Pending count for Staff/Admin badge
  const pendingCustomReqCount = (priceRequests || []).filter(r => r.status === 'pending').length

  // Newly confirmed custom price requests for this customer
  const confirmedNotifications = (priceRequests || []).filter(r => {
    if (r.status !== 'confirmed' || r.notifiedCustomer) return false
    if (!user?.email) return true
    const reqEmail = r.userEmail || r.customerEmail || ''
    return !reqEmail || reqEmail.toLowerCase() === user.email.toLowerCase()
  })

  return (
    <>
      <nav
        className={`navbar ${hidden ? 'navbar--hidden' : ''} ${popping ? 'navbar--visible' : ''}`}
        onFocus={() => setHidden(false)}
        onAnimationEnd={() => setPopping(false)}
      >
        <div className="navbar-inner">
          <div className="navbar-logo" onClick={() => navigate('/')}>
            <div className="logo-icon">
              <Icon name="grid" size="sm" />
            </div>
            {siteText?.brandName || 'CetakBanner'}
          </div>

          <ul className="navbar-nav">
            {navItems.map(item => (
              <li key={item.path}>
                <a
                  className={location.pathname === item.path ? 'active' : ''}
                  onClick={() => {
                    if (item.forceCustom && customSizeIndex >= 0) {
                      updateOrder({ selectedSize: customSizeIndex })
                    }
                    navigate(item.path)
                  }}
                >
                  <Icon name={item.icon} size="sm" />
                  {item.label}
                </a>
              </li>
            ))}

            {isAdmin && (
              <li>
                <a
                  className={location.pathname === '/admin' ? 'active' : ''}
                  onClick={() => navigate('/admin')}
                >
                  <Icon name="shield" size="sm" />
                  Dashboard Admin
                </a>
              </li>
            )}

            {isStaff && (
              <li>
                <a
                  className={location.pathname === '/staff' ? 'active' : ''}
                  onClick={() => navigate('/staff')}
                >
                  <Icon name="shieldCheck" size="sm" />
                  Panel Staff
                  {pendingCustomReqCount > 0 && (
                    <span className="navbar-notif-dot" title={`${pendingCustomReqCount} Permintaan Cek Harga Custom`}>
                      {pendingCustomReqCount}
                    </span>
                  )}
                </a>
              </li>
            )}
          </ul>

          <div className="navbar-right">
            <div className="navbar-phone">
              <Icon name="phone" size="sm" />
              {siteText?.phone || '0812-BANNER-ID'}
            </div>
            <div className="navbar-cart" onClick={() => navigate('/checkout')}>
              <Icon name="cart" size="md" />
              <span className="badge">0</span>
            </div>
            <div className="navbar-profile" ref={menuRef}>
              <button
                id="navbar-avatar-btn"
                type="button"
                className={`navbar-avatar ${user ? 'logged-in' : ''} ${menuOpen ? 'open' : ''}`}
                onClick={handleAvatarClick}
                title={user ? displayName : 'Masuk'}
                aria-haspopup={user ? 'menu' : undefined}
                aria-expanded={user ? menuOpen : undefined}
              >
                {user ? <span className="avatar-initial">{initial}</span> : <Icon name="user" size="sm" />}
              </button>

              {user && menuOpen && (
                <div className="profile-menu" role="menu">
                  <div className="profile-menu-header">
                    <div className="profile-menu-avatar">{initial}</div>
                    <div className="profile-menu-info">
                      <span className="profile-menu-name">{displayName}</span>
                      <span className="profile-menu-email">{user.email}</span>
                    </div>
                  </div>
                  <div className="profile-menu-divider" />
                  {isAdmin && (
                    <button id="profile-menu-admin" className="profile-menu-item" role="menuitem" onClick={() => navigate('/admin')}>
                      <Icon name="shield" size="sm" />
                      Dashboard Admin &amp; CMS
                    </button>
                  )}
                  {isStaff && (
                    <button id="profile-menu-staff" className="profile-menu-item" role="menuitem" onClick={() => navigate('/staff')}>
                      <Icon name="shieldCheck" size="sm" />
                      Panel Staff &amp; Cek Harga
                    </button>
                  )}
                  <button id="profile-menu-profile" className="profile-menu-item" role="menuitem" onClick={() => navigate('/profil')}>
                    <Icon name="user" size="sm" />
                    Profil &amp; Alamat
                  </button>
                  <button id="profile-menu-orders" className="profile-menu-item" role="menuitem" onClick={() => navigate('/pesanan')}>
                    <Icon name="clock" size="sm" />
                    Pesanan Saya
                  </button>
                  <button id="profile-menu-signout" className="profile-menu-item danger" role="menuitem" onClick={handleSignOut}>
                    <Icon name="logOut" size="sm" />
                    Keluar
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* Customer Notification Banner when Custom Size Price is Confirmed */}
      {!isStaff && confirmedNotifications.length > 0 && (
        <div className="custom-price-global-toast">
          {confirmedNotifications.map(notif => (
            <div key={notif.id} className="custom-price-global-toast-item">
              <div className="custom-price-global-toast-left">
                <Icon name="check" size="sm" />
                <div>
                  <strong>Harga Ukuran Custom {notif.w} × {notif.h} cm Telah Dikonfirmasi!</strong>
                  <span>
                    Staff menetapkan harga <strong>{formatRp(notif.confirmedPrice)}</strong> untuk ukuran {notif.w} × {notif.h} cm. Anda kini dapat melanjutkan pesanan.
                  </span>
                </div>
              </div>
              <div className="custom-price-global-toast-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    if (customSizeIndex >= 0) {
                      updateOrder({
                        selectedSize: customSizeIndex,
                        customWidth: notif.w,
                        customHeight: notif.h,
                      })
                    }
                    dismissPriceRequest(notif.id)
                    navigate('/order')
                  }}
                >
                  Lanjut Pesan Sekarang
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => dismissPriceRequest(notif.id)}
                >
                  Tutup
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
