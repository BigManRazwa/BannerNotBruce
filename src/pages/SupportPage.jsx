import { useState, useEffect, useRef, useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import Icon from '../components/Icons'
import { useAuth } from '../context/AuthContext'
import { useOrder, formatIDR } from '../context/OrderContext'
import { useNotifications } from '../context/NotificationContext'
import { listMyOrders, getCachedMyOrders } from '../lib/orders'
import {
  TICKET_CATEGORIES,
  TICKET_STATUS_META,
  listTicketMessages,
  createSupportTicket,
  sendSupportMessage,
  updateSupportTicketStatus,
  subscribeToTicketMessages,
} from '../lib/support'
import {
  ORDER_STAGES,
  STATUS_META,
  stageIndex,
  formatDateTime,
} from '../lib/orderStatus'

const CATEGORY_CARDS = [
  { key: 'order', icon: 'printer', title: 'Status Pesanan', desc: 'Cek cetak, finishing, atau kurir' },
  { key: 'custom_price', icon: 'ruler', title: 'Ukuran & Harga Custom', desc: 'Diskusi dimensi atau revisi ukuran' },
  { key: 'promo', icon: 'tag', title: 'Promo & Sale', desc: 'Tanya diskon & order grosir' },
  { key: 'complaint', icon: 'alertTriangle', title: 'Kendala / Komplain', desc: 'Kendala hasil cetak atau paket' },
  { key: 'general', icon: 'messageCircle', title: 'Pertanyaan Umum', desc: 'Material, grommet, & file desain' },
]

const QUICK_PROMPT_CHIPS = [
  'Kapan selesai dicetak?',
  'Bisa kirim hari ini?',
  'Minta info ukuran & bahan',
  'Minta invoice pesanan',
]

function getLocalDateKey(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function formatCompactDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const key = getLocalDateKey(iso)
  const todayKey = getLocalDateKey(new Date().toISOString())
  const yestKey = getLocalDateKey(new Date(Date.now() - 86400000).toISOString())
  if (key === todayKey) {
    return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  }
  if (key === yestKey) return 'Kemarin'
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

function formatDateDivider(iso) {
  if (!iso) return 'HARI INI'
  const key = getLocalDateKey(iso)
  const todayKey = getLocalDateKey(new Date().toISOString())
  if (key === todayKey) {
    return `HARI INI, ${new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase()}`
  }
  return new Date(iso).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).toUpperCase()
}

export default function SupportPage() {
  const location = useLocation()
  const { user, profile } = useAuth()
  const { siteText } = useOrder()
  const {
    myTickets,
    csMissingTable,
    refreshMyTickets,
  } = useNotifications()

  const [mode, setMode] = useState('auto') // 'auto' | 'chat' | 'new'
  const [selectedTicketId, setSelectedTicketId] = useState(null)
  const [filterStatus, setFilterStatus] = useState('all')
  const [sortBy, setSortBy] = useState('newest')
  const [search, setSearch] = useState('')

  const [messages, setMessages] = useState([])
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [myOrders, setMyOrders] = useState(() => getCachedMyOrders(user?.id) || [])

  // Compose new topic state
  const [category, setCategory] = useState('order')
  const [orderCode, setOrderCode] = useState('')
  const [subject, setSubject] = useState('')
  const [firstMsg, setFirstMsg] = useState('')
  const [chatInput, setChatInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const searchInputRef = useRef(null)
  const bottomRef = useRef(null)

  // Press `/` shortcut to focus ticket search quickly (like image reference)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Handle query params or router state deep-links
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const queryTicket = params.get('ticket')
    const queryNew = params.get('new')
    const queryOrder = params.get('order')
    const queryCategory = params.get('category')
    const querySubject = params.get('subject')
    const st = location.state || {}

    if (queryTicket || st.ticketId) {
      setSelectedTicketId(queryTicket || st.ticketId)
      setMode('chat')
      setError('')
      return
    }

    if (queryNew || queryOrder || st.newTopic || st.orderCode || st.category || st.subject) {
      const resolvedOrder = queryOrder || st.orderCode || ''
      const resolvedCat = queryCategory || st.category || (resolvedOrder ? 'order' : 'general')
      const resolvedSubj = querySubject || st.subject || (resolvedOrder ? `Pertanyaan Pesanan #${resolvedOrder}` : '')
      setCategory(resolvedCat)
      setOrderCode(resolvedOrder)
      setSubject(resolvedSubj)
      setMode('new')
      setError('')
    }
  }, [location.state, location.search])

  // Load customer orders for the right-hand Detail Pesanan proof rail
  useEffect(() => {
    if (!user?.id) return
    listMyOrders(user.id, {
      onThumbnailsReady: (urlMap) => {
        setMyOrders(prev => prev.map(r => (
          r.design_path && urlMap[r.design_path] ? { ...r, thumbnail_url: urlMap[r.design_path] } : r
        )))
      },
    })
      .then(rows => setMyOrders(rows || []))
      .catch(() => {})
  }, [user?.id])

  const counts = useMemo(() => ({
    all: myTickets.length,
    open: myTickets.filter(t => t.status === 'open').length,
    answered: myTickets.filter(t => t.status === 'answered').length,
    closed: myTickets.filter(t => t.status === 'closed').length,
  }), [myTickets])

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = myTickets.filter(t => {
      if (filterStatus !== 'all' && t.status !== filterStatus) return false
      if (!q) return true
      return (
        t.ticket_code?.toLowerCase().includes(q) ||
        t.subject?.toLowerCase().includes(q) ||
        t.order_code?.toLowerCase().includes(q) ||
        t.last_message?.toLowerCase().includes(q)
      )
    })

    return [...list].sort((a, b) => {
      const ta = new Date(a.last_message_at || a.created_at || 0).getTime()
      const tb = new Date(b.last_message_at || b.created_at || 0).getTime()
      return sortBy === 'oldest' ? ta - tb : tb - ta
    })
  }, [myTickets, filterStatus, search, sortBy])

  useEffect(() => {
    if (!user || mode === 'new') return
    if (filteredTickets.length === 0) {
      if (myTickets.length === 0 && mode === 'auto') setMode('new')
      return
    }
    if (!filteredTickets.some(t => t.id === selectedTicketId)) {
      setSelectedTicketId(filteredTickets[0].id)
      setMode('chat')
    }
  }, [user, mode, myTickets.length, filteredTickets, selectedTicketId])

  const selectedTicket = myTickets.find(t => t.id === selectedTicketId) || null
  const showingNewForm = mode === 'new' || (!selectedTicket && myTickets.length === 0)

  // Only attach an order when the active ticket/draft explicitly links one
  const attachedOrderCode = showingNewForm ? orderCode : (selectedTicket?.order_code || '')
  const inspectedOrder = useMemo(() => {
    if (!attachedOrderCode) return null
    return myOrders.find(o => o.order_code === attachedOrderCode) || null
  }, [myOrders, attachedOrderCode])

  useEffect(() => {
    if (showingNewForm || !selectedTicket?.id) {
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

    const unsub = subscribeToTicketMessages(selectedTicket.id, (newMsg) => {
      if (!newMsg) return
      setMessages(prev => (prev.some(m => m.id === newMsg.id) ? prev : [...prev, newMsg]))
    })

    return () => {
      cancelled = true
      unsub()
    }
  }, [showingNewForm, selectedTicket?.id])

  useEffect(() => {
    if (!showingNewForm) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages.length, showingNewForm, selectedTicket?.id])

  const customerName = profile?.full_name || user?.email?.split('@')[0] || 'Pelanggan'
  const waNumber = (siteText?.phone || '0812-BANNER-ID').replace(/\D/g, '').replace(/^0/, '62')

  const handleCreateTicket = async (e) => {
    e.preventDefault()
    if (!user?.id || sending) return
    setSending(true)
    setError('')
    try {
      const catLabel = TICKET_CATEGORIES.find(c => c.key === category)?.label || 'Bantuan'
      const autoSubject = subject.trim() || (orderCode ? `${catLabel} (#${orderCode})` : catLabel)
      const { ticket, firstMessage } = await createSupportTicket({
        userId: user.id,
        userName: customerName,
        userEmail: user.email,
        orderCode,
        category,
        subject: autoSubject,
        firstMessage: firstMsg,
        senderRole: 'customer',
      })
      setSubject('')
      setOrderCode('')
      setFirstMsg('')
      await refreshMyTickets()
      setSelectedTicketId(ticket.id)
      setMessages([firstMessage])
      setMode('chat')
    } catch (err) {
      setError(err.message || 'Gagal mengirim pesan.')
    } finally {
      setSending(false)
    }
  }

  const handleSendReply = async (e) => {
    e?.preventDefault?.()
    if (!user?.id || !selectedTicket?.id || !chatInput.trim() || sending) return
    const text = chatInput.trim()
    setSending(true)
    setError('')
    try {
      const saved = await sendSupportMessage({
        ticketId: selectedTicket.id,
        senderId: user.id,
        senderName: customerName,
        senderRole: 'customer',
        body: text,
      })
      setChatInput('')
      setMessages(prev => (prev.some(m => m.id === saved.id) ? prev : [...prev, saved]))
      refreshMyTickets()
    } catch (err) {
      setError(err.message || 'Gagal mengirim pesan.')
    } finally {
      setSending(false)
    }
  }

  const handleCloseOrReopen = async (nextStatus) => {
    if (!selectedTicket) return
    try {
      await updateSupportTicketStatus(selectedTicket.id, nextStatus)
      await refreshMyTickets()
    } catch (err) {
      setError(err.message || 'Gagal memperbarui status tiket.')
    }
  }

  // Right rail production progress & handler state calculation
  const inspIdx = inspectedOrder ? stageIndex(inspectedOrder.status) : 0
  const inspCompleted = inspectedOrder?.status === 'completed'
  const inspCancelled = inspectedOrder?.status === 'cancelled'
  const inspDoneSteps = inspCompleted ? ORDER_STAGES.length : Math.min(Math.max(inspIdx + 1, 1), ORDER_STAGES.length)
  const eventFor = (key) => inspectedOrder?.order_events?.slice().reverse().find(e => e.status === key)

  const activeCategoryKey = showingNewForm ? category : (selectedTicket?.category || 'general')
  const activeCategoryLabel = TICKET_CATEGORIES.find(c => c.key === activeCategoryKey)?.label || 'Pertanyaan Umum'
  const ticketShortStatus = showingNewForm
    ? 'Draf Baru'
    : selectedTicket?.status === 'answered'
      ? 'Dibalas CS'
      : selectedTicket?.status === 'closed'
        ? 'Selesai'
        : 'Menunggu'

  const lastStaffMsg = useMemo(
    () => [...messages].reverse().find(m => m.sender_role === 'staff' || m.sender_role === 'admin') || null,
    [messages]
  )
  const isWaitingForHandler = showingNewForm
    || !selectedTicket
    || (selectedTicket.status === 'open' && !selectedTicket.staff_opened_at)

  const activeHandlerName = !isWaitingForHandler
    ? (selectedTicket?.handled_by_name || lastStaffMsg?.sender_name || 'Tim CetakBanner')
    : ''
  const activeHandlerInitials = activeHandlerName
    ? activeHandlerName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(w => w[0].toUpperCase())
        .join('')
    : 'CS'
  const activeHandlerSub = isWaitingForHandler
    ? (showingNewForm ? 'Menunggu tiket dikirim' : 'Belum dibuka oleh tim CS')
    : selectedTicket?.status === 'open' && selectedTicket?.staff_opened_at
      ? 'Sedang memeriksa pesan'
      : selectedTicket?.status === 'closed'
        ? 'Percakapan selesai'
        : 'Tim Customer Care'

  return (
    <div className="page active">
      <div className="container-wide cs-wb-container">
        {/* Top Open Editorial Concierge Header (matches website dark + electric violet aesthetic) */}
        <header className="cs-wb-top-header">
          <div>
            <div className="cs-wb-eyebrow">
              <span className="cs-online-dot" />
              ONLINE · RATA-RATA BALAS &lt; 5 MENIT · 08.00–21.00 WIB
            </div>
            <h1 className="cs-wb-headline">
              Ada yang bisa<br />
              <span>kami bantu cetak?</span>
            </h1>
          </div>

          <div className="cs-wb-header-right">
            <div className="cs-wb-team-pill">
              <div className="cs-team-avatars" aria-hidden="true">
                <span className="av v1">CS</span>
                <span className="av v2">PR</span>
                <span className="av v3">DS</span>
              </div>
              <div className="cs-team-caption">
                <strong>Tim desain &amp; produksi</strong>
                <span>siap membantu sekarang</span>
              </div>
            </div>

            {waNumber && (
              <a
                href={`https://wa.me/${waNumber}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
              >
                <Icon name="phone" size="sm" /> WhatsApp
              </a>
            )}
            {user && !csMissingTable && (
              <Link
                to="/bantuan?new=1"
                className="btn btn-primary btn-sm"
                onClick={() => { setError(''); setMode('new') }}
              >
                <Icon name="plus" size="sm" /> Topik Baru
              </Link>
            )}
          </div>
        </header>

        {!user ? (
          <div className="cs-guest-card">
            <div className="cs-guest-badge">
              <Icon name="messageCircle" size="xl" />
            </div>
            <h3>Masuk untuk Mulai Percakapan</h3>
            <p>
              Masuk ke akun Anda agar percakapan dan status pesanan dapat dilihat bersamaan di semua perangkat Anda.
            </p>
            <div className="cs-guest-actions">
              <Link
                to="/login?from=/bantuan"
                state={{ from: '/bantuan' }}
                className="btn btn-primary"
              >
                Masuk / Daftar Akun
              </Link>
              {waNumber && (
                <a href={`https://wa.me/${waNumber}`} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
                  <Icon name="phone" size="sm" /> Hubungi via WhatsApp
                </a>
              )}
            </div>
          </div>
        ) : csMissingTable ? (
          <div className="empty-state">
            <Icon name="alertTriangle" size="xl" />
            <h3>Live Chat Belum Diaktifkan</h3>
            <p>
              Jalankan file <code>supabase/notifications_and_cs_setup.sql</code> di Supabase SQL Editor untuk mengaktifkan Customer Service Live Chat.
            </p>
          </div>
        ) : (
          /* Unified 3-Column Print Concierge Workbench */
          <div className="cs-workbench-shell">
            {/* COLUMN 1: PERCAKAPAN RAIL */}
            <aside className="cs-wb-col cs-wb-left">
              <div className="cs-wb-left-head">
                <div className="cs-wb-left-title-row">
                  <strong>Percakapan</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="cs-wb-sort-chip"
                      onClick={() => setSortBy(s => (s === 'newest' ? 'oldest' : 'newest'))}
                      title="Urutkan percakapan"
                    >
                      {sortBy === 'newest' ? 'Terbaru ↓' : 'Terlama ↑'}
                    </button>
                    <span className="cs-wb-total-lbl">{counts.all} TOTAL</span>
                  </div>
                </div>

                <div className="cs-wb-search-wrap">
                  <Icon name="fileText" size="sm" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Cari kode #CS, #CB, topik..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                  <kbd className="cs-kbd">/</kbd>
                </div>

                <div className="cs-wb-filter-tabs">
                  {[
                    ['all', 'Semua', counts.all],
                    ['open', 'Menunggu', counts.open],
                    ['answered', 'Dibalas', counts.answered],
                    ['closed', 'Selesai', counts.closed],
                  ].map(([k, lbl, cnt]) => (
                    <button
                      key={k}
                      type="button"
                      className={`cs-wb-tab ${filterStatus === k ? 'active' : ''}`}
                      onClick={() => setFilterStatus(k)}
                    >
                      {lbl}<sup>{cnt}</sup>
                    </button>
                  ))}
                </div>
              </div>

              <div className="cs-wb-ticket-scroll">
                {filteredTickets.length === 0 ? (
                  <div className="cs-wb-left-empty">
                    <Icon name="messageCircle" size="lg" />
                    <p>Belum ada percakapan di sini.</p>
                    <Link to="/bantuan?new=1" className="btn btn-primary btn-sm" onClick={() => setMode('new')}>
                      + Buat Topik Baru
                    </Link>
                  </div>
                ) : (
                  filteredTickets.map(t => {
                    const st = TICKET_STATUS_META[t.status] || TICKET_STATUS_META.open
                    const isSelected = !showingNewForm && selectedTicket?.id === t.id
                    const hasUnreadReply = t.status === 'answered' && t.last_sender_role !== 'customer'
                    return (
                      <Link
                        key={t.id}
                        to={`/bantuan?ticket=${encodeURIComponent(t.id)}`}
                        className={`cs-wb-ticket-row ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          setSelectedTicketId(t.id)
                          setMode('chat')
                          setError('')
                        }}
                      >
                        <div className="cs-wb-row-top">
                          <span className="cs-wb-code">#{t.ticket_code}</span>
                          <span className="cs-wb-time">{formatCompactDate(t.last_message_at || t.created_at)}</span>
                        </div>
                        <div className="cs-wb-subj">{t.subject}</div>
                        <div className="cs-wb-row-bottom">
                          <span className="cs-wb-snippet">
                            {t.last_sender_role && t.last_sender_role !== 'customer' ? 'CS: ' : 'Anda: '}
                            {t.last_message || 'Klik untuk membuka'}
                          </span>
                          {hasUnreadReply ? (
                            <span className="cs-wb-reply-dot" title="Balasan baru dari CS" />
                          ) : (
                            <span className={`cs-wb-mini-badge status-${t.status}`}>{st.label === 'Menunggu Balasan' ? 'MENUNGGU' : st.label === 'Dibalas CS' ? 'DIBALAS' : 'SELESAI'}</span>
                          )}
                        </div>
                      </Link>
                    )
                  })
                )}
              </div>
            </aside>

            {/* COLUMN 2: CONVERSATION CANVAS OR NEW TOPIC COMPOSER */}
            <section className="cs-wb-col cs-wb-center">
              {showingNewForm ? (
                <div className="cs-wb-new-wrap">
                  <div className="cs-wb-center-head">
                    <div>
                      <h3>Mulai Percakapan Baru</h3>
                      <div className="cs-wb-center-meta">
                        <span>Pilih topik dan lampirkan pesanan bila perlu</span>
                      </div>
                    </div>
                    {myTickets.length > 0 && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMode('chat')}>
                        Kembali ke Chat
                      </button>
                    )}
                  </div>

                  <form className="cs-wb-new-form" onSubmit={handleCreateTicket}>
                    <div className="cs-field">
                      <label>Kategori Bantuan</label>
                      <div className="cs-category-grid">
                        {CATEGORY_CARDS.map(c => (
                          <button
                            key={c.key}
                            type="button"
                            className={`cs-category-card ${category === c.key ? 'active' : ''}`}
                            onClick={() => setCategory(c.key)}
                          >
                            <div className="cs-category-card-icon">
                              <Icon name={c.icon} size="sm" />
                            </div>
                            <div>
                              <strong>{c.title}</strong>
                              <span>{c.desc}</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="cs-page-form-row">
                      {myOrders.length > 0 && (
                        <div className="cs-field">
                          <label>Lampirkan Pesanan (Opsional)</label>
                          <select
                            className="form-input"
                            value={orderCode}
                            onChange={e => setOrderCode(e.target.value)}
                          >
                            <option value="">— Tanpa lampiran pesanan —</option>
                            {myOrders.slice(0, 15).map(o => (
                              <option key={o.id} value={o.order_code}>
                                #{o.order_code} · {o.width_cm}×{o.height_cm} cm ({STATUS_META[o.status]?.short || o.status})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="cs-field" style={{ flex: 1 }}>
                        <label>Judul Singkat</label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="Contoh: Revisi warna atau tanya jadwal kirim"
                          value={subject}
                          onChange={e => setSubject(e.target.value)}
                          maxLength={140}
                        />
                      </div>
                    </div>

                    <div className="cs-field" style={{ flex: 1 }}>
                      <label>Pesan Anda *</label>
                      <textarea
                        className="form-input cs-textarea"
                        style={{ minHeight: 150 }}
                        placeholder="Tuliskan pertanyaan atau detail bantuan yang Anda perlukan..."
                        value={firstMsg}
                        onChange={e => setFirstMsg(e.target.value)}
                        required
                      />
                    </div>

                    {error && <div className="cs-inline-error">{error}</div>}

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button type="submit" className="btn btn-primary" disabled={sending}>
                        <Icon name="send" size="sm" />
                        {sending ? 'Mengirim...' : 'Kirim ke Customer Service'}
                      </button>
                    </div>
                  </form>
                </div>
              ) : selectedTicket ? (
                <>
                  <div className="cs-wb-center-head">
                    <div style={{ minWidth: 0 }}>
                      <h3>{selectedTicket.subject}</h3>
                      <div className="cs-wb-center-meta">
                        <span className="cs-wb-code">#{selectedTicket.ticket_code}</span>
                        <span className={`cs-wb-mini-badge status-${selectedTicket.status}`}>
                          {(TICKET_STATUS_META[selectedTicket.status] || TICKET_STATUS_META.open).label}
                        </span>
                        <span className="cs-wb-cat-label">
                          {TICKET_CATEGORIES.find(c => c.key === selectedTicket.category)?.title ||
                            TICKET_CATEGORIES.find(c => c.key === selectedTicket.category)?.label ||
                            'UMUM'}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      {selectedTicket.order_code && (
                        <Link
                          to={`/pesanan/${selectedTicket.order_code}`}
                          className="btn btn-secondary btn-sm"
                        >
                          Lihat Pesanan
                        </Link>
                      )}
                      {selectedTicket.status !== 'closed' ? (
                        <button
                          type="button"
                          className="btn btn-green btn-sm"
                          onClick={() => handleCloseOrReopen('closed')}
                        >
                          <Icon name="check" size="sm" /> Tandai Selesai
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleCloseOrReopen('open')}
                        >
                          Buka Lagi
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Conversation Stream */}
                  <div className="cs-wb-messages">
                    <div className="cs-wb-date-divider">
                      <span>{formatDateDivider(selectedTicket.created_at)}</span>
                    </div>

                    {selectedTicket.order_code && (
                      <div className="cs-wb-event-pill">
                        Topik dibuat untuk pesanan <strong>#{selectedTicket.order_code}</strong>
                      </div>
                    )}

                    {loadingMsgs ? (
                      <div className="cs-loading-msg">
                        <span className="login-spinner" style={{ width: 18, height: 18 }} />
                        <span>Loading messages, please wait...</span>
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="cs-loading-msg">Belum ada pesan di percakapan ini.</div>
                    ) : (
                      messages.map(m => {
                        const isMine = m.sender_role === 'customer'
                        return (
                          <div key={m.id} className={`cs-wb-msg-group ${isMine ? 'mine' : 'theirs'}`}>
                            {isMine ? (
                              <>
                                <div className="cs-wb-msg-meta mine">
                                  <span>{formatCompactDate(m.created_at)}</span>
                                </div>
                                <div className="cs-wb-bubble mine">{m.body}</div>
                              </>
                            ) : (
                              <div className="cs-wb-theirs-row">
                                <div className="cs-msg-avatar cs">CS</div>
                                <div className="cs-wb-theirs-col">
                                  <div className="cs-wb-msg-meta theirs">
                                    <strong>{m.sender_name || 'Customer Service'}</strong>
                                    <span className="cs-wb-staff-tag">TIM PRODUKSI</span>
                                    <span>{formatCompactDate(m.created_at)}</span>
                                  </div>
                                  <div className="cs-wb-bubble theirs">{m.body}</div>
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })
                    )}
                    <div ref={bottomRef} />
                  </div>

                  {/* Bottom Quick Chips & Composer */}
                  <div className="cs-wb-composer-dock">
                    <div className="cs-wb-quick-chips">
                      {QUICK_PROMPT_CHIPS.map(chip => (
                        <button
                          key={chip}
                          type="button"
                          className="cs-wb-quick-chip"
                          onClick={() => setChatInput(prev => (prev ? `${prev} ${chip}` : chip))}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>

                    {error && <div className="cs-inline-error" style={{ marginBottom: 8 }}>{error}</div>}

                    <form className="cs-wb-composer-box" onSubmit={handleSendReply}>
                      <textarea
                        rows={1}
                        className="cs-wb-composer-input"
                        placeholder={
                          selectedTicket.status === 'closed'
                            ? 'Ketik pesan untuk membuka kembali percakapan ini...'
                            : 'Tulis pesan ke tim Customer Service...'
                        }
                        value={chatInput}
                        onChange={e => setChatInput(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault()
                            handleSendReply(e)
                          }
                        }}
                      />
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm cs-wb-send-btn"
                        disabled={sending || !chatInput.trim()}
                      >
                        Kirim <Icon name="arrowRight" size="sm" />
                      </button>
                    </form>

                    <div className="cs-wb-composer-hint">
                      <span>ENTER kirim · SHIFT+ENTER baris baru</span>
                      <span>Terhubung langsung ke Tim CetakBanner</span>
                    </div>
                  </div>
                </>
              ) : null}
            </section>

            {/* COLUMN 3: ORDER PROOF RECEIPT OR TICKET-ONLY INSPECTOR RAIL */}
            <aside className="cs-wb-col cs-wb-right">
              <div className="cs-wb-right-head">
                <span>{inspectedOrder ? 'DETAIL PESANAN' : 'DETAIL TIKET'}</span>
              </div>

              <div className="cs-wb-right-scroll">
                {inspectedOrder ? (
                  <>
                    {/* Notched Print Proof Order Receipt Card */}
                    <div className="cs-proof-ticket-card">
                      <div className="cs-proof-top">
                        <span className="cs-proof-code">#{inspectedOrder.order_code}</span>
                        <h4>Banner {inspectedOrder.width_cm} × {inspectedOrder.height_cm} cm</h4>
                        {/* Signature CMYK + Violet Registration Strip */}
                        <div className="cs-cmyk-bars" aria-hidden="true">
                          <span style={{ background: '#06b6d4' }} />
                          <span style={{ background: '#ec4899' }} />
                          <span style={{ background: '#facc15' }} />
                          <span style={{ background: '#7c3aed' }} />
                        </div>
                      </div>

                      <div className="cs-proof-perf">
                        <span className="cs-proof-notch left" />
                        <span className="cs-proof-dash" />
                        <span className="cs-proof-notch right" />
                      </div>

                      <div className="cs-proof-specs">
                        <div>
                          <span>UKURAN</span>
                          <strong>{inspectedOrder.width_cm} × {inspectedOrder.height_cm} cm</strong>
                        </div>
                        <div>
                          <span>BAHAN</span>
                          <strong>{inspectedOrder.material}</strong>
                        </div>
                        <div>
                          <span>FINISHING</span>
                          <strong>{inspectedOrder.grommet || 'Standar'}</strong>
                        </div>
                        <div>
                          <span>JUMLAH</span>
                          <strong>{inspectedOrder.quantity} pcs</strong>
                        </div>
                      </div>

                      <div className="cs-proof-total-row">
                        <span>TOTAL</span>
                        <strong>{formatIDR(inspectedOrder.total)}</strong>
                      </div>
                    </div>

                    {/* Production Progress Timeline (shown only when an order/product is attached) */}
                    <div className="cs-wb-progress-block">
                      <div className="cs-wb-right-subhead">
                        <span>PROGRES PRODUKSI</span>
                        <strong>
                          {inspCancelled ? 'Batal' : `${inspDoneSteps}/${ORDER_STAGES.length}`}
                        </strong>
                      </div>

                      <div className="cs-wb-mini-timeline">
                        {ORDER_STAGES.slice(0, 6).map((st, idx) => {
                          const done = !inspCancelled && (inspCompleted || idx < inspIdx)
                          const active = !inspCancelled && !inspCompleted && idx === inspIdx
                          const ev = eventFor(st.key)
                          return (
                            <div key={st.key} className={`cs-wb-tl-row ${done ? 'done' : ''} ${active ? 'active' : ''}`}>
                              <div className="cs-wb-tl-dot">
                                {done && <Icon name="check" size="sm" />}
                                {active && <span className="cs-tl-pulse" />}
                              </div>
                              <div className="cs-wb-tl-info">
                                <strong>{st.title}</strong>
                                <span>
                                  {active
                                    ? 'SEDANG BERLANGSUNG'
                                    : ev?.created_at
                                      ? formatDateTime(ev.created_at)
                                      : done
                                        ? 'Selesai'
                                        : 'Menunggu giliran'}
                                </span>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </>
                ) : (
                  /* Notched CS Ticket Card Only (no order attached & no production steps) */
                  <div className="cs-proof-ticket-card">
                    <div className="cs-proof-top">
                      <span className="cs-proof-code">
                        {showingNewForm ? 'DRAF TIKET BARU' : `#${selectedTicket?.ticket_code || 'CS'}`}
                      </span>
                      <h4>
                        {showingNewForm
                          ? (subject.trim() || activeCategoryLabel)
                          : (selectedTicket?.subject || activeCategoryLabel)}
                      </h4>
                      <div className="cs-cmyk-bars" aria-hidden="true">
                        <span style={{ background: '#06b6d4' }} />
                        <span style={{ background: '#ec4899' }} />
                        <span style={{ background: '#facc15' }} />
                        <span style={{ background: '#7c3aed' }} />
                      </div>
                    </div>

                    <div className="cs-proof-perf">
                      <span className="cs-proof-notch left" />
                      <span className="cs-proof-dash" />
                      <span className="cs-proof-notch right" />
                    </div>

                    <div className="cs-proof-specs">
                      <div>
                        <span>KATEGORI</span>
                        <strong>{activeCategoryLabel}</strong>
                      </div>
                      <div>
                        <span>STATUS</span>
                        <strong>{ticketShortStatus}</strong>
                      </div>
                      <div>
                        <span>DIBUAT</span>
                        <strong>
                          {showingNewForm
                            ? 'Belum dikirim'
                            : (formatCompactDate(selectedTicket?.created_at) || '—')}
                        </strong>
                      </div>
                      <div>
                        <span>LAMPIRAN</span>
                        <strong>{attachedOrderCode ? `#${attachedOrderCode}` : 'Tanpa pesanan'}</strong>
                      </div>
                    </div>

                    <div className="cs-proof-total-row">
                      <span>TIPE TIKET</span>
                      <span className="cs-proof-ticket-tag">
                        {attachedOrderCode ? 'Pesanan Terlampir' : 'Konsultasi Umum'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Handled By / Waiting Status Block */}
                <div className="cs-wb-handled-block">
                  <div className="cs-wb-right-subhead">
                    <span>DITANGANI OLEH</span>
                  </div>
                  <div className={`cs-wb-handler-card ${isWaitingForHandler ? 'waiting' : ''}`}>
                    {isWaitingForHandler ? (
                      <div className="cs-msg-avatar waiting" aria-hidden="true">
                        <Icon name="clock" size="sm" />
                      </div>
                    ) : (
                      <div className="cs-msg-avatar cs">{activeHandlerInitials}</div>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong>{isWaitingForHandler ? 'Waiting' : activeHandlerName}</strong>
                      <span>{activeHandlerSub}</span>
                    </div>
                    {inspectedOrder && (
                      <Link
                        to={`/pesanan/${inspectedOrder.order_code}`}
                        className="cs-wb-detail-link"
                      >
                        Detail →
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}
