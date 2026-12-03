import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PostCard from '../components/PostCard';
import api from '../api/client';

export default function SavedPosts() {
  const { showToast } = useAuth();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchSaved = async () => {
    try {
      const { data } = await api.get('/posts/saved');
      setPosts(data.posts || []);
    } catch {
      showToast('Failed to load saved posts', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSaved();
  }, []);

  return (
    <div style={{ maxWidth: '940px', margin: '0 auto' }}>
      <div className="page-header">
        <div>
          <h1>Saved Discussions</h1>
          <p>Threads and answers you bookmarked for quick reference.</p>
        </div>
        <Link to="/app/discussions" className="btn btn-secondary">
          <ArrowLeft size={16} />
          Back to Discussions
        </Link>
      </div>

      {loading ? (
        <div className="flex flex-col gap-md">
          {[1, 2].map((i) => (
            <div key={i} className="skeleton-card">
              <div className="skeleton skeleton-line" style={{ width: '50%' }} />
              <div className="skeleton skeleton-line" style={{ width: '80%' }} />
            </div>
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Bookmark size={22} />
          </div>
          <h3>No saved posts yet</h3>
          <p>Bookmark any discussion thread to keep it accessible here.</p>
        </div>
      ) : (
        posts.map((post) => (
          <PostCard key={post.id || post._id} post={post} onPostUpdated={fetchSaved} />
        ))
      )}
    </div>
  );
}
