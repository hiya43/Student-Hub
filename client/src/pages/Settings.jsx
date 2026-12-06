import React, { useState, useEffect } from 'react';
import { Shield, KeyRound, LogOut, Bell, SunMoon } from 'lucide-react';
import WindowCard from '../components/WindowCard';
import ThemeToggle from '../components/ThemeToggle';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';

export default function Settings() {
  const { user, setAuthUser, logout, showToast } = useAuth();
  const [passwordForm, setPasswordForm] = useState({
    newPassword: '',
    confirmPassword: '',
  });
  const [prefs, setPrefs] = useState({
    discussionComments: user?.notificationPreferences?.discussionComments !== false,
    marketplaceMessages: user?.notificationPreferences?.marketplaceMessages !== false,
    announcements: user?.notificationPreferences?.announcements !== false,
  });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user?.notificationPreferences) {
      setPrefs({
        discussionComments: user.notificationPreferences.discussionComments !== false,
        marketplaceMessages: user.notificationPreferences.marketplaceMessages !== false,
        announcements: user.notificationPreferences.announcements !== false,
      });
    }
  }, [user]);

  const handleTogglePreference = async (key) => {
    const nextPrefs = { ...prefs, [key]: !prefs[key] };
    setPrefs(nextPrefs);
    setSavingPrefs(true);
    try {
      const { data } = await api.put('/notifications/preferences', nextPrefs);
      if (data.user) setAuthUser(data.user);
      showToast('Notification preferences saved.', 'success');
    } catch (err) {
      setPrefs(prefs);
      showToast(err.response?.data?.error || 'Failed to save notification preferences.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      showToast('New passwords do not match', 'error');
      return;
    }
    if (passwordForm.newPassword.length < 6) {
      showToast('Password must be at least 6 characters long', 'error');
      return;
    }

    setLoading(true);
    try {
      await api.put('/auth/me', { password: passwordForm.newPassword });
      showToast('Password updated successfully', 'success');
      setPasswordForm({ newPassword: '', confirmPassword: '' });
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update password', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-lg" style={{ maxWidth: '760px', margin: '0 auto' }}>
      <div className="page-header">
        <div>
          <h1>Account Settings</h1>
          <p>Manage your theme, notification preferences, credentials, and active session.</p>
        </div>
      </div>

      <WindowCard title="Account Identity" icon={<Shield size={17} color="var(--accent-secondary)" />}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px' }}>
          <div>
            <div className="form-label">Login Email</div>
            <strong>{user?.email}</strong>
          </div>
          <div>
            <div className="form-label">Campus Handle</div>
            <strong>@{user?.username}</strong>
          </div>
          <div>
            <div className="form-label">Account Role</div>
            <span className={`badge ${user?.role === 'admin' ? 'badge-error' : 'badge-accent'}`}>
              {user?.role?.toUpperCase()}
            </span>
          </div>
        </div>
      </WindowCard>

      <WindowCard title="Appearance" icon={<SunMoon size={17} color="var(--accent-secondary)" />}>
        <div className="flex items-center justify-between flex-wrap gap-md">
          <div>
            <h4 style={{ fontSize: '0.94rem', fontWeight: 600 }}>Theme Mode</h4>
            <p className="text-muted" style={{ fontSize: '0.84rem' }}>
              Switch cleanly between Dark and Light mode. Your preference is saved in this browser.
            </p>
          </div>
          <ThemeToggle showLabel={true} />
        </div>
      </WindowCard>

      <WindowCard title="Notification Preferences" icon={<Bell size={17} color="var(--accent-secondary)" />}>
        <div className="flex flex-col gap-md">
          <p className="text-muted" style={{ fontSize: '0.84rem' }}>
            Choose which optional notifications you want to receive. Essential marketplace transaction and account moderation alerts stay enabled.
          </p>

          <label className="checkbox-row" style={{ justifyContent: 'space-between', width: '100%' }}>
            <span>Discussion comments &amp; direct replies</span>
            <input
              type="checkbox"
              checked={prefs.discussionComments}
              disabled={savingPrefs}
              onChange={() => handleTogglePreference('discussionComments')}
            />
          </label>

          <label className="checkbox-row" style={{ justifyContent: 'space-between', width: '100%' }}>
            <span>Marketplace transaction messages</span>
            <input
              type="checkbox"
              checked={prefs.marketplaceMessages}
              disabled={savingPrefs}
              onChange={() => handleTogglePreference('marketplaceMessages')}
            />
          </label>

          <label className="checkbox-row" style={{ justifyContent: 'space-between', width: '100%' }}>
            <span>Official campus announcements</span>
            <input
              type="checkbox"
              checked={prefs.announcements}
              disabled={savingPrefs}
              onChange={() => handleTogglePreference('announcements')}
            />
          </label>
        </div>
      </WindowCard>

      <WindowCard title="Update Password" icon={<KeyRound size={17} color="var(--accent-secondary)" />}>
        <form onSubmit={handlePasswordChange} className="flex flex-col gap-md" style={{ maxWidth: '420px' }}>
          <div>
            <label className="form-label" htmlFor="new-pw">New Password</label>
            <input
              id="new-pw"
              type="password"
              className="input"
              value={passwordForm.newPassword}
              onChange={(e) => setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))}
              required
              minLength={6}
            />
          </div>
          <div>
            <label className="form-label" htmlFor="conf-pw">Confirm New Password</label>
            <input
              id="conf-pw"
              type="password"
              className="input"
              value={passwordForm.confirmPassword}
              onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))}
              required
              minLength={6}
            />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Updating…' : 'Update Password'}
            </button>
          </div>
        </form>
      </WindowCard>

      <div className="card flex items-center justify-between flex-wrap gap-md" style={{ borderColor: 'var(--danger-border)' }}>
        <div>
          <h4 style={{ fontSize: '0.96rem', fontWeight: 600 }}>End Active Session</h4>
          <p className="text-muted" style={{ fontSize: '0.84rem' }}>Sign out of Student Hub on this device.</p>
        </div>
        <button type="button" className="btn btn-danger" onClick={logout}>
          <LogOut size={15} />
          Logout
        </button>
      </div>
    </div>
  );
}
