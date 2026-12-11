import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from './AuthContext'
import {
  listMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  subscribeToMyNotifications,
  listMySupportTickets,
  subscribeToSupportTickets,
} from '../lib/support'

const NotificationContext = createContext(null)

export function NotificationProvider({ children }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [notifications, setNotifications] = useState([])
  const [readIds, setReadIds] = useState(new Set())
  const [notifMissingTable, setNotifMissingTable] = useState(false)

  // Live popup alert toast when a brand new notification arrives
  const [liveToast, setLiveToast] = useState(null)
  const toastTimerRef = useRef(null)

  const [myTickets, setMyTickets] = useState([])
  const [csMissingTable, setCsMissingTable] = useState(false)

  const showLiveToast = useCallback((notif) => {
    if (!notif) return
    setLiveToast(notif)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setLiveToast(null), 5500)
  }, [])

  const refreshNotifications = useCallback(async () => {
    if (!user?.id) {
      setNotifications([])
      setReadIds(new Set())
      return
    }
    try {
      const { items, readIds: rIds, tableMissing } = await listMyNotifications(user.id)
      setNotifMissingTable(tableMissing)
      setNotifications(items)
      setReadIds(rIds)
    } catch { /* ignore */ }
  }, [user?.id])

  const refreshMyTickets = useCallback(async () => {
    if (!user?.id) {
      setMyTickets([])
      return
    }
    try {
      const { items, tableMissing } = await listMySupportTickets(user.id)
      setCsMissingTable(tableMissing)
      setMyTickets(items)
    } catch { /* ignore */ }
  }, [user?.id])

  useEffect(() => {
    refreshNotifications()
    refreshMyTickets()
  }, [refreshNotifications, refreshMyTickets])

  useEffect(() => {
    if (!user?.id) return
    const unsubNotifs = subscribeToMyNotifications(user.id, (kind, payload) => {
      if (kind === 'notification' && payload?.eventType === 'INSERT' && payload?.new) {
        showLiveToast(payload.new)
      }
      refreshNotifications()
    })
    const unsubTickets = subscribeToSupportTickets(user.id, () => {
      refreshMyTickets()
    })
    return () => {
      unsubNotifs()
      unsubTickets()
    }
  }, [user?.id, refreshNotifications, refreshMyTickets, showLiveToast])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const enrichedNotifications = notifications.map(n => ({
    ...n,
    isRead: readIds.has(n.id),
  }))

  const unreadCount = enrichedNotifications.filter(n => !n.isRead).length

  // Tickets where customer received a Staff/Admin reply last and hasn't closed it
  const csUnreadRepliesCount = myTickets.filter(
    t => t.status === 'answered' && (t.last_sender_role === 'staff' || t.last_sender_role === 'admin')
  ).length

  const markAsRead = async (notifId) => {
    if (!user?.id || !notifId || readIds.has(notifId)) return
    setReadIds(prev => new Set([...prev, notifId]))
    try {
      await markNotificationRead(notifId, user.id)
    } catch { /* optimistic UI stays */ }
  }

  const markAllAsRead = async () => {
    if (!user?.id) return
    const unreadIds = enrichedNotifications.filter(n => !n.isRead).map(n => n.id)
    if (unreadIds.length === 0) return
    setReadIds(prev => new Set([...prev, ...unreadIds]))
    try {
      await markAllNotificationsRead(unreadIds, user.id)
    } catch { /* ignore */ }
  }

  const openSupportPage = (options = null) => {
    navigate('/bantuan', options ? { state: options } : undefined)
  }

  return (
    <NotificationContext.Provider
      value={{
        notifications: enrichedNotifications,
        unreadCount,
        notifMissingTable,
        refreshNotifications,
        markAsRead,
        markAllAsRead,
        liveToast,
        dismissLiveToast: () => setLiveToast(null),
        openSupportPage,
        myTickets,
        csMissingTable,
        csUnreadRepliesCount,
        refreshMyTickets,
      }}
    >
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications() {
  return useContext(NotificationContext)
}
