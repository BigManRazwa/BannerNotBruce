import { createContext, useContext, useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext()

// Fields a user must fill in before they're allowed to order
export const REQUIRED_PROFILE_FIELDS = ['full_name', 'phone', 'address', 'city', 'province', 'postal_code']

// The profile lives in Supabase user_metadata under a namespaced `profile` key.
// (Google sign-in rewrites top-level keys like `full_name` on every login, so we
// keep our own copy separate to avoid it being overwritten.)
function readProfile(user) {
  const meta = user?.user_metadata || {}
  const saved = meta.profile || {}
  return {
    full_name: saved.full_name || meta.full_name || meta.name || '',
    phone: saved.phone || '',
    company: saved.company || '',
    address: saved.address || '',
    city: saved.city || '',
    province: saved.province || '',
    postal_code: saved.postal_code || '',
    address_notes: saved.address_notes || '',
  }
}

function hasCompleteProfile(user) {
  const saved = user?.user_metadata?.profile
  if (!saved) return false
  return REQUIRED_PROFILE_FIELDS.every(key => String(saved[key] || '').trim() !== '')
}

const SETUP_SKIP_PREFIX = 'cetakbanner:setup_skipped_v1:'

function hasSkippedInitialSetup(user) {
  if (!user?.id) return false
  if (user?.user_metadata?.onboarding_skipped === true) return true
  try {
    return localStorage.getItem(SETUP_SKIP_PREFIX + user.id) === '1'
  } catch {
    return false
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setUser(session?.user ?? null)
      setLoading(false)
    })

    // Listen for auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      setUser(session?.user ?? null)
      setLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  // Staff / admin role (null for regular customers). Table is created by supabase/schema.sql.
  const [role, setRole] = useState(null)
  const [staffEntry, setStaffEntry] = useState(null)

  useEffect(() => {
    if (!user) {
      setRole(null)
      setStaffEntry(null)
      return
    }
    let cancelled = false
    const emailLower = user.email?.toLowerCase() || ''

    // Check localStorage staff_accounts configured via Admin Dashboard
    const checkLocalStaff = () => {
      try {
        const list = JSON.parse(localStorage.getItem('cetakbanner:staff_accounts_v1') || '[]')
        const match = Array.isArray(list) ? list.find(s => s.email?.toLowerCase() === emailLower) : null
        if (!cancelled) setStaffEntry(match || null)
      } catch { /* ignore */ }
    }
    checkLocalStaff()

    supabase.from('user_roles').select('role').eq('user_id', user.id).maybeSingle()
      .then(({ data }) => { if (!cancelled && data?.role) setRole(data.role) })

    supabase.from('site_settings').select('value').eq('key', 'staff_accounts').maybeSingle()
      .then(({ data }) => {
        if (!cancelled && Array.isArray(data?.value)) {
          const match = data.value.find(s => s.email?.toLowerCase() === emailLower)
          if (match) setStaffEntry(match)
        }
      })

    const onStorage = (e) => {
      if (e.key === 'cetakbanner:staff_accounts_v1') checkLocalStaff()
    }
    const onStaffUpdated = () => checkLocalStaff()
    window.addEventListener('storage', onStorage)
    window.addEventListener('cetakbanner:staff-updated', onStaffUpdated)
    return () => {
      cancelled = true
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('cetakbanner:staff-updated', onStaffUpdated)
    }
  }, [user?.id, user?.email])

  const signIn = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    return { data, error }
  }

  const signUp = async (email, password, fullName) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: fullName ? { full_name: fullName } : undefined,
      },
    })
    return { data, error }
  }

  const signInWithGoogle = async () => {
    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
      const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
      if (supabaseUrl && supabaseAnonKey) {
        const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
          headers: { apikey: supabaseAnonKey },
        })
        if (res.ok) {
          const settings = await res.json()
          if (!settings?.external?.google) {
            return {
              data: null,
              error: new Error(
                'Provider Google belum diaktifkan di Supabase (Authentication → Providers → Google).'
              ),
            }
          }
        }
      }
    } catch {
      // If settings check fails due to network, fall through to standard OAuth call
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    return { data, error }
  }

  const signOut = async () => {
    try {
      sessionStorage.removeItem('cetakbanner:admin_viewing_site')
      sessionStorage.removeItem('cetakbanner:staff_viewing_site')
    } catch { /* ignore */ }
    const { error } = await supabase.auth.signOut()
    return { error }
  }

  const resetPassword = async (email) => {
    const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`
    })
    return { data, error }
  }

  // Save contact & shipping details to the user's account
  const updateProfile = async (values) => {
    const { data, error } = await supabase.auth.updateUser({
      data: {
        onboarding_skipped: true,
        profile: { ...values, updated_at: new Date().toISOString() },
      },
    })
    if (data?.user) setUser(data.user)
    return { data, error }
  }

  // Allow brand-new users to skip first-login credentials setup and fill it later in /profil
  const [localSkipTick, setLocalSkipTick] = useState(0)
  const skipInitialSetup = async () => {
    if (user?.id) {
      try {
        localStorage.setItem(SETUP_SKIP_PREFIX + user.id, '1')
      } catch { /* ignore */ }
    }
    setLocalSkipTick(t => t + 1)
    try {
      const { data } = await supabase.auth.updateUser({
        data: { onboarding_skipped: true },
      })
      if (data?.user) setUser(data.user)
    } catch { /* non-fatal; localStorage already recorded skip */ }
  }

  // Permanently delete the signed-in user's account via /api/delete-account
  const deleteAccount = async () => {
    const currentUserId = user?.id
    const { data: sessionData } = await supabase.auth.getSession()
    const token = sessionData?.session?.access_token
    if (!token) {
      throw new Error('Sesi login tidak ditemukan — silakan masuk ulang terlebih dahulu.')
    }

    const res = await fetch('/api/delete-account', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    })
    const payload = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(payload?.error || 'Gagal menghapus akun.')
    }

    // Clear per-user local caches so re-registering starts completely fresh
    try {
      if (currentUserId) {
        localStorage.removeItem(`cetakbanner:onboarding_done_v1:${currentUserId}`)
        localStorage.removeItem(`cetakbanner:tutorial_done_v2:${currentUserId}`)
        localStorage.removeItem(`cetakbanner:tutorial_done_v3:${currentUserId}`)
        localStorage.removeItem(`${SETUP_SKIP_PREFIX}${currentUserId}`)
        sessionStorage.removeItem(`cetakbanner:my_orders_cache_v1:${currentUserId}`)
      }
      sessionStorage.removeItem('cetakbanner:admin_viewing_site')
      sessionStorage.removeItem('cetakbanner:staff_viewing_site')
    } catch { /* ignore */ }

    try {
      await supabase.auth.signOut({ scope: 'local' })
    } catch { /* ignore */ }
    setSession(null)
    setUser(null)
    return { ok: true }
  }

  const isEmailAdmin = user?.email?.toLowerCase() === 'admin@gmail.com'
  const isActiveStaffEntry = Boolean(staffEntry && staffEntry.active !== false)
  const effectiveRole = isEmailAdmin ? 'admin' : (role || (isActiveStaffEntry ? 'staff' : null))
  const isStaff = effectiveRole === 'staff' || effectiveRole === 'admin'
  const isAdmin = effectiveRole === 'admin'
  const staffPermissions = isAdmin
    ? {
      manage_orders: true,
      confirm_custom_price: true,
      download_files: true,
      manage_catalog: true,
      manage_discounts: true,
      handle_support: true,
      delete_orders: true,
    }
    : (staffEntry?.permissions || {
      manage_orders: true,
      confirm_custom_price: true,
      download_files: true,
      manage_catalog: false,
      manage_discounts: false,
      handle_support: true,
      delete_orders: false,
    })
  const profile = readProfile(user)
  const isProfileComplete = isStaff || hasCompleteProfile(user)
  const isInitialSetupSkipped = Boolean(localSkipTick >= 0 && hasSkippedInitialSetup(user))
  const isNewUserSetupPending = Boolean(user && !isStaff && !isProfileComplete && !isInitialSetupSkipped)

  return (
    <AuthContext.Provider
      value={{
        user, session, loading, profile, isProfileComplete,
        isNewUserSetupPending, skipInitialSetup,
        role: effectiveRole, isStaff, isAdmin, staffPermissions,
        signIn, signUp, signInWithGoogle, signOut, resetPassword, updateProfile, deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
