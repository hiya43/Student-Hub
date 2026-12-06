import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Heart,
  MessageCircle,
  ShoppingBag,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Megaphone,
  CheckCheck,
  Trash2,
  Check,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { timeAgo } from '../utils/helpers';
import api from '../api/client';

export default function Notifications() {
  const { showToast } = useAuth();
  const {
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearReadNotifications,
    refreshNotifications,
  } = useNotifications();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'unread'
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const fetchNotifications = async (targetPage = page, targetFilter = filter) => {
    setLoading(true);
    try {
      const { data } = await api.get('/notifications', {
        params: { page: targetPage, limit: 15, filter: targetFilter },
      });
      setNotifications(data.notifications || []);
      setTotalPages(data.pagination?.pages || 1);
    } catch {
      showToast('Failed to load notifications', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications(page, filter);
  }, [page, filter]);

  const handleMarkAll = async () => {
    const ok = await markAllAsRead();
    if (ok) {
      if (filter === 'unread') {
        setNotifications([]);
      } else {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true, is_read: true })));
      }
      showToast('All notifications marked as read.', 'info');
    } else {
      showToast('Failed to mark all as read.', 'error');
    }
  };

  const handleClearRead = async () => {
    const ok = await clearReadNotifications();
    if (ok) {
      setNotifications((prev) => prev.filter((n) => !n.isRead && !n.is_read));
      showToast('Cleared read notifications.', 'info');
    } else {
      showToast('Failed to clear read notifications.', 'error');
    }
  };

  const handleDeleteOne = async (e, notifId) => {
    e.stopPropagation();
    const ok = await deleteNotification(notifId);
    if (ok) {
      setNotifications((prev) => prev.filter((n) => (n.id || n._id) !== notifId));
    } else {
      showToast('Failed to delete notification.', 'error');
    }
  };

  const handleMarkOneRead = async (e, notifId) => {
    e.stopPropagation();
    await markAsRead(notifId);
    if (filter === 'unread') {
      setNotifications((prev) => prev.filter((n) => (n.id || n._id) !== notifId));
    } else {
      setNotifications((prev) =>
        prev.map((n) => ((n.id || n._id) === notifId ? { ...n, isRead: true, is_read: true } : n))
      );
    }
  };

  const handleNotificationClick = async (notif) => {
    const notifId = notif.id || notif._id;
    if (!notif.isRead && !notif.is_read) {
      await markAsRead(notifId);
      setNotifications((prev) =>
        prev.map((n) => ((n.id || n._id) === notifId ? { ...n, isRead: true, is_read: true } : n))
      );
      refreshNotifications({ silent: true });
    }
    if (notif.link) {
      navigate(notif.link);
    }
  };

  const renderIcon = (type) => {
    switch (type) {
      case 'like':
        return <Heart size={18} color="var(--accent-secondary)" />;
      case 'comment':
      case 'reply':
      case 'message':
        return <MessageCircle size={18} color="var(--accent-secondary)" />;
      case 'purchase_request':
        return <ShoppingBag size={18} color="var(--accent-secondary)" />;
      case 'purchase_approved':
      case 'purchase_completed':
        return <CheckCircle2 size={18} color="var(--success)" />;
      case 'purchase_rejected':
      case 'purchase_cancelled':
        return <XCircle size={18} color="var(--danger-text)" />;
      case 'announcement':
        return <Megaphone size={18} color="var(--warning-text)" />;
      case 'moderation':
        return <AlertTriangle size={18} color="var(--danger-text)" />;
      default:
        return <Bell size={18} color="var(--accent-secondary)" />;
    }
  };

  const hasUnread = notifications.some((n) => !n.isRead && !n.is_read);
  const hasRead = notifications.some((n) => Boolean(n.isRead || n.is_read));

  return (
    <div style={{ maxWidth: '860px', margin: '0 auto' }}>
      <div className="page-header">
        <div>
          <h1>Notifications</h1>
          <p>Marketplace updates, transaction messages, discussion replies, and campus notices.</p>
        </div>

        <div className="flex items-center gap-sm flex-wrap">
          <div className="tabs-bar" role="tablist" aria-label="Notification filter">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`tab-btn ${filter === 'all' ? 'active' : ''}`}
              onClick={() => {
                setPage(1);
                setFilter('all');
              }}
            >
              All
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'unread'}
              className={`tab-btn ${filter === 'unread' ? 'active' : ''}`}
              onClick={() => {
                setPage(1);
                setFilter('unread');
              }}
            >
              Unread
            </button>
          </div>

          {hasUnread && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleMarkAll}>
              <CheckCheck size={15} />
              Mark all read
            </button>
          )}
          {hasRead && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleClearRead}>
              <Trash2 size={15} />
              Clear read
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col gap-sm">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-card">
              <div className="skeleton skeleton-line" style={{ width: '45%' }} />
              <div className="skeleton skeleton-line" style={{ width: '80%' }} />
            </div>
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Bell size={22} />
          </div>
          <h3>{filter === 'unread' ? 'No unread notifications' : 'All caught up'}</h3>
          <p>
            {filter === 'unread'
              ? 'You have read all your recent notifications.'
              : 'When someone replies to your post or updates a marketplace transaction, you will see it here.'}
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-sm">
            {notifications.map((n) => {
              const notifId = n.id || n._id;
              const isRead = Boolean(n.isRead || n.is_read);
              return (
                <div
                  key={notifId}
                  onClick={() => handleNotificationClick(n)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && handleNotificationClick(n)}
                  className="card card-interactive flex items-center gap-md"
                  style={{
                    cursor: 'pointer',
                    background: isRead ? 'var(--bg-card)' : 'var(--accent-soft)',
                    borderLeft: isRead ? '1px solid var(--border-color)' : '3px solid var(--accent-primary)',
                  }}
                >
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '10px',
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {renderIcon(n.type)}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="flex items-center justify-between gap-sm">
                      <h4 style={{ fontSize: '0.94rem', fontWeight: isRead ? 500 : 700 }}>
                        {n.title || 'Notification'}
                      </h4>
                      <span className="text-muted" style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}>
                        {timeAgo(n.lastEventAt || n.createdAt || n.created_at)}
                      </span>
                    </div>
                    <p className="text-muted" style={{ fontSize: '0.86rem', marginTop: '3px' }}>
                      {n.message}
                    </p>
                  </div>

                  <div className="flex items-center gap-xs" style={{ flexShrink: 0 }}>
                    {!isRead && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        aria-label="Mark notification as read"
                        title="Mark as read"
                        onClick={(e) => handleMarkOneRead(e, notifId)}
                      >
                        <Check size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label="Delete notification"
                      title="Delete notification"
                      onClick={(e) => handleDeleteOne(e, notifId)}
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-lg" style={{ justifyContent: 'center', gap: '12px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <span className="text-muted" style={{ fontSize: '0.85rem' }}>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
