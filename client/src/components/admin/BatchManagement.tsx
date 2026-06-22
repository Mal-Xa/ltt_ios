// src/components/admin/BatchManagement.tsx
import React, { useState, useEffect } from 'react';
import { Plus, X, Trash2, Layers, BookCopy, Check, Loader2, AlertTriangle, Pencil } from 'lucide-react';
import { adminFetch } from '@/hooks/useAdminFetch';
import { api } from '@/services/api';
import type { Preset } from '@/types';
import ReactDOM from 'react-dom';

interface Course { id: string; name: string; subjectIds: string[] }
interface Batch  { id: string; courseId: string; name: string; year: number }

const normalizeBatchName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
const isReasoningBatch = (batch: Batch) => normalizeBatchName(batch.name).startsWith('reasoning');
const sortBatchesWithReasoningPinned = (items: Batch[]) => [...items].sort((a, b) => {
  const aReasoning = isReasoningBatch(a);
  const bReasoning = isReasoningBatch(b);
  if (aReasoning !== bReasoning) return aReasoning ? -1 : 1;
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
});

const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.4rem', color: '#374151' };
const inputStyle: React.CSSProperties = { width: '100%', border: '1px solid #d1d5db', borderRadius: '0.5rem', padding: '0.6rem 0.75rem', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit', color: '#111827' };

/* ─── Apply Preset Modal ──────────────────────────────────────────────────── */
function ApplyPresetModal({ batch, onClose, onApplied }: {
  batch: Batch;
  onClose: () => void;
  onApplied: (msg: string) => void;
}) {
  const [presets,  setPresets]  = useState<Preset[]>([]);
  const [presetId, setPresetId] = useState('');
  const [subject,  setSubject]  = useState('');
  const [loading,  setLoading]  = useState(true);
  const [applying, setApplying] = useState(false);
  const [error,    setError]    = useState('');

  useEffect(() => {
    api.getPresets().then((p: unknown) => {
      const arr = p as Preset[];
      setPresets(arr);
      if (arr.length) setPresetId(arr[0].id);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const handleApply = async () => {
    if (!presetId) { setError('Select a preset'); return; }
    setApplying(true); setError('');
    try {
      const result = await api.applyPresetToBatch(presetId, { batchId: batch.id, subjectName: subject.trim() }) as { assigned: number; skipped: number };
      onApplied(`✓ ${result.assigned} video${result.assigned !== 1 ? 's' : ''} assigned${result.skipped > 0 ? `, ${result.skipped} skipped` : ''}`);
      onClose();
    } catch (e) { setError((e as Error).message ?? 'Failed'); }
    finally { setApplying(false); }
  };

  return ReactDOM.createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: '#fff', borderRadius: '1rem', padding: '1.5rem', width: '100%', maxWidth: '440px', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Apply Preset to Batch</h2>
            <p style={{ fontSize: '0.8rem', color: '#6b7280', margin: '0.25rem 0 0' }}>Batch: {batch.name}</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={20} /></button>
        </div>

        {error && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '0.75rem', borderRadius: '0.5rem', marginBottom: '1rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertTriangle size={14} /> {error}
          </div>
        )}

        <p style={{ fontSize: '0.85rem', color: '#6b7280', marginBottom: '1rem' }}>
          All videos from the selected preset will be assigned to <strong style={{ color: '#111827' }}>{batch.name}</strong>. Already-assigned videos are skipped.
        </p>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '1.5rem', color: '#9ca3af' }}>Loading presets…</div>
        ) : presets.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '1.5rem', color: '#9ca3af' }}>
            <p style={{ fontWeight: 600 }}>No presets available</p>
            <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>Create presets in the Presets section first.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label style={labelStyle}>Select Preset *</label>
              <select value={presetId} onChange={e => setPresetId(e.target.value)} style={inputStyle}>
                {presets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Subject tag (optional)</label>
              <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. C Programming" style={inputStyle} />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
          <button
            onClick={handleApply}
            disabled={applying || loading || presets.length === 0 || !presetId}
            style={{ flex: 1, background: 'hsl(var(--primary))', color: '#fff', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: applying || loading || !presetId ? 'not-allowed' : 'pointer', opacity: (applying || loading || !presetId) ? 0.65 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
            {applying ? 'Applying…' : 'Apply Preset'}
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

export const BatchManagement: React.FC = () => {
  const [batches,        setBatches]        = useState<Batch[]>([]);
  const [courses,        setCourses]        = useState<Course[]>([]);
  const [showModal,      setShowModal]      = useState(false);
  const [selectedCourse, setSelectedCourse] = useState('');
  const [batchName,      setBatchName]      = useState('');
  const [batchYear,      setBatchYear]      = useState(new Date().getFullYear());
  const [loading,        setLoading]        = useState(false);
  const [error,          setError]          = useState('');

  // Edit state
  const [editingBatch,   setEditingBatch]   = useState<Batch | null>(null);
  const [editName,       setEditName]       = useState('');
  const [editYear,       setEditYear]       = useState(new Date().getFullYear());
  const [editSaving,     setEditSaving]     = useState(false);
  const [editError,      setEditError]      = useState('');

  const [applyBatch, setApplyBatch] = useState<Batch | null>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Batch | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  useEffect(() => { fetchData(); }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [b, c] = await Promise.all([adminFetch('/batches'), adminFetch('/courses')]);
      setBatches(Array.isArray(b) ? sortBatchesWithReasoningPinned(b) : []);
      setCourses(Array.isArray(c) ? c : []);
    } catch (e) { setError((e as Error).message || 'Failed to load data'); }
    finally { setLoading(false); }
  };

  const handleCreate = async () => {
    if (!selectedCourse)   { setError('Please select a course'); return; }
    if (!batchName.trim()) { setError('Batch name is required'); return; }
    try {
      setLoading(true);
      await adminFetch('/batches', { method: 'POST', body: JSON.stringify({ courseId: selectedCourse, name: batchName.trim(), year: batchYear }) });
      closeModal(); fetchData();
    } catch (e) { setError((e as Error).message || 'Failed to create batch'); }
    finally { setLoading(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleteLoading(true);
      await adminFetch(`/batches/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      fetchData();
    } catch (e) { setError((e as Error).message || 'Failed to delete'); }
    finally { setDeleteLoading(false); }
  };

  const openEdit = (batch: Batch) => {
    setEditingBatch(batch);
    setEditName(batch.name);
    setEditYear(batch.year);
    setEditError('');
  };

  const handleUpdate = async () => {
    if (!editingBatch) return;
    if (!editName.trim()) { setEditError('Batch name is required'); return; }
    setEditSaving(true); setEditError('');
    try {
      await adminFetch(`/batches/${editingBatch.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: editName.trim(), year: editYear }),
      });
      setEditingBatch(null);
      fetchData();
    } catch (e) { setEditError((e as Error).message || 'Failed to update'); }
    finally { setEditSaving(false); }
  };

  const closeModal = () => { setShowModal(false); setSelectedCourse(''); setBatchName(''); setBatchYear(new Date().getFullYear()); setError(''); };
  const getCourseName = (id: string) => courses.find(c => c.id === id)?.name || id;

  const editModal = editingBatch ? ReactDOM.createPortal(
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, backgroundColor: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => { if (e.target === e.currentTarget) setEditingBatch(null); }}
    >
      <div style={{ background: '#fff', borderRadius: '1rem', padding: '1.5rem', width: '100%', maxWidth: '440px', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>Edit Batch</h2>
            <p style={{ fontSize: '0.8rem', color: '#6b7280', margin: '0.25rem 0 0' }}>Update batch name or year</p>
          </div>
          <button onClick={() => setEditingBatch(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={20} /></button>
        </div>

        {editError && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '0.75rem', borderRadius: '0.5rem', marginBottom: '1rem', fontSize: '0.85rem' }}>{editError}</div>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={labelStyle}>Batch Name *</label>
            <input
              value={editName}
              onChange={e => setEditName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleUpdate(); }}
              placeholder="e.g. 2026(A)"
              style={inputStyle}
              autoFocus
            />
          </div>
          <div>
            <label style={labelStyle}>Year</label>
            <input
              type="number"
              value={editYear}
              onChange={e => setEditYear(parseInt(e.target.value))}
              min={2020}
              style={inputStyle}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
          <button
            onClick={handleUpdate}
            disabled={editSaving}
            style={{ flex: 1, background: 'hsl(var(--primary))', color: '#fff', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: editSaving ? 'not-allowed' : 'pointer', opacity: editSaving ? 0.65 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
          >
            {editSaving ? <><Loader2 size={15} className="animate-spin" /> Saving…</> : <><Check size={15} /> Save Changes</>}
          </button>
          <button onClick={() => setEditingBatch(null)} style={{ flex: 1, background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' }}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  const modal = showModal ? ReactDOM.createPortal(
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, backgroundColor: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => { if (e.target === e.currentTarget) closeModal(); }}
    >
      <div style={{ background: '#fff', borderRadius: '1rem', padding: '1.5rem', width: '100%', maxWidth: '440px', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>Create New Batch</h2>
            <p style={{ fontSize: '0.8rem', color: '#6b7280', margin: '0.25rem 0 0' }}>e.g. Course: JEE → Batch: 2026(A)</p>
          </div>
          <button onClick={closeModal} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={20} /></button>
        </div>

        {error && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '0.75rem', borderRadius: '0.5rem', marginBottom: '1rem', fontSize: '0.85rem' }}>{error}</div>}

        {courses.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '1.5rem', color: '#9ca3af' }}>
            <p style={{ fontWeight: 600 }}>No courses found</p>
            <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>Create a course first before adding batches.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label style={labelStyle}>Select Course *</label>
              <select value={selectedCourse} onChange={e => setSelectedCourse(e.target.value)} style={inputStyle}>
                <option value="">— Choose a course —</option>
                {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Batch Name *</label>
              <input value={batchName} onChange={e => setBatchName(e.target.value)} placeholder="e.g. 2026(A), 2025-Batch-B" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Year</label>
              <input type="number" value={batchYear} onChange={e => setBatchYear(parseInt(e.target.value))} min={2020} style={inputStyle} />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
          <button onClick={handleCreate} disabled={loading || courses.length === 0} style={{ flex: 1, background: 'hsl(var(--primary))', color: '#fff', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: loading || courses.length === 0 ? 'not-allowed' : 'pointer', opacity: loading || courses.length === 0 ? 0.65 : 1 }}>
            {loading ? 'Creating...' : 'Create Batch'}
          </button>
          <button onClick={closeModal} style={{ flex: 1, background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' }}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  const deleteModal = deleteTarget ? ReactDOM.createPortal(
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, backgroundColor: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => { if (e.target === e.currentTarget && !deleteLoading) setDeleteTarget(null); }}
    >
      <div style={{ background: '#fff', borderRadius: '1rem', padding: '1.5rem', width: '100%', maxWidth: '460px', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', marginBottom: '1rem' }}>
          <div style={{ background: '#fef2f2', color: '#dc2626', borderRadius: '9999px', padding: '0.6rem' }}>
            <AlertTriangle size={18} />
          </div>
          <div>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>Delete Batch</h2>
            <p style={{ fontSize: '0.85rem', color: '#6b7280', margin: '0.35rem 0 0' }}>
              Deleting <strong style={{ color: '#111827' }}>{deleteTarget.name}</strong> will also delete all students enrolled in this batch.
            </p>
          </div>
        </div>
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '0.85rem', borderRadius: '0.75rem', fontSize: '0.85rem' }}>
          This action cannot be undone.
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
          <button
            onClick={handleDelete}
            disabled={deleteLoading}
            style={{ flex: 1, background: deleteLoading ? '#fca5a5' : '#dc2626', color: '#fff', border: 'none', borderRadius: '0.6rem', padding: '0.75rem', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' }}
          >
            {deleteLoading ? 'Deleting...' : 'Delete Batch'}
          </button>
          <button
            onClick={() => setDeleteTarget(null)}
            disabled={deleteLoading}
            style={{ flex: 1, background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: '0.6rem', padding: '0.75rem', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' }}
          >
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
          <h1 className="text-3xl font-bold">Batch Management</h1>
          <p className="text-gray-500 text-sm mt-1">Create batches under existing courses</p>
        </div>
        <button onClick={() => { setSelectedCourse(''); setBatchName(''); setError(''); setShowModal(true); }} className="theme-btn-primary flex items-center gap-2 px-4 py-2 rounded-lg">
          <Plus size={18} /> Create New Batch
        </button>
      </div>

      {modal}
      {editModal}
      {deleteModal}

      {applyBatch && (
        <ApplyPresetModal
          batch={applyBatch}
          onClose={() => setApplyBatch(null)}
          onApplied={msg => { setSuccessMsg(msg); setTimeout(() => setSuccessMsg(''), 4000); }}
        />
      )}

      {successMsg && (
        <div className="bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-lg text-sm font-medium flex items-center gap-2">
          <Check size={16} /> {successMsg}
        </div>
      )}

      {loading && batches.length === 0 ? (
        <div className="text-center py-12 text-gray-400">Loading batches...</div>
      ) : batches.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-200">
          <Layers size={40} className="mx-auto text-gray-300 mb-3" />
          <p className="text-gray-500 font-medium">No batches yet</p>
          <p className="text-sm text-gray-400 mt-1">Create a batch to get started</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                {['Batch Name', 'Course', 'Year', 'Actions'].map(h => (
                  <th key={h} className="px-6 py-3.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {batches.map(batch => (
                <tr key={batch.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-6 py-4 font-medium text-gray-900">
                    <div className="flex items-center gap-2">
                      <span>{batch.name}</span>
                      {isReasoningBatch(batch) && (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                          Special
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4"><span className="theme-pill text-xs px-2.5 py-1 rounded-full font-medium">{getCourseName(batch.courseId)}</span></td>
                  <td className="px-6 py-4 text-gray-600">{batch.year}</td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setApplyBatch(batch)}
                        title="Apply video preset to this batch"
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-purple-50 text-purple-700 hover:bg-purple-100 text-xs font-medium transition-colors"
                      >
                        <BookCopy size={14} /> Apply Preset
                      </button>
                      <button
                        onClick={() => openEdit(batch)}
                        title="Edit batch"
                        className="theme-btn-ghost-primary p-1 rounded"
                      >
                        <Pencil size={16} />
                      </button>
                      <button onClick={() => setDeleteTarget(batch)} className="text-red-400 hover:text-red-600 p-1 rounded hover:bg-red-50 transition-colors"><Trash2 size={16} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default BatchManagement;
