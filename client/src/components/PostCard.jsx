import React, { useState } from 'react';
import {
  Heart,
  MessageCircle,
  Bookmark,
  Flag,
  Trash2,
  Edit3,
  CheckCircle2,
  EyeOff,
  Award,
  CornerDownRight,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { TAGS, TAG_COLORS, timeAgo, getInitial } from '../utils/helpers';
import ConfirmModal from './ConfirmModal';
import api from '../api/client';

export default function PostCard({ post, onPostUpdated }) {
  const { user, showToast } = useAuth();
  const postId = post.id || post._id;

  const [likes, setLikes] = useState(post.likeCount ?? post.like_count ?? 0);
  const [hasLiked, setHasLiked] = useState(Boolean(post.has_liked));
  const [saves, setSaves] = useState(post.bookmarkCount ?? post.save_count ?? 0);
  const [hasSaved, setHasSaved] = useState(Boolean(post.has_saved));
  const [isResolved, setIsResolved] = useState(Boolean(post.isResolved));

  const [comments, setComments] = useState([]);
  const [commentCount, setCommentCount] = useState(post.commentCount ?? post.comment_count ?? 0);
  const [showComments, setShowComments] = useState(false);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [isAnonComment, setIsAnonComment] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [submittingComment, setSubmittingComment] = useState(false);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(post.title || '');
  const [editContent, setEditContent] = useState(post.content || '');
  const [editTag, setEditTag] = useState(post.tag || 'Academics');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  const isAnon = Boolean(post.isAnonymous || post.is_anonymous);
  const authorName = isAnon
    ? 'Anonymous Student'
    : post.author?.name || post.author_name || 'Student';
  const authorUsername = isAnon
    ? 'anonymous'
    : post.author?.username || post.author_username || '';
  const authorDept = isAnon
    ? null
    : post.author?.department || post.author_department;

  const tagClass = TAG_COLORS[post.tag] || 'badge-neutral';
  const isOwner = Boolean(post.isOwner);

  const handleLike = async () => {
    try {
      const { data } = await api.post(`/posts/${postId}/like`);
      setHasLiked(data.has_liked);
      setLikes(data.likeCount);
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update like', 'error');
    }
  };

  const handleSave = async () => {
    try {
      const { data } = await api.post(`/posts/${postId}/bookmark`);
      setHasSaved(data.has_saved);
      setSaves(data.bookmarkCount);
      showToast(data.has_saved ? 'Saved to bookmarks' : 'Removed from bookmarks', 'info');
      if (onPostUpdated) onPostUpdated();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update bookmark', 'error');
    }
  };

  const handleToggleResolved = async () => {
    try {
      const { data } = await api.post(`/posts/${postId}/resolve`);
      setIsResolved(data.isResolved);
      showToast(data.isResolved ? 'Marked as resolved' : 'Reopened discussion', 'info');
      if (onPostUpdated) onPostUpdated();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update status', 'error');
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editContent.trim() || savingEdit) return;
    setSavingEdit(true);
    try {
      await api.put(`/posts/${postId}`, {
        title: editTitle.trim(),
        content: editContent.trim(),
        tag: editTag,
      });
      showToast('Discussion updated.', 'success');
      setEditModalOpen(false);
      if (onPostUpdated) onPostUpdated();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update discussion', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeletePost = async () => {
    try {
      await api.delete(`/posts/${postId}`);
      showToast('Discussion removed.', 'success');
      setDeleteConfirmOpen(false);
      if (onPostUpdated) onPostUpdated();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to delete post', 'error');
    }
  };

  const handleReport = async (e) => {
    e.preventDefault();
    if (!reportReason.trim()) return;
    try {
      await api.post(`/posts/${postId}/report`, { reason: reportReason.trim() });
      showToast('Report submitted. Moderators will review it shortly.', 'info');
      setReportModalOpen(false);
      setReportReason('');
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to report post', 'error');
    }
  };

  const toggleComments = async () => {
    const next = !showComments;
    setShowComments(next);
    if (next && comments.length === 0) {
      setLoadingComments(true);
      try {
        const { data } = await api.get(`/posts/${postId}`);
        setComments(data.comments || []);
      } catch {
        showToast('Failed to load answers', 'error');
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim() || submittingComment) return;

    setSubmittingComment(true);
    try {
      const { data } = await api.post(`/posts/${postId}/comments`, {
        content: commentText.trim(),
        isAnonymous: isAnonComment,
        parentComment: replyTo ? replyTo.id || replyTo._id : null,
      });
      setComments((prev) => [...prev, data.comment]);
      setCommentCount(data.commentCount);
      setCommentText('');
      setIsAnonComment(false);
      setReplyTo(null);
      showToast('Reply posted!', 'success');
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to add reply', 'error');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId) => {
    try {
      const { data } = await api.delete(`/posts/${postId}/comments/${commentId}`);
      setComments((prev) => prev.filter((c) => (c.id || c._id) !== commentId));
      setCommentCount(data.commentCount);
      showToast('Reply deleted.', 'info');
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to delete reply', 'error');
    }
  };

  const handleMarkHelpful = async (commentId) => {
    try {
      const { data } = await api.post(`/posts/${postId}/comments/${commentId}/helpful`);
      setComments((prev) =>
        prev.map((c) => ((c.id || c._id) === commentId ? { ...c, isHelpful: data.isHelpful } : c))
      );
      if (data.isHelpful) setIsResolved(true);
      showToast(data.isHelpful ? 'Marked as helpful answer!' : 'Helpful badge removed', 'info');
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update answer', 'error');
    }
  };

  return (
    <article className="post-card">
      <div className="post-header">
        <div className="flex items-center gap-md" style={{ minWidth: 0 }}>
          <div className={`post-avatar ${isAnon ? 'anon' : ''}`}>
            {isAnon ? <EyeOff size={18} /> : getInitial(authorName)}
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="flex items-center gap-sm flex-wrap">
              <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>{authorName}</span>
              {authorDept && (
                <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                  {authorDept}
                </span>
              )}
              {isResolved && (
                <span className="badge badge-success" style={{ padding: '1px 8px', fontSize: '0.7rem' }}>
                  <CheckCircle2 size={11} />
                  Resolved
                </span>
              )}
            </div>
            <div className="text-muted" style={{ fontSize: '0.76rem', marginTop: '2px' }}>
              {timeAgo(post.createdAt || post.created_at)}
              {!isAnon && authorUsername && ` • @${authorUsername}`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-xs flex-wrap">
          <span className={`badge ${tagClass}`}>{post.tag}</span>
          {isOwner && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              title="Edit post"
              aria-label="Edit post"
              onClick={() => setEditModalOpen(true)}
            >
              <Edit3 size={15} />
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            title="Report post"
            aria-label="Report post"
            onClick={() => setReportModalOpen(true)}
          >
            <Flag size={15} />
          </button>
          {(isOwner || user?.role === 'admin') && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              title="Delete post"
              aria-label="Delete post"
              onClick={() => setDeleteConfirmOpen(true)}
              style={{ color: 'var(--danger-text)' }}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      <div className="post-body">
        {post.title && (
          <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.08rem', fontWeight: 700, marginBottom: '6px' }}>
            {post.title}
          </h3>
        )}
        <p style={{ whiteSpace: 'pre-wrap', color: 'var(--text-primary)' }}>{post.content}</p>

        {post.tags && post.tags.length > 0 && (
          <div className="flex gap-xs flex-wrap mt-sm">
            {post.tags.map((t, i) => (
              <span key={i} className="badge badge-neutral" style={{ fontSize: '0.72rem' }}>
                #{t}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="post-actions">
        <button
          type="button"
          className={`action-pill ${hasLiked ? 'active' : ''}`}
          onClick={handleLike}
        >
          <Heart size={14} fill={hasLiked ? 'currentColor' : 'none'} />
          <span>{likes}</span>
        </button>

        <button type="button" className="action-pill" onClick={toggleComments}>
          <MessageCircle size={14} />
          <span>{commentCount} Answers</span>
        </button>

        <button
          type="button"
          className={`action-pill ${hasSaved ? 'active' : ''}`}
          onClick={handleSave}
        >
          <Bookmark size={14} fill={hasSaved ? 'currentColor' : 'none'} />
          <span>{saves}</span>
        </button>

        {isOwner && (
          <button
            type="button"
            className={`btn btn-sm ${isResolved ? 'btn-success' : 'btn-secondary'}`}
            style={{ marginLeft: 'auto' }}
            onClick={handleToggleResolved}
          >
            <CheckCircle2 size={14} />
            {isResolved ? 'Resolved' : 'Mark Resolved'}
          </button>
        )}
      </div>

      {showComments && (
        <div className="comments-section">
          {loadingComments ? (
            <div className="flex flex-col gap-sm">
              <div className="skeleton skeleton-line" style={{ width: '80%' }} />
              <div className="skeleton skeleton-line" style={{ width: '60%' }} />
            </div>
          ) : comments.length === 0 ? (
            <p className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '12px' }}>
              No answers yet. Share your perspective below!
            </p>
          ) : (
            <div className="flex flex-col gap-sm mb-md">
              {comments.map((c) => {
                const cId = c.id || c._id;
                const isReply = Boolean(c.parentComment);
                return (
                  <div
                    key={cId}
                    className={`comment-item ${c.isHelpful ? 'helpful' : ''}`}
                    style={{ marginLeft: isReply ? '22px' : '0' }}
                  >
                    <div className="flex items-center justify-between gap-sm">
                      <div className="flex items-center gap-xs flex-wrap">
                        {isReply && <CornerDownRight size={13} color="var(--text-secondary)" />}
                        <strong style={{ fontSize: '0.85rem' }}>
                          {c.isAnonymous ? 'Anonymous Student' : c.author?.name || 'Student'}
                        </strong>
                        {c.isHelpful && (
                          <span className="badge badge-success" style={{ padding: '1px 7px', fontSize: '0.68rem' }}>
                            <Award size={11} />
                            Helpful Answer
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-xs">
                        <span className="text-muted" style={{ fontSize: '0.72rem' }}>
                          {timeAgo(c.createdAt)}
                        </span>
                        {(c.isOwner || user?.role === 'admin') && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label="Delete reply"
                            onClick={() => handleDeleteComment(cId)}
                            style={{ padding: '2px 4px', color: 'var(--danger-text)' }}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>

                    <p style={{ fontSize: '0.88rem', marginTop: '4px', lineHeight: 1.5 }}>{c.content}</p>

                    <div className="flex items-center gap-md mt-sm">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 6px', fontSize: '0.75rem' }}
                        onClick={() => setReplyTo(c)}
                      >
                        Reply
                      </button>
                      {isOwner && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{
                            padding: '2px 6px',
                            fontSize: '0.75rem',
                            color: c.isHelpful ? 'var(--text-secondary)' : 'var(--success)',
                          }}
                          onClick={() => handleMarkHelpful(cId)}
                        >
                          {c.isHelpful ? 'Unmark helpful' : 'Mark helpful'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleAddComment}>
            {replyTo && (
              <div className="flex items-center justify-between mb-sm" style={{ fontSize: '0.78rem', color: 'var(--accent-secondary)' }}>
                <span>
                  Replying to {replyTo.isAnonymous ? 'Anonymous Student' : replyTo.author?.name || 'Student'}
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReplyTo(null)}>
                  Cancel reply
                </button>
              </div>
            )}
            <textarea
              className="textarea mb-sm"
              rows={2}
              placeholder="Write an answer or helpful reply..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              required
            />
            <div className="flex items-center justify-between flex-wrap gap-sm">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={isAnonComment}
                  onChange={(e) => setIsAnonComment(e.target.checked)}
                />
                <span>Reply anonymously</span>
              </label>
              <button type="submit" className="btn btn-primary btn-sm" disabled={submittingComment}>
                {submittingComment ? 'Posting…' : 'Post Answer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Post Modal */}
      {editModalOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="edit-post-title">
          <form onSubmit={handleSaveEdit} className="modal-card">
            <div className="modal-header">
              <h3 id="edit-post-title">Edit Discussion</h3>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setEditModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="flex flex-col gap-md">
              <div>
                <label className="form-label" htmlFor={`edit-title-${postId}`}>Title</label>
                <input
                  id={`edit-title-${postId}`}
                  type="text"
                  className="input"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label" htmlFor={`edit-tag-${postId}`}>Category</label>
                <select
                  id={`edit-tag-${postId}`}
                  className="select"
                  value={editTag}
                  onChange={(e) => setEditTag(e.target.value)}
                >
                  {TAGS.filter((t) => t !== 'All').map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label" htmlFor={`edit-content-${postId}`}>Content *</label>
                <textarea
                  id={`edit-content-${postId}`}
                  className="textarea"
                  rows={4}
                  required
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                />
              </div>
              <div className="flex gap-sm" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingEdit}>
                  {savingEdit ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Report Modal */}
      {reportModalOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="report-post-title">
          <form onSubmit={handleReport} className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3 id="report-post-title">Report Discussion</h3>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setReportModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <p className="text-muted" style={{ fontSize: '0.86rem', marginBottom: '12px' }}>
              Explain why this post violates campus community guidelines:
            </p>
            <textarea
              className="textarea mb-md"
              required
              rows={3}
              placeholder="Reason (e.g. academic misconduct, harassment, spam)..."
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
            />
            <div className="flex gap-sm" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setReportModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-danger-solid">
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={deleteConfirmOpen}
        title="Delete Discussion"
        message="Are you sure you want to delete this discussion post? This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={handleDeletePost}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </article>
  );
}
