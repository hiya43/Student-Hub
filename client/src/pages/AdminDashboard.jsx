import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  BarChart3,
  TrendingUp,
  Flag,
  Users,
  MessageSquare,
  ShoppingBag,
  Megaphone,
  ScrollText,
  Activity,
  ArrowLeft,
  Download,
  ShieldAlert,
  Eye,
  Trash2,
  X,
  Check,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { timeAgo } from '../utils/helpers';
import WindowCard from '../components/WindowCard';
import ConfirmModal from '../components/ConfirmModal';
import api from '../api/client';

const CHART_COLORS = ['#7C3AED', '#A78BFA', '#22C55E', '#F59E0B', '#38BDF8', '#F472B6', '#DC2626'];
const TOOLTIP_STYLE = {
  backgroundColor: '#161922',
  border: '1px solid #292D38',
  borderRadius: '10px',
  color: '#F8FAFC',
  fontSize: '0.82rem',
};

export default function AdminDashboard() {
  const { user, showToast } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('overview');
  const [stats, setStats] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [dateRange, setDateRange] = useState('30d');
  const [reports, setReports] = useState([]);
  const [students, setStudents] = useState([]);
  const [communityPosts, setCommunityPosts] = useState([]);
  const [marketItems, setMarketItems] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [systemHealth, setSystemHealth] = useState(null);
  const [loading, setLoading] = useState(true);

  // User filters
  const [userSearch, setUserSearch] = useState('');
  const [userDept, setUserDept] = useState('All');
  const [userYear, setUserYear] = useState('All');
  const [userStatus, setUserStatus] = useState('All');

  // Announcement state
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [broadcasting, setBroadcasting] = useState(false);

  // Modals
  const [warnModal, setWarnModal] = useState({ open: false, userId: null, userName: '', reason: '' });
  const [userDetailModal, setUserDetailModal] = useState(null);
  const [unmaskModal, setUnmaskModal] = useState({ open: false, postId: null, reason: '', authorResult: null });
  const [confirmModal, setConfirmModal] = useState({ open: false, type: null, payload: null, title: '', message: '' });
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    if (user && user.role !== 'admin') {
      navigate('/app/home');
    }
  }, [user, navigate]);

  const loadData = async () => {
    setLoading(true);
    try {
      if (activeTab === 'overview') {
        const { data } = await api.get('/admin/stats');
        setStats(data.stats);
      } else if (activeTab === 'analytics') {
        const { data } = await api.get(`/admin/analytics?range=${dateRange}`);
        setAnalytics(data.analytics);
      } else if (activeTab === 'reports') {
        const { data } = await api.get('/admin/reports');
        setReports(data.reports || []);
      } else if (activeTab === 'users') {
        const params = {};
        if (userDept !== 'All') params.department = userDept;
        if (userYear !== 'All') params.year = userYear;
        if (userStatus !== 'All') params.status = userStatus;
        if (userSearch.trim()) params.search = userSearch.trim();
        const { data } = await api.get('/admin/users', { params });
        setStudents(data.users || []);
      } else if (activeTab === 'community') {
        const { data } = await api.get('/admin/community');
        setCommunityPosts(data.posts || []);
      } else if (activeTab === 'marketplace') {
        const { data } = await api.get('/admin/marketplace');
        setMarketItems(data.items || []);
      } else if (activeTab === 'audit') {
        const { data } = await api.get('/admin/audit-logs');
        setAuditLogs(data.logs || []);
      } else if (activeTab === 'health') {
        const { data } = await api.get('/admin/system-health');
        setSystemHealth(data.health);
      }
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to fetch admin data', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeTab, dateRange]);

  const handleResolveReport = async (reportId, status, removeContent = false) => {
    try {
      await api.put(`/admin/reports/${reportId}`, {
        status,
        removeContent,
        reviewNotes: `Admin decision: ${status}${removeContent ? ' (content removed)' : ''}`,
      });
      showToast(`Report marked as ${status}.`, 'success');
      loadData();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update report status', 'error');
    }
  };

  const handleConfirmAction = async () => {
    const { type, payload } = confirmModal;
    setActionBusy(true);
    try {
      if (type === 'suspend') {
        const nextSuspended = !payload.suspended;
        await api.put(`/admin/users/${payload.id || payload._id}/suspend`, {
          suspended: nextSuspended,
          reason: nextSuspended ? 'Suspended by campus administration' : '',
        });
        showToast(`User ${nextSuspended ? 'suspended' : 'restored'} successfully.`, 'success');
      } else if (type === 'delete-post') {
        await api.delete(`/posts/${payload}`, { data: { reason: 'Removed via Admin Portal' } });
        showToast('Discussion post removed.', 'info');
      } else if (type === 'delete-listing') {
        await api.delete(`/marketplace/${payload}`, { data: { reason: 'Removed via Admin Portal' } });
        showToast('Marketplace listing removed and transactions updated.', 'info');
      }
      setConfirmModal({ open: false, type: null, payload: null, title: '', message: '' });
      loadData();
    } catch (err) {
      showToast(err.response?.data?.error || 'Action failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleIssueWarning = async (e) => {
    e.preventDefault();
    if (!warnModal.reason.trim()) return;
    try {
      await api.post(`/admin/users/${warnModal.userId}/warn`, { reason: warnModal.reason.trim() });
      showToast('Formal warning issued to student.', 'success');
      setWarnModal({ open: false, userId: null, userName: '', reason: '' });
      loadData();
    } catch {
      showToast('Failed to issue warning', 'error');
    }
  };

  const handleUnmaskAuthor = async (e) => {
    e.preventDefault();
    if (!unmaskModal.reason.trim()) return;
    try {
      const { data } = await api.post('/admin/unmask-author', {
        postId: unmaskModal.postId,
        reason: unmaskModal.reason.trim(),
      });
      setUnmaskModal((prev) => ({ ...prev, authorResult: data.author }));
      showToast('Author unmasked and recorded in audit log.', 'info');
    } catch {
      showToast('Failed to unmask author', 'error');
    }
  };

  const handleBroadcastAnnouncement = async (e) => {
    e.preventDefault();
    if (!announcementTitle.trim() || !announcementMessage.trim()) return;
    setBroadcasting(true);
    try {
      const { data } = await api.post('/admin/announcements', {
        title: announcementTitle.trim(),
        message: announcementMessage.trim(),
      });
      showToast(data.message, 'success');
      setAnnouncementTitle('');
      setAnnouncementMessage('');
    } catch {
      showToast('Failed to broadcast announcement', 'error');
    } finally {
      setBroadcasting(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await api.get('/admin/analytics/csv', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'student_hub_analytics.csv');
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      showToast('Failed to export CSV', 'error');
    }
  };

  const navTabs = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'analytics', label: 'Analytics', icon: TrendingUp },
    { id: 'reports', label: 'Reports', icon: Flag },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'community', label: 'Discussions', icon: MessageSquare },
    { id: 'marketplace', label: 'Marketplace', icon: ShoppingBag },
    { id: 'announcements', label: 'Announcements', icon: Megaphone },
    { id: 'audit', label: 'Audit Logs', icon: ScrollText },
    { id: 'health', label: 'System Health', icon: Activity },
  ];

  return (
    <div className="flex flex-col gap-lg">
      <div className="page-header">
        <div>
          <div className="flex items-center gap-sm mb-sm">
            <span className="badge badge-error">Admin Portal</span>
            <span className="badge badge-neutral">Role-Protected</span>
          </div>
          <h1>Campus Administration</h1>
          <p>Platform metrics, user governance, content moderation, and persistent audit trails.</p>
        </div>
        <Link to="/app/home" className="btn btn-secondary">
          <ArrowLeft size={16} />
          Return to Student Hub
        </Link>
      </div>

      <div className="admin-shell">
        {/* Dedicated Admin Sidebar */}
        <aside className="admin-sidebar" aria-label="Admin Portal Navigation">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`admin-nav-btn ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <span className="flex items-center gap-sm">
                  <Icon size={16} />
                  <span>{tab.label}</span>
                </span>
              </button>
            );
          })}
        </aside>

        {/* Main Content Panel */}
        <div style={{ minWidth: 0 }}>
          {/* 1. OVERVIEW */}
          {activeTab === 'overview' && (
            <div>
              {loading && !stats ? (
                <div className="stat-grid">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div key={i} className="skeleton-card">
                      <div className="skeleton skeleton-line" style={{ width: '50%' }} />
                      <div className="skeleton skeleton-line" style={{ width: '35%', height: '28px' }} />
                    </div>
                  ))}
                </div>
              ) : stats ? (
                <>
                  <p className="text-muted mb-md" style={{ fontSize: '0.84rem' }}>
                    Active student metric: {stats.active_definition}
                  </p>
                  <div className="stat-grid">
                    {[
                      { label: 'Registered Students', val: stats.total_users },
                      { label: 'Active Users (7d)', val: stats.active_users, accent: 'var(--success)' },
                      { label: 'Suspended Accounts', val: stats.suspended_users, accent: stats.suspended_users > 0 ? '#FCA5A5' : undefined },
                      { label: 'Total Discussions', val: stats.total_posts },
                      { label: 'Total Listings', val: stats.total_marketplace_items },
                      { label: 'Available Listings', val: stats.available_listings, accent: 'var(--success)' },
                      { label: 'Pending Requests', val: stats.pending_purchase_requests, accent: 'var(--accent-secondary)' },
                      { label: 'Completed Transactions', val: stats.completed_transactions, accent: 'var(--success)' },
                      { label: 'Pending Reports', val: stats.pending_reports, accent: stats.pending_reports > 0 ? '#FCA5A5' : undefined },
                      { label: 'AI Chat Sessions', val: stats.ai_chatbot_usage },
                    ].map((card, i) => (
                      <div key={i} className="stat-card">
                        <div className="stat-label">{card.label}</div>
                        <div className="stat-num" style={{ color: card.accent || 'var(--text-primary)' }}>
                          {card.val}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          )}

          {/* 2. ANALYTICS */}
          {activeTab === 'analytics' && (
            <div className="flex flex-col gap-md">
              <div className="card flex items-center justify-between flex-wrap gap-md" style={{ padding: '14px 18px' }}>
                <div className="flex items-center gap-sm flex-wrap">
                  <span className="text-muted" style={{ fontSize: '0.85rem', fontWeight: 600 }}>Range:</span>
                  {['7d', '30d', '90d', 'all'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`chip ${dateRange === r ? 'active' : ''}`}
                      onClick={() => setDateRange(r)}
                    >
                      {r === 'all' ? 'All Time' : `Last ${r}`}
                    </button>
                  ))}
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportCsv}>
                  <Download size={14} />
                  Export CSV
                </button>
              </div>

              {loading && !analytics ? (
                <div className="skeleton-card" style={{ height: '240px' }} />
              ) : analytics ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '18px' }}>
                  <WindowCard title="Student Registrations">
                    <div style={{ height: '240px' }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={analytics.userGrowth}>
                          <XAxis dataKey="date" stroke="#9CA3AF" fontSize={11} />
                          <YAxis stroke="#9CA3AF" fontSize={11} allowDecimals={false} />
                          <Tooltip contentStyle={TOOLTIP_STYLE} />
                          <Line type="monotone" dataKey="count" name="New Students" stroke="#A78BFA" strokeWidth={2.5} dot={{ r: 3 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </WindowCard>

                  <WindowCard title="Daily Active Users">
                    <div style={{ height: '240px' }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={analytics.dailyActiveUsers}>
                          <XAxis dataKey="date" stroke="#9CA3AF" fontSize={11} />
                          <YAxis stroke="#9CA3AF" fontSize={11} allowDecimals={false} />
                          <Tooltip contentStyle={TOOLTIP_STYLE} />
                          <Bar dataKey="activeUsers" name="Active Users" fill="#22C55E" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </WindowCard>

                  <WindowCard title="Marketplace Categories">
                    <div style={{ height: '240px' }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={analytics.marketplaceByCategory}>
                          <XAxis dataKey="name" stroke="#9CA3AF" fontSize={11} />
                          <YAxis stroke="#9CA3AF" fontSize={11} allowDecimals={false} />
                          <Tooltip contentStyle={TOOLTIP_STYLE} />
                          <Bar dataKey="value" name="Listings" fill="#7C3AED" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </WindowCard>

                  <WindowCard title="Purchase Request Statuses">
                    <div style={{ height: '240px' }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={analytics.purchaseStatusBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={75} stroke="#161922" strokeWidth={2}>
                            {analytics.purchaseStatusBreakdown?.map((_, i) => (
                              <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={TOOLTIP_STYLE} />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  </WindowCard>
                </div>
              ) : null}
            </div>
          )}

          {/* 3. REPORTS */}
          {activeTab === 'reports' && (
            <WindowCard title={`Moderation Reports (${reports.length})`}>
              {reports.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.9rem' }}>No reports submitted.</p>
              ) : (
                <div className="flex flex-col gap-md">
                  {reports.map((r) => (
                    <div key={r.id || r._id} className="card-elevated">
                      <div className="flex items-center justify-between flex-wrap gap-sm mb-sm">
                        <div className="flex items-center gap-sm">
                          <span className="badge badge-error">{r.contentType.toUpperCase()}</span>
                          <strong style={{ fontSize: '0.94rem' }}>{r.reason}</strong>
                        </div>
                        <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                          Reported by {r.reporter_name} • {timeAgo(r.createdAt)}
                        </span>
                      </div>

                      {r.explanation && (
                        <p className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '8px' }}>
                          Details: "{r.explanation}"
                        </p>
                      )}

                      {r.contentDetails && (
                        <div className="card" style={{ padding: '12px', marginBottom: '12px', fontSize: '0.85rem' }}>
                          {r.contentDetails.title && <div><strong>Title:</strong> {r.contentDetails.title}</div>}
                          {r.contentDetails.content && <div className="mt-sm">{r.contentDetails.content}</div>}
                          {r.contentDetails.authorName && (
                            <div className="flex items-center gap-sm mt-sm">
                              <span><strong>Author:</strong> {r.contentDetails.authorName}</span>
                              {r.contentDetails.isAnonymous && r.contentType === 'post' && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  style={{ padding: '2px 8px', fontSize: '0.74rem' }}
                                  onClick={() => setUnmaskModal({ open: true, postId: r.contentId, reason: '', authorResult: null })}
                                >
                                  <Eye size={12} />
                                  Unmask Author (Audited)
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex gap-sm flex-wrap">
                        {['pending', 'under_review'].includes(r.status) ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-danger-solid btn-sm"
                              onClick={() => handleResolveReport(r.id || r._id, 'upheld', true)}
                            >
                              <Trash2 size={14} />
                              Uphold & Remove Content
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handleResolveReport(r.id || r._id, 'upheld', false)}
                            >
                              <Check size={14} />
                              Uphold (Keep Content)
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleResolveReport(r.id || r._id, 'dismissed', false)}
                            >
                              Dismiss Report
                            </button>
                          </>
                        ) : (
                          <span className="badge badge-neutral">
                            {r.status.toUpperCase()} — {r.actionTaken}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </WindowCard>
          )}

          {/* 4. USERS */}
          {activeTab === 'users' && (
            <WindowCard title={`User Management (${students.length})`}>
              <div className="flex flex-wrap gap-sm mb-md">
                <input
                  type="text"
                  className="input"
                  placeholder="Search name, username, or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadData()}
                  style={{ flex: '1 1 200px' }}
                />
                <select className="select" value={userDept} onChange={(e) => setUserDept(e.target.value)} style={{ width: 'auto' }}>
                  <option value="All">All Departments</option>
                  <option value="Computer Science">Computer Science</option>
                  <option value="Electronics">Electronics</option>
                  <option value="Mechanical">Mechanical</option>
                  <option value="Civil">Civil</option>
                </select>
                <select className="select" value={userYear} onChange={(e) => setUserYear(e.target.value)} style={{ width: 'auto' }}>
                  <option value="All">All Years</option>
                  <option value="1st Year">1st Year</option>
                  <option value="2nd Year">2nd Year</option>
                  <option value="3rd Year">3rd Year</option>
                  <option value="4th Year">4th Year</option>
                </select>
                <select className="select" value={userStatus} onChange={(e) => setUserStatus(e.target.value)} style={{ width: 'auto' }}>
                  <option value="All">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
                <button type="button" className="btn btn-primary" onClick={loadData}>
                  Filter
                </button>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>User</th>
                      <th>Branch / Year</th>
                      <th>Activity</th>
                      <th>Warnings</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((st) => (
                      <tr key={st.id || st._id}>
                        <td>
                          <strong>{st.name}</strong>{' '}
                          <span className="text-muted">@{st.username}</span>
                          <div className="text-muted" style={{ fontSize: '0.76rem' }}>{st.email}</div>
                        </td>
                        <td>{st.department || '—'} / {st.year || '—'}</td>
                        <td className="text-muted">
                          {st.postCount} posts • {st.listingCount} listings
                        </td>
                        <td className="text-muted">
                          {st.warningCount} warns • {st.reportsAgainst} reports
                        </td>
                        <td>
                          <span className={`badge ${st.suspended ? 'badge-error' : 'badge-success'}`}>
                            {st.suspended ? 'Suspended' : 'Active'}
                          </span>
                        </td>
                        <td>
                          <div className="flex gap-xs flex-wrap">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setUserDetailModal(st)}
                            >
                              Details
                            </button>
                            {st.role !== 'admin' && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => setWarnModal({ open: true, userId: st.id || st._id, userName: st.name, reason: '' })}
                                >
                                  Warn
                                </button>
                                <button
                                  type="button"
                                  className={`btn btn-sm ${st.suspended ? 'btn-success' : 'btn-danger'}`}
                                  onClick={() =>
                                    setConfirmModal({
                                      open: true,
                                      type: 'suspend',
                                      payload: st,
                                      title: st.suspended ? 'Restore Account' : 'Suspend Account',
                                      message: st.suspended
                                        ? `Restore access for ${st.name} (@${st.username})?`
                                        : `Suspend ${st.name} (@${st.username})? They will be blocked from all protected actions.`,
                                    })
                                  }
                                >
                                  {st.suspended ? 'Restore' : 'Suspend'}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </WindowCard>
          )}

          {/* 5. COMMUNITY */}
          {activeTab === 'community' && (
            <WindowCard title={`Discussion Moderation (${communityPosts.length})`}>
              <div className="flex flex-col gap-sm">
                {communityPosts.map((p) => (
                  <div key={p._id} className="card-elevated flex items-center justify-between flex-wrap gap-md">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ fontSize: '0.94rem' }}>{p.title || p.content.slice(0, 70)}</strong>
                      <div className="text-muted" style={{ fontSize: '0.8rem', marginTop: '3px' }}>
                        {p.authorDisplay} • {p.tag} • {p.likeCount} likes • {p.commentCount} replies
                        {p.isDeleted && ' • [Removed]'}
                      </div>
                    </div>
                    {!p.isDeleted && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() =>
                          setConfirmModal({
                            open: true,
                            type: 'delete-post',
                            payload: p._id,
                            title: 'Remove Discussion',
                            message: 'Soft-delete this discussion post via moderation?',
                          })
                        }
                      >
                        <Trash2 size={14} />
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </WindowCard>
          )}

          {/* 6. MARKETPLACE */}
          {activeTab === 'marketplace' && (
            <WindowCard title={`Marketplace Moderation (${marketItems.length})`}>
              <div className="flex flex-col gap-sm">
                {marketItems.map((m) => (
                  <div key={m._id} className="card-elevated flex items-center justify-between flex-wrap gap-md">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="flex items-center gap-sm flex-wrap">
                        <strong>{m.title}</strong>
                        <span className="font-mono" style={{ color: 'var(--accent-secondary)', fontSize: '0.88rem' }}>
                          ₹{m.price}
                        </span>
                        <span className={`badge ${m.status === 'available' ? 'badge-success' : m.status === 'reserved' ? 'badge-warning' : 'badge-neutral'}`}>
                          {m.status.toUpperCase()}
                        </span>
                      </div>
                      <div className="text-muted" style={{ fontSize: '0.8rem', marginTop: '3px' }}>
                        Seller: {m.seller?.name || 'Student'} • {m.category} • {m.pendingRequestCount || 0} pending requests
                        {m.transactionMeta && (
                          <span>
                            {' '}• Active/Completed Tx ({m.transactionMeta.status}) with {m.transactionMeta.buyerName}
                          </span>
                        )}
                      </div>
                    </div>
                    {!m.isDeleted && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() =>
                          setConfirmModal({
                            open: true,
                            type: 'delete-listing',
                            payload: m._id,
                            title: 'Moderate Remove Listing',
                            message: `Remove "${m.title}"? Any active transactions will be cancelled safely and conversations archived.`,
                          })
                        }
                      >
                        <Trash2 size={14} />
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </WindowCard>
          )}

          {/* 7. ANNOUNCEMENTS */}
          {activeTab === 'announcements' && (
            <WindowCard title="Broadcast Campus Announcement" icon={<Megaphone size={17} color="var(--accent-secondary)" />}>
              <form onSubmit={handleBroadcastAnnouncement} className="flex flex-col gap-md" style={{ maxWidth: '620px' }}>
                <p className="text-muted" style={{ fontSize: '0.86rem' }}>
                  Sends an immediate persistent in-app notification to all active student accounts.
                </p>
                <div>
                  <label className="form-label" htmlFor="ann-title">Headline *</label>
                  <input
                    id="ann-title"
                    type="text"
                    className="input"
                    required
                    value={announcementTitle}
                    onChange={(e) => setAnnouncementTitle(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label" htmlFor="ann-body">Message *</label>
                  <textarea
                    id="ann-body"
                    className="textarea"
                    required
                    rows={4}
                    value={announcementMessage}
                    onChange={(e) => setAnnouncementMessage(e.target.value)}
                  />
                </div>
                <div>
                  <button type="submit" className="btn btn-primary" disabled={broadcasting}>
                    {broadcasting ? 'Broadcasting…' : 'Broadcast Announcement'}
                  </button>
                </div>
              </form>
            </WindowCard>
          )}

          {/* 8. AUDIT LOGS */}
          {activeTab === 'audit' && (
            <WindowCard title={`Administrative Audit Trail (${auditLogs.length})`}>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Timestamp</th>
                      <th>Action</th>
                      <th>Admin</th>
                      <th>Target</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.map((log) => (
                      <tr key={log._id}>
                        <td className="text-muted" style={{ whiteSpace: 'nowrap' }}>
                          {new Date(log.timestamp).toLocaleString()}
                        </td>
                        <td><span className="badge badge-accent">{log.action}</span></td>
                        <td>{log.actor?.name || 'System'}</td>
                        <td>{log.targetType}</td>
                        <td className="font-mono text-muted" style={{ fontSize: '0.76rem' }}>
                          {JSON.stringify(log.details || {})}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </WindowCard>
          )}

          {/* 9. SYSTEM HEALTH */}
          {activeTab === 'health' && (
            <WindowCard title="System Health Diagnostics" icon={<Activity size={17} color="var(--accent-secondary)" />}>
              {systemHealth ? (
                <div className="flex flex-col gap-md" style={{ fontSize: '0.9rem' }}>
                  <div className="card-elevated">
                    <h4 className="mb-sm">MongoDB Atlas Persistence</h4>
                    <p>
                      Status:{' '}
                      <span className={`badge ${systemHealth.database?.status === 'healthy' ? 'badge-success' : 'badge-error'}`}>
                        {systemHealth.database?.status?.toUpperCase()} ({systemHealth.database?.state})
                      </span>
                    </p>
                    <p className="text-muted mt-sm" style={{ fontSize: '0.84rem' }}>
                      Database: <code>{systemHealth.database?.name}</code> • Host: <code>{systemHealth.database?.host}</code>
                    </p>
                  </div>

                  <div className="card-elevated">
                    <h4 className="mb-sm">Ollama Local AI Service</h4>
                    <p>
                      Connection:{' '}
                      <span className={`badge ${systemHealth.ollama?.online ? 'badge-success' : 'badge-warning'}`}>
                        {systemHealth.ollama?.online ? 'Online' : 'Offline'}
                      </span>
                    </p>
                    <p className="text-muted mt-sm" style={{ fontSize: '0.84rem' }}>
                      Configured Model: <code>{systemHealth.ollama?.activeModel}</code> (
                      {systemHealth.ollama?.targetModelAvailable ? 'Available' : 'Not Installed'})
                    </p>
                  </div>

                  <div className="card-elevated">
                    <h4 className="mb-sm">Node.js Runtime</h4>
                    <p className="text-muted" style={{ fontSize: '0.84rem' }}>
                      Node {systemHealth.server?.nodeVersion} • Uptime: {systemHealth.server?.uptimeSeconds}s • Memory:{' '}
                      {systemHealth.server?.memoryUsageMb} MB
                    </p>
                  </div>
                </div>
              ) : (
                <div className="skeleton skeleton-line" />
              )}
            </WindowCard>
          )}
        </div>
      </div>

      {/* User Detail Modal */}
      {userDetailModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3>{userDetailModal.name}</h3>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setUserDetailModal(null)}>
                <X size={18} />
              </button>
            </div>
            <p className="text-muted mb-md" style={{ fontSize: '0.85rem' }}>
              @{userDetailModal.username} • {userDetailModal.postCount} posts • {userDetailModal.commentCount} replies •{' '}
              {userDetailModal.reportsAgainst} reports
            </p>
            <h4 className="mb-sm" style={{ fontSize: '0.92rem' }}>
              Warning History ({userDetailModal.warningHistory?.length || 0})
            </h4>
            {userDetailModal.warningHistory?.length > 0 ? (
              <div className="flex flex-col gap-xs">
                {userDetailModal.warningHistory.map((w, i) => (
                  <div key={i} className="card-elevated" style={{ padding: '10px', fontSize: '0.84rem' }}>
                    <strong>{new Date(w.date).toLocaleDateString()}:</strong> {w.reason}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted" style={{ fontSize: '0.84rem' }}>No warnings issued.</p>
            )}
          </div>
        </div>
      )}

      {/* Warn User Modal */}
      {warnModal.open && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <form onSubmit={handleIssueWarning} className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3>Issue Warning to {warnModal.userName}</h3>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setWarnModal({ open: false, userId: null, userName: '', reason: '' })}>
                <X size={18} />
              </button>
            </div>
            <textarea
              className="textarea mb-md"
              required
              rows={3}
              placeholder="State the conduct rule violated..."
              value={warnModal.reason}
              onChange={(e) => setWarnModal({ ...warnModal, reason: e.target.value })}
            />
            <div className="flex gap-sm" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setWarnModal({ open: false, userId: null, userName: '', reason: '' })}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Issue Warning
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Unmask Author Modal */}
      {unmaskModal.open && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <div className="flex items-center gap-sm">
                <ShieldAlert size={18} color="#FCA5A5" />
                <h3>Unmask Anonymous Author</h3>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setUnmaskModal({ open: false, postId: null, reason: '', authorResult: null })}>
                <X size={18} />
              </button>
            </div>
            <p className="text-muted mb-md" style={{ fontSize: '0.84rem' }}>
              This action is permanently recorded in the administrative audit log.
            </p>
            {!unmaskModal.authorResult ? (
              <form onSubmit={handleUnmaskAuthor} className="flex flex-col gap-md">
                <textarea
                  className="textarea"
                  required
                  rows={3}
                  placeholder="Official moderation investigation reason..."
                  value={unmaskModal.reason}
                  onChange={(e) => setUnmaskModal({ ...unmaskModal, reason: e.target.value })}
                />
                <div className="flex gap-sm" style={{ justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setUnmaskModal({ open: false, postId: null, reason: '', authorResult: null })}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-danger-solid">
                    Confirm & Unmask
                  </button>
                </div>
              </form>
            ) : (
              <div className="card-elevated flex flex-col gap-xs" style={{ fontSize: '0.88rem' }}>
                <div><strong>Name:</strong> {unmaskModal.authorResult.name}</div>
                <div><strong>Username:</strong> @{unmaskModal.authorResult.username}</div>
                <div><strong>Email:</strong> {unmaskModal.authorResult.email}</div>
                <div><strong>Branch / Year:</strong> {unmaskModal.authorResult.department} ({unmaskModal.authorResult.year})</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Shared Confirm Modal */}
      <ConfirmModal
        open={confirmModal.open}
        title={confirmModal.title}
        message={confirmModal.message}
        loading={actionBusy}
        variant={confirmModal.type === 'suspend' && confirmModal.payload?.suspended ? 'primary' : 'danger'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmModal({ open: false, type: null, payload: null, title: '', message: '' })}
      />
    </div>
  );
}
