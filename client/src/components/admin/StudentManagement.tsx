// src/components/admin/StudentManagement.tsx
import React, { useState, useEffect } from 'react';
import { Plus, X, Trash2, Edit2, Users, Clock, KeyRound } from 'lucide-react';
import { adminFetch } from '@/hooks/useAdminFetch';
import ReactDOM from 'react-dom';
import { PendingStudents } from './PendingStudents';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';

interface Course  { id: string; name: string; subjectIds: string[] }
interface Subject { id: string; name: string }
interface Batch   { id: string; name: string; courseId: string }
interface Student { id: string; name: string; email: string; phone: string; courseId: string; subjectId?: string; batchIds: string[]; student_id: string; createdAt: string; role: string; avatar?: string }

const EMPTY = { name: '', email: '', phone: '', password: '', courseId: '', subjectId: '', batchIds: [] as string[] };
const sortBatches = (items: Batch[]) =>
  [...items].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.4rem', color: '#374151' };
const inputStyle: React.CSSProperties = { width: '100%', border: '1px solid #d1d5db', borderRadius: '0.5rem', padding: '0.6rem 0.75rem', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit', color: '#111827' };

export const StudentManagement: React.FC = () => {
  const [tab,              setTab]              = useState<'active' | 'pending'>('active');
  const [pendingCount,     setPendingCount]     = useState(0);
  const [students,         setStudents]         = useState<Student[]>([]);
  const [courses,          setCourses]          = useState<Course[]>([]);
  const [subjects,         setSubjects]         = useState<Subject[]>([]);
  const [batches,          setBatches]          = useState<Batch[]>([]);
  const [showModal,        setShowModal]        = useState(false);
  const [isEditing,        setIsEditing]        = useState(false);
  const [editingId,        setEditingId]        = useState('');
  const [form,             setForm]             = useState(EMPTY);
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [filteredSubjects, setFilteredSubjects] = useState<Subject[]>([]);
  const [filteredBatches,  setFilteredBatches]  = useState<Batch[]>([]);
  const [loading,          setLoading]          = useState(false);
  const [error,            setError]            = useState('');
  const [success,          setSuccess]          = useState('');

  useEffect(() => { fetchData(); }, []);

  useEffect(() => {
    if (form.courseId) {
      const course = courses.find(c => c.id === form.courseId);
      setFilteredSubjects(course ? subjects.filter(s => course.subjectIds.includes(s.id)) : []);
      setFilteredBatches(sortBatches(batches.filter(b => b.courseId === form.courseId)));
    } else {
      setFilteredSubjects([]); setFilteredBatches([]);
    }
  }, [form.courseId, courses, subjects, batches]);

  useEffect(() => {
    // Drop any selected batches that no longer belong to the chosen course
    setSelectedBatchIds(prev => prev.filter(id => filteredBatches.some(b => b.id === id)));
  }, [filteredBatches]);

  const toggleBatch = (id: string) =>
    setSelectedBatchIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  const buildSelectedBatchIds = () => selectedBatchIds;

  const fetchData = async () => {
    try {
      setLoading(true);
      setError('');
      const [st, c, s, b, pending] = await Promise.all([
        adminFetch('/students'),
        adminFetch('/courses'),
        adminFetch('/subjects'),
        adminFetch('/batches'),
        adminFetch('/students/pending').catch(() => []),
      ]);
      setStudents(Array.isArray(st) ? st : []);
      setCourses(Array.isArray(c) ? c : []);
      setSubjects(Array.isArray(s) ? s : []);
      setBatches(Array.isArray(b) ? sortBatches(b) : []);
      if (Array.isArray(pending)) {
        setPendingCount(pending.filter((p: { status: string }) => p.status === 'pending_approval').length);
      }
    } catch (e) { setError((e as Error).message || 'Failed to fetch'); }
    finally { setLoading(false); }
  };

  const handleCreate = async () => {
    if (!form.name.trim()) { setError('Name is required'); return; }
    if (!form.email && !form.phone) { setError('Email or phone is required'); return; }
    if (!form.password || form.password.length < 6) { setError('Password must be at least 6 characters'); return; }
    if (!form.courseId) { setError('Please select a course'); return; }

    try {
      setLoading(true);
      await adminFetch('/students', { method: 'POST', body: JSON.stringify({ name: form.name, email: form.email || undefined, phone: form.phone || undefined, password: form.password, courseId: form.courseId, subjectId: form.subjectId || undefined, batchIds: buildSelectedBatchIds() }) });
      closeModal(); fetchData();
    } catch (e) { setError((e as Error).message || 'Failed to create student'); }
    finally { setLoading(false); }
  };

  const handleUpdate = async () => {
    if (!editingId) return;

    try {
      setLoading(true);
      await adminFetch(`/students/${editingId}`, { method: 'PUT', body: JSON.stringify({ name: form.name || undefined, phone: form.phone || undefined, courseId: form.courseId || undefined, subjectId: form.subjectId || undefined, batchIds: buildSelectedBatchIds() }) });
      closeModal(); fetchData();
    } catch (e) { setError((e as Error).message || 'Failed to update student'); }
    finally { setLoading(false); }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this student?')) return;
    try { await adminFetch(`/students/${id}`, { method: 'DELETE' }); fetchData(); }
    catch (e) { setError((e as Error).message || 'Failed to delete'); }
  };

  const handleForcePasswordReset = async (student: Student) => {
    const nextPassword = window.prompt(`Set a new password for ${student.name}:`, '');
    if (nextPassword === null) return;
    if (nextPassword.trim().length < 6) {
      setError('Password must be at least 6 characters.');
      setSuccess('');
      return;
    }

    try {
      setLoading(true);
      setError('');
      await adminFetch('/auth/admin/password-reset', {
        method: 'POST',
        body: JSON.stringify({ userId: student.id, newPassword: nextPassword.trim() }),
      });
      setSuccess(`Password updated for ${student.name}.`);
    } catch (e) {
      setError((e as Error).message || 'Failed to update password.');
      setSuccess('');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (s: Student) => {
    setForm({ name: s.name, email: s.email, phone: s.phone, password: '', courseId: s.courseId, subjectId: s.subjectId || '', batchIds: s.batchIds });
    setSelectedBatchIds(s.batchIds || []);
    setEditingId(s.id); setIsEditing(true); setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setForm(EMPTY);
    setSelectedBatchIds([]);
    setError('');
    setEditingId('');
    setIsEditing(false);
  };
  const sf = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm(p => ({ ...p, [k]: e.target.value }));
  const getCourseName  = (id: string) => courses.find(c => c.id === id)?.name || id;
  const getSubjectName = (id?: string) => id ? (subjects.find(s => s.id === id)?.name || id) : '—';

  const modal = showModal ? ReactDOM.createPortal(
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, backgroundColor: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => { if (e.target === e.currentTarget) closeModal(); }}
    >
      <div style={{ background: '#fff', borderRadius: '1rem', padding: '1.5rem', width: '100%', maxWidth: '520px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>{isEditing ? 'Update Student' : 'Add New Student'}</h2>
            <p style={{ fontSize: '0.8rem', color: '#6b7280', margin: '0.25rem 0 0' }}>Fill in student details and enroll in a course</p>
          </div>
          <button onClick={closeModal} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={20} /></button>
        </div>

        {error && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '0.75rem', borderRadius: '0.5rem', marginBottom: '1rem', fontSize: '0.85rem' }}>{error}</div>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={labelStyle}>Full Name *</label>
            <input value={form.name} onChange={sf('name')} placeholder="Student full name" style={inputStyle} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={labelStyle}>Email {!form.phone && !isEditing ? '*' : ''}</label>
              <input type="email" value={form.email} onChange={sf('email')} disabled={isEditing} placeholder="email@example.com" style={{ ...inputStyle, background: isEditing ? '#f9fafb' : '#fff' }} />
            </div>
            <div>
              <label style={labelStyle}>Phone {!form.email && !isEditing ? '*' : ''}</label>
              <input type="tel" value={form.phone} onChange={sf('phone')} placeholder="e.g. 9876543210" style={inputStyle} />
            </div>
          </div>

          {!isEditing && (
            <div>
              <label style={labelStyle}>Password *</label>
              <input type="password" value={form.password} onChange={sf('password')} placeholder="Min. 6 characters" style={inputStyle} />
            </div>
          )}

          <div>
            <label style={labelStyle}>Course *</label>
            <select value={form.courseId} onChange={sf('courseId')} style={inputStyle}>
              <option value="">— Select course —</option>
              {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          {form.courseId && (
            <div>
              <label style={labelStyle}>Subject</label>
              <select value={form.subjectId} onChange={sf('subjectId')} style={inputStyle}>
                <option value="">— Select subject (optional) —</option>
                {filteredSubjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}

          {form.courseId && filteredBatches.length > 0 && (
            <div>
              <label style={labelStyle}>Batches <span style={{ fontWeight: 400, color: '#9ca3af' }}>(optional)</span></label>
              <div style={{ border: '1px solid #d1d5db', borderRadius: '0.5rem', overflow: 'hidden' }}>
                {filteredBatches.map((b, i) => (
                  <label
                    key={b.id}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '0.75rem',
                      padding: '0.65rem 0.85rem', cursor: 'pointer', fontSize: '0.875rem',
                      background: selectedBatchIds.includes(b.id) ? '#eef2ff' : '#fff',
                      borderTop: i > 0 ? '1px solid #f3f4f6' : 'none',
                      transition: 'background 0.15s',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedBatchIds.includes(b.id)}
                      onChange={() => toggleBatch(b.id)}
                      style={{ width: '1rem', height: '1rem', accentColor: 'hsl(var(--primary))', flexShrink: 0 }}
                    />
                    <span style={{ color: selectedBatchIds.includes(b.id) ? '#4338ca' : '#374151', fontWeight: selectedBatchIds.includes(b.id) ? 600 : 400 }}>
                      {b.name}
                    </span>
                  </label>
                ))}
              </div>
              {selectedBatchIds.length === 0 && (
                <p style={{ fontSize: '0.75rem', color: '#9ca3af', marginTop: '0.35rem' }}>
                  No batch selected — student can be assigned later.
                </p>
              )}
            </div>
          )}

          {form.courseId && filteredBatches.length === 0 && (
            <div style={{ background: '#f9fafb', border: '1px solid #e5e7eb', color: '#6b7280', padding: '0.75rem', borderRadius: '0.5rem', fontSize: '0.85rem' }}>
              No batches found for this course.
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
          <button onClick={isEditing ? handleUpdate : handleCreate} disabled={loading} style={{ flex: 1, background: 'hsl(var(--primary))', color: '#fff', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.65 : 1 }}>
            {loading ? 'Processing...' : (isEditing ? 'Update Student' : 'Enroll Student')}
          </button>
          <button onClick={closeModal} style={{ flex: 1, background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' }}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  return (
    <div className="space-y-6 p-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold">Student Management</h1>
          <p className="text-gray-500 text-sm mt-1">Manage student accounts and enrollments</p>
        </div>
        {tab === 'active' && (
          <button onClick={() => { setForm(EMPTY); setSelectedBatchIds([]); setError(''); setIsEditing(false); setShowModal(true); }} className="theme-btn-primary flex items-center gap-2 px-4 py-2 rounded-lg">
            <Plus size={18} /> Add Student
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 p-1 rounded-xl w-fit">
        <button
          onClick={() => setTab('active')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${tab === 'active' ? 'bg-white shadow text-primary' : 'text-gray-500 hover:text-gray-700'}`}
        >
          <Users size={15} /> Active Students
          <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${tab === 'active' ? 'bg-primary/10 text-primary' : 'bg-gray-200 text-gray-500'}`}>
            {students.length}
          </span>
        </button>
        <button
          onClick={() => setTab('pending')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${tab === 'pending' ? 'bg-white shadow text-amber-700' : 'text-gray-500 hover:text-gray-700'}`}
        >
          <Clock size={15} /> Pending Admissions
          {pendingCount > 0 && (
            <span className="text-xs px-1.5 py-0.5 rounded-full font-bold bg-amber-500 text-white">
              {pendingCount}
            </span>
          )}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {success}
        </div>
      )}

      {modal}

      {tab === 'active' ? (
        loading && students.length === 0 ? (
          <div className="text-center py-12 text-gray-400">Loading students...</div>
        ) : students.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-200">
            <Users size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">No students enrolled yet</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>{['Student ID', 'Name', 'Contact', 'Course', 'Subject', 'Actions'].map(h => <th key={h} className="px-6 py-3.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {students.map(s => (
                  <tr key={s.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 font-mono text-xs text-gray-500">{s.student_id}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <ProfileAvatar
                          src={s.avatar || undefined}
                          name={s.name}
                          className="h-10 w-10 border border-gray-200"
                          fallbackClassName="text-sm"
                        />
                        <span className="font-medium text-gray-900">{s.name}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">
                      {s.email && <div>{s.email}</div>}
                      {s.phone && <div className="text-gray-400">{s.phone}</div>}
                    </td>
                    <td className="px-6 py-4"><span className="theme-pill text-xs px-2.5 py-1 rounded-full font-medium">{getCourseName(s.courseId)}</span></td>
                    <td className="px-6 py-4">{s.subjectId ? <span className="bg-green-50 text-green-700 text-xs px-2.5 py-1 rounded-full font-medium">{getSubjectName(s.subjectId)}</span> : <span className="text-gray-400 text-sm">—</span>}</td>
                    <td className="px-6 py-4">
                      <div className="flex gap-2">
                        <button onClick={() => handleEdit(s)} className="theme-btn-ghost-primary p-1 rounded" title="Edit student">
                          <Edit2 size={15} />
                        </button>
                        <button onClick={() => handleForcePasswordReset(s)} className="text-amber-500 hover:text-amber-700 p-1 rounded hover:bg-amber-50 transition-colors" title="Force password change">
                          <KeyRound size={15} />
                        </button>
                        <button onClick={() => handleDelete(s.id)} className="text-red-400 hover:text-red-600 p-1 rounded hover:bg-red-50 transition-colors" title="Delete student">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <PendingStudents />
      )}
    </div>
  );
};

export default StudentManagement;