import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GraduationCap,
  Shield,
  MessageSquare,
  ShoppingBag,
  Users,
  Sparkles,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import WindowCard from '../components/WindowCard';
import ThemeToggle from '../components/ThemeToggle';

export default function AuthPage() {
  const { login, adminLogin, register, user } = useAuth();
  const navigate = useNavigate();

  const [isAdminMode, setIsAdminMode] = useState(false);
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [department, setDepartment] = useState('Computer Science');
  const [year, setYear] = useState('1st Year');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) {
      if (user.role === 'admin') {
        navigate('/app/admin');
      } else {
        navigate('/app/home');
      }
    }
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isAdminMode) {
        await adminLogin(email, password);
        navigate('/app/admin');
      } else if (isRegister) {
        await register({
          email,
          password,
          name: name.trim() || email.split('@')[0],
          username: username.trim() || email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_'),
          department,
          year,
        });
        navigate('/setup');
      } else {
        const loggedInUser = await login(email, password);
        if (loggedInUser.role === 'admin') {
          navigate('/app/admin');
        } else {
          navigate('/app/home');
        }
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Authentication failed. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page" style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', top: '18px', right: '20px' }}>
        <ThemeToggle />
      </div>
      <div className="auth-wrapper">
        <section className="auth-hero">
          <div className="flex items-center gap-sm">
            <span className="brand-mark">
              <GraduationCap size={19} />
            </span>
            <span className="badge badge-accent">Student Hub • Campus OS</span>
          </div>

          <h1>
            Your campus, <br />
            <span className="accent-text">connected.</span>
          </h1>

          <p>
            Ask academic questions, trade campus essentials safely, discover peers and seniors, and get instant help from the Campus AI assistant.
          </p>

          <div className="auth-features">
            <div className="auth-feature-item">
              <MessageSquare size={17} color="var(--accent-secondary)" />
              <span>Discussions & Anonymous Q&A</span>
            </div>
            <div className="auth-feature-item">
              <ShoppingBag size={17} color="var(--accent-secondary)" />
              <span>Verified Campus Marketplace</span>
            </div>
            <div className="auth-feature-item">
              <Users size={17} color="var(--accent-secondary)" />
              <span>Student & Senior Directory</span>
            </div>
            <div className="auth-feature-item">
              <Sparkles size={17} color="var(--accent-secondary)" />
              <span>Campus AI Assistant</span>
            </div>
          </div>
        </section>

        <section>
          <WindowCard
            title={
              isAdminMode
                ? 'Administrator Portal Sign In'
                : isRegister
                ? 'Create Student Account'
                : 'Student Sign In'
            }
            icon={isAdminMode ? <Shield size={17} color="var(--accent-secondary)" /> : <GraduationCap size={17} color="var(--accent-secondary)" />}
          >
            {/* Mode switch: Student vs Admin */}
            <div className="tabs-bar mb-md">
              <button
                type="button"
                className={`tab-btn ${!isAdminMode ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => {
                  setIsAdminMode(false);
                  setError('');
                }}
              >
                <GraduationCap size={15} />
                Student
              </button>
              <button
                type="button"
                className={`tab-btn ${isAdminMode ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => {
                  setIsAdminMode(true);
                  setIsRegister(false);
                  setError('');
                }}
              >
                <Shield size={15} />
                Admin Portal
              </button>
            </div>

            {error && (
              <div className="alert alert-error mb-md" role="alert">
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="auth-form">
              {isAdminMode ? (
                <>
                  <div>
                    <label className="form-label" htmlFor="admin-email">Administrator Email</label>
                    <input
                      id="admin-email"
                      type="email"
                      className="input"
                      placeholder="admin@college.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label" htmlFor="admin-password">Administrator Password</label>
                    <input
                      id="admin-password"
                      type="password"
                      className="input"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                  </div>
                  <button type="submit" className="btn btn-primary w-full" disabled={loading}>
                    <span>{loading ? 'Authenticating…' : 'Sign In as Admin'}</span>
                    <ArrowRight size={16} />
                  </button>
                </>
              ) : (
                <>
                  <div>
                    <label className="form-label" htmlFor="student-email">Campus Email</label>
                    <input
                      id="student-email"
                      type="email"
                      className="input"
                      placeholder="you@college.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label" htmlFor="student-password">Password (6+ chars)</label>
                    <input
                      id="student-password"
                      type="password"
                      className="input"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      minLength={6}
                      required
                    />
                  </div>

                  {isRegister && (
                    <>
                      <div>
                        <label className="form-label" htmlFor="student-name">Full Name</label>
                        <input
                          id="student-name"
                          type="text"
                          className="input"
                          placeholder="e.g. Aarav Sharma"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <label className="form-label" htmlFor="student-username">Username</label>
                        <input
                          id="student-username"
                          type="text"
                          className="input"
                          placeholder="e.g. aarav_s"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          required
                        />
                      </div>
                      <div className="flex gap-sm">
                        <div style={{ flex: 1 }}>
                          <label className="form-label" htmlFor="student-dept">Department</label>
                          <select
                            id="student-dept"
                            className="select"
                            value={department}
                            onChange={(e) => setDepartment(e.target.value)}
                          >
                            <option>Computer Science</option>
                            <option>Information Technology</option>
                            <option>Electronics</option>
                            <option>Mechanical</option>
                            <option>Civil</option>
                            <option>Biotechnology</option>
                            <option>Management</option>
                          </select>
                        </div>
                        <div style={{ flex: 1 }}>
                          <label className="form-label" htmlFor="student-year">Year</label>
                          <select
                            id="student-year"
                            className="select"
                            value={year}
                            onChange={(e) => setYear(e.target.value)}
                          >
                            <option>1st Year</option>
                            <option>2nd Year</option>
                            <option>3rd Year</option>
                            <option>4th Year</option>
                          </select>
                        </div>
                      </div>
                    </>
                  )}

                  <button type="submit" className="btn btn-primary w-full" disabled={loading}>
                    <span>
                      {loading ? 'Processing…' : isRegister ? 'Create Student Account' : 'Sign In'}
                    </span>
                    <ArrowRight size={16} />
                  </button>

                  <div className="text-center mt-sm">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--accent-secondary)' }}
                      onClick={() => {
                        setIsRegister(!isRegister);
                        setError('');
                      }}
                    >
                      {isRegister
                        ? 'Already have an account? Sign in'
                        : "Don't have an account? Create one"}
                    </button>
                  </div>
                </>
              )}
            </form>
          </WindowCard>
        </section>
      </div>
    </div>
  );
}
