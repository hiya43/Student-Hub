import React, { useState } from 'react';
import { Shield, KeyRound, LogOut } from 'lucide-react';
import WindowCard from '../components/WindowCard';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';

export default function Settings() {
  const { user, logout, showToast } = useAuth();
  const [passwordForm, setPasswordForm] = useState({
    newPassword: '',
    confirmPassword: '',
  });
  const [loading, setLoading] = useState(false);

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
          <p>Manage your credentials and active session.</p>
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

      <div className="card flex items-center justify-between flex-wrap gap-md" style={{ borderColor: 'rgba(220, 38, 38, 0.35)' }}>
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
