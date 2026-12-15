import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export function PageLoader({ text = 'Memuat halaman, mohon tunggu...' } = {}) {
  return (
    <div className="page-loader">
      <div className="page-loader-card">
        <div className="page-loader-orb">
          <span className="login-spinner" />
        </div>
        <div className="page-loader-text">
          <strong>Loading, please wait...</strong>
          <span>{text}</span>
        </div>
      </div>
    </div>
  )
}

/**
 * Only renders its children for signed-in users.
 * - Signed out → sent to /login (and brought back here afterwards)
 * - Profile completion is optional during browsing (can be skipped on first login and filled later)
 */
export default function RequireAuth({ children, requireProfile = false }) {
  const { user, loading, isProfileComplete } = useAuth()
  const location = useLocation()

  if (loading) return <PageLoader />

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname, reason: 'order' }} />
  }

  if (requireProfile && !isProfileComplete) {
    return <Navigate to="/profil" replace state={{ from: location.pathname }} />
  }

  return children
}

