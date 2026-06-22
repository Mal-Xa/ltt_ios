// src/components/admin/CoachManagement.tsx
import React, { useState, useEffect } from 'react';
import { Plus, X, Trash2, Edit2, GraduationCap } from 'lucide-react';
import { adminFetch } from '@/hooks/useAdminFetch';
import ReactDOM from 'react-dom';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';

interface Course  { id: string; name: string; subjectIds: string[] }
interface Subject { id: string; name: string }
interface Batch   { id: string; name: string; courseId: string }
interface CoachBatch {
  id: string; name: string;
  subjectId?:   string | null;
  subjectName?: string | null;
  courseId?:    string | null;
  courseName?:  string | null;
}
interface Coach {
  id: string; name: string; email: string; phone: string;
  avatar?:        string;
  subjectIds?:    string[];
  subjectId?:     string;
  courseIds?:     string[];
  batchIds?:      string[];
  batchSubjects?: Record<string, string>; // { [batchId]: subjectId }
  batches?:       CoachBatch[];
  courses?:       { id: string; name: string }[];
}
interface Assignment { courseId: string; batchId: string; subjectId: string }

const emptyRow = (): Assignment => ({ courseId: '', batchId: '', subjectId: '' });
const EMPTY_BASE = { name: '', email: '', password: '', phone: '' };

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem', color: '#374151',
};
const inputStyle: React.CSSProperties = {
  width: '100%', border: '1px solid #d1d5db', borderRadius: '0.5rem',
  padding: '0.6rem 0.75rem', fontSize: '0.875rem', outline: 'none',
  boxSizing: 'border-box', fontFamily: 'inherit', color: '#111827',
};

const Sel: React.FC<{
  value: string; onChange: (v: string) => void; disabled?: boolean;
  placeholder: string; options: { value: string; label: string }[];
}> = ({ value, onChange, disabled, placeholder, options }) => (
  <select
    value={value} onChange={e => onChange(e.target.value)} disabled={disabled}
    style={{
      width: '100%', border: '1px solid #d1d5db', borderRadius: '0.5rem',
      padding: '0.55rem 0.75rem', fontSize: '0.85rem', outline: 'none',
      boxSizing: 'border-box', fontFamily: 'inherit',
      color: value ? '#111827' : '#9ca3af', background: disabled ? '#f9fafb' : '#fff',
    }}
  >
    <option value="">{placeholder}</option>
    {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
);

export const CoachManagement: React.FC = () => {
  const [coaches,     setCoaches]     = useState<Coach[]>([]);
  const [courses,     setCourses]     = useState<Course[]>([]);
  const [subjects,    setSubjects]    = useState<Subject[]>([]);
  const [batches,     setBatches]     = useState<Batch[]>([]);
  const [showModal,   setShowModal]   = useState(false);
  const [isEditing,   setIsEditing]   = useState(false);
  const [editingId,   setEditingId]   = useState('');
  const [baseForm,    setBaseForm]    = useState(EMPTY_BASE);
  const [rows,        setRows]        = useState<Assignment[]>([emptyRow()]);
  const [loading,     setLoading]     = useState(false);
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState('');

  useEffect(() => { fetchData(); }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [co, c, s, b] = await Promise.all([
        adminFetch('/coaches'), adminFetch('/courses'),
        adminFetch('/subjects'), adminFetch('/batches'),
      ]);
      setCoaches(Array.isArray(co) ? co : []);
      setCourses(Array.isArray(c)  ? c  : []);
      setSubjects(Array.isArray(s) ? s  : []);
      setBatches(Array.isArray(b)  ? b  : []);
    } catch (e) {
      setError((e as Error).message || 'Failed to fetch');
    } finally { setLoading(false); }
  };

  const batchesForCourse  = (courseId: string) => batches.filter(b => b.courseId === courseId);
  const subjectsForCourse = (courseId: string) => {
    const c = courses.find(c => c.id === courseId);
    return c ? subjects.filter(s => c.subjectIds?.includes(s.id)) : [];
  };

  const updateRow = (idx: number, key: keyof Assignment, val: string) =>
    setRows(prev => prev.map((r, i) => {
      if (i !== idx) return r;
      const next = { ...r, [key]: val };
      if (key === 'courseId') { next.batchId = ''; next.subjectId = ''; }
      return next;
    }));

  const addRow    = () => setRows(p => [...p, emptyRow()]);
  const removeRow = (idx: number) => setRows(p => p.length > 1 ? p.filter((_, i) => i !== idx) : p);

  const buildAssignments = () =>
    rows.filter(r => r.courseId && r.subjectId).map(r => ({
      courseId:  r.courseId,
      batchId:   r.batchId,
      subjectId: r.subjectId,
    }));

  const handleCreate = async () => {
    if (!baseForm.name.trim())     { setError('Name is required'); return; }
    if (!baseForm.email.trim())    { setError('Email is required'); return; }
    if (!baseForm.password.trim()) { setError('Password is required'); return; }
    const assignments = buildAssignments();
    if (!assignments.length) { setError('At least one course + subject assignment is required'); return; }
    try {
      setSaving(true); setError('');
      await adminFetch('/coaches', {
        method: 'POST',
        body: JSON.stringify({
          name: baseForm.name, email: baseForm.email,
          password: baseForm.password, phone: baseForm.phone || undefined,
          assignments,
        }),
      });
      closeModal(); fetchData();
    } catch (e) { setError((e as Error).message || 'Failed to create coach'); }
    finally { setSaving(false); }
  };

  const handleUpdate = async () => {
    if (!editingId) return;
    const assignments = buildAssignments();
    if (!assignments.length) { setError('At least one course + subject assignment is required'); return; }
    try {
      setSaving(true); setError('');
      await adminFetch(`/coaches/${editingId}`, {
        method: 'PUT',
        body: JSON.stringify({
          name:  baseForm.name.trim()  || undefined,
          phone: baseForm.phone.trim() || undefined,
          assignments,
        }),
      });
      closeModal(); fetchData();
    } catch (e) { setError((e as Error).message || 'Failed to update coach'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this coach?')) return;
    try { await adminFetch(`/coaches/${id}`, { method: 'DELETE' }); fetchData(); }
    catch (e) { setError((e as Error).message || 'Failed to delete'); }
  };

  const openEdit = (coach: Coach) => {
    setBaseForm({ name: coach.name, email: coach.email, password: '', phone: coach.phone });
    setEditingId(coach.id);
    setIsEditing(true);
    setError('');

    // Reconstruct rows from server-resolved batches (which already carry subjectId per batch)
    const serverBatches  = coach.batches  || [];
    const batchSubjects  = coach.batchSubjects || {};
    const cIds           = coach.courseIds || [];

    if (serverBatches.length > 0) {
      setRows(serverBatches.map(b => ({
        courseId:  b.courseId  || cIds[0] || '',
        batchId:   b.id,
        subjectId: b.subjectId || batchSubjects[b.id] || '',
      })));
    } else if (Object.keys(batchSubjects).length > 0) {
      // batchIds without resolved batch objects — use batchSubjects map
      setRows(Object.entries(batchSubjects).map(([batchId, subjectId]) => {
        const batchDoc = batches.find(b => b.id === batchId);
        return {
          courseId:  batchDoc?.courseId || cIds[0] || '',
          batchId,
          subjectId: subjectId || '',
        };
      }));
    } else {
      // Legacy coach with no batch assignments — one row per subjectId
      const sIds = coach.subjectIds?.length ? coach.subjectIds : (coach.subjectId ? [coach.subjectId] : []);
      setRows(sIds.length
        ? sIds.map((sid, i) => ({ courseId: cIds[i] || cIds[0] || '', batchId: '', subjectId: sid }))
        : [{ courseId: cIds[0] || '', batchId: '', subjectId: '' }]
      );
    }

    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false); setBaseForm(EMPTY_BASE); setRows([emptyRow()]);
    setError(''); setEditingId(''); setIsEditing(false);
  };

  const sf = (k: keyof typeof EMPTY_BASE) =>
    (e: React.ChangeEvent<HTMLInputElement>) => setBaseForm(p => ({ ...p, [k]: e.target.value }));

  // Display helpers — prefer server-resolved names embedded in coach.batches/courses
  const displaySubjectNames = (coach: Coach) => {
    const fromBatches = (coach.batches || []).map(b => b.subjectName).filter((n): n is string => Boolean(n));
    if (fromBatches.length) return [...new Set(fromBatches)];
    const ids = coach.subjectIds?.length ? coach.subjectIds : (coach.subjectId ? [coach.subjectId] : []);
    return ids.map(id => subjects.find(s => s.id === id)?.name || id);
  };
  const displayBatchNames  = (coach: Coach) => {
    const fromBatches = (coach.batches || []).map(b => b.name).filter(Boolean);
    if (fromBatches.length) return fromBatches;
    return (coach.batchIds || []).map(id => batches.find(b => b.id === id)?.name || id);
  };
  const displayCourseNames = (coach: Coach) => {
    const fromCourses = (coach.courses || []).map(c => c.name).filter(Boolean);
    if (fromCourses.length) return fromCourses;
    return (coach.courseIds || []).map(id => courses.find(c => c.id === id)?.name || id);
  };

  const modal = showModal ? ReactDOM.createPortal(
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, backgroundColor: 'rgba(0,0,0,0.55)',
               display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => { if (e.target === e.currentTarget) closeModal(); }}
    >
      <div style={{ background: '#fff', borderRadius: '1rem', padding: '1.5rem', width: '100%',
                    maxWidth: '640px', maxHeight: '92vh', overflowY: 'auto',
                    boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>
              {isEditing ? 'Edit Coach' : 'Add New Coach'}
            </h2>
            <p style={{ fontSize: '0.78rem', color: '#6b7280', margin: '0.2rem 0 0' }}>
              Each row is one assignment. Multiple coaches can share the same batch.
            </p>
          </div>
          <button onClick={closeModal} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}>
            <X size={20} />
          </button>
        </div>

        {error && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626',
                        padding: '0.7rem 1rem', borderRadius: '0.5rem', marginBottom: '1rem', fontSize: '0.85rem' }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Basic info */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={labelStyle}>Full Name *</label>
              <input value={baseForm.name} onChange={sf('name')} placeholder="Coach name" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Phone</label>
              <input value={baseForm.phone} onChange={sf('phone')} placeholder="Phone number" style={inputStyle} />
            </div>
          </div>

          {!isEditing && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={labelStyle}>Email *</label>
                <input type="email" value={baseForm.email} onChange={sf('email')} placeholder="email@example.com" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Password *</label>
                <input type="password" value={baseForm.password} onChange={sf('password')} placeholder="Min. 6 chars" style={inputStyle} />
              </div>
            </div>
          )}

          {/* Assignment rows */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
              <label style={{ ...labelStyle, marginBottom: 0 }}>
                Assignments <span style={{ color: '#6b7280', fontWeight: 400 }}>(course → batch → subject)</span>
              </label>
              <button onClick={addRow}
                style={{ fontSize: '0.75rem', color: 'hsl(var(--primary))', background: 'hsl(var(--primary) / 0.1)',
                         border: '1px solid hsl(var(--primary) / 0.2)', borderRadius: '0.4rem',
                         padding: '0.25rem 0.65rem', cursor: 'pointer', fontWeight: 600 }}>
                + Add Row
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {rows.map((row, idx) => (
                <div key={idx}
                  style={{ background: '#f8fafc', border: '1px solid #e2e8f0',
                           borderRadius: '0.6rem', padding: '0.75rem', position: 'relative' }}>

                  {rows.length > 1 && (
                    <button onClick={() => removeRow(idx)}
                      style={{ position: 'absolute', top: '0.5rem', right: '0.5rem',
                               background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444' }}>
                      <X size={14} />
                    </button>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.6rem' }}>
                    {/* Course */}
                    <div>
                      <label style={{ ...labelStyle, fontSize: '0.72rem' }}>Course *</label>
                      <Sel
                        value={row.courseId}
                        onChange={v => updateRow(idx, 'courseId', v)}
                        placeholder="— Course —"
                        options={courses.map(c => ({ value: c.id, label: c.name }))}
                      />
                    </div>

                    {/* Batch */}
                    <div>
                      <label style={{ ...labelStyle, fontSize: '0.72rem' }}>
                        Batch <span style={{ color: '#9ca3af', fontWeight: 400 }}>(optional)</span>
                      </label>
                      <Sel
                        value={row.batchId}
                        onChange={v => updateRow(idx, 'batchId', v)}
                        disabled={!row.courseId}
                        placeholder={row.courseId ? '— Batch —' : '(pick course first)'}
                        options={batchesForCourse(row.courseId).map(b => ({ value: b.id, label: b.name }))}
                      />
                      {row.courseId && batchesForCourse(row.courseId).length === 0 && (
                        <p style={{ color: '#f59e0b', fontSize: '0.67rem', marginTop: '0.2rem' }}>No batches for this course</p>
                      )}
                    </div>

                    {/* Subject */}
                    <div>
                      <label style={{ ...labelStyle, fontSize: '0.72rem' }}>Subject *</label>
                      <Sel
                        value={row.subjectId}
                        onChange={v => updateRow(idx, 'subjectId', v)}
                        disabled={!row.courseId}
                        placeholder={row.courseId ? '— Subject —' : '(pick course first)'}
                        options={subjectsForCourse(row.courseId).map(s => ({ value: s.id, label: s.name }))}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <p style={{ fontSize: '0.71rem', color: '#9ca3af', marginTop: '0.4rem' }}>
              Multiple coaches can share the same batch — each teaches a different subject.
            </p>
          </div>
        </div>

        {/* Footer buttons */}
        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
          <button onClick={isEditing ? handleUpdate : handleCreate} disabled={saving}
            style={{ flex: 1, background: 'hsl(var(--primary))', color: '#fff',
                     border: 'none', borderRadius: '0.6rem', padding: '0.7rem',
                     fontWeight: 600, fontSize: '0.9rem', cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.65 : 1 }}>
            {saving ? 'Saving...' : isEditing ? 'Update Coach' : 'Create Coach'}
          </button>
          <button onClick={closeModal}
            style={{ flex: 1, background: '#f3f4f6', color: '#374151', border: 'none',
                     borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' }}>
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
          <h1 className="text-3xl font-bold">Coach Management</h1>
          <p className="text-gray-500 text-sm mt-1">
            Assign coaches to batches with specific subjects. Multiple coaches can share a batch.
          </p>
        </div>
        <button
          onClick={() => { setBaseForm(EMPTY_BASE); setRows([emptyRow()]); setError(''); setIsEditing(false); setShowModal(true); }}
          className="theme-btn-primary flex items-center gap-2 px-4 py-2 rounded-lg"
        >
          <Plus size={18} /> Add Coach
        </button>
      </div>

      {modal}

      {loading && coaches.length === 0 ? (
        <div className="text-center py-12 text-gray-400">Loading coaches...</div>
      ) : coaches.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-200">
          <GraduationCap size={40} className="mx-auto text-gray-300 mb-3" />
          <p className="text-gray-500 font-medium">No coaches yet</p>
          <p className="text-sm text-gray-400 mt-1">Click "Add Coach" to create your first coach</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                {['Name', 'Email / Phone', 'Batches', 'Subjects', 'Courses', 'Actions'].map(h => (
                  <th key={h} className="px-5 py-3.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {coaches.map(coach => {
                const subjectNames = displaySubjectNames(coach);
                const batchNames   = displayBatchNames(coach);
                const courseNames  = displayCourseNames(coach);
                return (
                  <tr key={coach.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <ProfileAvatar
                          src={coach.avatar || undefined}
                          name={coach.name}
                          className="h-10 w-10 border border-gray-200"
                          fallbackClassName="text-sm"
                        />
                        <span className="font-medium text-gray-900">{coach.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-600">
                      <div>{coach.email}</div>
                      {coach.phone && <div className="text-gray-400 text-xs mt-0.5">{coach.phone}</div>}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-1">
                        {batchNames.length
                          ? batchNames.map((n, i) => (
                              <span key={i} className="bg-purple-50 text-purple-700 text-xs px-2 py-0.5 rounded-full font-medium">{n}</span>
                            ))
                          : <span className="text-gray-400 text-sm">—</span>}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-1">
                        {subjectNames.length
                          ? subjectNames.map((n, i) => (
                              <span key={i} className="bg-green-50 text-green-700 text-xs px-2 py-0.5 rounded-full font-medium">{n}</span>
                            ))
                          : <span className="text-gray-400 text-sm">—</span>}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-1">
                        {courseNames.length
                          ? courseNames.map((n, i) => (
                              <span key={i} className="theme-pill text-xs px-2 py-0.5 rounded-full">{n}</span>
                            ))
                          : <span className="text-gray-400 text-sm">—</span>}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex gap-2">
                        <button onClick={() => openEdit(coach)} className="theme-btn-ghost-primary p-1 rounded">
                          <Edit2 size={15} />
                        </button>
                        <button onClick={() => handleDelete(coach.id)} className="text-red-400 hover:text-red-600 p-1 rounded hover:bg-red-50 transition-colors">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default CoachManagement;
