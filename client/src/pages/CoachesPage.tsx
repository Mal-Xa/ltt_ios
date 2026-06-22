import { useEffect, useState } from 'react';
import ReactDOM from 'react-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type { User, Batch } from '@/types';
import { Search, Edit2, Check, X, GraduationCap, UserPlus, Loader2, Plus, Trash2, KeyRound } from 'lucide-react';

interface Assignment {
  batchId: string;
}

interface CoachBatchAssignment {
  id: string;
  name: string;
}

interface CoachUser extends User {
  batches?: CoachBatchAssignment[];
}

// ── CreateCoachModal ──────────────────────────────────────────────────────────
function CreateCoachModal({
  batches, onClose, onCreated,
}: {
  batches:   Batch[];
  onClose:   () => void;
  onCreated: (c: User) => void;
}) {
  const [form,        setForm]        = useState({ name: '', email: '', password: '', phone: '' });
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState('');

  const addAssignment    = () => setAssignments(a => [...a, { batchId: '' }]);
  const removeAssignment = (i: number) => setAssignments(a => a.filter((_, idx) => idx !== i));

  const handleBatchChange = (i: number, batchId: string) =>
    setAssignments(a => a.map((row, idx) => (idx === i ? { ...row, batchId } : row)));

  const handleSubmit = async () => {
    if (!form.name.trim())        { setError('Name is required'); return; }
    if (!form.email.trim())       { setError('Email is required'); return; }
    if (form.password.length < 6) { setError('Password must be at least 6 characters'); return; }
    const valid = assignments.filter(a => a.batchId);
    const batchSet = new Set(valid.map(a => a.batchId));
    if (batchSet.size !== valid.length) { setError('Each batch can only be assigned once'); return; }

    setSaving(true); setError('');
    try {
      const payload = valid.length > 0 ? { ...form, assignments: valid } : { ...form };
      const coach = await api.createCoach(payload) as User;
      onCreated(coach);
      onClose();
    } catch (e) {
      setError((e as Error).message ?? 'Failed to create coach');
    } finally { setSaving(false); }
  };

  return ReactDOM.createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border sticky top-0 bg-card z-10">
          <div>
            <h2 className="text-base font-bold text-foreground">Add Admin</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Create a new coach account</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          {(['name', 'email', 'password', 'phone'] as const).map(field => (
            <div key={field} className="space-y-1.5">
              <label className="text-xs font-medium text-foreground capitalize">{field}{field !== 'phone' ? ' *' : ''}</label>
              <input
                type={field === 'password' ? 'password' : field === 'email' ? 'email' : 'text'}
                value={form[field]}
                onChange={e => setForm(f => ({ ...f, [field]: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          ))}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-foreground">Batch Assignments (Optional)</label>
              <button onClick={addAssignment} className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium">
                <Plus className="h-3 w-3" /> Add Batch
              </button>
            </div>
            {assignments.length === 0 && (
              <p className="text-xs text-muted-foreground">No batch assigned yet. You can add batches now or later.</p>
            )}
            {assignments.map((row, i) => (
              <div key={i} className="bg-muted/40 rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">Assignment {i + 1}</span>
                  {assignments.length > 1 && (
                    <button onClick={() => removeAssignment(i)} className="text-destructive hover:text-destructive/80">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Batch</label>
                  <select
                    value={row.batchId}
                    onChange={e => handleBatchChange(i, e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="">— Select —</option>
                    {batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
              </div>
            ))}
          </div>

          {error && <p className="text-xs text-destructive bg-destructive/10 px-3 py-2 rounded-lg">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-border text-sm font-semibold text-muted-foreground hover:bg-muted">Cancel</button>
            <button onClick={handleSubmit} disabled={saving}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {saving ? 'Creating…' : 'Create Admin'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ── EditAssignmentsModal ──────────────────────────────────────────────────────
function EditAssignmentsModal({
  coach, batches, onClose, onSaved,
}: {
  coach:    CoachUser;
  batches:  Batch[];
  onClose:  () => void;
  onSaved:  (updated: User) => void;
}) {
  const initialAssignments: Assignment[] = (coach.batches && coach.batches.length > 0)
    ? coach.batches.map((b: CoachBatchAssignment) => ({
        batchId:   b.id,
      }))
    : [{ batchId: '' }];

  const [assignments, setAssignments] = useState<Assignment[]>(initialAssignments);
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState('');

  const addAssignment    = () => setAssignments(a => [...a, { batchId: '' }]);
  const removeAssignment = (i: number) => setAssignments(a => a.filter((_, idx) => idx !== i));

  const handleBatchChange = (i: number, batchId: string) =>
    setAssignments(a => a.map((row, idx) => (idx === i ? { ...row, batchId } : row)));

  const handleSave = async () => {
    const valid = assignments.filter(a => a.batchId);
    if (!valid.length) { setError('At least one batch assignment is required'); return; }
    const batchSet = new Set(valid.map(a => a.batchId));
    if (batchSet.size !== valid.length) { setError('Each batch can only be assigned once'); return; }

    setSaving(true); setError('');
    try {
      const updated = await api.updateCoach(coach.id, { assignments: valid });
      onSaved(updated);
      onClose();
    } catch (e) {
      setError((e as Error).message ?? 'Failed to update assignments');
    } finally { setSaving(false); }
  };

  return ReactDOM.createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border sticky top-0 bg-card z-10">
          <div>
            <h2 className="text-base font-bold text-foreground">Edit Assignments</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{coach.name}'s batch assignments</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-foreground">Batch Assignments</label>
              <button onClick={addAssignment} className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium">
                <Plus className="h-3 w-3" /> Add Batch
              </button>
            </div>
            {assignments.map((row, i) => (
              <div key={i} className="bg-muted/40 rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">Assignment {i + 1}</span>
                  {assignments.length > 1 && (
                    <button onClick={() => removeAssignment(i)} className="text-destructive hover:text-destructive/80">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Batch *</label>
                  <select
                    value={row.batchId}
                    onChange={e => handleBatchChange(i, e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    <option value="">— Select —</option>
                    {batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
              </div>
            ))}
          </div>

          {error && <p className="text-xs text-destructive bg-destructive/10 px-3 py-2 rounded-lg">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-border text-sm font-semibold text-muted-foreground hover:bg-muted">Cancel</button>
            <button onClick={handleSave} disabled={saving}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ── CoachesPage ───────────────────────────────────────────────────────────────
export default function CoachesPage() {
  const { user }            = useAuthStore();
  const [coaches,  setCoaches]  = useState<User[]>([]);
  const [batches,  setBatches]  = useState<Batch[]>([]);
  const [search,   setSearch]   = useState('');
  const [loading,  setLoading]  = useState(true);
  const [showCreate,   setShowCreate]   = useState(false);
  const [editingCoach, setEditingCoach] = useState<User | null>(null);
  const [toast,    setToast]    = useState<string | null>(null);
  const [busyCoachId, setBusyCoachId] = useState<string | null>(null);

  useEffect(() => {
    const canFetch = user?.role === 'super_admin' || user?.role === 'accountant';
    if (!canFetch) return;

    Promise.all([
      api.getCoaches().catch(() => []),
      api.getBatches().catch(() => []),
    ]).then(([c, b]) => {
      setCoaches(c as User[]);
      setBatches(b as Batch[]);
    }).finally(() => setLoading(false));
  }, [user]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const handleDeleteCoach = async (coach: User) => {
    if (!window.confirm(`Remove ${coach.name} from coaches? This deletes the coach account.`)) return;

    setBusyCoachId(coach.id);
    try {
      await api.deleteCoach(coach.id);
      setCoaches(prev => prev.filter(item => item.id !== coach.id));
      showToast('Admin removed successfully');
    } catch (e) {
      showToast((e as Error).message ?? 'Failed to remove admin');
    } finally {
      setBusyCoachId(null);
    }
  };

  const handleForcePasswordChange = async (coach: User) => {
    const nextPassword = window.prompt(`Set a new password for ${coach.name}:`, '');
    if (nextPassword === null) return;
    if (nextPassword.trim().length < 6) {
      showToast('Password must be at least 6 characters');
      return;
    }

    setBusyCoachId(coach.id);
    try {
      await api.adminPasswordReset(coach.id, nextPassword.trim());
      showToast(`Password updated for ${coach.name}`);
    } catch (e) {
      showToast((e as Error).message ?? 'Failed to update password');
    } finally {
      setBusyCoachId(null);
    }
  };

  const filtered = coaches.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.email.toLowerCase().includes(search.toLowerCase()),
  );

  const isAdmin      = user?.role === 'super_admin';
  const isAccountant = user?.role === 'accountant' || user?.role === 'super_admin';

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Admins</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {isAccountant ? 'View coaches and manage their batch assignments' : 'All coaches'}
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity shrink-0"
          >
            <UserPlus className="h-4 w-4" />
            <span className="hidden sm:inline">Add Admin</span>
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by name or email..."
          className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border bg-card text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(4)].map((_, i) => <div key={i} className="h-36 rounded-xl bg-muted animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16">
          <GraduationCap className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No coaches found.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(coach => {
            const coachData = coach as CoachUser;
            // `batches` is the server-resolved array with actual batch names
            const assignedBatches: CoachBatchAssignment[] = coachData.batches ?? [];

            return (
              <div
                key={coach.id}
                className="bg-card rounded-xl p-5 shadow-card border border-border/50 hover:shadow-card-hover transition-all"
              >
                <div className="flex items-start gap-3">
                  <div className="h-11 w-11 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-base shrink-0">
                    {coach.name.charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-foreground text-sm truncate">{coach.name}</h3>
                    <p className="text-xs text-muted-foreground truncate">{coach.email}</p>
                    {coach.phone && (
                      <p className="text-xs text-muted-foreground mt-0.5">{coach.phone}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {isAccountant && (
                      <button
                        onClick={() => setEditingCoach(coach)}
                        className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground"
                        title="Edit batch assignments"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                    )}
                    {isAdmin && (
                      <>
                        <button
                          onClick={() => handleForcePasswordChange(coach)}
                          disabled={busyCoachId === coach.id}
                          className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground disabled:opacity-50"
                          title="Force change password"
                        >
                          {busyCoachId === coach.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                        </button>
                        <button
                          onClick={() => handleDeleteCoach(coach)}
                          disabled={busyCoachId === coach.id}
                          className="p-1.5 rounded-lg hover:bg-destructive/10 transition-colors text-destructive disabled:opacity-50"
                          title="Remove coach"
                        >
                          {busyCoachId === coach.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-border/50">
                  <p className="text-xs text-muted-foreground mb-2">
                    Assigned Batches
                    {assignedBatches.length > 0 && (
                      <span className="ml-1.5 bg-primary/10 text-primary px-1.5 py-0.5 rounded-full text-xs font-medium">
                        {assignedBatches.length}
                      </span>
                    )}
                  </p>
                  {assignedBatches.length > 0 ? (
                    <div className="space-y-1.5 max-h-32 overflow-y-auto">
                      {assignedBatches.map((b: CoachBatchAssignment) => (
                        <div key={b.id} className="flex items-center justify-between gap-2 bg-muted/30 rounded-lg px-2.5 py-1.5">
                          <span className="text-xs font-medium text-foreground truncate">{b.name}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground italic">Unassigned</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 bg-foreground text-background text-sm font-medium rounded-lg shadow-elevated animate-fade-in">
          {toast}
        </div>
      )}

      {showCreate && (
        <CreateCoachModal
          batches={batches}
          onClose={() => setShowCreate(false)}
          onCreated={coach => {
            setCoaches(prev => [coach, ...prev]);
            showToast('Admin created successfully');
          }}
        />
      )}

      {editingCoach && (
        <EditAssignmentsModal
          coach={editingCoach}
          batches={batches}
          onClose={() => setEditingCoach(null)}
          onSaved={updated => {
            setCoaches(prev => prev.map(c => c.id === updated.id ? updated : c));
            showToast('Assignments updated successfully');
          }}
        />
      )}
    </div>
  );
}
