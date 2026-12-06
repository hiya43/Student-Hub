import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserCheck, AlertCircle, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import WindowCard from '../components/WindowCard';
import ThemeToggle from '../components/ThemeToggle';

export default function ProfileSetup() {
  const { user, updateProfile, showToast } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [username, setUsername] = useState(user?.username || '');
  const [department, setDepartment] = useState(user?.department || 'Computer Science');
  const [year, setYear] = useState(user?.year || '1st Year');
  const [bio, setBio] = useState(user?.bio || '');
  const [skillsInput, setSkillsInput] = useState((user?.skills || []).join(', '));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !username.trim()) {
      setError('Display name and username are required.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const skills = skillsInput.split(',').map((s) => s.trim()).filter(Boolean);
      await updateProfile({
        name: name.trim(),
        username: username.trim(),
        department,
        year,
        bio: bio.trim(),
        skills,
      });
      showToast('Profile ready! Welcome to Campus OS.', 'success');
      navigate('/app/home');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save profile.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page" style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', top: '18px', right: '20px' }}>
        <ThemeToggle />
      </div>
      <div style={{ width: '100%', maxWidth: '500px' }}>
        <WindowCard
          title="Complete Your Student Profile"
          icon={<UserCheck size={17} color="var(--accent-secondary)" />}
        >
          <p className="text-muted mb-md" style={{ fontSize: '0.88rem' }}>
            Tell your batchmates who you are before exploring Student Hub.
          </p>

          {error && (
            <div className="alert alert-error mb-md" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form">
            <div>
              <label className="form-label" htmlFor="setup-name">Display Name</label>
              <input id="setup-name" type="text" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>

            <div>
              <label className="form-label" htmlFor="setup-user">Username</label>
              <input id="setup-user" type="text" className="input" value={username} onChange={(e) => setUsername(e.target.value)} required />
            </div>

            <div className="flex gap-sm">
              <div style={{ flex: 1 }}>
                <label className="form-label" htmlFor="setup-dept">Department</label>
                <select id="setup-dept" className="select" value={department} onChange={(e) => setDepartment(e.target.value)}>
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
                <label className="form-label" htmlFor="setup-year">Academic Year</label>
                <select id="setup-year" className="select" value={year} onChange={(e) => setYear(e.target.value)}>
                  <option>1st Year</option>
                  <option>2nd Year</option>
                  <option>3rd Year</option>
                  <option>4th Year</option>
                  <option>Alumni</option>
                </select>
              </div>
            </div>

            <div>
              <label className="form-label" htmlFor="setup-skills">Skills (comma-separated)</label>
              <input id="setup-skills" type="text" className="input" placeholder="e.g. React, Python, CAD" value={skillsInput} onChange={(e) => setSkillsInput(e.target.value)} />
            </div>

            <div>
              <label className="form-label" htmlFor="setup-bio">Short Bio (Optional)</label>
              <textarea id="setup-bio" className="textarea" rows={2} placeholder="What are you studying or building?" value={bio} onChange={(e) => setBio(e.target.value)} />
            </div>

            <button type="submit" className="btn btn-primary w-full mt-sm" disabled={loading}>
              <span>{loading ? 'Saving…' : 'Continue to Campus Hub'}</span>
              <ArrowRight size={16} />
            </button>
          </form>
        </WindowCard>
      </div>
    </div>
  );
}
