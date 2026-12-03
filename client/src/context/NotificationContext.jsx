import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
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

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(false);

  const userId = user?.id || user?._id || null;

  const refreshNotifications = useCallback(async ({ silent = true } = {}) => {
    if (!userId) {
      setNotifications([]);
      setSummary(EMPTY_SUMMARY);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get('/notifications', { params: { page: 1, limit: 15 } });
      setNotifications(data.notifications || []);
      if (data.summary) {
        setSummary(data.summary);
      } else {
        const unread = data.unreadCount ?? data.unread_count ?? 0;
        setSummary({ ...EMPTY_SUMMARY, totalUnread: unread });
      }
    } catch {
      // Keep existing state on transient network error
    } finally {
      if (!silent) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setNotifications([]);
      setSummary(EMPTY_SUMMARY);
      return;
    }

    refreshNotifications({ silent: false });

    const pollInterval = setInterval(() => {
      refreshNotifications({ silent: true });
    }, 12000);

    const handleFocus = () => refreshNotifications({ silent: true });
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshNotifications({ silent: true });
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(pollInterval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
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
    } catch {
      // ignore
    }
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
