import { useState, useEffect, useCallback } from 'react'
import Icon from './Icons'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import {
  listBroadcastPromos,
  createUserNotification,
  deleteNotificationById,
} from '../lib/support'
import { formatDateTime } from '../lib/orderStatus'

const PROMO_TEMPLATES = [
  {
    label: 'Flash Sale Akhir Pekan',
    type: 'sale_promo',
    title: 'Flash Sale Weekend! Diskon Cetak Banner 20%',
    message: 'Nikmati potongan spesial untuk semua ukuran standar & outdoor sampai Minggu pukul 23.59 WIB.',
    link: '/order',
  },
  {
    label: 'Promo Cetak Jumlah Banyak',
    type: 'sale_promo',
    title: 'Promo Grosir — Order 5+ Pcs Lebih Hemat!',
    message: 'Cetak spanduk event & toko mulai dari ukuran 90×180 cm dengan proses cepat.',
    link: '/',
  },
  {
    label: 'Info Operasional',
    type: 'system',
    title: 'Info Layanan Produksi & Pengiriman',
    message: 'Produksi Same-Day dibuka setiap hari kerja hingga pukul 14.00 WIB. Hubungi CS jika ada kebutuhan mendesak.',
    link: '#cs:new',
  },
]

const LINK_OPTIONS = [
  { value: '/order', label: 'Halaman Pesan Banner (/order)' },
  { value: '/', label: 'Halaman Utama & Katalog (/)' },
  { value: '/pesanan', label: 'Halaman Pesanan Saya (/pesanan)' },
  { value: '#cs:new', label: 'Buka Chat Customer Service' },
]

export default function AdminPromoCenter({ showToast }) {
  const { user } = useAuth()
  const { refreshNotifications } = useNotifications()
  const [promos, setPromos] = useState([])
  const [tableMissing, setTableMissing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)

  const [type, setType] = useState('sale_promo')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [link, setLink] = useState('/order')

  const loadPromos = useCallback(async () => {
    try {
      const { items, tableMissing: missing } = await listBroadcastPromos()
      setPromos(items)
      setTableMissing(missing)
    } catch { /* ignore */ }
    finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadPromos()
  }, [loadPromos])

  const handleSendPromo = async (e) => {
    e.preventDefault()
    if (!title.trim() || !message.trim() || sending) return
    setSending(true)
    try {
      await createUserNotification({
        userId: null,
        type,
        title: title.trim(),
        message: message.trim(),
        link: link || '/',
        meta: { broadcast: true },
        createdBy: user?.id || null,
      })
      setTitle('')
      setMessage('')
      await Promise.all([loadPromos(), refreshNotifications()])
      showToast('Notifikasi broadcast dikirim ke semua akun & perangkat!')
    } catch (err) {
      showToast(err.message || 'Gagal mengirim notifikasi.', 'danger')
    } finally {
      setSending(false)
    }
  }

  const handleDelete = async (id) => {
    try {
      await deleteNotificationById(id)
      setPromos(prev => prev.filter(p => p.id !== id))
      refreshNotifications()
      showToast('Notifikasi promo dihapus.')
    } catch (err) {
      showToast(err.message || 'Gagal menghapus.', 'danger')
    }
  }

  return (
    <div className="admin-clean-split">
      <div className="admin-cms-card">
        <div className="admin-cms-card-head">
          <div>
            <h3><Icon name="tag" size="sm" /> Kirim Promo Sale / Notifikasi Global</h3>
            <p>Langsung masuk ke ikon Lonceng &amp; popup notifikasi semua pelanggan di semua perangkat.</p>
          </div>
        </div>

        {tableMissing && (
          <div className="login-error" style={{ marginBottom: 14 }}>
            <Icon name="alertTriangle" size="sm" />
            <span>
              Jalankan <code>supabase/notifications_and_cs_setup.sql</code> di Supabase SQL Editor terlebih dahulu.
            </span>
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {PROMO_TEMPLATES.map(tpl => (
            <button
              key={tpl.label}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setType(tpl.type)
                setTitle(tpl.title)
                setMessage(tpl.message)
                setLink(tpl.link)
              }}
            >
              + {tpl.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSendPromo} className="admin-studio-fields">
          <div className="admin-form-grid-2">
            <div className="form-group">
              <label>Jenis Notifikasi</label>
              <select className="form-input" value={type} onChange={e => setType(e.target.value)}>
                <option value="sale_promo">Promo / Diskon Sale (Badge SALE)</option>
                <option value="system">Pengumuman / Info Toko</option>
              </select>
            </div>
            <div className="form-group">
              <label>Tujuan Saat Diklik</label>
              <select className="form-input" value={link} onChange={e => setLink(e.target.value)}>
                {LINK_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>Judul Notifikasi *</label>
            <input
              type="text"
              className="form-input"
              placeholder="Contoh: Flash Sale Weekend — Diskon Banner 20%!"
              value={title}
              onChange={e => setTitle(e.target.value)}
              maxLength={120}
              required
            />
          </div>

          <div className="form-group">
            <label>Pesan Detail *</label>
            <textarea
              className="form-input"
              rows={3}
              placeholder="Tulis detail promo atau pengumuman untuk pelanggan..."
              value={message}
              onChange={e => setMessage(e.target.value)}
              maxLength={350}
              required
            />
          </div>

          {(title || message) && (
            <div className="admin-promo-preview">
              <div className={`notif-item unread type-${type}`} style={{ pointerEvents: 'none', borderRadius: 10 }}>
                <div className={`notif-item-icon type-${type}`}>
                  <Icon name={type === 'sale_promo' ? 'tag' : 'bell'} size="sm" />
                </div>
                <div className="notif-item-content">
                  <div className="notif-item-top">
                    <strong>{title || 'Judul Promo'}</strong>
                    {type === 'sale_promo' && <span className="notif-sale-pill">SALE</span>}
                  </div>
                  <p>{message || 'Isi pesan notifikasi akan tampil di sini...'}</p>
                </div>
              </div>
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={sending || tableMissing}>
            <Icon name="send" size="sm" />
            {sending ? 'Mengirim Broadcast...' : 'Kirim ke Semua Pelanggan Sekarang'}
          </button>
        </form>
      </div>

      <div className="admin-cms-card">
        <div className="admin-cms-card-head">
          <div>
            <h3><Icon name="bell" size="sm" /> Riwayat Broadcast &amp; Promo ({promos.length})</h3>
            <p>Hapus promo yang sudah berakhir agar tidak muncul lagi di daftar pelanggan.</p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadPromos}>
            <Icon name="refreshCw" size="sm" />
          </button>
        </div>

        {loading ? (
          <div className="admin-cms-empty">Memuat riwayat promo...</div>
        ) : promos.length === 0 ? (
          <div className="admin-cms-empty">Belum ada notifikasi broadcast / sale yang dikirim.</div>
        ) : (
          <div className="admin-staff-list">
            {promos.map(p => (
              <div key={p.id} className="admin-staff-item">
                <div className="admin-staff-top">
                  <div>
                    <div className="admin-staff-name">
                      <span className={`badge badge-sm ${p.type === 'sale_promo' ? 'badge-red' : 'badge-purple'}`}>
                        {p.type === 'sale_promo' ? 'SALE' : 'INFO'}
                      </span>
                      <strong>{p.title}</strong>
                    </div>
                    <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>{p.message}</p>
                    <div className="admin-staff-email" style={{ marginTop: 4 }}>
                      {formatDateTime(p.created_at)} • Link: <code>{p.link || '/'}</code>
                    </div>
                  </div>
                  <button type="button" className="admin-icon-del-btn" onClick={() => handleDelete(p.id)}>
                    Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
