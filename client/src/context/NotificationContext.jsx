import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import api from '../api/client';
import { useAuth } from './AuthContext';

const EMPTY_SUMMARY = {
  totalUnread: 0,
  marketplaceUnread: 0,
  requestsUnread: 0,
  transactionsUnread: 0,
  pendingIncomingRequests: 0,
};

const NotificationContext = createContext(null);
const NOTIF_SYNC_KEY = 'sh_notif_sync';

function broadcastSync() {
  try {
    localStorage.setItem(NOTIF_SYNC_KEY, String(Date.now()));
  } catch {}
}

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(false);

  const userId = user?.id || user?._id || null;
  const inFlightRef = useRef(false);
  const abortRef = useRef(null);
  const activeUserRef = useRef(userId);

  useEffect(() => {
    activeUserRef.current = userId;
  }, [userId]);

  const refreshNotifications = useCallback(async ({ silent = true } = {}) => {
    if (!userId) {
      setNotifications([]);
      setSummary(EMPTY_SUMMARY);
      return;
    }

    if (silent && inFlightRef.current) return;

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    inFlightRef.current = true;
    if (!silent) setLoading(true);

    try {
      const { data } = await api.get('/notifications', {
        params: { page: 1, limit: 15 },
        signal: controller.signal,
      });
      if (activeUserRef.current !== userId) return;
      setNotifications(data.notifications || []);
      if (data.summary) {
        setSummary(data.summary);
      } else {
        const unread = Math.max(0, data.unreadCount ?? data.unread_count ?? 0);
        setSummary({ ...EMPTY_SUMMARY, totalUnread: unread });
      }
    } catch {
      // Ignore aborted or transient errors
    } finally {
      inFlightRef.current = false;
      if (!silent && activeUserRef.current === userId) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    inFlightRef.current = false;

    if (!userId) {
      setNotifications([]);
      setSummary(EMPTY_SUMMARY);
      return;
    }

    refreshNotifications({ silent: false });

    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshNotifications({ silent: true });
      }
    }, 25000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshNotifications({ silent: true });
      }
    };

    const handleStorage = (e) => {
      if (e.key === NOTIF_SYNC_KEY && document.visibilityState === 'visible') {
        refreshNotifications({ silent: true });
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('storage', handleStorage);

    return () => {
      clearInterval(pollInterval);
      if (abortRef.current) abortRef.current.abort();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('storage', handleStorage);
    };
  }, [userId, refreshNotifications]);

  const markAsRead = async (notificationId) => {
    if (!notificationId) return;
    try {
      const { data } = await api.put(`/notifications/${notificationId}/read`);
      setNotifications((prev) =>
        prev.map((n) =>
          (n.id || n._id) === notificationId
            ? { ...n, isRead: true, is_read: true, readAt: new Date().toISOString() }
            : n
        )
      );
      if (data.summary) {
        setSummary(data.summary);
      } else {
        await refreshNotifications({ silent: true });
      }
      broadcastSync();
    } catch {}
  };

  const markAllAsRead = async () => {
    try {
      const { data } = await api.put('/notifications/read-all');
      const now = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, isRead: true, is_read: true, readAt: n.readAt || now }))
      );
      if (data.summary) {
        setSummary(data.summary);
      } else {
        setSummary((prev) => ({
          ...prev,
          totalUnread: 0,
          marketplaceUnread: 0,
          requestsUnread: 0,
          transactionsUnread: 0,
        }));
      }
      broadcastSync();
      return true;
    } catch {
      return false;
    }
  };

  const deleteNotification = async (notificationId) => {
    if (!notificationId) return false;
    try {
      const { data } = await api.delete(`/notifications/${notificationId}`);
      setNotifications((prev) => prev.filter((n) => (n.id || n._id) !== notificationId));
      if (data.summary) setSummary(data.summary);
      broadcastSync();
      return true;
    } catch {
      return false;
    }
  };

  const clearReadNotifications = async () => {
    try {
      const { data } = await api.delete('/notifications/read');
      setNotifications((prev) => prev.filter((n) => !n.isRead && !n.is_read));
      if (data.summary) setSummary(data.summary);
      broadcastSync();
      return true;
    } catch {
      return false;
    }
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        summary,
        loading,
        refreshNotifications,
        markAsRead,
        markAllAsRead,
        deleteNotification,
        clearReadNotifications,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
}
