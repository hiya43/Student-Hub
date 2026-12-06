import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  Lock,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Flag,
  Package,
  MessageCircle,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { timeAgo, formatPurchaseStatus } from '../../utils/helpers';
import ConfirmModal from '../ConfirmModal';
import api from '../../api/client';

export default function TransactionsPane({ initialConversationId = null, onTransactionUpdated }) {
  const { user, showToast } = useAuth();
  const { refreshNotifications } = useNotifications();

  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(initialConversationId);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [error, setError] = useState('');

  const [confirmState, setConfirmState] = useState({ open: false, type: null });
  const [actionLoading, setActionLoading] = useState(false);
  const [reportModal, setReportModal] = useState({ open: false, messageId: null, reason: '' });

  const messagesEndRef = useRef(null);

  const fetchConversations = async () => {
    try {
      const { data } = await api.get('/messages/conversations');
      const list = data.conversations || [];
      setConversations(list);

      if (initialConversationId && list.some((c) => (c.id || c._id) === initialConversationId)) {
        setActiveConversationId(initialConversationId);
      } else if (!activeConversationId && list.length > 0) {
        setActiveConversationId(list[0].id || list[0]._id);
      }
    } catch {
      setError('Failed to load marketplace transactions.');
    } finally {
      setLoadingList(false);
    }
  };

  const fetchActiveMessages = async (convId, silent = false) => {
    if (!convId) return;
    if (!silent) setLoadingMsgs(true);
    try {
      const { data } = await api.get(`/messages/conversations/${convId}`);
      setActiveConversation(data.conversation);
      setMessages(data.messages || []);
      setError('');

      // Clear local unread count immediately for this conversation & sync notification badges
      setConversations((prev) =>
        prev.map((c) => ((c.id || c._id) === convId ? { ...c, unreadCount: 0 } : c))
      );
      if (!silent) {
        refreshNotifications({ silent: true });
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load transaction chat.');
    } finally {
      if (!silent) setLoadingMsgs(false);
    }
  };

  useEffect(() => {
    fetchConversations();
  }, [initialConversationId]);

  useEffect(() => {
    if (!activeConversationId) return;
    fetchActiveMessages(activeConversationId);

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchActiveMessages(activeConversationId, true);
        fetchConversations();
        refreshNotifications({ silent: true });
      }
    }, 8000);

    return () => clearInterval(timer);
  }, [activeConversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const text = messageText.trim();
    if (!text || !activeConversationId || sending) return;

    setSending(true);
    const clientMessageId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    try {
      const { data } = await api.post('/messages/send', {
        conversationId: activeConversationId,
        content: text,
        clientMessageId,
      });
      setMessageText('');
      setMessages((prev) => [...prev, data.data]);
      fetchConversations();
      refreshNotifications({ silent: true });
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to send message', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!activeConversation) return;
    const reqId = activeConversation.purchaseRequest?._id || activeConversation.purchaseRequest;
    setActionLoading(true);
    try {
      if (confirmState.type === 'complete') {
        await api.put(`/marketplace/requests/${reqId}/complete`);
        showToast('Transaction marked completed! Item is now sold.', 'success');
      } else if (confirmState.type === 'cancel') {
        await api.put(`/marketplace/requests/${reqId}/cancel`);
        showToast('Transaction cancelled and listing availability restored.', 'info');
      } else if (confirmState.type === 'block') {
        const { data } = await api.post(`/messages/conversations/${activeConversationId}/block`);
        showToast(data.message, 'info');
      }
      setConfirmState({ open: false, type: null });
      await fetchActiveMessages(activeConversationId);
      await fetchConversations();
      await refreshNotifications({ silent: true });
      if (onTransactionUpdated) onTransactionUpdated();
    } catch (err) {
      showToast(err.response?.data?.error || 'Action failed', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReportMessage = async (e) => {
    e.preventDefault();
    if (!reportModal.reason.trim()) return;
    try {
      await api.post('/messages/report', {
        messageId: reportModal.messageId,
        reason: reportModal.reason.trim(),
      });
      showToast('Message reported for moderation review.', 'success');
      setReportModal({ open: false, messageId: null, reason: '' });
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to report message', 'error');
    }
  };

  const txStatusBadge = (status, prStatus) => {
    if (prStatus === 'completed') return <span className="badge badge-success">Completed</span>;
    if (prStatus === 'cancelled') return <span className="badge badge-error">Cancelled</span>;
    if (status === 'active') return <span className="badge badge-accent">Active</span>;
    return <span className="badge badge-neutral">Read-Only</span>;
  };

  return (
    <div>
      <div className="split-pane">
        {/* Left: Transaction List */}
        <div className="split-sidebar">
          <div
            style={{
              padding: '14px 16px',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <strong style={{ fontSize: '0.9rem' }}>Transactions ({conversations.length})</strong>
            <span className="text-muted" style={{ fontSize: '0.75rem' }}>Accepted & Historical</span>
          </div>

          <div style={{ flex: 1, overflowY: 'auto' }}>
            {loadingList ? (
              <div style={{ padding: '16px' }} className="flex flex-col gap-sm">
                <div className="skeleton skeleton-line" />
                <div className="skeleton skeleton-line" style={{ width: '75%' }} />
              </div>
            ) : conversations.length === 0 ? (
              <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                <MessageCircle size={26} style={{ margin: '0 auto 8px', opacity: 0.6 }} />
                No transactions yet. Conversations unlock automatically once a seller accepts a purchase request.
              </div>
            ) : (
              conversations.map((conv) => {
                const convId = conv.id || conv._id;
                const isSelected = activeConversationId === convId;
                const thumb = conv.listing?.images?.[0];
                const prStatus = conv.purchaseRequest?.status;

                return (
                  <button
                    key={convId}
                    type="button"
                    onClick={() => setActiveConversationId(convId)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      border: 'none',
                      borderBottom: '1px solid var(--border-color)',
                      borderLeft: isSelected ? '3px solid var(--accent-primary)' : '3px solid transparent',
                      background: isSelected ? 'var(--accent-soft)' : 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div
                      style={{
                        width: '44px',
                        height: '44px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-color)',
                        background: 'var(--bg-card)',
                        overflow: 'hidden',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {thumb ? (
                        <img src={thumb} alt={conv.listing?.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <Package size={18} color="var(--text-secondary)" />
                      )}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="flex items-center justify-between gap-xs">
                        <span
                          style={{
                            fontSize: '0.88rem',
                            fontWeight: 600,
                            color: 'var(--text-primary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {conv.listing?.title || 'Marketplace Item'}
                        </span>
                        <span className="font-mono" style={{ fontSize: '0.78rem', color: 'var(--accent-secondary)', fontWeight: 600 }}>
                          ₹{conv.listing?.price ?? 0}
                        </span>
                      </div>
                      <div className="text-muted" style={{ fontSize: '0.78rem', marginTop: '2px' }}>
                        {conv.myRole === 'seller' ? 'Buyer: ' : 'Seller: '}
                        <strong style={{ color: 'var(--text-primary)' }}>{conv.partner?.name}</strong>
                      </div>
                      <div className="flex items-center justify-between gap-xs mt-sm" style={{ marginTop: '6px' }}>
                        {txStatusBadge(conv.status, prStatus)}
                        <span className="text-muted" style={{ fontSize: '0.7rem' }}>
                          {conv.lastMessageAt ? timeAgo(conv.lastMessageAt) : ''}
                        </span>
                      </div>
                    </div>

                    {conv.unreadCount > 0 && (
                      <span className="badge-count" data-testid={`conv-unread-${convId}`}>
                        {conv.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Transaction & Chat */}
        <div className="split-main">
          {loadingMsgs && !activeConversation ? (
            <div style={{ margin: 'auto', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              Loading transaction conversation…
            </div>
          ) : error ? (
            <div style={{ margin: 'auto', padding: '24px' }}>
              <div className="alert alert-error">{error}</div>
            </div>
          ) : activeConversation ? (
            <>
              {/* Header */}
              <div
                style={{
                  padding: '14px 18px',
                  borderBottom: '1px solid var(--border-color)',
                  background: 'var(--bg-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                }}
              >
                <div className="flex items-center gap-md" style={{ minWidth: 0 }}>
                  {activeConversation.listing?.images?.[0] && (
                    <img
                      src={activeConversation.listing.images[0]}
                      alt={activeConversation.listing.title}
                      style={{
                        width: '42px',
                        height: '42px',
                        objectFit: 'cover',
                        borderRadius: '8px',
                        border: '1px solid var(--border-color)',
                      }}
                    />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div className="flex items-center gap-sm flex-wrap">
                      <h4 style={{ fontSize: '0.96rem', fontWeight: 600 }}>
                        {activeConversation.listing?.title} — ₹{activeConversation.listing?.price}
                      </h4>
                      {txStatusBadge(activeConversation.status, activeConversation.purchaseRequest?.status)}
                    </div>
                    <p className="text-muted" style={{ fontSize: '0.78rem', marginTop: '2px' }}>
                      {activeConversation.myRole === 'seller' ? 'Buyer' : 'Seller'}:{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>{activeConversation.partner?.name}</strong> (@
                      {activeConversation.partner?.username}) • Status:{' '}
                      {formatPurchaseStatus(activeConversation.purchaseRequest?.status)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-sm flex-wrap">
                  {activeConversation.purchaseRequest?.status === 'approved' && (
                    <>
                      {activeConversation.myRole === 'seller' && (
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          onClick={() => setConfirmState({ open: true, type: 'complete' })}
                        >
                          <CheckCircle2 size={14} />
                          Complete Transaction
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => setConfirmState({ open: true, type: 'cancel' })}
                      >
                        <XCircle size={14} />
                        Cancel
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setConfirmState({ open: true, type: 'block' })}
                  >
                    <ShieldAlert size={14} />
                    {activeConversation.blockedByMe ? 'Unblock' : 'Block'}
                  </button>
                </div>
              </div>

              {/* Messages */}
              <div className="chat-messages">
                {messages.map((msg) => {
                  if (msg.isSystemMessage) {
                    return (
                      <div key={msg._id} className="chat-bubble system">
                        <div className="font-mono" style={{ fontSize: '0.7rem', color: 'var(--accent-secondary)', marginBottom: '4px', fontWeight: 600 }}>
                          SYSTEM TRANSACTION RECORD
                        </div>
                        {msg.content}
                      </div>
                    );
                  }

                  const isMe =
                    msg.sender?._id?.toString() === (user?.id || user?._id)?.toString() ||
                    msg.sender?.toString() === (user?.id || user?._id)?.toString();

                  return (
                    <div
                      key={msg._id}
                      style={{
                        alignSelf: isMe ? 'flex-end' : 'flex-start',
                        maxWidth: '75%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: isMe ? 'flex-end' : 'flex-start',
                      }}
                    >
                      <div className={`chat-bubble ${isMe ? 'user' : 'other'}`}>
                        {msg.content}
                      </div>
                      <div className="flex items-center gap-sm text-muted" style={{ fontSize: '0.72rem', marginTop: '4px' }}>
                        <span>{isMe ? 'You' : msg.sender?.name || 'Peer'} • {timeAgo(msg.createdAt)}</span>
                        {!isMe && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setReportModal({ open: true, messageId: msg._id, reason: '' })}
                            style={{ padding: '2px 4px', fontSize: '0.7rem' }}
                          >
                            <Flag size={11} />
                            Report
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Input or Read-Only Notice */}
              {activeConversation.canSend ? (
                <form onSubmit={handleSendMessage} className="chat-input-bar">
                  <input
                    type="text"
                    className="input"
                    aria-label="Transaction chat message"
                    placeholder="Coordinate campus handover spot, time, and payment..."
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    maxLength={2000}
                    disabled={sending}
                  />
                  <button type="submit" className="btn btn-primary" disabled={sending || !messageText.trim()}>
                    <Send size={15} />
                    {sending ? 'Sending…' : 'Send'}
                  </button>
                </form>
              ) : (
                <div
                  style={{
                    padding: '12px 18px',
                    borderTop: '1px solid var(--border-color)',
                    background: 'var(--bg-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    fontSize: '0.84rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Lock size={15} />
                  <span>
                    This transaction conversation is read-only (
                    {activeConversation.isBlocked
                      ? 'blocked by participant'
                      : `status: ${formatPurchaseStatus(activeConversation.purchaseRequest?.status)}`}
                    ).
                  </span>
                </div>
              )}
            </>
          ) : (
            <div style={{ margin: 'auto', padding: '24px', textAlign: 'center', color: 'var(--text-secondary)' }}>
              Select a transaction on the left to view messages and manage handover.
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      <ConfirmModal
        open={confirmState.open}
        loading={actionLoading}
        variant={confirmState.type === 'complete' ? 'primary' : 'danger'}
        title={
          confirmState.type === 'complete'
            ? 'Complete Transaction'
            : confirmState.type === 'cancel'
            ? 'Cancel Transaction'
            : activeConversation?.blockedByMe
            ? 'Unblock Conversation'
            : 'Block Conversation'
        }
        message={
          confirmState.type === 'complete'
            ? 'Mark this transaction as completed? The item will be marked as SOLD and this conversation will become read-only.'
            : confirmState.type === 'cancel'
            ? 'Cancel this accepted transaction? The listing will be released back to Available and this conversation will become read-only.'
            : activeConversation?.blockedByMe
            ? 'Unblock this conversation so participants can send messages again?'
            : 'Block messaging in this transaction conversation? Neither participant will be able to send new messages.'
        }
        confirmLabel={
          confirmState.type === 'complete'
            ? 'Mark Completed'
            : confirmState.type === 'cancel'
            ? 'Cancel Transaction'
            : activeConversation?.blockedByMe
            ? 'Unblock'
            : 'Block'
        }
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState({ open: false, type: null })}
      />

      {/* Report Message Modal */}
      {reportModal.open && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="report-msg-title">
          <form onSubmit={handleReportMessage} className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3 id="report-msg-title">Report Transaction Message</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setReportModal({ open: false, messageId: null, reason: '' })}
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '12px' }}>
              Only this specific message and essential transaction metadata will be shared with campus moderators.
            </p>
            <textarea
              className="textarea mb-md"
              required
              rows={3}
              placeholder="Reason for reporting (e.g. scam attempt, harassment)..."
              value={reportModal.reason}
              onChange={(e) => setReportModal((p) => ({ ...p, reason: e.target.value }))}
            />
            <div className="flex gap-sm" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setReportModal({ open: false, messageId: null, reason: '' })}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-danger-solid">
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
