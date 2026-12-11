import { supabase } from './supabase'

/**
 * Strictly the 3 agreed payment statuses across customer, staff, and admin UIs.
 */
export const PAYMENT_STATUS_META = {
  menunggu_pembayaran: {
    key: 'menunggu_pembayaran',
    label: 'Menunggu Pembayaran',
    short: 'Menunggu Bayar',
    badge: 'badge-purple',
    tone: 'waiting',
    desc: 'Pilih metode pembayaran untuk membuat kode QRIS atau Virtual Account.',
  },
  pembayaran_tertunda: {
    key: 'pembayaran_tertunda',
    label: 'Pembayaran Tertunda',
    short: 'Tertunda',
    badge: 'badge-yellow',
    tone: 'pending',
    desc: 'Kode bayar sudah aktif. Selesaikan pembayaran sebelum batas waktu berakhir.',
  },
  pembayaran_berhasil: {
    key: 'pembayaran_berhasil',
    label: 'Pembayaran Berhasil',
    short: 'Lunas',
    badge: 'badge-green',
    tone: 'paid',
    desc: 'Pembayaran telah terverifikasi dan pesanan otomatis masuk ke Antrean Cetak.',
  },
}

export function getPaymentStatusMeta(paymentStatus) {
  return PAYMENT_STATUS_META[paymentStatus] || PAYMENT_STATUS_META.menunggu_pembayaran
}

export function isOrderPaid(order) {
  if (!order) return false
  if (order.isDemo) return true
  // Legacy orders created before payment_status existed & already past 'received'
  if (!order.payment_status && order.status && order.status !== 'received' && order.status !== 'cancelled') {
    return true
  }
  return order.payment_status === 'pembayaran_berhasil'
}

export const PAYMENT_METHODS = [
  {
    id: 'qris',
    group: 'Instant QR & E-Wallet',
    name: 'QRIS',
    subtitle: 'GoPay, OVO, DANA, ShopeePay & Semua M-Banking',
    tag: 'INSTAN',
    accent: '#a855f7',
    shortCode: 'QRIS',
  },
  {
    id: 'gopay',
    group: 'Instant QR & E-Wallet',
    name: 'GoPay',
    subtitle: 'Scan QR atau buka aplikasi Gojek otomatis',
    tag: 'E-WALLET',
    accent: '#10b981',
    shortCode: 'GOPAY',
  },
  {
    id: 'bca_va',
    group: 'Virtual Account Bank',
    name: 'BCA Virtual Account',
    subtitle: 'Verifikasi otomatis dari myBCA, BCA mobile & ATM',
    tag: 'VA BANK',
    accent: '#3b82f6',
    shortCode: 'BCA',
  },
  {
    id: 'bni_va',
    group: 'Virtual Account Bank',
    name: 'BNI Virtual Account',
    subtitle: 'Verifikasi otomatis dari Wondr, BNI Mobile & ATM',
    tag: 'VA BANK',
    accent: '#f97316',
    shortCode: 'BNI',
  },
  {
    id: 'bri_va',
    group: 'Virtual Account Bank',
    name: 'BRI Virtual Account',
    subtitle: 'Verifikasi otomatis dari BRImo & ATM BRI',
    tag: 'VA BANK',
    accent: '#60a5fa',
    shortCode: 'BRI',
  },
  {
    id: 'mandiri_bill',
    group: 'Virtual Account Bank',
    name: 'Mandiri Bill Payment',
    subtitle: 'Bayar dengan Kode Perusahaan & Kode Bayar di Livin\'',
    tag: 'E-CHANNEL',
    accent: '#eab308',
    shortCode: 'MANDIRI',
  },
  {
    id: 'permata_va',
    group: 'Virtual Account Bank',
    name: 'Permata Virtual Account',
    subtitle: 'PermataME, ATM Bersama, Prima & Alto',
    tag: 'VA BANK',
    accent: '#34d399',
    shortCode: 'PERMATA',
  },
]

export function getPaymentMethodMeta(methodId) {
  if (!methodId) return null
  return PAYMENT_METHODS.find(m => m.id === methodId) || {
    id: methodId,
    name: String(methodId).replace(/_/g, ' ').toUpperCase(),
    subtitle: 'Midtrans Core API',
    shortCode: String(methodId).slice(0, 6).toUpperCase(),
    accent: '#a855f7',
  }
}

async function getAccessToken() {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.')
  const { data: sessionData } = await supabase.auth.getSession()
  const token = sessionData?.session?.access_token
  if (!token) throw new Error('Sesi login tidak ditemukan — silakan masuk ulang.')
  return token
}

async function callPaymentApi(path, { method = 'POST', body } = {}) {
  const token = await getAccessToken()
  const res = await fetch(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const payload = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(payload?.error || `HTTP ${res.status}`)
    err.payload = payload
    throw err
  }
  return payload
}

export async function getPublicPaymentConfig() {
  if (!supabase) {
    return {
      mode: 'sandbox',
      enabled: true,
      merchant_name: 'CetakBanner',
      enabled_methods: PAYMENT_METHODS.map(m => m.id),
      has_active_key: true,
    }
  }
  const { data, error } = await supabase.rpc('get_public_payment_config')
  if (error || !data) {
    return {
      mode: 'sandbox',
      enabled: true,
      merchant_name: 'CetakBanner',
      enabled_methods: PAYMENT_METHODS.map(m => m.id),
      has_active_key: true,
    }
  }
  return data
}

export async function createMidtransCharge(orderCode, method) {
  return callPaymentApi('/api/midtrans-charge', {
    method: 'POST',
    body: { order_code: orderCode, method },
  })
}

export async function checkMidtransPaymentStatus(orderCode) {
  return callPaymentApi('/api/midtrans-status', {
    method: 'POST',
    body: { order_code: orderCode, action: 'check' },
  })
}

export async function resetMidtransPaymentMethod(orderCode) {
  return callPaymentApi('/api/midtrans-status', {
    method: 'POST',
    body: { order_code: orderCode, action: 'reset_method' },
  })
}

export async function fetchAdminMidtransSettings() {
  return callPaymentApi('/api/midtrans-settings', { method: 'GET' })
}

export async function saveAdminMidtransSettings(settings) {
  return callPaymentApi('/api/midtrans-settings', {
    method: 'POST',
    body: { action: 'save', ...settings },
  })
}

export async function testAdminMidtransKey(mode, serverKey) {
  return callPaymentApi('/api/midtrans-settings', {
    method: 'POST',
    body: { action: 'test_key', mode, server_key: serverKey },
  })
}
