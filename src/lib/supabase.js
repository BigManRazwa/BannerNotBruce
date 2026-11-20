import { createClient } from '@supabase/supabase-js'

// ⚠️ Replace these with your actual Supabase project credentials
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://YOUR_PROJECT_ID.supabase.co'
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'YOUR_ANON_KEY'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

/**
 * Provision a new Staff login in Supabase Auth via /auth/v1/signup without
 * touching the currently logged-in Admin session.
 */
export async function provisionStaffAuthAccount({ email, password, name }) {
  if (!supabaseUrl || supabaseUrl.includes('YOUR_PROJECT_ID') || !supabaseAnonKey || supabaseAnonKey === 'YOUR_ANON_KEY') {
    return { ok: false, skipped: true, message: 'Konfigurasi Supabase lokal tidak ditemukan — akun disimpan di daftar akses aplikasi.' }
  }
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/signup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({
        email,
        password,
        data: {
          full_name: name || email.split('@')[0],
          role_label: 'Staff',
        },
      }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      const msg = json?.msg || json?.error_description || json?.message || `HTTP ${res.status}`
      return { ok: false, skipped: false, message: msg }
    }
    const needsEmailConfirm = Boolean(json?.id && !json?.confirmed_at && !json?.access_token)
    return {
      ok: true,
      userId: json?.id || json?.user?.id || null,
      needsEmailConfirm,
      message: needsEmailConfirm
        ? 'Akun Supabase dibuat. Email verifikasi dikirim ke email staff (atau langsung aktif jika konfirmasi email dimatikan).'
        : 'Akun Supabase aktif & siap digunakan untuk login!',
    }
  } catch (err) {
    return { ok: false, skipped: true, message: err?.message || 'Gagal menghubungi Auth API.' }
  }
}
