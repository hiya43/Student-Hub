import React from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import AuthPage from './pages/AuthPage';
import ProfileSetup from './pages/ProfileSetup';
import AppShell from './components/AppShell';
import Feed from './pages/Feed';
import Directory from './pages/Directory';
import Marketplace from './pages/Marketplace';
import SavedPosts from './pages/SavedPosts';
import Notifications from './pages/Notifications';
import Chat from './pages/Chat';
import AdminDashboard from './pages/AdminDashboard';
import Profile from './pages/Profile';
import Settings from './pages/Settings';

function ProtectedRoute({ children, requireAdmin = false }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
        <span>Loading Campus OS…</span>
      </div>
    );
  }
  if (!user) return <Navigate to="/" replace />;
  if (requireAdmin && user.role !== 'admin') return <Navigate to="/app/home" replace />;
  return children;
}

function LegacyFeedRedirect() {
  const location = useLocation();
  return <Navigate to={`/app/home${location.search}`} replace />;
}

function MarketplaceChatsRedirect() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const conv = params.get('conversation');
  const target = conv
    ? `/app/marketplace?tab=transactions&conversation=${encodeURIComponent(conv)}`
    : '/app/marketplace?tab=transactions';
  return <Navigate to={target} replace />;
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<AuthPage />} />
      <Route
        path="/setup"
        element={
          <ProtectedRoute>
            <ProfileSetup />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app"
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<Feed />} />
        <Route path="feed" element={<LegacyFeedRedirect />} />
        <Route path="discussions" element={<LegacyFeedRedirect />} />
        <Route path="directory" element={<Directory />} />
        <Route path="marketplace" element={<Marketplace initialTab="browse" />} />
        <Route path="my-listings" element={<Navigate to="/app/marketplace?tab=my-listings" replace />} />
        <Route path="purchase-requests" element={<Navigate to="/app/marketplace?tab=requests" replace />} />
        <Route path="marketplace-chats" element={<MarketplaceChatsRedirect />} />
        <Route path="saved" element={<SavedPosts />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="chat" element={<Chat />} />
        <Route
          path="admin"
          element={
            <ProtectedRoute requireAdmin={true}>
              <AdminDashboard />
            </ProtectedRoute>
          }
        />
        <Route path="profile" element={<Profile />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
