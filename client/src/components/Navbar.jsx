import React, { useState, useEffect, useRef } from 'react';
import { NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Home,
  Users,
  ShoppingBag,
  Sparkles,
  Bookmark,
  Bell,
  User,
  Settings,
  Shield,
  LogOut,
  ChevronDown,
  Edit3,
  Menu,
  X,
  CheckCheck,
  GraduationCap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { getInitial, timeAgo, formatBadgeCount } from '../utils/helpers';
import ThemeToggle from './ThemeToggle';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { notifications, summary, markAsRead, markAllAsRead, refreshNotifications } = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();

  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const bellRef = useRef(null);
  const profileRef = useRef(null);

  useEffect(() => {
    setBellOpen(false);
    setProfileOpen(false);
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setBellOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setBellOpen(false);
        setProfileOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const totalUnread = summary.totalUnread || 0;
  const pendingMarketplaceCount = summary.pendingIncomingRequests || 0;

  // Exact primary navigation items per specification
  const sidebarItems = [
    { to: '/app/home', label: 'Home', icon: Home },
    { to: '/app/directory', label: 'Directory', icon: Users },
    {
      to: '/app/marketplace',
      label: 'Marketplace',
      icon: ShoppingBag,
      badge: pendingMarketplaceCount,
      badgeTestId: 'nav-marketplace-badge',
    },
    { to: '/app/chat', label: 'AI Assistant', icon: Sparkles },
    { to: '/app/saved', label: 'Saved Posts', icon: Bookmark },
    {
      to: '/app/notifications',
      label: 'Notifications',
      icon: Bell,
      badge: totalUnread,
      badgeTestId: 'nav-notifications-badge',
    },
    { to: '/app/profile', label: 'Profile', icon: User },
    { to: '/app/settings', label: 'Settings', icon: Settings },
    ...(user?.role === 'admin'
      ? [{ to: '/app/admin', label: 'Admin Dashboard', icon: Shield }]
      : []),
  ];

  const handleNotificationClick = async (notif) => {
    const notifId = notif.id || notif._id;
    if (!notif.isRead && !notif.is_read) {
      await markAsRead(notifId);
    }
    setBellOpen(false);
    if (notif.link) {
      navigate(notif.link);
    } else {
      navigate('/app/notifications');
    }
  };

  const handleLogout = async () => {
    setProfileOpen(false);
    setMobileOpen(false);
    await logout();
    navigate('/');
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="Primary Sidebar Navigation">
        <div className="sidebar-brand">
          <Link to="/app/home" className="brand-link">
            <span className="brand-mark">
              <GraduationCap size={19} />
            </span>
            <span>Student Hub</span>
          </Link>
        </div>

        <nav className="sidebar-nav" aria-label="Primary Navigation">
          {sidebarItems.map((item) => {
            const IconComponent = item.icon;
            const badgeText = formatBadgeCount(item.badge);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
              >
                <span className="flex items-center gap-sm">
                  <IconComponent size={17} />
                  <span>{item.label}</span>
                </span>
                {badgeText && (
                  <span className="badge-count" data-testid={item.badgeTestId}>
                    {badgeText}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{user?.name}</div>
          <div className="font-mono" style={{ fontSize: '0.72rem', marginTop: '2px' }}>
            @{user?.username} • {user?.role === 'admin' ? 'Admin' : 'DSATM'}
          </div>
        </div>
      </aside>

      {/* Top Header Bar */}
      <header className="top-nav">
        <div className="top-nav-inner">
          <div className="flex items-center gap-md">
            <button
              type="button"
              className="nav-icon-btn mobile-menu-btn"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              onClick={() => setMobileOpen((prev) => !prev)}
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>

            <span className="brand-tag">CAMPUS OS</span>
          </div>

          <div className="nav-right">
            {/* Global Theme Switch */}
            <ThemeToggle />

            {/* Notification Bell */}
            <div className="dropdown-wrapper" ref={bellRef}>
              <button
                type="button"
                className="nav-icon-btn"
                aria-label="Notifications"
                aria-expanded={bellOpen}
                data-testid="notification-bell-btn"
                onClick={() => {
                  const next = !bellOpen;
                  setBellOpen(next);
                  setProfileOpen(false);
                  if (next) refreshNotifications({ silent: true });
                }}
              >
                <Bell size={18} />
                {totalUnread > 0 && (
                  <span className="badge-count nav-bell-badge" data-testid="notification-bell-badge">
                    {formatBadgeCount(totalUnread)}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="dropdown-panel notif-dropdown" role="region" aria-label="Recent notifications">
                  <div className="dropdown-header">
                    <div>
                      <strong style={{ fontSize: '0.92rem' }}>Notifications</strong>
                      {totalUnread > 0 && (
                        <span className="text-muted" style={{ fontSize: '0.78rem', marginLeft: '8px' }}>
                          {totalUnread} unread
                        </span>
                      )}
                    </div>
                    {totalUnread > 0 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={markAllAsRead}
                        style={{ color: 'var(--accent-secondary)' }}
                      >
                        <CheckCheck size={14} />
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div style={{ maxHeight: '360px', overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
                        No notifications yet.
                      </div>
                    ) : (
                      notifications.slice(0, 8).map((n) => {
                        const notifId = n.id || n._id;
                        const isRead = Boolean(n.isRead || n.is_read);
                        return (
                          <div
                            key={notifId}
                            style={{
                              padding: '12px 16px',
                              borderBottom: '1px solid var(--border-color)',
                              background: isRead ? 'transparent' : 'var(--accent-soft)',
                              borderLeft: isRead ? '3px solid transparent' : '3px solid var(--accent-primary)',
                              display: 'flex',
                              gap: '10px',
                              alignItems: 'flex-start',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => handleNotificationClick(n)}
                              style={{
                                flex: 1,
                                background: 'transparent',
                                border: 'none',
                                textAlign: 'left',
                                cursor: 'pointer',
                                padding: 0,
                              }}
                            >
                              <div className="flex items-center justify-between gap-sm">
                                <span
                                  style={{
                                    fontSize: '0.84rem',
                                    fontWeight: isRead ? 500 : 700,
                                    color: 'var(--text-primary)',
                                  }}
                                >
                                  {n.title}
                                </span>
                                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                                  {timeAgo(n.createdAt || n.created_at)}
                                </span>
                              </div>
                              <p
                                style={{
                                  fontSize: '0.8rem',
                                  color: 'var(--text-secondary)',
                                  marginTop: '3px',
                                  lineHeight: 1.4,
                                }}
                              >
                                {n.message}
                              </p>
                            </button>
                            {!isRead && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                title="Mark as read"
                                aria-label="Mark notification as read"
                                onClick={() => markAsRead(notifId)}
                                style={{ padding: '4px 6px', fontSize: '0.72rem', color: 'var(--accent-secondary)' }}
                              >
                                Read
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div
                    style={{
                      padding: '10px 16px',
                      borderTop: '1px solid var(--border-color)',
                      background: 'var(--bg-secondary)',
                      textAlign: 'center',
                    }}
                  >
                    <Link
                      to="/app/notifications"
                      onClick={() => setBellOpen(false)}
                      style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--accent-secondary)' }}
                    >
                      View all notifications →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* User Avatar & Profile Dropdown */}
            <div className="dropdown-wrapper" ref={profileRef}>
              <button
                type="button"
                className="avatar-trigger"
                aria-label="User menu"
                aria-expanded={profileOpen}
                data-testid="profile-menu-btn"
                onClick={() => {
                  setProfileOpen((prev) => !prev);
                  setBellOpen(false);
                }}
              >
                <span className="avatar-circle">
                  {user?.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user.name} />
                  ) : (
                    getInitial(user?.name)
                  )}
                </span>
                <span className="avatar-name">{user?.name || 'Student'}</span>
                <ChevronDown size={14} color="var(--text-secondary)" />
              </button>

              {profileOpen && (
                <div className="dropdown-panel profile-dropdown" role="menu">
                  <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-secondary)' }}>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{user?.name}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>@{user?.username}</div>
                  </div>

                  <Link to="/app/profile" className="dropdown-item" role="menuitem">
                    <User size={16} />
                    <span>My Profile</span>
                  </Link>
                  <Link to="/app/profile?edit=true" className="dropdown-item" role="menuitem">
                    <Edit3 size={16} />
                    <span>Edit Profile</span>
                  </Link>
                  {user?.role === 'admin' && (
                    <Link to="/app/admin" className="dropdown-item" role="menuitem" style={{ color: 'var(--accent-secondary)' }}>
                      <Shield size={16} />
                      <span>Admin Dashboard</span>
                    </Link>
                  )}
                  <div style={{ borderTop: '1px solid var(--border-color)', margin: '4px 0' }} />
                  <button type="button" className="dropdown-item danger" role="menuitem" onClick={handleLogout}>
                    <LogOut size={16} />
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileOpen && (
          <nav id="mobile-nav-drawer" className="mobile-drawer" aria-label="Mobile Navigation">
            {sidebarItems.map((item) => {
              const IconComponent = item.icon;
              const badgeText = formatBadgeCount(item.badge);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                >
                  <span className="flex items-center gap-sm">
                    <IconComponent size={16} />
                    <span>{item.label}</span>
                  </span>
                  {badgeText && <span className="badge-count">{badgeText}</span>}
                </NavLink>
              );
            })}
          </nav>
        )}
      </header>
    </>
  );
}
