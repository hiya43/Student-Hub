import React, { useState, useEffect } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { Edit3, LogOut, Camera, KeyRound, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getInitial } from '../utils/helpers';
import WindowCard from '../components/WindowCard';
import api from '../api/client';

export default function Profile() {
  const { user, updateProfile, setAuthUser, logout, showToast } = useAuth();
  const location = useLocation();

  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [department, setDepartment] = useState(user?.department || 'Computer Science');
  const [year, setYear] = useState(user?.year || '1st Year');
  const [bio, setBio] = useState(user?.bio || '');
  const [skillsInput, setSkillsInput] = useState((user?.skills || []).join(', '));
  const [interestsInput, setInterestsInput] = useState((user?.interests || []).join(', '));
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('edit') === 'true') {
      setIsEditing(true);
    }
  }, [location.search]);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setDepartment(user.department || 'Computer Science');
      setYear(user.year || '1st Year');
      setBio(user.bio || '');
      setSkillsInput((user.skills || []).join(', '));
      setInterestsInput((user.interests || []).join(', '));
    }
  }, [user]);

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const { data } = await api.post('/auth/me/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (data.user) setAuthUser(data.user);
      showToast('Profile picture updated!', 'success');
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to upload profile picture.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const skills = skillsInput.split(',').map((s) => s.trim()).filter(Boolean);
      const interests = interestsInput.split(',').map((i) => i.trim()).filter(Boolean);

      await updateProfile({
        name: name.trim(),
        department,
        year,
        bio: bio.trim(),
        skills,
        interests,
      });
      setIsEditing(false);
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: '980px', margin: '0 auto' }}>
      <div className="page-header">
        <div>
          <h1>Student Profile</h1>
          <p>Your campus identity, academic details, skills, and account settings.</p>
        </div>
        <Link to="/app/settings" className="btn btn-secondary">
          <KeyRound size={15} />
          Password & Security
        </Link>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isEditing ? 'repeat(auto-fit, minmax(320px, 1fr))' : 'minmax(320px, 460px)',
          gap: '24px',
        }}
      >
        <WindowCard title="Campus Identity Card">
          <div className="flex flex-col items-center text-center">
            <div style={{ position: 'relative', marginBottom: '14px' }}>
              <div className="avatar-circle" style={{ width: '84px', height: '84px', fontSize: '2rem' }}>
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.name} />
                ) : (
                  getInitial(user?.name)
                )}
              </div>
              <label
                htmlFor="avatar-upload-input"
                title="Change profile picture"
                style={{
                  position: 'absolute',
                  bottom: 0,
                  right: 0,
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  background: 'var(--accent-primary)',
                  border: '2px solid var(--bg-card)',
                  color: '#FFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <Camera size={14} />
                <input
                  id="avatar-upload-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleAvatarChange}
                  disabled={uploadingAvatar}
                  style={{ display: 'none' }}
                />
              </label>
            </div>

            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.3rem', fontWeight: 700 }}>
              {user?.name}
            </h2>
            <p className="text-muted font-mono" style={{ fontSize: '0.82rem', marginTop: '2px' }}>
              @{user?.username}
            </p>

            {user?.bio && (
              <p className="text-muted" style={{ fontSize: '0.88rem', marginTop: '10px', lineHeight: 1.5 }}>
                {user.bio}
              </p>
            )}

            <div className="w-full flex flex-col gap-sm mt-md" style={{ textAlign: 'left' }}>
              <div className="flex justify-between items-center" style={{ padding: '8px 0', borderBottom: '1px solid var(--border-color)' }}>
                <span className="text-muted font-mono" style={{ fontSize: '0.74rem' }}>EMAIL</span>
                <span style={{ fontSize: '0.86rem', fontWeight: 500 }}>{user?.email}</span>
              </div>
              <div className="flex justify-between items-center" style={{ padding: '8px 0', borderBottom: '1px solid var(--border-color)' }}>
                <span className="text-muted font-mono" style={{ fontSize: '0.74rem' }}>DEPARTMENT</span>
                <span className="badge badge-accent">{user?.department || 'General'}</span>
              </div>
              <div className="flex justify-between items-center" style={{ padding: '8px 0', borderBottom: '1px solid var(--border-color)' }}>
                <span className="text-muted font-mono" style={{ fontSize: '0.74rem' }}>ACADEMIC YEAR</span>
                <span className="badge badge-neutral">{user?.year || 'Student'}</span>
              </div>
              <div className="flex justify-between items-center" style={{ padding: '8px 0' }}>
                <span className="text-muted font-mono" style={{ fontSize: '0.74rem' }}>ROLE</span>
                <span className={`badge ${user?.role === 'admin' ? 'badge-error' : 'badge-success'}`}>
                  {user?.role?.toUpperCase()}
                </span>
              </div>
            </div>

            {user?.skills?.length > 0 && (
              <div className="w-full mt-md" style={{ textAlign: 'left' }}>
                <div className="text-muted font-mono mb-sm" style={{ fontSize: '0.72rem' }}>SKILLS</div>
                <div className="flex flex-wrap gap-xs">
                  {user.skills.map((sk, i) => (
                    <span key={i} className="badge badge-neutral">{sk}</span>
                  ))}
                </div>
              </div>
            )}

            {user?.interests?.length > 0 && (
              <div className="w-full mt-md" style={{ textAlign: 'left' }}>
                <div className="text-muted font-mono mb-sm" style={{ fontSize: '0.72rem' }}>INTERESTS</div>
                <div className="flex flex-wrap gap-xs">
                  {user.interests.map((it, i) => (
                    <span key={i} className="badge badge-success">{it}</span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-sm w-full mt-lg">
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => setIsEditing((prev) => !prev)}
              >
                <Edit3 size={15} />
                {isEditing ? 'Close Editor' : 'Edit Profile'}
              </button>
              <button type="button" className="btn btn-danger" onClick={logout}>
                <LogOut size={15} />
                Logout
              </button>
            </div>
          </div>
        </WindowCard>

        {isEditing && (
          <WindowCard title="Edit Profile">
            <form onSubmit={handleSave} className="flex flex-col gap-md">
              <div>
                <label className="form-label" htmlFor="prof-name">Full Name</label>
                <input id="prof-name" type="text" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>

              <div>
                <label className="form-label" htmlFor="prof-dept">Department</label>
                <select id="prof-dept" className="select" value={department} onChange={(e) => setDepartment(e.target.value)}>
                  {['Computer Science', 'Information Technology', 'Electronics', 'Mechanical', 'Civil', 'Biotechnology', 'Management'].map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="form-label" htmlFor="prof-year">Academic Year</label>
                <select id="prof-year" className="select" value={year} onChange={(e) => setYear(e.target.value)}>
                  {['1st Year', '2nd Year', '3rd Year', '4th Year', 'Alumni'].map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="form-label" htmlFor="prof-bio">Bio</label>
                <textarea id="prof-bio" className="textarea" rows={3} placeholder="Short bio..." value={bio} onChange={(e) => setBio(e.target.value)} />
              </div>

              <div>
                <label className="form-label" htmlFor="prof-skills">Skills (comma-separated)</label>
                <input id="prof-skills" type="text" className="input" placeholder="React, Python, C++" value={skillsInput} onChange={(e) => setSkillsInput(e.target.value)} />
              </div>

              <div>
                <label className="form-label" htmlFor="prof-interests">Interests (comma-separated)</label>
                <input id="prof-interests" type="text" className="input" placeholder="Hackathons, Open Source" value={interestsInput} onChange={(e) => setInterestsInput(e.target.value)} />
              </div>

              <button type="submit" className="btn btn-primary w-full" disabled={saving}>
                <Save size={15} />
                {saving ? 'Saving Changes…' : 'Save Changes'}
              </button>
            </form>
          </WindowCard>
        )}
      </div>
    </div>
  );
}
