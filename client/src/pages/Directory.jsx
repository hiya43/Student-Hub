import React, { useState, useEffect } from 'react';
import { Users, GraduationCap, Search, Flag, X, Eye } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getInitial } from '../utils/helpers';
import api from '../api/client';

const DEPARTMENTS = [
  'All',
  'Computer Science',
  'Information Technology',
  'Electronics',
  'Mechanical',
  'Civil',
  'Biotechnology',
  'Management',
];

const YEARS = ['All', '1st Year', '2nd Year', '3rd Year', '4th Year', 'Alumni'];

export default function Directory() {
  const { showToast } = useAuth();

  const [activeTab, setActiveTab] = useState('directory');
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('All');
  const [year, setYear] = useState('All');
  const [skillFilter, setSkillFilter] = useState('');

  const [selectedStudent, setSelectedStudent] = useState(null);
  const [reportModal, setReportModal] = useState({ open: false, student: null, reason: '', explanation: '' });

  const fetchStudents = async () => {
    setLoading(true);
    setError('');
    try {
      const seniorOnly = activeTab === 'seniors';
      const params = {};
      if (department !== 'All') params.department = department;
      if (!seniorOnly && year !== 'All') params.year = year;
      if (search.trim()) params.search = search.trim();
      if (skillFilter.trim()) params.skill = skillFilter.trim();
      if (seniorOnly) params.seniorOnly = 'true';

      const { data } = await api.get('/directory/students', { params });
      setStudents(data.students || []);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to load student directory.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, [activeTab, department, year]);

  const handleReportUser = async (e) => {
    e.preventDefault();
    if (!reportModal.reason.trim()) return;
    try {
      await api.post(`/directory/students/${reportModal.student._id}/report`, {
        reason: reportModal.reason.trim(),
        explanation: reportModal.explanation.trim(),
      });
      showToast('Profile reported to campus moderators.', 'success');
      setReportModal({ open: false, student: null, reason: '', explanation: '' });
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to submit report', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-lg">
      <div className="page-header">
        <div>
          <h1>Student & Senior Directory</h1>
          <p>Discover peers and seniors by branch, academic year, skills, and interests.</p>
        </div>

        <div className="tabs-bar">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'directory' ? 'active' : ''}`}
            onClick={() => setActiveTab('directory')}
          >
            <Users size={15} />
            All Students
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'seniors' ? 'active' : ''}`}
            onClick={() => setActiveTab('seniors')}
          >
            <GraduationCap size={15} />
            Seniors & Alumni
          </button>
        </div>
      </div>

      {/* Filters */}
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
              aria-label="Search students by name, branch, or interests"
              placeholder="Search name, branch, skills, or interests..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchStudents()}
              style={{ paddingLeft: '36px' }}
            />
          </div>

          <input
            type="text"
            className="input"
            aria-label="Filter by skill"
            placeholder="Skill (e.g. React, CAD)"
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fetchStudents()}
            style={{ flex: '0 1 180px' }}
          />

          <select
            className="select"
            aria-label="Filter by department"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            style={{ width: 'auto', minWidth: '170px' }}
          >
            {DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>{dept === 'All' ? 'All Branches' : dept}</option>
            ))}
          </select>

          {activeTab !== 'seniors' && (
            <select
              className="select"
              aria-label="Filter by academic year"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              style={{ width: 'auto', minWidth: '140px' }}
            >
              {YEARS.map((y) => (
                <option key={y} value={y}>{y === 'All' ? 'All Years' : y}</option>
              ))}
            </select>
          )}

          <button type="button" className="btn btn-primary" onClick={fetchStudents}>
            Search
          </button>
        </div>
      </div>

      {/* Directory Grid */}
      {loading ? (
        <div className="card-grid">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-card">
              <div className="skeleton skeleton-line" style={{ width: '55%' }} />
              <div className="skeleton skeleton-line" style={{ width: '85%' }} />
              <div className="skeleton skeleton-line" style={{ width: '70%' }} />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="alert alert-error">{error}</div>
      ) : students.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Users size={22} />
          </div>
          <h3>No matching student profiles</h3>
          <p>Try broadening your search terms or clearing branch and year filters.</p>
        </div>
      ) : (
        <div className="card-grid">
          {students.map((student) => (
            <article key={student._id} className="card card-interactive flex flex-col justify-between gap-md">
              <div>
                <div className="flex items-center gap-md mb-md">
                  <div className="avatar-circle" style={{ width: '46px', height: '46px', fontSize: '1.1rem' }}>
                    {student.avatarUrl ? (
                      <img src={student.avatarUrl} alt={student.name} />
                    ) : (
                      getInitial(student.name)
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ fontSize: '1rem', fontWeight: 600 }}>{student.name}</h3>
                    <span className="text-muted" style={{ fontSize: '0.8rem' }}>@{student.username}</span>
                  </div>
                </div>

                <div className="flex gap-xs flex-wrap mb-sm">
                  <span className="badge badge-accent">{student.department || 'General'}</span>
                  {student.year && <span className="badge badge-neutral">{student.year}</span>}
                </div>

                {student.bio && (
                  <p className="text-muted" style={{ fontSize: '0.86rem', lineHeight: 1.5, marginBottom: '10px' }}>
                    {student.bio}
                  </p>
                )}

                {student.skills?.length > 0 && (
                  <div className="mb-sm">
                    <div className="text-muted" style={{ fontSize: '0.72rem', fontWeight: 600, marginBottom: '4px' }}>
                      SKILLS
                    </div>
                    <div className="flex flex-wrap gap-xs">
                      {student.skills.map((sk, i) => (
                        <span key={i} className="badge badge-neutral" style={{ fontSize: '0.72rem' }}>
                          {sk}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {student.interests?.length > 0 && (
                  <div>
                    <div className="text-muted" style={{ fontSize: '0.72rem', fontWeight: 600, marginBottom: '4px' }}>
                      INTERESTS
                    </div>
                    <div className="flex flex-wrap gap-xs">
                      {student.interests.map((it, i) => (
                        <span key={i} className="badge badge-success" style={{ fontSize: '0.72rem' }}>
                          {it}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-sm" style={{ paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => setSelectedStudent(student)}
                >
                  <Eye size={14} />
                  View Profile
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  title="Report user profile"
                  onClick={() => setReportModal({ open: true, student, reason: '', explanation: '' })}
                >
                  <Flag size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Public Profile Modal */}
      {selectedStudent && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="dir-prof-title">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <div className="flex items-center gap-md">
                <div className="avatar-circle" style={{ width: '44px', height: '44px' }}>
                  {selectedStudent.avatarUrl ? (
                    <img src={selectedStudent.avatarUrl} alt={selectedStudent.name} />
                  ) : (
                    getInitial(selectedStudent.name)
                  )}
                </div>
                <div>
                  <h3 id="dir-prof-title">{selectedStudent.name}</h3>
                  <p className="text-muted" style={{ fontSize: '0.82rem' }}>
                    @{selectedStudent.username} • {selectedStudent.department || 'General'} ({selectedStudent.year || 'Student'})
                  </p>
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setSelectedStudent(null)}>
                <X size={18} />
              </button>
            </div>

            {selectedStudent.bio && (
              <p style={{ fontSize: '0.9rem', marginBottom: '14px', lineHeight: 1.55 }}>{selectedStudent.bio}</p>
            )}

            {selectedStudent.skills?.length > 0 && (
              <div className="mb-sm">
                <div className="form-label">Skills</div>
                <div className="flex flex-wrap gap-xs">
                  {selectedStudent.skills.map((sk, i) => (
                    <span key={i} className="badge badge-neutral">{sk}</span>
                  ))}
                </div>
              </div>
            )}

            {selectedStudent.interests?.length > 0 && (
              <div className="mb-md">
                <div className="form-label">Interests</div>
                <div className="flex flex-wrap gap-xs">
                  {selectedStudent.interests.map((it, i) => (
                    <span key={i} className="badge badge-accent">{it}</span>
                  ))}
                </div>
              </div>
            )}

            <div className="alert alert-info" style={{ fontSize: '0.82rem' }}>
              Connect publicly in Campus Discussions. Private messaging is reserved exclusively for accepted Marketplace transactions.
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportModal.open && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="dir-report-title">
          <form onSubmit={handleReportUser} className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3 id="dir-report-title">Report Student Profile</h3>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setReportModal({ open: false, student: null, reason: '', explanation: '' })}
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-muted mb-md" style={{ fontSize: '0.86rem' }}>
              Reporting <strong style={{ color: 'var(--text-primary)' }}>{reportModal.student?.name}</strong> (@
              {reportModal.student?.username})
            </p>
            <div className="flex flex-col gap-md">
              <input
                type="text"
                className="input"
                required
                placeholder="Reason (e.g. impersonation, harassment, spam)..."
                value={reportModal.reason}
                onChange={(e) => setReportModal((p) => ({ ...p, reason: e.target.value }))}
              />
              <textarea
                className="textarea"
                rows={3}
                placeholder="Optional explanation..."
                value={reportModal.explanation}
                onChange={(e) => setReportModal((p) => ({ ...p, explanation: e.target.value }))}
              />
              <div className="flex gap-sm" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setReportModal({ open: false, student: null, reason: '', explanation: '' })}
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
    </div>
  );
}
