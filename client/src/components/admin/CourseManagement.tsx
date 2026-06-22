// src/components/admin/CourseManagement.tsx
import React, { useState, useEffect } from 'react';
import { Plus, X, Trash2, BookOpen, Tag, Pencil, Check } from 'lucide-react';
import { adminFetch } from '@/hooks/useAdminFetch';
import ReactDOM from 'react-dom';

interface Course  { id: string; name: string; subjectIds: string[] }
interface Subject { id: string; name: string }

const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.4rem', color: '#374151' };
const inputStyle: React.CSSProperties = { width: '100%', border: '1px solid #d1d5db', borderRadius: '0.5rem', padding: '0.6rem 0.75rem', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit', color: '#111827' };

/* ── Create Modal ──────────────────────────────────────────────────────────── */
function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [courseName,    setCourseName]    = useState('');
  const [subjectInputs, setSubjectInputs] = useState<string[]>(['']);
  const [loading,       setLoading]       = useState(false);
  const [error,         setError]         = useState('');

  const handleCreate = async () => {
    const name = courseName.trim();
    const validSubjects = subjectInputs.map(s => s.trim()).filter(Boolean);
    if (!name)                { setError('Course name is required'); return; }
    if (!validSubjects.length){ setError('Add at least one subject'); return; }
    try {
      setLoading(true);
      await adminFetch('/courses', { method: 'POST', body: JSON.stringify({ name, subjects: validSubjects }) });
      onCreated(); onClose();
    } catch (e) { setError((e as Error).message || 'Failed to create course'); }
    finally { setLoading(false); }
  };

  return ReactDOM.createPortal(
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, backgroundColor: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{ background: '#fff', borderRadius: '1rem', padding: '1.5rem', width: '100%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>Create New Course</h2>
            <p style={{ fontSize: '0.8rem', color: '#6b7280', margin: '0.25rem 0 0' }}>e.g. Course: JEE — Subjects: Maths, Physics, Chemistry</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={20} /></button>
        </div>

        {error && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '0.75rem', borderRadius: '0.5rem', marginBottom: '1rem', fontSize: '0.85rem' }}>{error}</div>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={labelStyle}>Course Name *</label>
            <input value={courseName} onChange={e => setCourseName(e.target.value)} placeholder="e.g. JEE, NEET, Class 10" style={inputStyle} />
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <label style={{ ...labelStyle, marginBottom: 0 }}>Subjects *</label>
              <button onClick={() => setSubjectInputs(p => [...p, ''])} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'hsl(var(--primary))', fontSize: '0.8rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <Plus size={13} /> Add Subject
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {subjectInputs.map((val, i) => (
                <div key={i} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <input value={val} onChange={e => setSubjectInputs(p => p.map((s, idx) => idx === i ? e.target.value : s))} placeholder={`Subject ${i + 1} (e.g. Maths)`} style={{ ...inputStyle, flex: 1 }} />
                  {subjectInputs.length > 1 && (
                    <button onClick={() => setSubjectInputs(p => p.filter((_, idx) => idx !== i))} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#f87171' }}><X size={16} /></button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
          <button onClick={handleCreate} disabled={loading} style={{ flex: 1, background: 'hsl(var(--primary))', color: '#fff', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.65 : 1 }}>
            {loading ? 'Creating...' : 'Create Course'}
          </button>
          <button onClick={onClose} style={{ flex: 1, background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' }}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ── Edit Modal ────────────────────────────────────────────────────────────── */
function EditModal({ course, subjects, onClose, onSaved }: {
  course: Course; subjects: Subject[]; onClose: () => void; onSaved: () => void;
}) {
  const [courseName,    setCourseName]    = useState(course.name);
  // Build editable list: existing subject names + new ones
  const existingNames = (course.subjectIds || []).map(id => subjects.find(s => s.id === id)?.name || id);
  const [subjectInputs, setSubjectInputs] = useState<string[]>(existingNames.length ? existingNames : ['']);
  const [loading,       setLoading]       = useState(false);
  const [error,         setError]         = useState('');

  const handleSave = async () => {
    const name = courseName.trim();
    const validSubjects = subjectInputs.map(s => s.trim()).filter(Boolean);
    if (!name)                 { setError('Course name is required'); return; }
    if (!validSubjects.length) { setError('Add at least one subject'); return; }
    try {
      setLoading(true);
      await adminFetch(`/courses/${course.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name, subjects: validSubjects }),
      });
      onSaved(); onClose();
    } catch (e) { setError((e as Error).message || 'Failed to update course'); }
    finally { setLoading(false); }
  };

  return ReactDOM.createPortal(
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, backgroundColor: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{ background: '#fff', borderRadius: '1rem', padding: '1.5rem', width: '100%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>Edit Course</h2>
            <p style={{ fontSize: '0.8rem', color: '#6b7280', margin: '0.25rem 0 0' }}>Update course name and subjects</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={20} /></button>
        </div>

        {error && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '0.75rem', borderRadius: '0.5rem', marginBottom: '1rem', fontSize: '0.85rem' }}>{error}</div>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={labelStyle}>Course Name *</label>
            <input value={courseName} onChange={e => setCourseName(e.target.value)} placeholder="e.g. JEE, NEET, Class 10" style={inputStyle} />
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <label style={{ ...labelStyle, marginBottom: 0 }}>Subjects *</label>
              <button onClick={() => setSubjectInputs(p => [...p, ''])} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'hsl(var(--primary))', fontSize: '0.8rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <Plus size={13} /> Add Subject
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {subjectInputs.map((val, i) => (
                <div key={i} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <input value={val} onChange={e => setSubjectInputs(p => p.map((s, idx) => idx === i ? e.target.value : s))} placeholder={`Subject ${i + 1}`} style={{ ...inputStyle, flex: 1 }} />
                  {subjectInputs.length > 1 && (
                    <button onClick={() => setSubjectInputs(p => p.filter((_, idx) => idx !== i))} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#f87171' }}><X size={16} /></button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
          <button onClick={handleSave} disabled={loading} style={{ flex: 1, background: 'hsl(var(--primary))', color: '#fff', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.65 : 1 }}>
            {loading ? 'Saving...' : 'Save Changes'}
          </button>
          <button onClick={onClose} style={{ flex: 1, background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' }}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ── Main Component ────────────────────────────────────────────────────────── */
export const CourseManagement: React.FC = () => {
  const [courses,     setCourses]     = useState<Course[]>([]);
  const [subjects,    setSubjects]    = useState<Subject[]>([]);
  const [showCreate,  setShowCreate]  = useState(false);
  const [editCourse,  setEditCourse]  = useState<Course | null>(null);
  const [loading,     setLoading]     = useState(false);
  const [error,       setError]       = useState('');

  useEffect(() => { fetchData(); }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [c, s] = await Promise.all([adminFetch('/courses'), adminFetch('/subjects')]);
      setCourses(Array.isArray(c) ? c : []);
      setSubjects(Array.isArray(s) ? s : []);
    } catch (e) { setError((e as Error).message || 'Failed to load data'); }
    finally { setLoading(false); }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this course?')) return;
    try { await adminFetch(`/courses/${id}`, { method: 'DELETE' }); fetchData(); }
    catch (e) { setError((e as Error).message || 'Failed to delete'); }
  };

  const getSubjectName = (id: string) => subjects.find(s => s.id === id)?.name || id;

  return (
    <div className="space-y-6 p-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold">Course Management</h1>
          <p className="text-gray-500 text-sm mt-1">Create and edit courses with their subjects</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="theme-btn-primary flex items-center gap-2 px-4 py-2 rounded-lg">
          <Plus size={18} /> Add New Course
        </button>
      </div>

      {error && <div className="text-red-600 text-sm bg-red-50 border border-red-200 rounded-lg p-3">{error}</div>}

      {showCreate && (
        <CreateModal onClose={() => setShowCreate(false)} onCreated={fetchData} />
      )}

      {editCourse && (
        <EditModal course={editCourse} subjects={subjects} onClose={() => setEditCourse(null)} onSaved={fetchData} />
      )}

      {loading && courses.length === 0 ? (
        <div className="text-center py-12 text-gray-400">Loading courses...</div>
      ) : courses.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-200">
          <BookOpen size={40} className="mx-auto text-gray-300 mb-3" />
          <p className="text-gray-500 font-medium">No courses yet</p>
          <p className="text-sm text-gray-400 mt-1">Click "Add New Course" to get started</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {courses.map(course => (
            <div key={course.id} className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                  <div className="theme-pill h-9 w-9 rounded-lg flex items-center justify-center shrink-0">
                    <BookOpen size={18} className="text-primary" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-900">{course.name}</h3>
                    <p className="text-xs text-gray-400">ID: {course.id}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setEditCourse(course)}
                    className="theme-btn-ghost-primary p-1 rounded"
                    title="Edit course"
                  >
                    <Pencil size={15} />
                  </button>
                  <button onClick={() => handleDelete(course.id)} className="text-red-400 hover:text-red-600 p-1 rounded hover:bg-red-50 transition-colors"><Trash2 size={15} /></button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {(course.subjectIds || []).map(sid => (
                  <span key={sid} className="theme-pill inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full">
                    <Tag size={10} /> {getSubjectName(sid)}
                  </span>
                ))}
              </div>
              <p className="text-xs text-gray-400 mt-3">{course.subjectIds?.length || 0} subjects</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default CourseManagement;
