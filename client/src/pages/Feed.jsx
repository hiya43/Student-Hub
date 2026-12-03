import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Search, MessageSquarePlus, EyeOff, MessageSquare, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { TAGS } from '../utils/helpers';
import WindowCard from '../components/WindowCard';
import PostCard from '../components/PostCard';
import api from '../api/client';

export default function Feed() {
  const { showToast } = useAuth();
  const location = useLocation();

  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [filter, setFilter] = useState('All');
  const [sort, setSort] = useState('latest');
  const [search, setSearch] = useState('');

  // Compose state
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tag, setTag] = useState('Academics');
  const [tagsInput, setTagsInput] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [posting, setPosting] = useState(false);

  const fetchSeqRef = useRef(0);

  const fetchPosts = async (targetPage = 1, append = false) => {
    const reqSeq = ++fetchSeqRef.current;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError('');

    try {
      const params = { sort, page: targetPage, limit: 15 };
      if (filter !== 'All') params.tag = filter;
      if (search.trim()) params.search = search.trim();

      const { data } = await api.get('/posts', { params });
      if (reqSeq !== fetchSeqRef.current) return; // Ignore stale response

      let fetched = data.posts || [];

      // If deep-linked via ?post=<id> on page 1, ensure that post is visible at top if not already in page 1
      const urlPostId = new URLSearchParams(location.search).get('post');
      if (!append && urlPostId && !fetched.some((p) => (p.id || p._id) === urlPostId)) {
        try {
          const singleRes = await api.get(`/posts/${urlPostId}`);
          if (singleRes.data?.post) {
            fetched = [singleRes.data.post, ...fetched];
          }
        } catch {}
      }

      setPosts((prev) => (append ? [...prev, ...fetched] : fetched));
      setPage(data.pagination?.page || targetPage);
      setTotalPages(data.pagination?.pages || 1);
    } catch (err) {
      if (reqSeq !== fetchSeqRef.current) return;
      const msg = err.response?.data?.error || 'Failed to load campus discussions.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      if (reqSeq === fetchSeqRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  };

  useEffect(() => {
    fetchPosts(1, false);
  }, [filter, sort, location.search]);

  const handleCreatePost = async (e) => {
    e.preventDefault();
    if (!content.trim() || posting) return;

    setPosting(true);
    try {
      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);

      await api.post('/posts', {
        title: title.trim(),
        content: content.trim(),
        tag,
        tags: parsedTags,
        isAnonymous,
      });

      setTitle('');
      setContent('');
      setTagsInput('');
      setIsAnonymous(false);
      showToast('Discussion published!', 'success');
      fetchPosts(1, false);
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to publish post', 'error');
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="flex flex-col gap-lg" style={{ maxWidth: '920px', margin: '0 auto' }}>
      <div className="page-header" style={{ marginBottom: '4px' }}>
        <div>
          <h1>Campus Feed</h1>
          <p>Ask academic questions, share advice, or post anonymously with DSATM peers.</p>
        </div>
      </div>

      {/* Discussion Composer */}
      <WindowCard
        title="New Discussion"
        icon={<MessageSquarePlus size={17} color="var(--accent-secondary)" />}
      >
        <form onSubmit={handleCreatePost} className="flex flex-col gap-sm">
          <input
            type="text"
            className="input"
            placeholder="Title (e.g. How does MLFQ prevent starvation?)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            className="textarea"
            placeholder="Describe your question, share context, or start a campus thread…"
            rows={3}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
          />
          <input
            type="text"
            className="input"
            placeholder="Tags (comma-separated, e.g. DSA, Internships, OS)"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
          />

          <div className="flex items-center justify-between flex-wrap gap-md mt-sm">
            <div className="flex items-center gap-md flex-wrap">
              <select
                className="select"
                aria-label="Discussion category"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                style={{ width: 'auto', minWidth: '180px' }}
              >
                {TAGS.filter((t) => t !== 'All').map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                />
                <EyeOff size={15} />
                <span>Post anonymously</span>
              </label>
            </div>

            <button type="submit" className="btn btn-primary" disabled={posting}>
              {posting ? 'Publishing…' : 'Publish Discussion'}
            </button>
          </div>
        </form>
      </WindowCard>

      {/* Search & Sort */}
      <div className="card" style={{ padding: '14px 16px' }}>
        <div className="flex items-center gap-sm flex-wrap">
          <div style={{ flex: '1 1 240px', position: 'relative' }}>
            <Search
              size={16}
              color="var(--text-secondary)"
              style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              type="text"
              className="input"
              placeholder="Search discussions by keyword..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchPosts(1, false)}
              style={{ paddingLeft: '36px' }}
            />
          </div>
          <button type="button" className="btn btn-primary" onClick={() => fetchPosts(1, false)}>
            Search
          </button>
          <select
            className="select"
            aria-label="Sort discussions"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            style={{ width: 'auto', minWidth: '175px' }}
          >
            <option value="latest">Latest Discussions</option>
            <option value="popular">Most Popular</option>
            <option value="unanswered">Unanswered Doubts</option>
          </select>
        </div>
      </div>

      {/* Category Filter Chips */}
      <div className="filter-bar">
        {TAGS.map((t) => (
          <button
            key={t}
            type="button"
            className={`chip ${filter === t ? 'active' : ''}`}
            onClick={() => setFilter(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Discussions List */}
      <div>
        {loading ? (
          <div className="flex flex-col gap-md">
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton-card">
                <div className="skeleton skeleton-line" style={{ width: '40%' }} />
                <div className="skeleton skeleton-line" style={{ width: '85%' }} />
                <div className="skeleton skeleton-line" style={{ width: '65%' }} />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="alert alert-error">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        ) : posts.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <MessageSquare size={22} />
            </div>
            <h3>No discussions found</h3>
            <p>Try adjusting your search or filter, or start a new discussion above.</p>
          </div>
        ) : (
          <>
            {posts.map((post) => (
              <PostCard key={post.id || post._id} post={post} onPostUpdated={() => fetchPosts(1, false)} />
            ))}

            {page < totalPages && (
              <div className="text-center mt-md">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={loadingMore}
                  onClick={() => fetchPosts(page + 1, true)}
                >
                  {loadingMore ? 'Loading more…' : 'Load More Discussions'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
