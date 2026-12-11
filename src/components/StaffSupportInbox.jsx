import { useState, useEffect, useRef, useMemo } from 'react'
import Icon from './Icons'
import { useAuth } from '../context/AuthContext'
import {
  TICKET_CATEGORIES,
  TICKET_STATUS_META,
  listTicketMessages,
  sendSupportMessage,
  updateSupportTicketStatus,
  markSupportTicketOpened,
  subscribeToTicketMessages,
} from '../lib/support'
import { formatDateTime } from '../lib/orderStatus'

const QUICK_REPLIES = [
  'Halo Kak! Ada yang bisa tim CetakBanner bantu hari ini?',
  'Pesanan Anda sedang diproses di antrean cetak kami ya Kak.',
  'Harga ukuran custom sudah kami setujui, silakan lanjut checkout di website.',
  'Pesanan sudah dikirim, mohon konfirmasi jika sudah sampai ya Kak!',
]

const STATUS_PRIORITY = { open: 0, answered: 1, closed: 2 }

function getDateKey(isoString) {
  if (!isoString) return 'Tanpa-Tanggal'
  const d = new Date(isoString)
  if (Number.isNaN(d.getTime())) return 'Tanpa-Tanggal'
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function formatDateHeader(dateKey) {
  if (!dateKey || dateKey === 'Tanpa-Tanggal') return 'Tanpa Tanggal'
  try {
    const [y, m, d] = dateKey.split('-').map(Number)
    const dt = new Date(y, m - 1, d)
    const todayKey = getDateKey(new Date().toISOString())
    const yesterdayKey = getDateKey(new Date(Date.now() - 86400000).toISOString())
    const full = dt.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    if (dateKey === todayKey) return `${full} (Hari Ini)`
    if (dateKey === yesterdayKey) return `${full} (Kemarin)`
    return full
  } catch {
    return dateKey
  }
}

export default function StaffSupportInbox({
  tickets = [],
  tableMissing = false,
  orders = [],
  search = '',
  onRefreshTickets,
  onSelectOrderInProduction,
  showToast,
}) {
  const { user, profile, isAdmin } = useAuth()
  const [filter, setFilter] = useState('all') // 'all' | 'open' | 'answered' | 'closed'
  const [sortBy, setSortBy] = useState('newest') // 'newest' | 'oldest' | 'needs_reply' | 'created_desc' | 'created_asc' | 'customer_az'
  const [dateRange, setDateRange] = useState('all') // 'all' | 'today' | '7d' | '30d' | 'custom'
  const [selectedDateKey, setSelectedDateKey] = useState('')
  const [dateField, setDateField] = useState('activity') // 'activity' (last_message_at) | 'created' (created_at)
  const [groupByDate, setGroupByDate] = useState(true)
  const [dateGroupOrder, setDateGroupOrder] = useState('desc') // 'desc' | 'asc'
  const [collapsedDates, setCollapsedDates] = useState({})

  const [selectedId, setSelectedId] = useState(null)
  const [messages, setMessages] = useState([])
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [sending, setSending] = useState(false)
  const bottomRef = useRef(null)

  const getTicketTimestampIso = (t) => (
    dateField === 'created'
      ? (t.created_at || t.last_message_at)
      : (t.last_message_at || t.created_at)
  )

  const availableDateKeys = useMemo(() => {
    const keys = new Set()
    for (const t of tickets) {
      keys.add(getDateKey(getTicketTimestampIso(t)))
    }
    return Array.from(keys).sort((a, b) => (dateGroupOrder === 'asc' ? a.localeCompare(b) : b.localeCompare(a)))
  }, [tickets, dateField, dateGroupOrder]) // eslint-disable-line react-hooks/exhaustive-deps

  const q = search.trim().toLowerCase()
  const todayKey = getDateKey(new Date().toISOString())

  const sortedTickets = useMemo(() => {
    const nowMs = Date.now()
    const filtered = tickets.filter(t => {
      if (filter !== 'all' && t.status !== filter) return false

      const iso = getTicketTimestampIso(t)
      const dKey = getDateKey(iso)
      const diffDays = (nowMs - new Date(iso || 0).getTime()) / 86400000
      if (dateRange === 'today' && dKey !== todayKey) return false
      if (dateRange === '7d' && diffDays > 7) return false
      if (dateRange === '30d' && diffDays > 30) return false
      if (dateRange === 'custom' && selectedDateKey && dKey !== selectedDateKey) return false

      if (!q) return true
      return (
        t.ticket_code?.toLowerCase().includes(q) ||
        t.user_name?.toLowerCase().includes(q) ||
        t.user_email?.toLowerCase().includes(q) ||
        t.order_code?.toLowerCase().includes(q) ||
        t.subject?.toLowerCase().includes(q)
      )
    })

    return [...filtered].sort((a, b) => {
      const aActivity = new Date(a.last_message_at || a.created_at || 0).getTime()
      const bActivity = new Date(b.last_message_at || b.created_at || 0).getTime()
      const aCreated = new Date(a.created_at || 0).getTime()
      const bCreated = new Date(b.created_at || 0).getTime()

      if (sortBy === 'oldest') return aActivity - bActivity
      if (sortBy === 'created_desc') return bCreated - aCreated
      if (sortBy === 'created_asc') return aCreated - bCreated
      if (sortBy === 'customer_az') {
        const cmp = (a.user_name || a.user_email || '').localeCompare(b.user_name || b.user_email || '', 'id')
        return cmp !== 0 ? cmp : bActivity - aActivity
      }
      if (sortBy === 'needs_reply') {
        const pa = STATUS_PRIORITY[a.status] ?? 9
        const pb = STATUS_PRIORITY[b.status] ?? 9
        if (pa !== pb) return pa - pb
        return bActivity - aActivity
      }
      return bActivity - aActivity // 'newest'
    })
  }, [tickets, filter, dateRange, selectedDateKey, dateField, todayKey, q, sortBy]) // eslint-disable-line react-hooks/exhaustive-deps

  const groupedByDate = useMemo(() => {
    const map = new Map()
    for (const t of sortedTickets) {
      const key = getDateKey(getTicketTimestampIso(t))
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(t)
    }
    return Array.from(map.entries()).sort((a, b) => (
      dateGroupOrder === 'asc' ? a[0].localeCompare(b[0]) : b[0].localeCompare(a[0])
    ))
  }, [sortedTickets, dateField, dateGroupOrder]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (selectedId && !sortedTickets.some(t => t.id === selectedId)) {
      setSelectedId(null)
    }
  }, [sortedTickets, selectedId])

  const selectedTicket = sortedTickets.find(t => t.id === selectedId) || null
  const linkedOrder = selectedTicket?.order_code
    ? orders.find(o => o.order_code === selectedTicket.order_code)
    : null

  const senderName = profile?.full_name || (isAdmin ? 'Admin CS' : 'Staff CS')
  const senderRole = isAdmin ? 'admin' : 'staff'

  useEffect(() => {
    if (!selectedTicket?.id) {
      setMessages([])
      return
    }
    let cancelled = false
    setLoadingMsgs(true)
    listTicketMessages(selectedTicket.id)
      .then(rows => {
        if (!cancelled) setMessages(rows)
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false)
      })

    const unsub = subscribeToTicketMessages(selectedTicket.id, async (msg) => {
      if (!msg) return
      setMessages(prev => (prev.some(m => m.id === msg.id) ? prev : [...prev, msg]))
      if (msg.sender_role === 'customer' && user?.id) {
        const updated = await markSupportTicketOpened(selectedTicket.id, user.id, senderName)
        if (updated) onRefreshTickets?.()
      }
    })

    return () => {
      cancelled = true
      unsub()
    }
  }, [selectedTicket?.id, user?.id, senderName, onRefreshTickets])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, selectedTicket?.id])

  const handleOpenTicket = async (ticket) => {
    setSelectedId(ticket.id)
    if (user?.id && !ticket.staff_opened_at) {
      const updated = await markSupportTicketOpened(ticket.id, user.id, senderName)
      if (updated) onRefreshTickets?.()
    }
  }

  const handleSend = async (e) => {
    e.preventDefault()
    if (!selectedTicket?.id || !replyText.trim() || sending || !user?.id) return
    setSending(true)
    try {
      const saved = await sendSupportMessage({
        ticketId: selectedTicket.id,
        senderId: user.id,
        senderName,
        senderRole,
        body: replyText.trim(),
      })
      setReplyText('')
      setMessages(prev => (prev.some(m => m.id === saved.id) ? prev : [...prev, saved]))
      onRefreshTickets?.()
    } catch (err) {
      showToast?.(err.message || 'Gagal mengirim balasan.')
    } finally {
      setSending(false)
    }
  }

  const handleStatusChange = async (status) => {
    if (!selectedTicket?.id) return
    try {
      await updateSupportTicketStatus(selectedTicket.id, status)
      onRefreshTickets?.()
      showToast?.(`Tiket #${selectedTicket.ticket_code} → ${TICKET_STATUS_META[status]?.label || status}`)
    } catch (err) {
      showToast?.(err.message || 'Gagal ubah status tiket.')
    }
  }

  if (tableMissing) {
    return (
      <div className="empty-state">
        <Icon name="alertTriangle" size="xl" />
        <h3>Database Customer Service Belum Disiapkan</h3>
        <p>
          Jalankan file <code>supabase/notifications_and_cs_setup.sql</code> di Supabase SQL Editor untuk mengaktifkan Live Chat CS.
        </p>
      </div>
    )
  }

  const openCount = tickets.filter(t => t.status === 'open').length

  const renderTicketRow = (t) => {
    const st = TICKET_STATUS_META[t.status] || TICKET_STATUS_META.open
    const catLabel = TICKET_CATEGORIES.find(c => c.key === t.category)?.label || t.category
    return (
      <div
        key={t.id}
        className={`staff-clean-row ${selectedTicket?.id === t.id ? 'selected' : ''} ${t.status === 'open' ? 'urgent' : ''}`}
        onClick={() => handleOpenTicket(t)}
      >
        <div className="staff-clean-thumb" style={{ color: t.status === 'open' ? '#f59e0b' : 'var(--accent-light)' }}>
          <Icon name="messageCircle" size="md" />
        </div>
        <div className="staff-clean-info">
          <div className="staff-clean-line1">
            <strong className="staff-clean-code">#{t.ticket_code}</strong>
            <span className="staff-clean-name">{t.user_name || t.user_email || 'Pelanggan'}</span>
            <span className={`badge badge-sm ${st.badge}`}>{st.label}</span>
            {t.status === 'open' && !t.staff_opened_at && (
              <span className="badge badge-sm badge-red">Belum dibuka</span>
            )}
            {t.order_code && <span className="badge badge-sm badge-purple">#{t.order_code}</span>}
          </div>
          <div className="staff-clean-line2">
            <span><strong>{t.subject}</strong></span>
            <span>•</span>
            <span>{catLabel}</span>
            <span>•</span>
            <span>{formatDateTime(getTicketTimestampIso(t))}</span>
          </div>
          {t.last_message && (
            <div className="staff-clean-note" style={{ color: 'var(--text-secondary)', borderColor: 'transparent', paddingLeft: 0 }}>
              <span>{t.last_sender_role !== 'customer' ? 'CS: ' : ''}{t.last_message}</span>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      {/* Status + Sort + Date Filter/Grouping Toolbar */}
      <div className="cs-staff-toolbar">
        <div className="cs-staff-toolbar-row">
          <div className="staff-date-pills">
            {[
              ['all', `Semua (${tickets.length})`],
              ['open', `Butuh Balasan (${openCount})`],
              ['answered', `Dibalas (${tickets.filter(t => t.status === 'answered').length})`],
              ['closed', `Selesai (${tickets.filter(t => t.status === 'closed').length})`],
            ].map(([key, lbl]) => (
              <button
                key={key}
                type="button"
                className={`staff-date-pill ${filter === key ? 'active' : ''}`}
                onClick={() => setFilter(key)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="cs-sort-controls">
            <label className="cs-sort-field">
              <span>Urutkan:</span>
              <select className="form-input" value={sortBy} onChange={e => setSortBy(e.target.value)}>
                <option value="newest">Chat Terbaru</option>
                <option value="oldest">Chat Terlama</option>
                <option value="needs_reply">Prioritas Belum Dibalas</option>
                <option value="created_desc">Tiket Terbaru Dibuat</option>
                <option value="created_asc">Tiket Terlama Dibuat</option>
                <option value="customer_az">Nama Pelanggan (A–Z)</option>
              </select>
            </label>
          </div>
        </div>

        <div className="cs-staff-toolbar-row">
          <div className="staff-date-pills">
            <span className="staff-date-filter-label">
              <Icon name="calendar" size="sm" /> Filter Tanggal:
            </span>
            {[
              ['all', 'Semua'],
              ['today', 'Hari Ini'],
              ['7d', '7 Hari'],
              ['30d', '30 Hari'],
            ].map(([key, lbl]) => (
              <button
                key={key}
                type="button"
                className={`staff-date-pill ${dateRange === key ? 'active' : ''}`}
                onClick={() => {
                  setDateRange(key)
                  if (key !== 'custom') setSelectedDateKey('')
                }}
              >
                {lbl}
              </button>
            ))}
            <input
              type="date"
              className="form-input cs-date-picker"
              value={selectedDateKey}
              title="Pilih tanggal spesifik"
              onChange={e => {
                const v = e.target.value
                setSelectedDateKey(v)
                setDateRange(v ? 'custom' : 'all')
              }}
            />
            {availableDateKeys.slice(0, 4).map(dk => (
              <button
                key={dk}
                type="button"
                className={`staff-date-pill ${dateRange === 'custom' && selectedDateKey === dk ? 'active' : ''}`}
                onClick={() => {
                  setSelectedDateKey(dk)
                  setDateRange('custom')
                }}
              >
                {dk}
              </button>
            ))}
          </div>

          <div className="cs-sort-controls">
            <label className="cs-sort-field">
              <span>Tanggal berdasar:</span>
              <select className="form-input" value={dateField} onChange={e => setDateField(e.target.value)}>
                <option value="activity">Aktivitas Terakhir</option>
                <option value="created">Tanggal Dibuat</option>
              </select>
            </label>
            <button
              type="button"
              className={`staff-date-pill ${groupByDate ? 'active' : ''}`}
              onClick={() => setGroupByDate(v => !v)}
              title="Kelompokkan daftar chat berdasarkan tanggal"
            >
              <Icon name="folder" size="sm" /> Grup Tanggal
            </button>
            {groupByDate && (
              <button
                type="button"
                className="staff-date-pill active"
                onClick={() => setDateGroupOrder(d => (d === 'desc' ? 'asc' : 'desc'))}
                title="Ubah urutan grup tanggal (Terbaru vs Terlama)"
              >
                {dateGroupOrder === 'desc' ? 'Tanggal: Terbaru ↓' : 'Tanggal: Terlama ↑'}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="staff-ws-split">
        {/* Left: Ticket Queue */}
        <div className="staff-ws-queue">
          {sortedTickets.length === 0 ? (
            <div className="empty-state" style={{ margin: 0 }}>
              <Icon name="messageCircle" size="xl" />
              <h3>Tidak Ada Chat yang Cocok</h3>
              <p>Ubah filter status/tanggal atau tunggu pesan masuk dari pelanggan.</p>
            </div>
          ) : groupByDate ? (
            groupedByDate.map(([dateKey, dayTickets]) => {
              const isCollapsed = Boolean(collapsedDates[dateKey])
              return (
                <div key={dateKey} className="staff-date-group" style={{ marginBottom: 12 }}>
                  <div
                    className="staff-date-header"
                    onClick={() => setCollapsedDates(prev => ({ ...prev, [dateKey]: !prev[dateKey] }))}
                  >
                    <div className="staff-date-header-left">
                      <div className="staff-date-folder-badge">
                        <Icon name="calendar" size="sm" />
                        <span>{dateKey}</span>
                      </div>
                      <div>
                        <h3 className="staff-date-title">{formatDateHeader(dateKey)}</h3>
                        <p className="staff-date-sub">
                          {dayTickets.length} Percakapan • {dayTickets.filter(t => t.status === 'open').length} Menunggu Balasan
                        </p>
                      </div>
                    </div>
                    <button type="button" className="staff-collapse-btn">
                      <Icon name="chevronDown" size="sm" />
                    </button>
                  </div>

                  {!isCollapsed && (
                    <div className="staff-date-orders-list" style={{ padding: 12, gap: 10 }}>
                      {dayTickets.map(renderTicketRow)}
                    </div>
                  )}
                </div>
              )
            })
          ) : (
            <div className="staff-clean-list">
              {sortedTickets.map(renderTicketRow)}
            </div>
          )}
        </div>

        {/* Right: Live CS Chat Thread Inspector */}
        <div className="staff-ws-inspector">
          {!selectedTicket ? (
            <div className="staff-inspector-empty">
              <Icon name="messageCircle" size="xl" />
              <h4>Pilih Percakapan</h4>
              <p>Klik tiket pelanggan di sebelah kiri untuk membaca detail dan membalas pesan secara langsung.</p>
            </div>
          ) : (
            <div className="staff-inspector-card cs-staff-chat-card">
              <div className="staff-insp-head">
                <div>
                  <div className="staff-insp-code-row">
                    <strong>#{selectedTicket.ticket_code}</strong>
                    <span className={`badge badge-sm ${(TICKET_STATUS_META[selectedTicket.status] || TICKET_STATUS_META.open).badge}`}>
                      {(TICKET_STATUS_META[selectedTicket.status] || TICKET_STATUS_META.open).label}
                    </span>
                  </div>
                  <div className="staff-insp-drive-path">
                    {selectedTicket.user_name || 'Pelanggan'} ({selectedTicket.user_email || '—'})
                  </div>
                </div>
                <div className="staff-insp-head-right">
                  {selectedTicket.status !== 'closed' ? (
                    <button type="button" className="btn btn-green btn-sm" onClick={() => handleStatusChange('closed')}>
                      <Icon name="checkCircle" size="sm" /> Selesai
                    </button>
                  ) : (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleStatusChange('open')}>
                      Buka Lagi
                    </button>
                  )}
                </div>
              </div>

              <div className="cs-staff-subject-box">
                <strong>{selectedTicket.subject}</strong>
                {linkedOrder && onSelectOrderInProduction && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onSelectOrderInProduction(linkedOrder)}
                  >
                    <Icon name="printer" size="sm" />
                    Pesanan #{linkedOrder.order_code} ({linkedOrder.width_cm}×{linkedOrder.height_cm} cm)
                  </button>
                )}
              </div>

              <div className="cs-messages-scroll staff-mode">
                {loadingMsgs ? (
                  <div className="cs-loading-msg">Memuat percakapan...</div>
                ) : messages.length === 0 ? (
                  <div className="cs-loading-msg">Belum ada pesan.</div>
                ) : (
                  messages.map(m => {
                    const isStaffMsg = m.sender_role === 'staff' || m.sender_role === 'admin'
                    return (
                      <div key={m.id} className={`cs-msg-row ${isStaffMsg ? 'mine' : 'theirs'}`}>
                        <div className="cs-msg-bubble">
                          <div className="cs-msg-sender">
                            {isStaffMsg ? `${m.sender_name || 'CS'} (Tim)` : (selectedTicket.user_name || 'Pelanggan')}
                          </div>
                          <div className="cs-msg-text">{m.body}</div>
                          <div className="cs-msg-time">{formatDateTime(m.created_at)}</div>
                        </div>
                      </div>
                    )
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <div className="cs-quick-replies">
                {QUICK_REPLIES.map((qr, idx) => (
                  <button key={idx} type="button" className="cs-quick-reply-chip" onClick={() => setReplyText(qr)}>
                    {qr}
                  </button>
                ))}
              </div>

              <form className="cs-reply-bar" onSubmit={handleSend}>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Tulis balasan ke pelanggan (otomatis kirim notifikasi)..."
                  value={replyText}
                  onChange={e => setReplyText(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-sm cs-send-btn"
                  disabled={sending || !replyText.trim()}
                >
                  <Icon name="send" size="sm" />
                  Kirim
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
