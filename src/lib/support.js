import { supabase } from './supabase'

function isMissingRelation(error) {
  const msg = error?.message || String(error || '')
  return error?.code === '42P01' || error?.code === 'PGRST205' || /does not exist|Could not find the table/i.test(msg)
}

export const TICKET_CATEGORIES = [
  { key: 'order', label: 'Tanya Pesanan' },
  { key: 'custom_price', label: 'Ukuran Custom & Harga' },
  { key: 'promo', label: 'Promo / Diskon Sale' },
  { key: 'complaint', label: 'Kendala / Komplain' },
  { key: 'general', label: 'Pertanyaan Umum' },
]

export const TICKET_STATUS_META = {
  open: { label: 'Menunggu Balasan', badge: 'badge-yellow' },
  answered: { label: 'Dibalas CS', badge: 'badge-green' },
  closed: { label: 'Selesai', badge: 'badge-blue' },
}

/* =====================================================================
   CROSS-DEVICE NOTIFICATIONS
   ===================================================================== */

export async function listMyNotifications(userId) {
  if (!userId) return { items: [], readIds: new Set(), tableMissing: false }

  const [{ data: notifs, error: nErr }, { data: reads, error: rErr }] = await Promise.all([
    supabase
      .from('notifications')
      .select('*')
      .or(`user_id.eq.${userId},user_id.is.null`)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('notification_reads')
      .select('notification_id')
      .eq('user_id', userId),
  ])

  if (nErr || rErr) {
    if (isMissingRelation(nErr) || isMissingRelation(rErr)) {
      return { items: [], readIds: new Set(), tableMissing: true }
    }
    throw new Error((nErr || rErr).message || 'Gagal memuat notifikasi')
  }

  return {
    items: notifs || [],
    readIds: new Set((reads || []).map(r => r.notification_id)),
    tableMissing: false,
  }
}

export async function markNotificationRead(notificationId, userId) {
  if (!notificationId || !userId) return
  await supabase
    .from('notification_reads')
    .upsert(
      { notification_id: notificationId, user_id: userId, read_at: new Date().toISOString() },
      { onConflict: 'notification_id,user_id' }
    )
}

export async function markAllNotificationsRead(notificationIds, userId) {
  if (!notificationIds?.length || !userId) return
  const nowIso = new Date().toISOString()
  const rows = notificationIds.map(id => ({
    notification_id: id,
    user_id: userId,
    read_at: nowIso,
  }))
  await supabase
    .from('notification_reads')
    .upsert(rows, { onConflict: 'notification_id,user_id' })
}

export async function createUserNotification({
  userId = null, // null = Storewide Promo / Sale broadcast
  type = 'system',
  title,
  message,
  link = null,
  meta = {},
  createdBy = null,
}) {
  const { data, error } = await supabase
    .from('notifications')
    .insert({
      user_id: userId,
      type,
      title: String(title || '').trim(),
      message: String(message || '').trim(),
      link: link || null,
      meta: meta || {},
      created_by: createdBy,
    })
    .select()
    .single()

  if (error) {
    if (isMissingRelation(error)) {
      throw new Error('Tabel notifications belum dibuat. Jalankan supabase/notifications_and_cs_setup.sql di Supabase SQL Editor.')
    }
    throw new Error(error.message || 'Gagal mengirim notifikasi')
  }
  return data
}

export async function listBroadcastPromos() {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .is('user_id', null)
    .order('created_at', { ascending: false })
    .limit(30)

  if (error) {
    if (isMissingRelation(error)) return { items: [], tableMissing: true }
    throw new Error(error.message || 'Gagal memuat riwayat promo')
  }
  return { items: data || [], tableMissing: false }
}

export async function deleteNotificationById(notificationId) {
  const { error } = await supabase
    .from('notifications')
    .delete()
    .eq('id', notificationId)
  if (error) throw new Error(error.message || 'Gagal menghapus notifikasi')
}

export function subscribeToMyNotifications(userId, onChange) {
  if (!userId) return () => {}
  const channel = supabase
    .channel(`notifications-sync-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, (payload) => {
      const rec = payload.new || payload.old
      if (!rec || rec.user_id === null || rec.user_id === userId) {
        onChange('notification', payload)
      }
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notification_reads', filter: `user_id=eq.${userId}` }, () => {
      onChange('read')
    })
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}


/* =====================================================================
   LIVE CUSTOMER SERVICE TICKETS & CHAT MESSAGES
   ===================================================================== */

export async function listMySupportTickets(userId) {
  if (!userId) return { items: [], tableMissing: false }
  const { data, error } = await supabase
    .from('support_tickets')
    .select('*')
    .eq('user_id', userId)
    .order('last_message_at', { ascending: false })

  if (error) {
    if (isMissingRelation(error)) return { items: [], tableMissing: true }
    throw new Error(error.message || 'Gagal memuat riwayat Customer Service')
  }
  return { items: data || [], tableMissing: false }
}

export async function listAllSupportTickets() {
  const { data, error } = await supabase
    .from('support_tickets')
    .select('*')
    .order('last_message_at', { ascending: false })

  if (error) {
    if (isMissingRelation(error)) return { items: [], tableMissing: true }
    throw new Error(error.message || 'Gagal memuat antrean Customer Service')
  }
  return { items: data || [], tableMissing: false }
}

export async function listTicketMessages(ticketId) {
  if (!ticketId) return []
  const { data, error } = await supabase
    .from('support_messages')
    .select('*')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: true })

  if (error) {
    if (isMissingRelation(error)) return []
    throw new Error(error.message || 'Gagal memuat pesan chat')
  }
  return data || []
}

export async function createSupportTicket({
  userId,
  userName,
  userEmail,
  orderCode = '',
  category = 'general',
  subject,
  firstMessage,
  senderRole = 'customer',
}) {
  const cleanSubject = String(subject || '').trim() || 'Pertanyaan Customer Service'
  const cleanMsg = String(firstMessage || '').trim()
  if (!cleanMsg) throw new Error('Tulis pesan terlebih dahulu.')

  const { data: ticket, error: tErr } = await supabase
    .from('support_tickets')
    .insert({
      user_id: userId,
      user_name: userName || 'Pelanggan',
      user_email: userEmail || '',
      order_code: orderCode?.trim() || null,
      category,
      subject: cleanSubject,
      status: 'open',
      last_message: cleanMsg.slice(0, 220),
      last_sender_role: senderRole,
    })
    .select()
    .single()

  if (tErr) {
    if (isMissingRelation(tErr)) {
      throw new Error('Tabel Customer Service belum dibuat. Jalankan supabase/notifications_and_cs_setup.sql di Supabase SQL Editor.')
    }
    throw new Error(tErr.message || 'Gagal membuat tiket bantuan')
  }

  const { data: msg, error: mErr } = await supabase
    .from('support_messages')
    .insert({
      ticket_id: ticket.id,
      sender_id: userId,
      sender_name: userName || 'Pelanggan',
      sender_role: senderRole,
      body: cleanMsg,
    })
    .select()
    .single()

  if (mErr) throw new Error(mErr.message || 'Tiket dibuat, namun gagal mengirim pesan pertama')
  return { ticket, firstMessage: msg }
}

export async function sendSupportMessage({
  ticketId,
  senderId,
  senderName,
  senderRole = 'customer',
  body,
}) {
  const cleanBody = String(body || '').trim()
  if (!cleanBody) throw new Error('Pesan tidak boleh kosong.')

  const { data, error } = await supabase
    .from('support_messages')
    .insert({
      ticket_id: ticketId,
      sender_id: senderId,
      sender_name: senderName || (senderRole === 'customer' ? 'Pelanggan' : 'Customer Service'),
      sender_role: senderRole,
      body: cleanBody,
    })
    .select()
    .single()

  if (error) throw new Error(error.message || 'Gagal mengirim pesan')
  return data
}

export async function updateSupportTicketStatus(ticketId, status) {
  const { data, error } = await supabase
    .from('support_tickets')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', ticketId)
    .select()
    .single()
  if (error) throw new Error(error.message || 'Gagal mengubah status tiket')
  return data
}

export async function markSupportTicketOpened(ticketId, staffId, staffName) {
  if (!ticketId || !staffId) return null
  const nowIso = new Date().toISOString()
  const { data, error } = await supabase
    .from('support_tickets')
    .update({
      staff_opened_at: nowIso,
      handled_by_id: staffId,
      handled_by_name: String(staffName || 'Tim Customer Service').trim(),
      updated_at: nowIso,
    })
    .eq('id', ticketId)
    .select()
    .single()

  // Ignore missing-column error if user hasn't re-run SQL migration yet
  if (error) {
    const msg = error?.message || ''
    if (error?.code === '42703' || error?.code === 'PGRST204' || /column|schema cache/i.test(msg)) {
      return null
    }
    return null
  }
  return data
}

export function subscribeToSupportTickets(filterUserId, onChange) {
  const opts = filterUserId
    ? { event: '*', schema: 'public', table: 'support_tickets', filter: `user_id=eq.${filterUserId}` }
    : { event: '*', schema: 'public', table: 'support_tickets' }

  const channel = supabase
    .channel(`support-tickets-${filterUserId || 'all'}`)
    .on('postgres_changes', opts, onChange)
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}

export function subscribeToTicketMessages(ticketId, onNewMessage) {
  if (!ticketId) return () => {}
  const channel = supabase
    .channel(`support-msgs-${ticketId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_messages', filter: `ticket_id=eq.${ticketId}` }, (payload) => {
      onNewMessage(payload.new)
    })
    .subscribe()
  return () => { supabase.removeChannel(channel) }
}

/**
 * Staff / Admin: fetches registered/logged-in user accounts from Supabase (`auth.users` via RPC)
 * merged with customer records from `orders` & `support_tickets` as safe fallback.
 */
export async function listKnownUsersForCoupons() {
  const byKey = new Map()
  const upsertUser = ({ userId, email, fullName, lastSeenAt, source }) => {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanId = userId || null
    const mapKey = cleanId || cleanEmail
    if (!mapKey) return
    const prev = byKey.get(mapKey)
    if (!prev) {
      byKey.set(mapKey, {
        userId: cleanId,
        email: String(email || '').trim(),
        fullName: String(fullName || '').trim() || cleanEmail.split('@')[0] || 'Pelanggan',
        lastSeenAt: lastSeenAt || null,
        source: source || 'db',
      })
    } else if (!prev.fullName && fullName) {
      prev.fullName = String(fullName).trim()
    }
  }

  let hasAuthRpc = false
  try {
    const { data, error } = await supabase.rpc('list_registered_users')
    if (!error && Array.isArray(data)) {
      hasAuthRpc = true
      for (const row of data) {
        upsertUser({
          userId: row.user_id,
          email: row.email,
          fullName: row.full_name,
          lastSeenAt: row.last_sign_in_at || row.created_at,
          source: 'auth',
        })
      }
    }
  } catch { /* fallback below if RPC not yet deployed */ }

  // Merge customers from orders & CS tickets so contacts appear even before running SQL RPC
  try {
    const [{ data: orderRows }, { data: ticketRows }] = await Promise.all([
      supabase.from('orders').select('user_id, contact, created_at').order('created_at', { ascending: false }).limit(200),
      supabase.from('support_tickets').select('user_id, user_name, user_email, created_at').order('created_at', { ascending: false }).limit(200),
    ])
    for (const o of orderRows || []) {
      const c = o.contact || {}
      upsertUser({
        userId: o.user_id,
        email: c.email,
        fullName: c.full_name,
        lastSeenAt: o.created_at,
        source: 'order',
      })
    }
    for (const t of ticketRows || []) {
      upsertUser({
        userId: t.user_id,
        email: t.user_email,
        fullName: t.user_name,
        lastSeenAt: t.created_at,
        source: 'cs',
      })
    }
  } catch { /* ignore */ }

  const list = Array.from(byKey.values()).sort((a, b) => {
    const ta = new Date(a.lastSeenAt || 0).getTime()
    const tb = new Date(b.lastSeenAt || 0).getTime()
    return tb - ta
  })

  return { users: list, hasAuthRpc }
}
