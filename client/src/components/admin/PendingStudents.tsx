// src/components/admin/PendingStudents.tsx
import React, { useState, useEffect, useCallback } from 'react';
import {
  Clock, CheckCircle, XCircle, Users, RefreshCw,
  User, Calendar, Mail, ChevronDown, ChevronUp,
  AlertCircle, Loader2
} from 'lucide-react';
import { adminFetch } from '@/hooks/useAdminFetch';
import ReactDOM from 'react-dom';
import { useNotifications } from '@/components/notifications/NotificationContext';

interface PendingStudent {
  id: string;
  name: string;
  email: string;
  fatherName: string;
  dob: string;
  gender: string;
  courseId?: string | null;
  courseName?: string | null;
  status: 'pending_approval';
  createdAt: { _seconds?: number } | string;
  verifiedAt?: string;
}

interface Batch { id: string; name: string; courseId?: string | null }

const S: Record<string, React.CSSProperties> = {
  overlay:  { position:'fixed', inset:0, zIndex:9999, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'center', justifyContent:'center', padding:'1rem' },
  modal:    { background:'#fff', borderRadius:'1rem', padding:'1.75rem', width:'100%', maxWidth:'500px', maxHeight:'90vh', overflowY:'auto', boxShadow:'0 25px 60px rgba(0,0,0,0.2)' },
  label:    { display:'block', fontSize:'0.78rem', fontWeight:600, marginBottom:'0.35rem', color:'#374151', textTransform:'uppercase', letterSpacing:'0.04em' },
  input:    { width:'100%', border:'1px solid #d1d5db', borderRadius:'0.5rem', padding:'0.6rem 0.75rem', fontSize:'0.875rem', outline:'none', boxSizing:'border-box', color:'#111827' },
  btnGreen: { flex:1, background:'#16a34a', color:'#fff', border:'none', borderRadius:'0.6rem', padding:'0.75rem', fontWeight:600, fontSize:'0.875rem', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:'0.4rem' },
  btnRed:   { flex:1, background:'#dc2626', color:'#fff', border:'none', borderRadius:'0.6rem', padding:'0.75rem', fontWeight:600, fontSize:'0.875rem', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:'0.4rem' },
  btnGray:  { flex:1, background:'#f3f4f6', color:'#374151', border:'none', borderRadius:'0.6rem', padding:'0.75rem', fontWeight:600, fontSize:'0.875rem', cursor:'pointer' },
};

const formatDate = (val: { _seconds?: number } | string | undefined): string => {
  if (!val) return '—';
  if (typeof val === 'string') return new Date(val).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });
  if (val._seconds) return new Date(val._seconds * 1000).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });
  return '—';
};

export const PendingStudents: React.FC<{ onChanged?: () => Promise<void> | void }> = ({ onChanged }) => {
  const [students,      setStudents]      = useState<PendingStudent[]>([]);
  const [batches,       setBatches]       = useState<Batch[]>([]);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState('');
  const [actionId,      setActionId]      = useState('');
  const [expanded,      setExpanded]      = useState<string | null>(null);

  // Approve modal
  const [approveTarget,   setApproveTarget]   = useState<PendingStudent | null>(null);
  const [selectedBatches, setSelectedBatches] = useState<string[]>([]);
  const [approveError,    setApproveError]    = useState('');

  // Reject modal
  const [rejectTarget, setRejectTarget] = useState<PendingStudent | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError,  setRejectError]  = useState('');
  const { refreshNotifications } = useNotifications();

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [pending, batchList] = await Promise.all([
        adminFetch('/students/pending'),
        adminFetch('/batches'),
      ]);
      setStudents(Array.isArray(pending)   ? pending   : []);
      setBatches( Array.isArray(batchList) ? batchList : []);
    } catch (e) {
      setError((e as Error).message || 'Failed to load pending students');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleApprove = async () => {
    if (!approveTarget) return;
    setApproveError('');
    setActionId(approveTarget.id);
    try {
      await adminFetch(`/students/pending/${approveTarget.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ batchIds: selectedBatches }),
      });
      setApproveTarget(null);
      setSelectedBatches([]);
      await fetchData();
      await refreshNotifications();
      await onChanged?.();
    } catch (e) {
      setApproveError((e as Error).message || 'Approval failed. Please try again.');
    } finally {
      setActionId('');
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    setRejectError('');
    setActionId(rejectTarget.id);
    try {
      await adminFetch(`/students/pending/${rejectTarget.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason }),
      });
      setRejectTarget(null);
      setRejectReason('');
      await fetchData();
      await refreshNotifications();
      await onChanged?.();
    } catch (e) {
      setRejectError((e as Error).message || 'Rejection failed. Please try again.');
    } finally {
      setActionId('');
    }
  };

  const availableBatches = batches;

  const pendingApproval = students.filter(s => s.status === 'pending_approval');

  // ── Approve Modal ──────────────────────────────────────────────────────────
  const approveModal = approveTarget ? ReactDOM.createPortal(
    <div style={S.overlay} onClick={e => { if (e.target === e.currentTarget) { setApproveTarget(null); setSelectedBatches([]); setApproveError(''); } }}>
      <div style={S.modal}>
        {/* Header */}
        <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', marginBottom:'1.25rem' }}>
          <div style={{ background:'#dcfce7', borderRadius:'50%', width:'2.5rem', height:'2.5rem', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <CheckCircle size={18} color="#16a34a" />
          </div>
          <div>
            <h2 style={{ fontSize:'1.1rem', fontWeight:700, margin:0, color:'#111827' }}>Approve Admission</h2>
            <p style={{ fontSize:'0.78rem', color:'#6b7280', margin:0 }}>Create account for {approveTarget.name}</p>
          </div>
        </div>

        {/* Student info */}
        <div style={{ background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:'0.75rem', padding:'1rem', marginBottom:'1.25rem' }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'0.5rem 1.5rem', fontSize:'0.82rem' }}>
            {[
              ['Name',    approveTarget.name],
              ['Email',   approveTarget.email],
              ['Father',  approveTarget.fatherName],
              ['DOB',     approveTarget.dob],
              ['Gender',  approveTarget.gender.charAt(0).toUpperCase() + approveTarget.gender.slice(1)],
            ].map(([k, v]) => (
              <div key={k}>
                <span style={{ color:'#94a3b8', display:'block', fontSize:'0.72rem', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.04em' }}>{k}</span>
                <span style={{ color:'#1e293b', fontWeight:500 }}>{v}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Batch selection */}
        <div style={{ marginBottom:'1.25rem' }}>
          <label style={S.label}>
            Assign Batch
            <span style={{ fontWeight:400, color:'#9ca3af', textTransform:'none', letterSpacing:'normal', marginLeft:'0.4rem', fontSize:'0.75rem' }}>(optional – can assign later)</span>
          </label>
          {availableBatches.length === 0 ? (
            <div style={{ background:'#fefce8', border:'1px solid #fde047', borderRadius:'0.5rem', padding:'0.75rem', fontSize:'0.8rem', color:'#854d0e' }}>
              No batches have been created yet. The student will be approved and notified when one is assigned.
            </div>
          ) : (
            <div style={{ border:'1px solid #d1d5db', borderRadius:'0.6rem', overflow:'hidden' }}>
              {availableBatches.map((b, i) => (
                <label key={b.id} style={{ display:'flex', alignItems:'center', gap:'0.6rem', padding:'0.65rem 0.85rem', cursor:'pointer', fontSize:'0.875rem', background: selectedBatches.includes(b.id) ? '#eef2ff' : '#fff', borderTop: i > 0 ? '1px solid #f3f4f6' : 'none' }}>
                  <input
                    type="checkbox"
                    checked={selectedBatches.includes(b.id)}
                    onChange={() => setSelectedBatches(prev => prev.includes(b.id) ? prev.filter(x => x !== b.id) : [...prev, b.id])}
                    style={{ width:'1rem', height:'1rem', accentColor:'#6366f1' }}
                  />
                  <span style={{ color: selectedBatches.includes(b.id) ? '#4338ca' : '#374151', fontWeight: selectedBatches.includes(b.id) ? 600 : 400 }}>{b.name}</span>
                </label>
              ))}
            </div>
          )}
          {availableBatches.length > 0 && selectedBatches.length === 0 && (
            <p style={{ fontSize:'0.75rem', color:'#d97706', marginTop:'0.4rem', display:'flex', alignItems:'center', gap:'0.3rem' }}>
              <AlertCircle size={12} /> Student will be approved without a batch and shown a waiting screen.
            </p>
          )}
        </div>

        {approveError && (
          <div style={{ background:'#fef2f2', border:'1px solid #fecaca', color:'#dc2626', padding:'0.65rem 0.85rem', borderRadius:'0.5rem', fontSize:'0.82rem', marginBottom:'1rem' }}>
            {approveError}
          </div>
        )}

        <div style={{ display:'flex', gap:'0.6rem' }}>
          <button onClick={handleApprove} disabled={!!actionId} style={{ ...S.btnGreen, opacity: actionId ? 0.7 : 1 }}>
            {actionId ? <><Loader2 size={14} style={{ animation:'spin 1s linear infinite' }} /> Approving…</> : <><CheckCircle size={14} /> Approve & Create Account</>}
          </button>
          <button onClick={() => { setApproveTarget(null); setSelectedBatches([]); setApproveError(''); }} style={S.btnGray}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  // ── Reject Modal ───────────────────────────────────────────────────────────
  const rejectModal = rejectTarget ? ReactDOM.createPortal(
    <div style={S.overlay} onClick={e => { if (e.target === e.currentTarget) { setRejectTarget(null); setRejectError(''); } }}>
      <div style={{ ...S.modal, maxWidth:'420px' }}>
        <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', marginBottom:'1.25rem' }}>
          <div style={{ background:'#fee2e2', borderRadius:'50%', width:'2.5rem', height:'2.5rem', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <XCircle size={18} color="#dc2626" />
          </div>
          <div>
            <h2 style={{ fontSize:'1.1rem', fontWeight:700, margin:0, color:'#dc2626' }}>Reject Application</h2>
            <p style={{ fontSize:'0.78rem', color:'#6b7280', margin:0 }}>{rejectTarget.name} will be notified by email</p>
          </div>
        </div>

        <div style={{ marginBottom:'1.25rem' }}>
          <label style={S.label}>Reason for Rejection <span style={{ color:'#9ca3af', fontWeight:400, textTransform:'none', letterSpacing:'normal' }}>(optional)</span></label>
          <textarea
            value={rejectReason}
            onChange={e => setRejectReason(e.target.value)}
            placeholder="e.g. Course intake is full, documents incomplete, etc."
            rows={3}
            style={{ ...S.input, resize:'vertical', lineHeight:1.5 }}
          />
        </div>

        {rejectError && (
          <div style={{ background:'#fef2f2', border:'1px solid #fecaca', color:'#dc2626', padding:'0.65rem 0.85rem', borderRadius:'0.5rem', fontSize:'0.82rem', marginBottom:'1rem' }}>
            {rejectError}
          </div>
        )}

        <div style={{ display:'flex', gap:'0.6rem' }}>
          <button onClick={handleReject} disabled={!!actionId} style={{ ...S.btnRed, opacity: actionId ? 0.7 : 1 }}>
            {actionId ? <><Loader2 size={14} style={{ animation:'spin 1s linear infinite' }} /> Rejecting…</> : <><XCircle size={14} /> Reject Application</>}
          </button>
          <button onClick={() => { setRejectTarget(null); setRejectError(''); }} style={S.btnGray}>Cancel</button>
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">
      {approveModal}
      {rejectModal}

      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <h2 className="text-xl font-bold text-foreground">Pending Admissions</h2>
          {pendingApproval.length > 0 && (
            <span className="bg-amber-500 text-white text-xs font-bold px-2.5 py-1 rounded-full">
              {pendingApproval.length} awaiting
            </span>
          )}
        </div>
        <button
          onClick={fetchData}
          disabled={loading}
          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          <AlertCircle size={15} /> {error}
        </div>
      )}

      {/* ── Awaiting Review ── */}
      <section>
        <div className="flex items-center gap-2 mb-3">
          <Clock size={15} className="text-amber-500" />
          <span className="text-sm font-semibold text-foreground">Awaiting Review</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card py-16 text-muted-foreground">
            <Loader2 size={18} className="animate-spin" /> Loading applications…
          </div>
        ) : pendingApproval.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card py-14 text-center">
            <Users size={36} className="mx-auto mb-3 text-muted-foreground/60" />
            <p className="text-sm font-medium text-muted-foreground">No pending admission requests</p>
            <p className="mt-1 text-xs text-muted-foreground/70">New applications will appear here when students submit admission requests</p>
          </div>
        ) : (
          <div className="space-y-3">
            {pendingApproval.map(s => {
              const isExpanded = expanded === s.id;
              return (
                <div key={s.id} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                  {/* Main row */}
                  <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                    {/* Avatar */}
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <User size={16} className="text-primary" />
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-foreground">{s.name}</p>
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium capitalize text-primary">{s.gender}</span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1"><Mail size={10} />{s.email}</span>
                        <span className="flex items-center gap-1"><Calendar size={10} />Applied {formatDate(s.createdAt)}</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 sm:flex-shrink-0 sm:justify-end">
                      <button
                        onClick={() => { setExpanded(isExpanded ? null : s.id); }}
                        className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title={isExpanded ? 'Collapse' : 'View details'}
                      >
                        {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                      <button
                        onClick={() => { setApproveTarget(s); setSelectedBatches([]); setApproveError(''); }}
                        disabled={actionId === s.id}
                        className="flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-green-700 disabled:opacity-50"
                      >
                        <CheckCircle size={12} /> Approve
                      </button>
                      <button
                        onClick={() => { setRejectTarget(s); setRejectReason(''); setRejectError(''); }}
                        disabled={actionId === s.id}
                        className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/50"
                      >
                        <XCircle size={12} /> Reject
                      </button>
                    </div>
                  </div>

                  {/* Expanded details */}
                  {isExpanded && (
                    <div className="grid grid-cols-1 gap-3 border-t border-border bg-muted/30 px-4 py-3 sm:grid-cols-2 lg:grid-cols-3">
                      {[
                        ["Father's Name", s.fatherName],
                        ["Date of Birth",  s.dob],
                        ["Gender",         s.gender.charAt(0).toUpperCase() + s.gender.slice(1)],
                        ["Email",          s.email],
                        ["Verified",       formatDate(s.verifiedAt as string | undefined)],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <p className="mb-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
                          <p className="text-sm font-medium text-foreground">{value || '—'}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

    </div>
  );
};

export default PendingStudents;
