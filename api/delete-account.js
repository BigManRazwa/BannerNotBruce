import { createClient } from '@supabase/supabase-js'

function getSupabaseUrl() {
  return process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
}

function getSupabaseAnonKey() {
  return process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
}

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'POST, DELETE')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const authHeader = req.headers?.authorization || req.headers?.Authorization || ''
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    if (!bearer) {
      return res.status(401).json({ error: 'Sesi login tidak ditemukan. Silakan masuk ulang.' })
    }

    const supabaseUrl = getSupabaseUrl()
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    const anonKey = getSupabaseAnonKey()

    if (!supabaseUrl) {
      return res.status(500).json({ error: 'Konfigurasi SUPABASE_URL belum tersedia.' })
    }

    // Fallback when running locally without SUPABASE_SERVICE_ROLE_KEY
    if (!serviceRoleKey) {
      if (!anonKey) {
        return res.status(500).json({ error: 'SUPABASE_SERVICE_ROLE_KEY diperlukan untuk menghapus akun.' })
      }
      const userClient = createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${bearer}` } },
      })
      const { error: rpcErr } = await userClient.rpc('delete_own_user_account')
      if (rpcErr) {
        return res.status(400).json({
          error: 'Penghapusan akun aktif di server Vercel (SUPABASE_SERVICE_ROLE_KEY belum diset di .env lokal).',
        })
      }
      return res.status(200).json({ ok: true })
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    // Verify caller's JWT so a user can ONLY ever delete their OWN account
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(bearer)
    const user = userData?.user
    if (userErr || !user) {
      return res.status(401).json({ error: 'Sesi tidak valid atau sudah berakhir.' })
    }

    // Protect primary Admin account from accidental self-deletion
    if (String(user.email || '').toLowerCase() === 'admin@gmail.com') {
      return res.status(403).json({
        error: 'Akun Administrator utama tidak dapat dihapus.',
      })
    }

    const { data: roleRow } = await supabaseAdmin
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle()

    if (roleRow?.role === 'admin') {
      return res.status(403).json({
        error: 'Akun dengan peran Admin tidak dapat dihapus langsung dari halaman profil.',
      })
    }

    // 1. Best-effort cleanup of uploaded design files in Supabase Storage
    try {
      const { data: userOrders } = await supabaseAdmin
        .from('orders')
        .select('design_path')
        .eq('user_id', user.id)

      const paths = (userOrders || [])
        .map(o => o.design_path)
        .filter(p => p && !String(p).startsWith('demo/'))

      if (paths.length > 0) {
        await supabaseAdmin.storage.from('designs').remove(paths)
      }
    } catch {
      // Non-fatal if storage bucket or paths were already archived
    }

    // 2. Best-effort cleanup of auxiliary user tables before deleting auth.users row
    for (const table of ['notifications', 'support_tickets', 'user_roles']) {
      try {
        await supabaseAdmin.from(table).delete().eq('user_id', user.id)
      } catch {
        // Ignore if table doesn't exist or uses different column
      }
    }

    // 3. Permanently delete the user from Supabase Auth (cascades public.orders)
    const { error: delErr } = await supabaseAdmin.auth.admin.deleteUser(user.id)
    if (delErr) {
      return res.status(500).json({
        error: delErr.message || 'Gagal menghapus akun dari sistem autentikasi.',
      })
    }

    return res.status(200).json({ ok: true })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Terjadi kesalahan saat menghapus akun.',
    })
  }
}
