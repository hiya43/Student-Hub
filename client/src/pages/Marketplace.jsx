import React, { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Plus,
  Search,
  ShoppingBag,
  Package,
  Inbox,
  Send,
  MessageSquare,
  Edit3,
  Trash2,
  Flag,
  X,
  Check,
  XCircle,
  Eye,
  UserCheck,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { formatBadgeCount, formatPurchaseStatus } from '../utils/helpers';
import SellItemModal from '../components/marketplace/SellItemModal';
import TransactionsPane from '../components/marketplace/TransactionsPane';
import ConfirmModal from '../components/ConfirmModal';
import api from '../api/client';

const CATEGORIES = [
  'All',
  'Calculators',
  'Lab coats',
  'Engineering equipment',
  'Books',
  'Electronics',
  'Stationery',
  'Other',
];

const CONDITIONS = ['All', 'Brand New', 'Like New', 'Gently Used', 'Heavily Used'];

export default function Marketplace({ initialTab = 'browse' }) {
  const { showToast } = useAuth();
  const { summary, refreshNotifications } = useNotifications();
  const location = useLocation();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState(initialTab);
  const [sellModalOpen, setSellModalOpen] = useState(false);
  const [conversationIdParam, setConversationIdParam] = useState(null);

  // Browse state
  const [items, setItems] = useState([]);
  const [filterCategory, setFilterCategory] = useState('All');
  const [filterCondition, setFilterCondition] = useState('All');
  const [filterStatus, setFilterStatus] = useState('available');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('latest');

  // My Listings state
  const [myListings, setMyListings] = useState([]);
  const [inspectListingReqs, setInspectListingReqs] = useState(null);
  const [editingListing, setEditingListing] = useState(null);

  // Requests state
  const [sellerRequests, setSellerRequests] = useState([]);
  const [buyerRequests, setBuyerRequests] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modals
  const [selectedItem, setSelectedItem] = useState(null);
  const [buyModalOpen, setBuyModalOpen] = useState(false);
  const [buyMessage, setBuyMessage] = useState('');
  const [submittingBuy, setSubmittingBuy] = useState(false);

  const [buyerProfileModal, setBuyerProfileModal] = useState(null);
  const [reportModal, setReportModal] = useState({ open: false, listingId: null, reason: '', explanation: '' });
  const [confirmModal, setConfirmModal] = useState({ open: false, type: null, payload: null, title: '', message: '' });
  const [actionBusy, setActionBusy] = useState(false);

  // Sync URL query params
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get('tab');
    const actionParam = params.get('action');
    const convParam = params.get('conversation');
    const itemParam = params.get('item');

    if (tabParam && ['browse', 'my-listings', 'requests', 'transactions'].includes(tabParam)) {
      setActiveTab(tabParam);
    } else if (initialTab) {
      setActiveTab(initialTab);
    }

    if (actionParam === 'sell') {
      setSellModalOpen(true);
    }

    if (convParam) {
      setConversationIdParam(convParam);
      setActiveTab('transactions');
    }

    if (itemParam) {
      api
        .get(`/marketplace/${itemParam}`)
        .then(({ data }) => {
          if (data.item) setSelectedItem(data.item);
        })
        .catch(() => {});
    }
  }, [location.search, initialTab]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    const params = new URLSearchParams();
    if (tab !== 'browse') params.set('tab', tab);
    navigate(`/app/marketplace${params.toString() ? `?${params.toString()}` : ''}`, { replace: true });
  };

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { sort, status: filterStatus };
      if (filterCategory !== 'All') params.category = filterCategory;
      if (filterCondition !== 'All') params.condition = filterCondition;
      if (minPrice !== '') params.minPrice = minPrice;
      if (maxPrice !== '') params.maxPrice = maxPrice;
      if (search.trim()) params.search = search.trim();

      const { data } = await api.get('/marketplace', { params });
      setItems(data.items || []);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to load marketplace listings.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [sort, filterStatus, filterCategory, filterCondition, minPrice, maxPrice, search]);

  const fetchMyListings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/marketplace/my-listings');
      setMyListings(data.items || []);
    } catch {
      showToast('Failed to load your listings.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sellerRes, buyerRes] = await Promise.all([
        api.get('/marketplace/seller-requests'),
        api.get('/marketplace/buyer-requests'),
      ]);
      setSellerRequests(sellerRes.data.requests || []);
      setBuyerRequests(buyerRes.data.requests || []);
    } catch {
      showToast('Failed to load purchase requests.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'browse') fetchItems();
    else if (activeTab === 'my-listings') fetchMyListings();
    else if (activeTab === 'requests') fetchRequests();
    else setLoading(false);
  }, [activeTab, filterCategory, filterCondition, filterStatus, sort]);

  const handleOpenDetails = async (item) => {
    setSelectedItem(item);
    try {
      const { data } = await api.get(`/marketplace/${item.id || item._id}`);
      if (data.item) setSelectedItem(data.item);
    } catch {}
  };

  const handleRequestToBuy = async () => {
    if (!selectedItem || submittingBuy) return;
    setSubmittingBuy(true);
    try {
      await api.post('/marketplace/requests', {
        listingId: selectedItem.id || selectedItem._id,
        message: buyMessage.trim(),
      });
      showToast('Purchase request sent to the seller!', 'success');
      setBuyModalOpen(false);
      setBuyMessage('');
      setSelectedItem(null);
      fetchItems();
      refreshNotifications({ silent: true });
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to submit purchase request.', 'error');
    } finally {
      setSubmittingBuy(false);
    }
  };

  const handleApproveRequest = async (requestId) => {
    setActionBusy(true);
    try {
      const { data } = await api.put(`/marketplace/requests/${requestId}/approve`);
      showToast('Request accepted! Listing reserved and transaction chat opened.', 'success');
      if (inspectListingReqs) setInspectListingReqs(null);
      await Promise.all([fetchRequests(), fetchMyListings()]);
      refreshNotifications({ silent: true });
      if (data.conversationId) {
        setConversationIdParam(data.conversationId);
        switchTab('transactions');
      }
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to accept request.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmAction = async () => {
    const { type, payload } = confirmModal;
    setActionBusy(true);
    try {
      if (type === 'reject') {
        await api.put(`/marketplace/requests/${payload}/reject`, { reason: 'Declined by seller' });
        showToast('Purchase request rejected.', 'info');
      } else if (type === 'cancel') {
        await api.put(`/marketplace/requests/${payload}/cancel`);
        showToast('Purchase request cancelled.', 'info');
      } else if (type === 'complete') {
        await api.put(`/marketplace/requests/${payload}/complete`);
        showToast('Transaction marked completed! Item is now SOLD.', 'success');
      } else if (type === 'delete-listing') {
        await api.delete(`/marketplace/${payload}`);
        showToast('Listing removed.', 'info');
      }
      setConfirmModal({ open: false, type: null, payload: null, title: '', message: '' });
      if (inspectListingReqs) setInspectListingReqs(null);
      await Promise.all([fetchRequests(), fetchMyListings()]);
      refreshNotifications({ silent: true });
    } catch (err) {
      showToast(err.response?.data?.error || 'Action failed.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleUpdateListing = async (e) => {
    e.preventDefault();
    if (!editingListing) return;
    setActionBusy(true);
    try {
      await api.put(`/marketplace/${editingListing.id || editingListing._id}`, {
        title: editingListing.title,
        description: editingListing.description,
        category: editingListing.category,
        condition: editingListing.condition,
        price: Number(editingListing.price),
        additionalInfo: editingListing.additionalInfo || '',
      });
      showToast('Listing updated successfully.', 'success');
      setEditingListing(null);
      fetchMyListings();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update listing.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleReportSubmit = async (e) => {
    e.preventDefault();
    if (!reportModal.reason.trim()) return;
    try {
      await api.post(`/marketplace/${reportModal.listingId}/report`, {
        reason: reportModal.reason.trim(),
        explanation: reportModal.explanation.trim(),
      });
      showToast('Listing reported for moderation review.', 'info');
      setReportModal({ open: false, listingId: null, reason: '', explanation: '' });
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to report listing.', 'error');
    }
  };

  const listingStatusBadge = (status) => {
    if (status === 'available') return <span className="badge badge-success">Available</span>;
    if (status === 'reserved') return <span className="badge badge-warning">Reserved</span>;
    if (status === 'sold') return <span className="badge badge-error">Sold</span>;
    return <span className="badge badge-neutral">{status}</span>;
  };

  const requestStatusBadge = (status) => {
    const label = formatPurchaseStatus(status);
    if (status === 'approved') return <span className="badge badge-accent">{label}</span>;
    if (status === 'completed') return <span className="badge badge-success">{label}</span>;
    if (status === 'pending') return <span className="badge badge-warning">{label}</span>;
    if (status === 'rejected' || status === 'cancelled') return <span className="badge badge-error">{label}</span>;
    return <span className="badge badge-neutral">{label}</span>;
  };

  const reqBadge = formatBadgeCount(summary.requestsUnread);
  const txBadge = formatBadgeCount(summary.transactionsUnread);

  return (
    <div className="flex flex-col gap-lg">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1>Campus Marketplace</h1>
          <p>Buy and sell campus essentials safely with verified student peers.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          data-testid="sell-item-btn"
          onClick={() => setSellModalOpen(true)}
        >
          <Plus size={16} />
          Sell Item
        </button>
      </div>

      {/* Consolidated Internal Tabs */}
      <div className="tabs-bar" role="tablist" aria-label="Marketplace sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'browse'}
          className={`tab-btn ${activeTab === 'browse' ? 'active' : ''}`}
          onClick={() => switchTab('browse')}
        >
          <ShoppingBag size={15} />
          <span>Browse</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'my-listings'}
          className={`tab-btn ${activeTab === 'my-listings' ? 'active' : ''}`}
          onClick={() => switchTab('my-listings')}
        >
          <Package size={15} />
          <span>My Listings</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'requests'}
          className={`tab-btn ${activeTab === 'requests' ? 'active' : ''}`}
          data-testid="tab-marketplace-requests"
          onClick={() => switchTab('requests')}
        >
          <Inbox size={15} />
          <span>Requests</span>
          {reqBadge && (
            <span className="badge-count" data-testid="requests-tab-badge">
              {reqBadge}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'transactions'}
          className={`tab-btn ${activeTab === 'transactions' ? 'active' : ''}`}
          data-testid="tab-marketplace-transactions"
          onClick={() => switchTab('transactions')}
        >
          <MessageSquare size={15} />
          <span>Transactions</span>
          {txBadge && (
            <span className="badge-count" data-testid="transactions-tab-badge">
              {txBadge}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: BROWSE */}
      {activeTab === 'browse' && (
        <div className="flex flex-col gap-md">
          <div className="card" style={{ padding: '16px' }}>
            <div className="flex flex-wrap gap-sm items-center">
              <div style={{ flex: '1 1 220px', position: 'relative' }}>
                <Search
                  size={16}
                  color="var(--text-secondary)"
                  style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
                />
                <input
                  type="text"
                  className="input"
                  aria-label="Search marketplace"
                  placeholder="Search items by title or description..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && fetchItems()}
                  style={{ paddingLeft: '36px' }}
                />
              </div>

              <select
                className="select"
                aria-label="Filter by category"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                style={{ width: 'auto', minWidth: '155px' }}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c === 'All' ? 'All Categories' : c}</option>
                ))}
              </select>

              <select
                className="select"
                aria-label="Filter by condition"
                value={filterCondition}
                onChange={(e) => setFilterCondition(e.target.value)}
                style={{ width: 'auto', minWidth: '145px' }}
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>{c === 'All' ? 'Any Condition' : c}</option>
                ))}
              </select>

              <select
                className="select"
                aria-label="Filter by availability"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                style={{ width: 'auto', minWidth: '140px' }}
              >
                <option value="available">Available</option>
                <option value="reserved">Reserved</option>
                <option value="sold">Sold</option>
                <option value="all">All Statuses</option>
              </select>

              <input
                type="number"
                className="input"
                aria-label="Minimum price INR"
                placeholder="Min ₹"
                min="0"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                style={{ width: '96px' }}
              />
              <input
                type="number"
                className="input"
                aria-label="Maximum price INR"
                placeholder="Max ₹"
                min="0"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                style={{ width: '96px' }}
              />

              <select
                className="select"
                aria-label="Sort listings"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                style={{ width: 'auto', minWidth: '145px' }}
              >
                <option value="latest">Newest First</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>

              <button type="button" className="btn btn-primary" onClick={fetchItems}>
                Apply
              </button>
            </div>
          </div>

          {loading ? (
            <div className="card-grid">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="skeleton-card">
                  <div className="skeleton" style={{ height: '170px', marginBottom: '12px' }} />
                  <div className="skeleton skeleton-line" style={{ width: '65%' }} />
                  <div className="skeleton skeleton-line" style={{ width: '90%' }} />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="alert alert-error">{error}</div>
          ) : items.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">
                <ShoppingBag size={22} />
              </div>
              <h3>No marketplace listings found</h3>
              <p>Try clearing your filters or be the first to list an item for campus peers.</p>
            </div>
          ) : (
            <div className="card-grid">
              {items.map((item) => {
                const img = item.images && item.images.length > 0 ? item.images[0] : null;
                const isMine = item.isOwner;
                return (
                  <article key={item.id || item._id} className="card card-interactive flex flex-col justify-between gap-md">
                    <div>
                      <div
                        style={{
                          height: '185px',
                          borderRadius: '12px',
                          border: '1px solid var(--border-color)',
                          background: 'var(--bg-secondary)',
                          overflow: 'hidden',
                          position: 'relative',
                          marginBottom: '14px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {img ? (
                          <img src={img} alt={item.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <Package size={32} color="var(--text-secondary)" />
                        )}
                        <div style={{ position: 'absolute', top: '10px', left: '10px' }}>
                          {listingStatusBadge(item.status)}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-sm mb-sm">
                        <span className="badge badge-accent">{item.category}</span>
                        <span className="badge badge-neutral">{item.condition}</span>
                      </div>

                      <h3 style={{ fontSize: '1.05rem', fontWeight: 600, marginBottom: '6px' }}>{item.title}</h3>
                      <p
                        className="text-muted"
                        style={{
                          fontSize: '0.85rem',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {item.description}
                      </p>
                    </div>

                    <div>
                      <div
                        className="flex items-center justify-between"
                        style={{ paddingTop: '12px', marginBottom: '12px', borderTop: '1px solid var(--border-color)' }}
                      >
                        <span className="font-mono" style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--accent-secondary)' }}>
                          ₹{item.price}
                        </span>
                        <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                          {isMine ? 'Your Listing' : `Seller: ${item.seller?.name || 'Student'}`}
                        </span>
                      </div>

                      <div className="flex gap-sm">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ flex: 1 }}
                          onClick={() => handleOpenDetails(item)}
                        >
                          <Eye size={15} />
                          Details
                        </button>
                        {!isMine && item.status === 'available' && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ flex: 1 }}
                            onClick={() => {
                              setSelectedItem(item);
                              setBuyModalOpen(true);
                            }}
                          >
                            Request to Buy
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY LISTINGS */}
      {activeTab === 'my-listings' && (
        <div className="window-card">
          <div className="window-card-header">
            <span>My Listings ({myListings.length})</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setSellModalOpen(true)}>
              <Plus size={14} />
              Sell Item
            </button>
          </div>
          <div className="window-card-body">
            {loading ? (
              <div className="flex flex-col gap-sm">
                <div className="skeleton skeleton-line" />
                <div className="skeleton skeleton-line" style={{ width: '75%' }} />
              </div>
            ) : myListings.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <Package size={22} />
                </div>
                <h3>No listings yet</h3>
                <p>Click "+ Sell Item" to post textbooks, calculators, or lab gear for campus peers.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-md">
                {myListings.map((item) => {
                  const itemId = item.id || item._id;
                  const canModify = item.status === 'available';
                  return (
                    <div
                      key={itemId}
                      className="card-elevated flex items-center justify-between flex-wrap gap-md"
                    >
                      <div className="flex items-center gap-md" style={{ minWidth: '240px', flex: 1 }}>
                        <div
                          style={{
                            width: '64px',
                            height: '64px',
                            borderRadius: '10px',
                            border: '1px solid var(--border-color)',
                            background: 'var(--bg-card)',
                            overflow: 'hidden',
                            flexShrink: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {item.images?.[0] ? (
                            <img src={item.images[0]} alt={item.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <Package size={22} color="var(--text-secondary)" />
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div className="flex items-center gap-sm flex-wrap">
                            <h4 style={{ fontSize: '1rem', fontWeight: 600 }}>{item.title}</h4>
                            {listingStatusBadge(item.status)}
                            {item.pendingRequestCount > 0 && (
                              <span className="badge badge-accent">
                                {item.pendingRequestCount} pending request{item.pendingRequestCount > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                          <p className="text-muted" style={{ fontSize: '0.84rem', marginTop: '3px' }}>
                            ₹{item.price} • {item.category} • {item.condition} • {item.totalRequestCount || 0} total requests
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-sm flex-wrap">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setInspectListingReqs(item)}
                        >
                          <Inbox size={14} />
                          Requests ({item.totalRequestCount || 0})
                        </button>

                        {canModify && (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setEditingListing({ ...item })}
                            >
                              <Edit3 size={14} />
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() =>
                                setConfirmModal({
                                  open: true,
                                  type: 'delete-listing',
                                  payload: itemId,
                                  title: 'Remove Listing',
                                  message: `Are you sure you want to delete "${item.title}"? Any pending requests will be closed.`,
                                })
                              }
                            >
                              <Trash2 size={14} />
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REQUESTS (INCOMING & OUTGOING) */}
      {activeTab === 'requests' && (
        <div className="flex flex-col gap-lg">
          {/* Incoming Requests */}
          <section className="window-card">
            <div className="window-card-header">
              <span>Incoming Requests (As Seller • {sellerRequests.length})</span>
            </div>
            <div className="window-card-body">
              {loading ? (
                <div className="skeleton skeleton-line" />
              ) : sellerRequests.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.9rem' }}>No incoming purchase requests yet.</p>
              ) : (
                <div className="flex flex-col gap-md">
                  {sellerRequests.map((req) => (
                    <div key={req._id} className="card-elevated">
                      <div className="flex items-start justify-between flex-wrap gap-sm">
                        <div>
                          <h4 style={{ fontSize: '0.98rem', fontWeight: 600 }}>
                            {req.listing?.title || 'Listing'} — <span className="font-mono" style={{ color: 'var(--accent-secondary)' }}>₹{req.listing?.price}</span>
                          </h4>
                          <div className="flex items-center gap-sm flex-wrap text-muted" style={{ fontSize: '0.84rem', marginTop: '4px' }}>
                            <span>
                              Buyer: <strong style={{ color: 'var(--text-primary)' }}>{req.buyer?.name}</strong> (@{req.buyer?.username}) • {req.buyer?.department} ({req.buyer?.year})
                            </span>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ padding: '2px 8px', fontSize: '0.74rem' }}
                              onClick={() => setBuyerProfileModal(req.buyer)}
                            >
                              <UserCheck size={12} />
                              Buyer Profile
                            </button>
                          </div>
                          {req.message && (
                            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '8px', fontStyle: 'italic' }}>
                              "{req.message}"
                            </p>
                          )}
                        </div>
                        {requestStatusBadge(req.status)}
                      </div>

                      <div className="flex gap-sm flex-wrap mt-md">
                        {req.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={actionBusy}
                              onClick={() => handleApproveRequest(req._id)}
                            >
                              <Check size={14} />
                              Accept & Open Chat
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={actionBusy}
                              onClick={() =>
                                setConfirmModal({
                                  open: true,
                                  type: 'reject',
                                  payload: req._id,
                                  title: 'Reject Purchase Request',
                                  message: `Decline ${req.buyer?.name}'s request for "${req.listing?.title}"?`,
                                })
                              }
                            >
                              <XCircle size={14} />
                              Reject
                            </button>
                          </>
                        )}

                        {req.status === 'approved' && (
                          <>
                            {req.conversationId && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  setConversationIdParam(req.conversationId);
                                  switchTab('transactions');
                                }}
                              >
                                <MessageSquare size={14} />
                                Open Transaction Chat
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              onClick={() =>
                                setConfirmModal({
                                  open: true,
                                  type: 'complete',
                                  payload: req._id,
                                  title: 'Complete Transaction',
                                  message: 'Mark this transaction as completed? The item will be marked SOLD and chat becomes read-only.',
                                })
                              }
                            >
                              <CheckCircle2 size={14} />
                              Mark Completed
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() =>
                                setConfirmModal({
                                  open: true,
                                  type: 'cancel',
                                  payload: req._id,
                                  title: 'Cancel Transaction',
                                  message: 'Cancel this accepted request and release the listing back to Available?',
                                })
                              }
                            >
                              Cancel & Release
                            </button>
                          </>
                        )}

                        {req.status === 'completed' && req.conversationId && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setConversationIdParam(req.conversationId);
                              switchTab('transactions');
                            }}
                          >
                            View Transaction History
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Outgoing Requests */}
          <section className="window-card">
            <div className="window-card-header">
              <span>Outgoing Requests (As Buyer • {buyerRequests.length})</span>
            </div>
            <div className="window-card-body">
              {buyerRequests.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.9rem' }}>You have not sent any purchase requests yet.</p>
              ) : (
                <div className="flex flex-col gap-md">
                  {buyerRequests.map((req) => (
                    <div key={req._id} className="card-elevated">
                      <div className="flex items-start justify-between flex-wrap gap-sm">
                        <div>
                          <h4 style={{ fontSize: '0.98rem', fontWeight: 600 }}>
                            {req.listing?.title || 'Listing'} — <span className="font-mono" style={{ color: 'var(--accent-secondary)' }}>₹{req.listing?.price}</span>
                          </h4>
                          <p className="text-muted" style={{ fontSize: '0.84rem', marginTop: '4px' }}>
                            Seller: {req.seller?.name} (@{req.seller?.username})
                          </p>
                        </div>
                        {requestStatusBadge(req.status)}
                      </div>

                      <div className="flex items-center gap-sm flex-wrap mt-md">
                        {req.status === 'pending' && (
                          <>
                            <span className="text-muted" style={{ fontSize: '0.82rem' }}>
                              Waiting for seller acceptance before transaction chat opens.
                            </span>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              style={{ marginLeft: 'auto' }}
                              onClick={() =>
                                setConfirmModal({
                                  open: true,
                                  type: 'cancel',
                                  payload: req._id,
                                  title: 'Cancel Purchase Request',
                                  message: `Cancel your pending request for "${req.listing?.title}"?`,
                                })
                              }
                            >
                              Cancel Request
                            </button>
                          </>
                        )}

                        {req.status === 'approved' && (
                          <>
                            {req.conversationId && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  setConversationIdParam(req.conversationId);
                                  switchTab('transactions');
                                }}
                              >
                                <MessageSquare size={14} />
                                Open Transaction Chat
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() =>
                                setConfirmModal({
                                  open: true,
                                  type: 'cancel',
                                  payload: req._id,
                                  title: 'Cancel Purchase',
                                  message: 'Cancel this accepted purchase? The listing will be released back to Available.',
                                })
                              }
                            >
                              Cancel Purchase
                            </button>
                          </>
                        )}

                        {['completed', 'cancelled'].includes(req.status) && req.conversationId && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setConversationIdParam(req.conversationId);
                              switchTab('transactions');
                            }}
                          >
                            View Archived Transaction
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: TRANSACTIONS (CONSOLIDATED CHAT & HISTORY) */}
      {activeTab === 'transactions' && (
        <TransactionsPane
          initialConversationId={conversationIdParam}
          onTransactionUpdated={() => {
            fetchRequests();
            fetchMyListings();
          }}
        />
      )}

      {/* Sell Item Modal */}
      <SellItemModal
        open={sellModalOpen}
        onClose={() => setSellModalOpen(false)}
        onCreated={() => {
          fetchMyListings();
          fetchItems();
          switchTab('my-listings');
        }}
        showToast={showToast}
      />

      {/* Item Detail Modal */}
      {selectedItem && !buyModalOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="item-detail-title">
          <div className="modal-card" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h3 id="item-detail-title">{selectedItem.title}</h3>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setSelectedItem(null)}>
                <X size={18} />
              </button>
            </div>

            {selectedItem.images?.length > 0 && (
              <div className="flex gap-sm mb-md" style={{ overflowX: 'auto' }}>
                {selectedItem.images.map((imgSrc, i) => (
                  <img
                    key={i}
                    src={imgSrc}
                    alt={`${selectedItem.title} ${i + 1}`}
                    style={{
                      height: '210px',
                      minWidth: '240px',
                      objectFit: 'cover',
                      borderRadius: '10px',
                      border: '1px solid var(--border-color)',
                    }}
                  />
                ))}
              </div>
            )}

            <div className="flex items-center justify-between flex-wrap gap-sm mb-md">
              <span className="font-mono" style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--accent-secondary)' }}>
                ₹{selectedItem.price}
              </span>
              <div className="flex gap-xs">
                {listingStatusBadge(selectedItem.status)}
                <span className="badge badge-accent">{selectedItem.category}</span>
                <span className="badge badge-neutral">{selectedItem.condition}</span>
              </div>
            </div>

            <p style={{ fontSize: '0.92rem', lineHeight: 1.6, marginBottom: '12px', whiteSpace: 'pre-wrap' }}>
              {selectedItem.description}
            </p>

            {selectedItem.additionalInfo && (
              <div className="card-elevated mb-md" style={{ fontSize: '0.85rem' }}>
                <strong>Additional Notes:</strong> {selectedItem.additionalInfo}
              </div>
            )}

            <div
              className="text-muted"
              style={{
                fontSize: '0.85rem',
                paddingTop: '12px',
                marginBottom: '16px',
                borderTop: '1px solid var(--border-color)',
              }}
            >
              Seller: <strong style={{ color: 'var(--text-primary)' }}>{selectedItem.seller?.name}</strong> (@
              {selectedItem.seller?.username}) • {selectedItem.seller?.department || 'Student'}{' '}
              {selectedItem.seller?.year ? `(${selectedItem.seller.year})` : ''}
            </div>

            <div className="flex gap-sm">
              {!selectedItem.isOwner && selectedItem.status === 'available' && (
                selectedItem.myPurchaseRequest ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1 }}
                    onClick={() => {
                      setSelectedItem(null);
                      switchTab('requests');
                    }}
                  >
                    Request Status: {formatPurchaseStatus(selectedItem.myPurchaseRequest.status)} (View)
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    onClick={() => setBuyModalOpen(true)}
                  >
                    Request to Buy for ₹{selectedItem.price}
                  </button>
                )
              )}

              {!selectedItem.isOwner && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    const id = selectedItem.id || selectedItem._id;
                    setSelectedItem(null);
                    setReportModal({ open: true, listingId: id, reason: '', explanation: '' });
                  }}
                >
                  <Flag size={15} />
                  Report
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Buy Request Modal */}
      {buyModalOpen && selectedItem && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="buy-modal-title">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3 id="buy-modal-title">Request to Buy</h3>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setBuyModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <p className="text-muted" style={{ fontSize: '0.88rem', marginBottom: '14px' }}>
              Send a purchase request for <strong style={{ color: 'var(--text-primary)' }}>{selectedItem.title}</strong> (₹
              {selectedItem.price}). Once the seller accepts, a private transaction chat will open.
            </p>
            <textarea
              className="textarea mb-md"
              rows={3}
              maxLength={500}
              placeholder="Optional note to seller (e.g. 'Available near Main Block after 4 PM')..."
              value={buyMessage}
              onChange={(e) => setBuyMessage(e.target.value)}
            />
            <div className="flex gap-sm" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setBuyModalOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={submittingBuy}
                onClick={handleRequestToBuy}
              >
                <Send size={15} />
                {submittingBuy ? 'Sending…' : 'Submit Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inspect Requests for a Specific Listing Modal */}
      {inspectListingReqs && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="inspect-reqs-title">
          <div className="modal-card" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h3 id="inspect-reqs-title">Requests for "{inspectListingReqs.title}"</h3>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setInspectListingReqs(null)}>
                <X size={18} />
              </button>
            </div>

            {(!inspectListingReqs.requests || inspectListingReqs.requests.length === 0) ? (
              <p className="text-muted" style={{ fontSize: '0.9rem' }}>No purchase requests received for this listing yet.</p>
            ) : (
              <div className="flex flex-col gap-sm">
                {inspectListingReqs.requests.map((r) => (
                  <div key={r._id} className="card-elevated">
                    <div className="flex items-center justify-between gap-sm">
                      <div>
                        <strong>{r.buyer?.name}</strong>{' '}
                        <span className="text-muted" style={{ fontSize: '0.82rem' }}>@{r.buyer?.username}</span>
                        {r.message && (
                          <p className="text-muted" style={{ fontSize: '0.82rem', marginTop: '4px' }}>
                            "{r.message}"
                          </p>
                        )}
                      </div>
                      {requestStatusBadge(r.status)}
                    </div>
                    {r.status === 'pending' && (
                      <div className="flex gap-sm mt-sm">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={actionBusy}
                          onClick={() => handleApproveRequest(r._id)}
                        >
                          Accept & Open Chat
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={actionBusy}
                          onClick={() =>
                            setConfirmModal({
                              open: true,
                              type: 'reject',
                              payload: r._id,
                              title: 'Reject Request',
                              message: `Reject ${r.buyer?.name}'s request?`,
                            })
                          }
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Listing Modal */}
      {editingListing && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="edit-listing-title">
          <form onSubmit={handleUpdateListing} className="modal-card" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3 id="edit-listing-title">Edit Listing</h3>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setEditingListing(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="flex flex-col gap-md">
              <div>
                <label className="form-label" htmlFor="edit-title">Title</label>
                <input
                  id="edit-title"
                  type="text"
                  className="input"
                  required
                  value={editingListing.title}
                  onChange={(e) => setEditingListing({ ...editingListing, title: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label" htmlFor="edit-price">Price (INR ₹)</label>
                <input
                  id="edit-price"
                  type="number"
                  className="input"
                  required
                  min="0"
                  value={editingListing.price}
                  onChange={(e) => setEditingListing({ ...editingListing, price: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label" htmlFor="edit-desc">Description</label>
                <textarea
                  id="edit-desc"
                  className="textarea"
                  rows={3}
                  required
                  value={editingListing.description}
                  onChange={(e) => setEditingListing({ ...editingListing, description: e.target.value })}
                />
              </div>
              <div className="flex gap-sm" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditingListing(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={actionBusy}>
                  {actionBusy ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Buyer Profile Modal */}
      {buyerProfileModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: '420px' }}>
            <div className="modal-header">
              <h3>{buyerProfileModal.name}</h3>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setBuyerProfileModal(null)}>
                <X size={18} />
              </button>
            </div>
            <p className="text-muted mb-sm" style={{ fontSize: '0.86rem' }}>
              @{buyerProfileModal.username} • {buyerProfileModal.department} ({buyerProfileModal.year})
            </p>
            {buyerProfileModal.bio && (
              <p style={{ fontSize: '0.9rem', marginBottom: '14px' }}>{buyerProfileModal.bio}</p>
            )}
            <div className="flex" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setBuyerProfileModal(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Listing Modal */}
      {reportModal.open && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="report-listing-title">
          <form onSubmit={handleReportSubmit} className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3 id="report-listing-title">Report Listing</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setReportModal({ open: false, listingId: null, reason: '', explanation: '' })}
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex flex-col gap-md">
              <div>
                <label className="form-label" htmlFor="rep-reason">Reason *</label>
                <input
                  id="rep-reason"
                  type="text"
                  className="input"
                  required
                  placeholder="e.g. Misleading item, prohibited item, spam..."
                  value={reportModal.reason}
                  onChange={(e) => setReportModal((p) => ({ ...p, reason: e.target.value }))}
                />
              </div>
              <div>
                <label className="form-label" htmlFor="rep-expl">Additional Details (Optional)</label>
                <textarea
                  id="rep-expl"
                  className="textarea"
                  rows={3}
                  value={reportModal.explanation}
                  onChange={(e) => setReportModal((p) => ({ ...p, explanation: e.target.value }))}
                />
              </div>
              <div className="flex gap-sm" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setReportModal({ open: false, listingId: null, reason: '', explanation: '' })}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-danger-solid">
                  Submit Report
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Shared Confirm Modal */}
      <ConfirmModal
        open={confirmModal.open}
        title={confirmModal.title}
        message={confirmModal.message}
        loading={actionBusy}
        variant={confirmModal.type === 'complete' ? 'primary' : 'danger'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmModal({ open: false, type: null, payload: null, title: '', message: '' })}
      />
    </div>
  );
}
