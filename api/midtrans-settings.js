import {
  SUPPORTED_METHODS,
  createSupabaseAdmin,
  createSupabaseForToken,
  extractBearerToken,
  getEnvFallbackSettings,
  writeLocalSettingsCache,
  midtransRequest,
} from './_lib/midtrans.js'

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const bearer = extractBearerToken(req)
    if (!bearer) {
      return res.status(401).json({ error: 'Unauthorized — token Admin diperlukan.' })
    }

    const userSupabase = createSupabaseForToken(bearer)
    if (!userSupabase) {
      return res.status(500).json({ error: 'Konfigurasi Supabase belum lengkap.' })
    }

    // Verify caller is Admin via the RLS-protected Admin RPC
    const { data: dbSettings, error: adminErr } = await userSupabase.rpc('admin_get_payment_settings')
    if (adminErr) {
      const msg = String(adminErr.message || '')
      if (msg.includes('admin_get_payment_settings')) {
        return res.status(400).json({
          sql_missing: true,
          error: 'Tabel payment_settings belum dibuat. Jalankan supabase/midtrans_setup.sql di Supabase SQL Editor.',
        })
      }
      return res.status(403).json({ error: msg || 'Hanya Admin yang dapat mengakses pengaturan Midtrans.' })
    }

    const envCfg = getEnvFallbackSettings()
    const supabaseAdmin = createSupabaseAdmin()

    if (req.method === 'GET') {
      const merged = {
        mode: dbSettings?.mode || envCfg.mode || 'sandbox',
        enabled: dbSettings?.enabled !== false,
        merchant_name: dbSettings?.merchant_name || 'CetakBanner',
        sandbox_server_key: dbSettings?.sandbox_server_key || envCfg.sandbox_server_key || '',
        sandbox_client_key: dbSettings?.sandbox_client_key || envCfg.sandbox_client_key || '',
        production_server_key: dbSettings?.production_server_key || envCfg.production_server_key || '',
        production_client_key: dbSettings?.production_client_key || envCfg.production_client_key || '',
        enabled_methods: Array.isArray(dbSettings?.enabled_methods) && dbSettings.enabled_methods.length > 0
          ? dbSettings.enabled_methods
          : SUPPORTED_METHODS,
        updated_at: dbSettings?.updated_at || null,
        db_has_sandbox_key: Boolean(dbSettings?.sandbox_server_key),
        db_has_production_key: Boolean(dbSettings?.production_server_key),
        env_has_sandbox_key: Boolean(envCfg.sandbox_server_key),
        env_has_production_key: Boolean(envCfg.production_server_key),
        has_service_role_key: Boolean(supabaseAdmin),
      }
      return res.status(200).json({ ok: true, settings: merged })
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
    const action = String(body.action || 'save').toLowerCase()

    // Test a Sandbox or Production Server Key directly against Midtrans Core API (zero charge!)
    if (action === 'test_key') {
      const testMode = body.mode === 'production' ? 'production' : 'sandbox'
      const testKey = String(body.server_key || '').trim()
      if (!testKey) {
        return res.status(400).json({ ok: false, error: `Masukkan ${testMode.toUpperCase()} Server Key terlebih dahulu.` })
      }

      if (testMode === 'sandbox' && !testKey.startsWith('SB-') && !testKey.startsWith('Mid-server-')) {
        // Still allow testing since Midtrans key prefixes can vary by account generation
      }
      if (testMode === 'production' && testKey.startsWith('SB-')) {
        return res.status(400).json({
          ok: false,
          error: 'Kunci ini diawali "SB-" (kunci Sandbox), tidak dapat dipakai untuk mode Production.',
        })
      }

      const probeId = `CB-PING-${Date.now()}`
      const ping = await midtransRequest({
        serverKey: testKey,
        mode: testMode,
        method: 'GET',
        apiPath: `/v2/${probeId}/status`,
      })

      // Midtrans returns 401 when Server Key is invalid/wrong environment, and 404 when key is VALID!
      if (ping.httpStatus === 401 || Number(ping.data?.status_code) === 401) {
        return res.status(400).json({
          ok: false,
          error: `Kunci ditolak oleh Midtrans ${testMode.toUpperCase()} (401 Unauthorized). Pastikan Server Key sesuai dengan environment ${testMode}.`,
        })
      }

      return res.status(200).json({
        ok: true,
        mode: testMode,
        message: `Koneksi ke Midtrans ${testMode.toUpperCase()} Core API berhasil diverifikasi!`,
      })
    }

    // Save settings to Supabase database AND local dev cache
    const payloadToSave = {
      mode: body.mode === 'production' ? 'production' : 'sandbox',
      enabled: body.enabled !== false,
      merchant_name: String(body.merchant_name || 'CetakBanner').trim() || 'CetakBanner',
      sandbox_server_key: String(body.sandbox_server_key || '').trim(),
      sandbox_client_key: String(body.sandbox_client_key || '').trim(),
      production_server_key: String(body.production_server_key || '').trim(),
      production_client_key: String(body.production_client_key || '').trim(),
      enabled_methods: Array.isArray(body.enabled_methods) && body.enabled_methods.length > 0
        ? body.enabled_methods.filter(m => SUPPORTED_METHODS.includes(m))
        : SUPPORTED_METHODS,
    }

    if (payloadToSave.mode === 'production' && payloadToSave.production_server_key.startsWith('SB-')) {
      return res.status(400).json({
        error: 'Production Server Key tidak boleh menggunakan kunci Sandbox (diawali SB-).',
      })
    }

    const { data: saved, error: saveErr } = await userSupabase.rpc('admin_save_payment_settings', {
      p_mode: payloadToSave.mode,
      p_enabled: payloadToSave.enabled,
      p_merchant_name: payloadToSave.merchant_name,
      p_sandbox_server_key: payloadToSave.sandbox_server_key,
      p_sandbox_client_key: payloadToSave.sandbox_client_key,
      p_production_server_key: payloadToSave.production_server_key,
      p_production_client_key: payloadToSave.production_client_key,
      p_enabled_methods: payloadToSave.enabled_methods,
    })

    if (saveErr) {
      return res.status(400).json({ error: saveErr.message })
    }

    writeLocalSettingsCache(payloadToSave)

    return res.status(200).json({
      ok: true,
      saved,
    })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Gagal mengelola pengaturan Midtrans.',
    })
  }
}
