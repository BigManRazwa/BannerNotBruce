import {
  SUPPORTED_METHODS,
  createSupabaseAdmin,
  createSupabaseForToken,
  extractBearerToken,
  resolveMidtransSettings,
  midtransRequest,
  buildCoreChargePayload,
  extractPaymentInstruction,
  mapMidtransToThreeStatus,
  persistOrderPaymentUpdate,
} from './_lib/midtrans.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const bearer = extractBearerToken(req)
    if (!bearer) {
      return res.status(401).json({ error: 'Silakan login untuk memproses pembayaran.' })
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
    const orderCode = String(body.order_code || '').trim().toUpperCase()
    const method = String(body.method || '').trim().toLowerCase()

    if (!orderCode) {
      return res.status(400).json({ error: 'order_code wajib diisi.' })
    }
    if (!SUPPORTED_METHODS.includes(method)) {
      return res.status(400).json({ error: `Metode pembayaran "${method}" tidak valid.` })
    }

    const supabaseAdmin = createSupabaseAdmin()
    const userSupabase = createSupabaseForToken(bearer)
    if (!userSupabase) {
      return res.status(500).json({ error: 'Konfigurasi Supabase belum lengkap.' })
    }

    // Read order via user's own JWT so Supabase RLS enforces ownership (or staff/admin access)
    const { data: order, error: ordErr } = await userSupabase
      .from('orders')
      .select('*')
      .eq('order_code', orderCode)
      .maybeSingle()

    if (ordErr) {
      return res.status(400).json({ error: ordErr.message })
    }
    if (!order) {
      return res.status(404).json({ error: 'Pesanan tidak ditemukan atau Anda tidak memiliki akses.' })
    }
    if (order.status === 'cancelled') {
      return res.status(400).json({ error: 'Pesanan ini sudah dibatalkan.' })
    }
    if (order.payment_status === 'pembayaran_berhasil') {
      return res.status(200).json({
        ok: true,
        already_paid: true,
        payment_status: 'pembayaran_berhasil',
        order_code: order.order_code,
      })
    }

    const settings = await resolveMidtransSettings({ supabaseAdmin, userSupabase })
    if (!settings.enabled) {
      return res.status(400).json({ error: 'Pembayaran online sedang dinonaktifkan oleh Admin.' })
    }
    if (!settings.active_server_key) {
      return res.status(400).json({
        error: `Midtrans Server Key untuk mode ${settings.mode.toUpperCase()} belum dikonfigurasi di Panel Admin.`,
      })
    }

    // Best-effort expire previous pending charge if customer is switching payment method
    if (order.midtrans_order_id && order.payment_status === 'pembayaran_tertunda') {
      const prevMode = order.payment_mode === 'production' ? 'production' : 'sandbox'
      const prevKey = prevMode === 'production'
        ? settings.production_server_key
        : settings.sandbox_server_key
      if (prevKey) {
        try {
          await midtransRequest({
            serverKey: prevKey,
            mode: prevMode,
            method: 'POST',
            apiPath: `/v2/${encodeURIComponent(order.midtrans_order_id)}/expire`,
          })
        } catch {
          // Ignore if already expired/cancelled on Midtrans
        }
      }
    }

    const suffix = Date.now().toString(36).slice(-4).toUpperCase()
    const midtransOrderId = `${order.order_code}-${suffix}`
    const chargeBody = buildCoreChargePayload({
      method,
      midtransOrderId,
      order,
    })

    const mtRes = await midtransRequest({
      serverKey: settings.active_server_key,
      mode: settings.mode,
      method: 'POST',
      apiPath: '/v2/charge',
      body: chargeBody,
    })

    const statusCodeNum = Number(mtRes.data?.status_code || mtRes.httpStatus || 500)
    if (!mtRes.ok || (statusCodeNum !== 200 && statusCodeNum !== 201)) {
      const errMsg =
        mtRes.data?.status_message ||
        (Array.isArray(mtRes.data?.validation_messages) ? mtRes.data.validation_messages.join(', ') : '') ||
        'Gagal membuat transaksi di Midtrans.'
      return res.status(400).json({
        error: errMsg,
        midtrans_status_code: mtRes.data?.status_code || mtRes.httpStatus,
      })
    }

    const threeStatus = mapMidtransToThreeStatus(
      mtRes.data.transaction_status,
      mtRes.data.fraud_status
    )
    const instruction = extractPaymentInstruction(method, mtRes.data)

    await persistOrderPaymentUpdate({
      supabaseAdmin,
      userSupabase,
      order,
      midtransOrderId,
      midtransTransactionId: mtRes.data.transaction_id || '',
      paymentStatus: threeStatus,
      paymentMethod: method,
      paymentMode: settings.mode,
      paymentPayload: instruction,
      serverKey: settings.active_server_key,
    })

    return res.status(200).json({
      ok: true,
      order_code: order.order_code,
      midtrans_order_id: midtransOrderId,
      payment_mode: settings.mode,
      payment_method: method,
      payment_status: threeStatus,
      payment_payload: instruction,
    })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Terjadi kesalahan saat memproses pembayaran Midtrans.',
    })
  }
}
