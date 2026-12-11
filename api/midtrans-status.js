import {
  createSupabaseAdmin,
  createSupabaseForToken,
  extractBearerToken,
  resolveMidtransSettings,
  midtransRequest,
  extractPaymentInstruction,
  mapMidtransToThreeStatus,
  persistOrderPaymentUpdate,
} from './_lib/midtrans.js'

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const bearer = extractBearerToken(req)
    if (!bearer) {
      return res.status(401).json({ error: 'Silakan login terlebih dahulu.' })
    }

    const body = req.method === 'POST'
      ? (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}))
      : {}
    const orderCode = String(req.query?.order_code || body.order_code || '').trim().toUpperCase()
    const action = String(body.action || 'check').trim().toLowerCase()

    if (!orderCode) {
      return res.status(400).json({ error: 'order_code wajib diisi.' })
    }

    const supabaseAdmin = createSupabaseAdmin()
    const userSupabase = createSupabaseForToken(bearer)
    if (!userSupabase) {
      return res.status(500).json({ error: 'Konfigurasi Supabase belum lengkap.' })
    }

    const { data: order, error: ordErr } = await userSupabase
      .from('orders')
      .select('*')
      .eq('order_code', orderCode)
      .maybeSingle()

    if (ordErr) return res.status(400).json({ error: ordErr.message })
    if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' })

    const settings = await resolveMidtransSettings({ supabaseAdmin, userSupabase })
    const txMode = order.payment_mode === 'production'
      ? 'production'
      : order.payment_mode === 'sandbox'
        ? 'sandbox'
        : settings.mode
    const serverKey = txMode === 'production'
      ? settings.production_server_key
      : settings.sandbox_server_key

    // Customer clicked "Ganti Metode Pembayaran" -> expire active pending charge & reset to menunggu_pembayaran
    if (action === 'reset_method') {
      if (order.payment_status === 'pembayaran_berhasil') {
        return res.status(400).json({ error: 'Pesanan sudah berhasil dibayar.' })
      }
      if (order.midtrans_order_id && serverKey) {
        try {
          await midtransRequest({
            serverKey,
            mode: txMode,
            method: 'POST',
            apiPath: `/v2/${encodeURIComponent(order.midtrans_order_id)}/expire`,
          })
        } catch { /* ignore */ }
      }
      if (serverKey) {
        await persistOrderPaymentUpdate({
          supabaseAdmin,
          userSupabase,
          order,
          midtransOrderId: order.midtrans_order_id || '',
          midtransTransactionId: order.midtrans_transaction_id || '',
          paymentStatus: 'menunggu_pembayaran',
          paymentMethod: order.payment_method || '',
          paymentMode: txMode,
          paymentPayload: { ...(order.payment_payload || {}), raw_status: 'reset_by_customer' },
          serverKey,
        })
      }
      return res.status(200).json({
        ok: true,
        order_code: order.order_code,
        payment_status: 'menunggu_pembayaran',
      })
    }

    if (!order.midtrans_order_id) {
      return res.status(200).json({
        ok: true,
        order_code: order.order_code,
        payment_status: order.payment_status || 'menunggu_pembayaran',
        payment_method: order.payment_method || null,
        payment_mode: order.payment_mode || settings.mode,
        payment_payload: order.payment_payload || {},
      })
    }

    if (!serverKey) {
      return res.status(400).json({
        error: `Midtrans Server Key untuk mode ${txMode.toUpperCase()} belum dikonfigurasi.`,
      })
    }

    const mtRes = await midtransRequest({
      serverKey,
      mode: txMode,
      method: 'GET',
      apiPath: `/v2/${encodeURIComponent(order.midtrans_order_id)}/status`,
    })

    // 404 on Midtrans means transaction doesn't exist / expired before creation
    if (Number(mtRes.data?.status_code) === 404) {
      return res.status(200).json({
        ok: true,
        order_code: order.order_code,
        payment_status: order.payment_status || 'menunggu_pembayaran',
        midtrans_message: mtRes.data?.status_message || 'Transaksi belum ditemukan di Midtrans.',
      })
    }

    const threeStatus = mapMidtransToThreeStatus(
      mtRes.data?.transaction_status,
      mtRes.data?.fraud_status
    )

    const mergedPayload = extractPaymentInstruction(
      order.payment_method,
      mtRes.data,
      order.payment_payload || {}
    )

    await persistOrderPaymentUpdate({
      supabaseAdmin,
      userSupabase,
      order,
      midtransOrderId: order.midtrans_order_id,
      midtransTransactionId: mtRes.data?.transaction_id || order.midtrans_transaction_id || '',
      paymentStatus: threeStatus,
      paymentMethod: order.payment_method || mtRes.data?.payment_type || '',
      paymentMode: txMode,
      paymentPayload: mergedPayload,
      serverKey,
    })

    return res.status(200).json({
      ok: true,
      order_code: order.order_code,
      midtrans_order_id: order.midtrans_order_id,
      payment_mode: txMode,
      payment_method: order.payment_method,
      payment_status: threeStatus,
      raw_transaction_status: mtRes.data?.transaction_status || null,
      payment_payload: mergedPayload,
    })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Gagal memeriksa status pembayaran Midtrans.',
    })
  }
}
