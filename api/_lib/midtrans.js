import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const LOCAL_CACHE_FILE = path.resolve(process.cwd(), '.midtrans-settings.local')

export const SUPPORTED_METHODS = [
  'qris',
  'gopay',
  'bca_va',
  'bni_va',
  'bri_va',
  'mandiri_bill',
  'permata_va',
]

export function getSupabaseUrl() {
  return process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
}

export function getSupabaseAnonKey() {
  return process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
}

export function createSupabaseAdmin() {
  const supabaseUrl = getSupabaseUrl()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) return null
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function createSupabaseForToken(bearerToken = '') {
  const supabaseUrl = getSupabaseUrl()
  const anonKey = getSupabaseAnonKey()
  if (!supabaseUrl || !anonKey) return null
  return createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: bearerToken
      ? { headers: { Authorization: `Bearer ${bearerToken}` } }
      : undefined,
  })
}

export function extractBearerToken(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || ''
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
}

export function readLocalSettingsCache() {
  try {
    if (!fs.existsSync(LOCAL_CACHE_FILE)) return null
    const raw = fs.readFileSync(LOCAL_CACHE_FILE, 'utf8')
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function writeLocalSettingsCache(settings) {
  try {
    // Only works on local writable dev filesystem; silently skipped on read-only serverless FS
    fs.writeFileSync(LOCAL_CACHE_FILE, JSON.stringify(settings, null, 2), 'utf8')
    return true
  } catch {
    return false
  }
}

export function getEnvFallbackSettings() {
  const mode = String(process.env.MIDTRANS_MODE || 'sandbox').toLowerCase() === 'production'
    ? 'production'
    : 'sandbox'
  return {
    mode,
    enabled: true,
    merchant_name: 'CetakBanner',
    sandbox_server_key: (process.env.MIDTRANS_SANDBOX_SERVER_KEY || '').trim(),
    sandbox_client_key: (process.env.MIDTRANS_SANDBOX_CLIENT_KEY || '').trim(),
    production_server_key: (process.env.MIDTRANS_PRODUCTION_SERVER_KEY || '').trim(),
    production_client_key: (process.env.MIDTRANS_PRODUCTION_CLIENT_KEY || '').trim(),
    enabled_methods: SUPPORTED_METHODS,
  }
}

/**
 * Resolves active Midtrans mode & Server Key from:
 *   1. Supabase public.payment_settings (via SUPABASE_SERVICE_ROLE_KEY on Vercel, or Admin RPC if caller is Admin)
 *   2. Local .midtrans-settings.local (written when Admin edits settings on localhost)
 *   3. Server environment variables (.env / Vercel Env Vars)
 */
export async function resolveMidtransSettings({ supabaseAdmin = null, userSupabase = null } = {}) {
  const envCfg = getEnvFallbackSettings()
  const localCfg = readLocalSettingsCache()

  if (supabaseAdmin) {
    const { data: dbRow } = await supabaseAdmin
      .from('payment_settings')
      .select('*')
      .eq('id', 'midtrans')
      .maybeSingle()

    if (dbRow) {
      const mode = dbRow.mode === 'production' ? 'production' : 'sandbox'
      const sandboxKey = (dbRow.sandbox_server_key || envCfg.sandbox_server_key || '').trim()
      const prodKey = (dbRow.production_server_key || envCfg.production_server_key || '').trim()
      return {
        source: 'database',
        mode,
        enabled: dbRow.enabled !== false,
        merchant_name: dbRow.merchant_name || 'CetakBanner',
        sandbox_server_key: sandboxKey,
        sandbox_client_key: (dbRow.sandbox_client_key || envCfg.sandbox_client_key || '').trim(),
        production_server_key: prodKey,
        production_client_key: (dbRow.production_client_key || envCfg.production_client_key || '').trim(),
        active_server_key: mode === 'production' ? prodKey : sandboxKey,
        enabled_methods: Array.isArray(dbRow.enabled_methods) && dbRow.enabled_methods.length > 0
          ? dbRow.enabled_methods
          : SUPPORTED_METHODS,
      }
    }
  }

  // Query public non-secret config from Supabase so mode/enabled/methods always follow DB
  let publicCfg = null
  const client = userSupabase || createSupabaseForToken('')
  if (client) {
    const { data } = await client.rpc('get_public_payment_config')
    if (data && typeof data === 'object') publicCfg = data
  }

  // If caller happens to be Admin, we can also read DB keys directly via admin_get_payment_settings
  let adminCfg = null
  if (userSupabase) {
    const { data } = await userSupabase.rpc('admin_get_payment_settings')
    if (data && typeof data === 'object') adminCfg = data
  }

  const mode = (
    adminCfg?.mode ||
    publicCfg?.mode ||
    localCfg?.mode ||
    envCfg.mode ||
    'sandbox'
  ) === 'production'
    ? 'production'
    : 'sandbox'

  const sandboxKey = (
    adminCfg?.sandbox_server_key ||
    localCfg?.sandbox_server_key ||
    envCfg.sandbox_server_key ||
    ''
  ).trim()

  const prodKey = (
    adminCfg?.production_server_key ||
    localCfg?.production_server_key ||
    envCfg.production_server_key ||
    ''
  ).trim()

  return {
    source: adminCfg ? 'admin_rpc' : localCfg ? 'local_cache' : 'env',
    mode,
    enabled: (adminCfg?.enabled ?? publicCfg?.enabled ?? localCfg?.enabled ?? true) !== false,
    merchant_name: adminCfg?.merchant_name || publicCfg?.merchant_name || localCfg?.merchant_name || 'CetakBanner',
    sandbox_server_key: sandboxKey,
    sandbox_client_key: (adminCfg?.sandbox_client_key || localCfg?.sandbox_client_key || envCfg.sandbox_client_key || '').trim(),
    production_server_key: prodKey,
    production_client_key: (adminCfg?.production_client_key || localCfg?.production_client_key || envCfg.production_client_key || '').trim(),
    active_server_key: mode === 'production' ? prodKey : sandboxKey,
    enabled_methods: Array.isArray(publicCfg?.enabled_methods) && publicCfg.enabled_methods.length > 0
      ? publicCfg.enabled_methods
      : SUPPORTED_METHODS,
  }
}

export function midtransBaseUrl(mode) {
  return mode === 'production'
    ? 'https://api.midtrans.com'
    : 'https://api.sandbox.midtrans.com'
}

export async function midtransRequest({ serverKey, mode, method = 'GET', apiPath, body }) {
  if (!serverKey) {
    throw new Error(`Midtrans Server Key untuk mode ${mode.toUpperCase()} belum diisi.`)
  }
  const auth = Buffer.from(`${serverKey}:`).toString('base64')
  const url = `${midtransBaseUrl(mode)}${apiPath}`

  const res = await fetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Basic ${auth}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  })

  const data = await res.json().catch(() => ({}))
  return { httpStatus: res.status, ok: res.ok, data }
}

/**
 * Maps Midtrans transaction_status + fraud_status strictly to the 3 statuses:
 *   - menunggu_pembayaran
 *   - pembayaran_tertunda
 *   - pembayaran_berhasil
 */
export function mapMidtransToThreeStatus(transactionStatus, fraudStatus) {
  const tx = String(transactionStatus || '').toLowerCase()
  const fraud = String(fraudStatus || '').toLowerCase()

  if (tx === 'settlement') return 'pembayaran_berhasil'
  if (tx === 'capture') {
    return fraud === 'challenge' ? 'pembayaran_tertunda' : 'pembayaran_berhasil'
  }
  if (tx === 'pending') return 'pembayaran_tertunda'

  // expire, cancel, deny, failure, refund, or unknown -> back to menunggu_pembayaran so customer can retry
  return 'menunggu_pembayaran'
}

export function verifyMidtransWebhookSignature({ orderId, statusCode, grossAmount, serverKey, signatureKey }) {
  if (!orderId || !statusCode || !grossAmount || !serverKey || !signatureKey) return false
  const raw = `${orderId}${statusCode}${grossAmount}${serverKey}`
  const expected = crypto.createHash('sha512').update(raw).digest('hex')
  return expected.toLowerCase() === String(signatureKey).toLowerCase()
}

export function computeDbSyncProof({ orderCode, midtransOrderId, paymentStatus, serverKey }) {
  const raw = `${orderCode || ''}:${midtransOrderId || ''}:${paymentStatus || ''}:${serverKey || ''}`
  return crypto.createHash('sha512').update(raw).digest('hex')
}

export function parseOrderCodeFromMidtransId(midtransOrderId = '') {
  // Format: CB-YYMMDD-XXXXX or CB-YYMMDD-XXXXX-1234
  const str = String(midtransOrderId || '').trim()
  const m = str.match(/^(CB-\d{6}-[A-Z0-9]{5})/i)
  if (m) return m[1].toUpperCase()
  return str
}

export function buildCoreChargePayload({ method, midtransOrderId, order }) {
  const grossAmount = Math.max(1000, Math.round(Number(order.total) || 0))
  const contact = order.contact || {}
  const fullName = String(contact.full_name || 'Pelanggan CetakBanner').trim()
  const nameParts = fullName.split(/\s+/)
  const firstName = (nameParts[0] || 'Pelanggan').slice(0, 40)
  const lastName = (nameParts.slice(1).join(' ') || '').slice(0, 40)

  const itemName = `Banner ${order.width_cm}x${order.height_cm}cm (${order.quantity}x)`.slice(0, 48)

  const base = {
    transaction_details: {
      order_id: midtransOrderId,
      gross_amount: grossAmount,
    },
    item_details: [
      {
        id: String(order.order_code || 'BANNER').slice(0, 32),
        price: grossAmount,
        quantity: 1,
        name: itemName,
      },
    ],
    customer_details: {
      first_name: firstName,
      ...(lastName ? { last_name: lastName } : {}),
      ...(contact.email ? { email: String(contact.email).slice(0, 60) } : {}),
      ...(contact.phone ? { phone: String(contact.phone).slice(0, 24) } : {}),
    },
  }

  switch (method) {
    case 'qris':
      return {
        ...base,
        payment_type: 'qris',
        qris: { acquirer: 'gopay' },
      }
    case 'gopay':
      return {
        ...base,
        payment_type: 'gopay',
      }
    case 'bca_va':
      return {
        ...base,
        payment_type: 'bank_transfer',
        bank_transfer: { bank: 'bca' },
      }
    case 'bni_va':
      return {
        ...base,
        payment_type: 'bank_transfer',
        bank_transfer: { bank: 'bni' },
      }
    case 'bri_va':
      return {
        ...base,
        payment_type: 'bank_transfer',
        bank_transfer: { bank: 'bri' },
      }
    case 'permata_va':
      return {
        ...base,
        payment_type: 'bank_transfer',
        bank_transfer: { bank: 'permata' },
      }
    case 'mandiri_bill':
      return {
        ...base,
        payment_type: 'echannel',
        echannel: {
          bill_info1: 'Order:',
          bill_info2: String(order.order_code || 'CetakBanner').slice(0, 28),
        },
      }
    default:
      throw new Error(`Metode pembayaran "${method}" belum didukung.`)
  }
}

export function extractPaymentInstruction(method, midtransData = {}, previousPayload = {}) {
  const actions = Array.isArray(midtransData.actions) ? midtransData.actions : []
  const qrAction = actions.find(a =>
    a?.name === 'generate-qr-code' || a?.name === 'generate-qr-code-v2'
  )
  const deeplinkAction = actions.find(a => a?.name === 'deeplink-redirect')

  const vaEntry = Array.isArray(midtransData.va_numbers) && midtransData.va_numbers.length > 0
    ? midtransData.va_numbers[0]
    : null

  const vaNumber =
    vaEntry?.va_number ||
    midtransData.permata_va_number ||
    midtransData.bca_va_number ||
    previousPayload?.va_number ||
    null

  const bank =
    vaEntry?.bank ||
    (method === 'permata_va' ? 'permata' : method?.endsWith('_va') ? method.replace('_va', '') : previousPayload?.bank || null)

  return {
    method: method || previousPayload?.method || midtransData.payment_type || null,
    payment_type: midtransData.payment_type || previousPayload?.payment_type || null,
    raw_status: midtransData.transaction_status || previousPayload?.raw_status || null,
    fraud_status: midtransData.fraud_status || previousPayload?.fraud_status || null,
    status_code: midtransData.status_code || previousPayload?.status_code || null,
    status_message: midtransData.status_message || previousPayload?.status_message || null,
    gross_amount: midtransData.gross_amount || previousPayload?.gross_amount || null,
    currency: midtransData.currency || 'IDR',
    bank: bank ? String(bank).toUpperCase() : null,
    va_number: vaNumber || null,
    biller_code: midtransData.biller_code || previousPayload?.biller_code || null,
    bill_key: midtransData.bill_key || previousPayload?.bill_key || null,
    qr_url: qrAction?.url || previousPayload?.qr_url || null,
    qr_string: midtransData.qr_string || previousPayload?.qr_string || null,
    deeplink_url: deeplinkAction?.url || previousPayload?.deeplink_url || null,
    transaction_time: midtransData.transaction_time || previousPayload?.transaction_time || null,
    expiry_time: midtransData.expiry_time || previousPayload?.expiry_time || null,
    settlement_time: midtransData.settlement_time || previousPayload?.settlement_time || null,
  }
}

/**
 * Persists payment state back into public.orders using either:
 *   1. SUPABASE_SERVICE_ROLE_KEY (standard on Vercel)
 *   2. Cryptographically signed sync_order_payment_verified RPC (works locally without service role)
 */
export async function persistOrderPaymentUpdate({
  supabaseAdmin,
  userSupabase,
  order,
  midtransOrderId,
  midtransTransactionId,
  paymentStatus,
  paymentMethod,
  paymentMode,
  paymentPayload,
  serverKey,
}) {
  if (supabaseAdmin) {
    // Re-read current status to avoid downgrading already-paid order
    const { data: current } = await supabaseAdmin
      .from('orders')
      .select('id, user_id, status, total, order_code, payment_status, paid_at')
      .eq('order_code', order.order_code)
      .maybeSingle()

    if (!current) {
      throw new Error(`Pesanan ${order.order_code} tidak ditemukan.`)
    }

    if (current.payment_status === 'pembayaran_berhasil' && paymentStatus !== 'pembayaran_berhasil') {
      return { ok: true, payment_status: 'pembayaran_berhasil', already_paid: true }
    }

    const becamePaid = paymentStatus === 'pembayaran_berhasil' && current.payment_status !== 'pembayaran_berhasil'
    const paidAt = paymentStatus === 'pembayaran_berhasil'
      ? (current.paid_at || new Date().toISOString())
      : current.paid_at

    const { error: updErr } = await supabaseAdmin
      .from('orders')
      .update({
        payment_status: paymentStatus,
        payment_method: paymentMethod || order.payment_method || null,
        payment_mode: paymentMode || order.payment_mode || null,
        midtrans_order_id: midtransOrderId || order.midtrans_order_id || null,
        midtrans_transaction_id: midtransTransactionId || order.midtrans_transaction_id || null,
        payment_payload: paymentPayload || {},
        paid_at: paidAt,
        payment_updated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', current.id)

    if (updErr) throw new Error(updErr.message)

    if (becamePaid) {
      await supabaseAdmin.from('order_events').insert({
        order_id: current.id,
        status: current.status,
        note: `Pembayaran berhasil diverifikasi (${String(paymentMethod || 'Midtrans').replace(/_/g, ' ').toUpperCase()}) — pesanan masuk Antrean Cetak`,
      })

      // Best-effort notification insert
      try {
        await supabaseAdmin.from('notifications').insert({
          user_id: current.user_id,
          type: 'order_status',
          title: `Pembayaran Berhasil — #${current.order_code}`,
          message: `Pembayaran Anda sebesar Rp ${Number(current.total || 0).toLocaleString('id-ID')} telah diterima. Pesanan kini masuk ke Antrean Cetak!`,
          link: `/pesanan/${current.order_code}`,
        })
      } catch { /* ignore if notifications table differs */ }
    }

    return { ok: true, payment_status: paymentStatus, paid_at: paidAt }
  }

  // Fallback path (no SUPABASE_SERVICE_ROLE_KEY): use SHA-512 verified RPC
  const client = userSupabase || createSupabaseForToken('')
  if (!client) {
    throw new Error('Konfigurasi Supabase URL / Key tidak ditemukan di server.')
  }

  const proof = computeDbSyncProof({
    orderCode: order.order_code,
    midtransOrderId,
    paymentStatus,
    serverKey,
  })

  let { data, error } = await client.rpc('sync_order_payment_verified', {
    p_order_code: order.order_code,
    p_midtrans_order_id: midtransOrderId || '',
    p_midtrans_transaction_id: midtransTransactionId || '',
    p_payment_status: paymentStatus,
    p_payment_method: paymentMethod || '',
    p_payment_mode: paymentMode || 'sandbox',
    p_payment_payload: paymentPayload || {},
    p_proof_sha512: proof,
  })

  // Auto-seed DB key if developer is logged in as Admin locally and hasn't saved /admin yet
  if (error && String(error.message || '').includes('belum disimpan di database Admin') && userSupabase) {
    const envCfg = getEnvFallbackSettings()
    const seedRes = await userSupabase.rpc('admin_save_payment_settings', {
      p_mode: paymentMode || envCfg.mode,
      p_enabled: true,
      p_merchant_name: 'CetakBanner',
      p_sandbox_server_key: paymentMode === 'sandbox' ? serverKey : envCfg.sandbox_server_key,
      p_sandbox_client_key: envCfg.sandbox_client_key,
      p_production_server_key: paymentMode === 'production' ? serverKey : envCfg.production_server_key,
      p_production_client_key: envCfg.production_client_key,
      p_enabled_methods: SUPPORTED_METHODS,
    })

    if (!seedRes.error) {
      const retry = await client.rpc('sync_order_payment_verified', {
        p_order_code: order.order_code,
        p_midtrans_order_id: midtransOrderId || '',
        p_midtrans_transaction_id: midtransTransactionId || '',
        p_payment_status: paymentStatus,
        p_payment_method: paymentMethod || '',
        p_payment_mode: paymentMode || 'sandbox',
        p_payment_payload: paymentPayload || {},
        p_proof_sha512: proof,
      })
      data = retry.data
      error = retry.error
    }
  }

  if (error) {
    if (String(error.message || '').includes('sync_order_payment_verified')) {
      throw new Error('Jalankan file supabase/midtrans_setup.sql terlebih dahulu di Supabase SQL Editor.')
    }
    if (String(error.message || '').includes('belum disimpan di database Admin')) {
      throw new Error('Buka halaman /admin → Payment Gateway Midtrans lalu klik "Simpan Pengaturan" sekali untuk menyinkronkan Server Key ke database.')
    }
    throw new Error(error.message)
  }

  return data
}
