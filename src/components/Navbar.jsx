import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useOrder, formatRp } from '../context/OrderContext'
import { useNotifications } from '../context/NotificationContext'
import Icon from './Icons'
import { triggerHelpOverview, triggerSpotlightTour } from './SiteOnboardingTour'

function formatNotifTime(iso) {
  if (!iso) return ''
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (diffMin < 1) return 'Baru saja'
  if (diffMin < 60) return `${diffMin}m lalu`
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return `${diffH}j lalu`
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

const NOTIF_ICON_MAP = {
  sale_promo: 'tag',
  order_status: 'printer',
  custom_price: 'zap',
  cs_reply: 'messageCircle',
  system: 'bell',
}

const navItems = [
  { key: 'home', path: '/', icon: 'ruler', textKey: 'navSizesLabel', fallback: 'Ukuran Banner' },
  { key: 'order', path: '/order', icon: 'edit', textKey: 'navCustomLabel', fallback: 'Pesan Custom', forceCustom: true },
  { key: 'orders', path: '/pesanan', icon: 'clock', textKey: 'navOrdersLabel', fallback: 'Pesanan Saya', matchPrefix: '/pesanan', requiresAuth: true },
  { key: 'transactions', path: '/transaksi', icon: 'creditCard', fallback: 'Transaksi', matchPrefix: '/transaksi', requiresAuth: true },
  { key: 'cs', path: '/bantuan', icon: 'messageCircle', fallback: 'Customer Service', matchPrefix: '/bantuan' },
]

export default function Navbar() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, profile, isStaff, signOut } = useAuth()
  const {
    sizes,
    siteText,
    priceRequests,
    dismissPriceRequest,
    updateOrder,
  } = useOrder()
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    csUnreadRepliesCount,
  } = useNotifications()
  const [menuOpen, setMenuOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifFilter, setNotifFilter] = useState('all') // 'all' | 'order' | 'promo'
  const menuRef = useRef(null)
  const notifRef = useRef(null)

  const customSizeIndex = sizes.findIndex(s => s.isCustom)

  // Close dropdowns on outside click, Escape, or route change
  useEffect(() => {
    if (!menuOpen && !notifOpen) return
    const onClick = (e) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false)
      if (notifOpen && notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        setNotifOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen, notifOpen])

  useEffect(() => {
    setMenuOpen(false)
    setNotifOpen(false)
  }, [location.pathname])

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
  useEffect(() => {
    if (hidden) {
      setMenuOpen(false)
      setNotifOpen(false)
    }
  }, [hidden])

  const handleAvatarClick = () => {
    if (user) {
      setNotifOpen(false)
      setMenuOpen(open => !open)
    } else {
      navigate('/login')
    }
  }

  const filteredNotifs = notifications.filter(n => {
    if (notifFilter === 'order') return n.type === 'order_status' || n.type === 'custom_price'
    if (notifFilter === 'promo') return n.type === 'sale_promo' || n.type === 'cs_reply' || n.type === 'system'
    return true
  })

  const resolveNotifTarget = (notif) => {
    if (!notif?.link) return null
    if (notif.link === '#cs:new') return '/bantuan?new=1'
    if (notif.link.startsWith('#cs:')) return `/bantuan?ticket=${encodeURIComponent(notif.link.slice(4))}`
    if (notif.type === 'custom_price' && notif.meta?.w) {
      return `/order?size=custom&w=${encodeURIComponent(notif.meta.w)}&h=${encodeURIComponent(notif.meta.h || 200)}`
    }
    return notif.link
  }

  const handleNotificationClick = (notif) => {
    markAsRead(notif.id)
    setNotifOpen(false)
    if (notif.type === 'custom_price' && notif.meta?.w && customSizeIndex >= 0) {
      updateOrder({
        selectedSize: customSizeIndex,
        customWidth: notif.meta.w,
        customHeight: notif.meta.h,
      })
    }
  }

  const handleSignOut = async () => {
    setMenuOpen(false)
    await signOut()
    navigate('/')
  }

  const displayName = profile?.full_name || user?.email?.split('@')[0] || ''
  const initial = displayName.charAt(0).toUpperCase()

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
          <Link to="/" className="navbar-logo">
            <div className="logo-icon">
              <Icon name="grid" size="sm" />
            </div>
            {siteText?.brandName || 'CetakBanner'}
          </Link>

          <ul className="navbar-nav">
            {navItems
              .filter(item => !item.requiresAuth || Boolean(user))
              .map(item => {
                const isCs = item.key === 'cs'
                const isActive = item.matchPrefix
                  ? location.pathname.startsWith(item.matchPrefix)
                  : location.pathname === item.path
                const navTo = item.forceCustom ? '/order?size=custom' : item.path
                return (
                  <li key={item.key}>
                    <Link
                      to={navTo}
                      data-tour={item.key === 'order' ? 'nav-custom' : `nav-${item.key}`}
                      className={isActive ? 'active' : ''}
                      onClick={() => {
                        setMenuOpen(false)
                        setNotifOpen(false)
                        if (item.forceCustom && customSizeIndex >= 0) {
                          updateOrder({ selectedSize: customSizeIndex })
                        }
                      }}
                    >
                      <Icon name={item.icon} size="sm" />
                      {item.textKey ? (siteText?.[item.textKey] || item.fallback) : item.fallback}
                      {isCs && csUnreadRepliesCount > 0 && (
                        <span className="nav-cs-unread-pill">{csUnreadRepliesCount}</span>
                      )}
                    </Link>
                  </li>
                )
              })}
          </ul>

          <div className="navbar-right">
            <div className="navbar-phone">
              <Icon name="phone" size="sm" />
              {siteText?.phone || '0812-BANNER-ID'}
            </div>

            <Link
              to="/bantuan"
              data-tour="nav-cs-mobile"
              className={`navbar-cart navbar-cs-mobile-btn ${location.pathname.startsWith('/bantuan') ? 'open' : ''}`}
              onClick={() => {
                setMenuOpen(false)
                setNotifOpen(false)
              }}
              title="Customer Service"
              aria-label="Customer Service"
            >
              <Icon name="messageCircle" size="md" />
              {csUnreadRepliesCount > 0 && (
                <span className="badge notif-badge">{csUnreadRepliesCount}</span>
              )}
            </Link>

            <button
              type="button"
              data-tour="nav-help"
              className="navbar-cart navbar-help-btn"
              onClick={() => {
                setMenuOpen(false)
                setNotifOpen(false)
                triggerHelpOverview()
              }}
              title="Panduan & Tur Interaktif (?)"
              aria-label="Panduan & Tur Interaktif"
            >
              <Icon name="helpCircle" size="md" />
            </button>

            {user && (
              <div className="navbar-notif-wrap" ref={notifRef}>
                <button
                  type="button"
                  data-tour="nav-notif"
                  className={`navbar-cart navbar-notif-btn ${notifOpen ? 'open' : ''}`}
                  onClick={() => {
                    setMenuOpen(false)
                    setNotifOpen(v => !v)
                  }}
                  title="Notifikasi & Promo"
                  aria-label="Buka Notifikasi"
                >
                  <Icon name="bell" size="md" />
                  {unreadCount > 0 && (
                    <span className="badge notif-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
                  )}
                </button>

                {notifOpen && (
                  <div className="notif-menu" role="dialog" aria-label="Pusat Notifikasi">
                    <div className="notif-menu-head">
                      <div>
                        <strong>Notifikasi</strong>
                        <span>{unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Semua terbaca'}</span>
                      </div>
                      {unreadCount > 0 && (
                        <button type="button" className="notif-mark-all-btn" onClick={markAllAsRead}>
                          Tandai dibaca semua
                        </button>
                      )}
                    </div>

                    <div className="notif-filter-tabs">
                      {[
                        ['all', 'Semua'],
                        ['order', 'Pesanan'],
                        ['promo', 'Promo & CS'],
                      ].map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={`notif-filter-tab ${notifFilter === key ? 'active' : ''}`}
                          onClick={() => setNotifFilter(key)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="notif-list">
                      {filteredNotifs.length === 0 ? (
                        <div className="notif-empty">
                          <Icon name="bell" size="lg" />
                          <span>Belum ada notifikasi di kategori ini.</span>
                        </div>
                      ) : (
                        filteredNotifs.map(n => {
                          const iconName = NOTIF_ICON_MAP[n.type] || 'bell'
                          const notifTo = resolveNotifTarget(n)
                          const inner = (
                            <>
                              <div className={`notif-item-icon type-${n.type}`}>
                                <Icon name={iconName} size="sm" />
                              </div>
                              <div className="notif-item-content">
                                <div className="notif-item-top">
                                  <strong>{n.title}</strong>
                                  {n.type === 'sale_promo' && (
                                    <span className="notif-sale-pill">SALE</span>
                                  )}
                                  {!n.isRead && <span className="notif-unread-dot" />}
                                </div>
                                <p>{n.message}</p>
                                <span className="notif-item-time">{formatNotifTime(n.created_at)}</span>
                              </div>
                            </>
                          )
                          return notifTo ? (
                            <Link
                              key={n.id}
                              to={notifTo}
                              className={`notif-item ${!n.isRead ? 'unread' : ''} type-${n.type}`}
                              onClick={() => handleNotificationClick(n)}
                            >
                              {inner}
                            </Link>
                          ) : (
                            <button
                              key={n.id}
                              type="button"
                              className={`notif-item ${!n.isRead ? 'unread' : ''} type-${n.type}`}
                              onClick={() => handleNotificationClick(n)}
                            >
                              {inner}
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <Link to="/checkout" className="navbar-cart" aria-label="Checkout">
              <Icon name="cart" size="md" />
              <span className="badge">0</span>
            </Link>
            <div className="navbar-profile" ref={menuRef} data-tour="nav-profile">
              {user ? (
                <button
                  id="navbar-avatar-btn"
                  type="button"
                  className={`navbar-avatar logged-in ${menuOpen ? 'open' : ''}`}
                  onClick={handleAvatarClick}
                  title={displayName}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                >
                  <span className="avatar-initial">{initial}</span>
                </button>
              ) : (
                <Link
                  id="navbar-avatar-btn"
                  to="/login"
                  className="navbar-avatar"
                  title="Masuk"
                >
                  <Icon name="user" size="sm" />
                </Link>
              )}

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
                  <Link id="profile-menu-profile" to="/profil" className="profile-menu-item" role="menuitem" onClick={() => setMenuOpen(false)}>
                    <Icon name="user" size="sm" />
                    Profil &amp; Alamat
                  </Link>
                  <Link id="profile-menu-orders" to="/pesanan" className="profile-menu-item" role="menuitem" onClick={() => setMenuOpen(false)}>
                    <Icon name="clock" size="sm" />
                    Pesanan Saya
                  </Link>
                  <Link id="profile-menu-transactions" to="/transaksi" className="profile-menu-item" role="menuitem" onClick={() => setMenuOpen(false)}>
                    <Icon name="creditCard" size="sm" />
                    Riwayat Transaksi
                  </Link>
                  <Link
                    id="profile-menu-cs"
                    to="/bantuan"
                    className="profile-menu-item"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                  >
                    <Icon name="messageCircle" size="sm" />
                    Customer Service
                    {csUnreadRepliesCount > 0 && (
                      <span className="badge badge-sm badge-green" style={{ marginLeft: 'auto' }}>{csUnreadRepliesCount}</span>
                    )}
                  </Link>
                  <button
                    type="button"
                    className="profile-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      triggerSpotlightTour()
                    }}
                  >
                    <Icon name="compass" size="sm" />
                    Tur Sorotan Fitur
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
                <Link
                  to={`/order?size=custom&w=${encodeURIComponent(notif.w)}&h=${encodeURIComponent(notif.h)}`}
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
                  }}
                >
                  Lanjut Pesan Sekarang
                </Link>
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
