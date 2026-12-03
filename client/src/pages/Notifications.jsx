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
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { timeAgo } from '../utils/helpers';
import api from '../api/client';

export default function Notifications() {
  const { showToast } = useAuth();
  const { markAsRead, markAllAsRead, refreshNotifications } = useNotifications();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const fetchNotifications = async (targetPage = page) => {
    setLoading(true);
    try {
      const { data } = await api.get('/notifications', { params: { page: targetPage, limit: 15 } });
      setNotifications(data.notifications || []);
      setTotalPages(data.pagination?.pages || 1);
    } catch {
      showToast('Failed to load notifications', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications(page);
  }, [page]);

  const handleMarkAll = async () => {
    const ok = await markAllAsRead();
    if (ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true, is_read: true })));
      showToast('All notifications marked as read.', 'info');
    } else {
      showToast('Failed to mark all as read.', 'error');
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
        return <Heart size={18} color="#F472B6" />;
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
        return <XCircle size={18} color="#FCA5A5" />;
      case 'announcement':
        return <Megaphone size={18} color="#FBBF24" />;
      case 'moderation':
        return <AlertTriangle size={18} color="#FCA5A5" />;
      default:
        return <Bell size={18} color="var(--accent-secondary)" />;
    }
  };

  return (
    <div style={{ maxWidth: '860px', margin: '0 auto' }}>
      <div className="page-header">
        <div>
          <h1>Notifications</h1>
          <p>Marketplace updates, transaction messages, discussion replies, and campus notices.</p>
        </div>

        {notifications.some((n) => !n.isRead && !n.is_read) && (
          <button type="button" className="btn btn-secondary" onClick={handleMarkAll}>
            <CheckCheck size={16} />
            Mark All as Read
          </button>
        )}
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
          <h3>All caught up</h3>
          <p>When someone replies to your post or updates a marketplace transaction, you will see it here.</p>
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
                    background: isRead ? 'var(--bg-card)' : 'rgba(124, 58, 237, 0.08)',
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
                        {timeAgo(n.createdAt || n.created_at)}
                      </span>
                    </div>
                    <p className="text-muted" style={{ fontSize: '0.86rem', marginTop: '3px' }}>
                      {n.message}
                    </p>
                  </div>

                  {!isRead && <span className="badge badge-error">Unread</span>}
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
