import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../api/client';
import Toast from '../components/Toast';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem('sh_user');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [wakingUp, setWakingUp] = useState(false);
  const [toasts, setToasts] = useState([]);

  const showToast = (message, type = 'info') => {
    const id = Date.now() + Math.random().toString(36).substring(2, 7);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  };

  useEffect(() => {
    let cancelled = false;
    const wakeNoticeTimer = setTimeout(() => {
      if (!cancelled) setWakingUp(true);
    }, 3500);

    const verifyUser = async () => {
      const token = localStorage.getItem('sh_token');
      if (!token) {
        clearTimeout(wakeNoticeTimer);
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        const { data } = await api.get('/auth/me');
        if (!cancelled) {
          setUser(data.user);
          localStorage.setItem('sh_user', JSON.stringify(data.user));
        }
      } catch (err) {
        const status = err.response?.status;
        // Only invalidate session on explicit 401/403 authentication errors, not Render cold-start timeouts
        if (status === 401 || status === 403) {
          localStorage.removeItem('sh_token');
          localStorage.removeItem('sh_user');
          if (!cancelled) setUser(null);
        } else if (!cancelled) {
          showToast('Server is waking up or temporarily unreachable. Please refresh in a moment.', 'info');
        }
      } finally {
        clearTimeout(wakeNoticeTimer);
        if (!cancelled) {
          setWakingUp(false);
          setLoading(false);
        }
      }
    };

    verifyUser();
    return () => {
      cancelled = true;
      clearTimeout(wakeNoticeTimer);
    };
  }, []);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('sh_token', data.token);
    localStorage.setItem('sh_user', JSON.stringify(data.user));
    setUser(data.user);
    showToast(data.message || 'Logged in successfully', 'success');
    return data.user;
  };

  const adminLogin = async (email, password) => {
    const { data } = await api.post('/auth/admin-login', { email, password });
    localStorage.setItem('sh_token', data.token);
    localStorage.setItem('sh_user', JSON.stringify(data.user));
    setUser(data.user);
    showToast('Administrator privileges verified.', 'success');
    return data.user;
  };

  const register = async (userData) => {
    const { data } = await api.post('/auth/register', userData);
    localStorage.setItem('sh_token', data.token);
    localStorage.setItem('sh_user', JSON.stringify(data.user));
    setUser(data.user);
    showToast('Account created! Welcome to Student Hub.', 'success');
    return data.user;
  };

  const updateProfile = async (profileData) => {
    const { data } = await api.put('/auth/me', profileData);
    const updated = data.user;
    localStorage.setItem('sh_user', JSON.stringify(updated));
    setUser(updated);
    showToast('Profile updated!', 'success');
    return updated;
  };

  const setAuthUser = (updatedUser) => {
    if (updatedUser) {
      localStorage.setItem('sh_user', JSON.stringify(updatedUser));
    }
    setUser(updatedUser);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {}
    localStorage.removeItem('sh_token');
    localStorage.removeItem('sh_user');
    setUser(null);
    showToast('Logged out.', 'info');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        wakingUp,
        login,
        adminLogin,
        register,
        updateProfile,
        setAuthUser,
        logout,
        showToast,
      }}
    >
      {children}
      <Toast toasts={toasts} />
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
