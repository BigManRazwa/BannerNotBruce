import {
  createSupabaseAdmin,
  createSupabaseForToken,
  resolveMidtransSettings,
  verifyMidtransWebhookSignature,
  parseOrderCodeFromMidtransId,
  midtransRequest,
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
    const payload = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
    const midtransOrderId = String(payload.order_id || '').trim()
    const statusCode = String(payload.status_code || '').trim()
    const grossAmount = String(payload.gross_amount || '').trim()
    const signatureKey = String(payload.signature_key || '').trim()

    if (!midtransOrderId || !signatureKey) {
      return res.status(400).json({ error: 'Invalid Midtrans notification payload' })
    }

    const supabaseAdmin = createSupabaseAdmin()
    const anonSupabase = createSupabaseForToken('')
    const settings = await resolveMidtransSettings({ supabaseAdmin, userSupabase: anonSupabase })

    // Match signature against Production or Sandbox key so notifications from either environment verify cleanly
    let matchedMode = null
    let matchedKey = null

    if (
      settings.production_server_key &&
      verifyMidtransWebhookSignature({
        orderId: midtransOrderId,
        statusCode,
        grossAmount,
        serverKey: settings.production_server_key,
        signatureKey,
      })
    ) {
      matchedMode = 'production'
      matchedKey = settings.production_server_key
    } else if (
      settings.sandbox_server_key &&
      verifyMidtransWebhookSignature({
        orderId: midtransOrderId,
        statusCode,
        grossAmount,
        serverKey: settings.sandbox_server_key,
        signatureKey,
      })
    ) {
      matchedMode = 'sandbox'
      matchedKey = settings.sandbox_server_key
    }

    if (!matchedMode || !matchedKey) {
      return res.status(403).json({ error: 'Invalid Midtrans signature_key' })
    }

    const orderCode = parseOrderCodeFromMidtransId(midtransOrderId)

    // Double-check transaction status directly from Midtrans Core API
    const mtStatus = await midtransRequest({
      serverKey: matchedKey,
      mode: matchedMode,
      method: 'GET',
      apiPath: `/v2/${encodeURIComponent(midtransOrderId)}/status`,
    })

    const authoritative = mtStatus.ok && mtStatus.data?.transaction_status
      ? mtStatus.data
      : payload

    const threeStatus = mapMidtransToThreeStatus(
      authoritative.transaction_status,
      authoritative.fraud_status
    )

    let existingOrder = { order_code: orderCode }
    if (supabaseAdmin) {
      const { data: row } = await supabaseAdmin
        .from('orders')
        .select('*')
        .eq('order_code', orderCode)
        .maybeSingle()
      if (row) existingOrder = row
    }

    const mergedPayload = extractPaymentInstruction(
      existingOrder.payment_method || authoritative.payment_type,
      authoritative,
      existingOrder.payment_payload || {}
    )

    await persistOrderPaymentUpdate({
      supabaseAdmin,
      userSupabase: anonSupabase,
      order: existingOrder,
      midtransOrderId,
      midtransTransactionId: authoritative.transaction_id || payload.transaction_id || '',
      paymentStatus: threeStatus,
      paymentMethod: existingOrder.payment_method || authoritative.payment_type || '',
      paymentMode: matchedMode,
      paymentPayload: mergedPayload,
      serverKey: matchedKey,
    })

    return res.status(200).json({
      ok: true,
      order_code: orderCode,
      payment_status: threeStatus,
      mode: matchedMode,
    })
  } catch (err) {
    return res.status(500).json({
      error: err?.message || 'Webhook processing error',
    })
  }
}
