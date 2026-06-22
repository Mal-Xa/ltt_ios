import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import type { User, Batch } from '@/types';
import { Search, Edit, Hash, X, Check, Loader2, UserPlus, Users, Clock, Download, Trash2 } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/lib/utils';
import { PendingStudents } from '@/components/admin/PendingStudents';
import { adminFetch } from '@/hooks/useAdminFetch';
import ReactDOM from 'react-dom';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { useSearchParams } from 'react-router-dom';

interface EditForm {
  name:     string;
  phone:    string;
  batchIds: string[];
  newPassword: string;
}

interface CreateForm {
  name:     string;
  email:    string;
  password: string;
  phone:    string;
  batchIds: string[];
}

function sortBatches(items: Batch[]) {
  return [...items].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );
}

function getStudentBatchIds(student: User) {
  return student.batchIds || (student.batchId ? [student.batchId] : []);
}

function resolveStudentAvatar(student: User): string | undefined {
  const withAltAvatar = student as User & {
    photoURL?: string;
    photoUrl?: string;
    imageUrl?: string;
    profilePicture?: string;
  };
  const raw =
    student.avatar ||
    withAltAvatar.photoURL ||
    withAltAvatar.photoUrl ||
    withAltAvatar.imageUrl ||
    withAltAvatar.profilePicture ||
    '';
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return undefined;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

function CreateStudentModal({
  batches,
  onClose,
  onCreated,
}: {
  batches:   Batch[];
  onClose:   () => void;
  onCreated: (s: User) => void;
}) {
  const [form,   setForm]   = useState<CreateForm>({ name: '', email: '', password: '', phone: '', batchIds: [] });
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState('');

  const toggleBatch = (id: string) =>
    setForm(f => ({ ...f, batchIds: f.batchIds.includes(id) ? f.batchIds.filter(x => x !== id) : [...f.batchIds, id] }));

  const handleSubmit = async () => {
    if (!form.name.trim())  { setError('Name is required'); return; }
    if (!form.email.trim()) { setError('Email is required'); return; }
    if (form.password.length < 6) { setError('Password must be at least 6 characters'); return; }
    setSaving(true); setError('');
    try {
      const student = await api.createStudent({
        ...form,
        batchIds: form.batchIds.length ? form.batchIds : undefined,
      }) as User;
      onCreated(student); onClose();
    } catch (e) {
      setError((e as Error).message ?? 'Failed to create student');
    } finally { setSaving(false); }
  };

  return ReactDOM.createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Add Student</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Create a new student account</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-3">
          {(['name','email','password','phone'] as const).map(field => (
            <div key={field} className="space-y-1.5">
              <label className="text-xs font-medium text-foreground capitalize">{field}{field !== 'phone' ? ' *' : ''}</label>
              <input
                type={field === 'password' ? 'password' : field === 'email' ? 'email' : 'text'}
                value={form[field]}
                onChange={e => setForm(f => ({ ...f, [field]: e.target.value }))}
                placeholder={field === 'password' ? 'Min 6 characters' : ''}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          ))}
          {batches.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-foreground">Batches <span className="font-normal text-muted-foreground">(optional)</span></p>
              {batches.map((b) => (
                <label key={b.id} className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2.5 cursor-pointer hover:bg-muted/40 transition-colors">
                  <input
                    type="checkbox"
                    checked={form.batchIds.includes(b.id)}
                    onChange={() => toggleBatch(b.id)}
                    className="h-4 w-4 shrink-0"
                  />
                  <span className="text-sm font-medium text-foreground">{b.name}</span>
                </label>
              ))}
            </div>
          )}
          {error && <p className="text-xs text-destructive bg-destructive/10 px-3 py-2 rounded-lg">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-border text-sm font-semibold text-muted-foreground hover:bg-muted transition-colors">Cancel</button>
            <button onClick={handleSubmit} disabled={saving} className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {saving ? 'Creating…' : 'Create Student'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function EditModal({
  student,
  batches,
  onClose,
  onSave,
}: {
  student: User;
  batches: Batch[];
  onClose: () => void;
  onSave:  (id: string, data: Record<string, unknown>) => Promise<void>;
}) {
  const studentBatchIds = getStudentBatchIds(student);
  const [form, setForm] = useState<EditForm>({
    name:     student.name,
    phone:    student.phone ?? '',
    batchIds: studentBatchIds,
    newPassword: '',
  });
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState('');

  const toggleBatch = (id: string) =>
    setForm(f => ({ ...f, batchIds: f.batchIds.includes(id) ? f.batchIds.filter(x => x !== id) : [...f.batchIds, id] }));

  const handleSubmit = async () => {
    if (!form.name.trim()) { setError('Name is required.'); return; }
    if (form.newPassword.trim() && form.newPassword.trim().length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    setSaving(true); setError('');
    try {
      const payload: Record<string, unknown> = {};
      if (form.name  !== student.name)          payload.name  = form.name.trim();
      if (form.phone !== (student.phone ?? '')) payload.phone = form.phone.trim();
      const prevBatchIds = getStudentBatchIds(student);
      if (JSON.stringify(form.batchIds) !== JSON.stringify(prevBatchIds))
        payload.batchIds = form.batchIds;

      if (Object.keys(payload).length > 0) await onSave(student.id, payload);
      if (form.newPassword.trim()) {
        await api.adminForcePasswordReset(student.id, form.newPassword.trim());
      }
      onClose();
    } catch (e) {
      setError((e as Error).message ?? 'Failed to save.');
    } finally { setSaving(false); }
  };

  return ReactDOM.createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Edit Student</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{student.email}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>

        <div className="p-5 space-y-4">
          {student.student_id && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/60">
              <Hash className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-mono">{student.student_id}</span>
              <span className="text-xs text-muted-foreground ml-auto">Student ID (read-only)</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Full Name *</label>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              placeholder="Student full name" />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Phone</label>
            <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              placeholder="Phone number" />
          </div>

          {batches.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-foreground">Batches <span className="font-normal text-muted-foreground">(optional)</span></p>
              {batches.map((b) => (
                <label key={b.id} className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2.5 cursor-pointer hover:bg-muted/40 transition-colors">
                  <input
                    type="checkbox"
                    checked={form.batchIds.includes(b.id)}
                    onChange={() => toggleBatch(b.id)}
                    className="h-4 w-4 shrink-0"
                  />
                  <span className="text-sm font-medium text-foreground">{b.name}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="text-xs text-amber-500">No batches found yet</p>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">New Password</label>
            <input
              type="password"
              value={form.newPassword}
              onChange={e => setForm(f => ({ ...f, newPassword: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              placeholder="Leave blank to keep current password"
            />
            <p className="text-xs text-muted-foreground">If you enter a password here, the student password will be updated when you save.</p>
          </div>

          {error && <p className="text-xs text-live bg-live/10 px-3 py-2 rounded-lg">{error}</p>}
        </div>

        <div className="flex gap-2 p-5 pt-0">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-border text-sm font-semibold text-muted-foreground hover:bg-muted transition-colors">Cancel</button>
          <button onClick={handleSubmit} disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function StudentsPage() {
  const { user: authUser }            = useAuthStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab,         setTab]         = useState<'active' | 'pending'>('active');
  const [pendingCount,setPendingCount]= useState(0);
  const [allStudents, setAllStudents] = useState<User[]>([]);
  const [batches,     setBatches]     = useState<Batch[]>([]);
  const [search,      setSearch]      = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [loading,     setLoading]     = useState(true);
  const [editing,     setEditing]     = useState<User | null>(null);
  const [showCreate,  setShowCreate]  = useState(false);
  const [toast,       setToast]       = useState('');

  const loadStudentsPageData = useCallback(async () => {
    const canFetch = authUser?.role === 'super_admin' || authUser?.role === 'coach' || authUser?.role === 'accountant';
    if (!canFetch) return;

    setLoading(true);
    try {
      const [s, b, pending] = await Promise.all([
        api.getUsers().catch(() => []),
        api.getBatches().catch(() => []),
        (authUser?.role === 'super_admin' || authUser?.role === 'accountant' || authUser?.role === 'coach')
          ? adminFetch('/students/pending').catch(() => [])
          : Promise.resolve([]),
      ]);
      setAllStudents(s as User[]);
      setBatches(sortBatches(b as Batch[]));
      if (Array.isArray(pending)) {
        setPendingCount(pending.filter((p: { status: string }) => p.status === 'pending_approval').length);
      }
    } finally {
      setLoading(false);
    }
  }, [authUser]);

  useEffect(() => {
    void loadStudentsPageData();
  }, [loadStudentsPageData]);

  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    if (requestedTab === 'pending' || requestedTab === 'active') {
      setTab(requestedTab);
    }
  }, [searchParams]);

  const getBatchName = (id?: string) => id ? (batches.find(b => b.id === id)?.name ?? id) : null;
  const handleSave = async (id: string, data: Record<string, unknown>) => {
    await api.updateStudent(id, data);
    setAllStudents(prev => prev.map(s => s.id === id ? { ...s, ...data } : s));
    showToast('Student updated successfully');
  };

  const handleDeleteStudent = async (student: User) => {
    if (!window.confirm(`Delete ${student.name}?`)) return;
    try {
      await api.deleteStudent(student.id);
      setAllStudents(prev => prev.filter(item => item.id !== student.id));
      showToast('Student deleted successfully');
    } catch (e) {
      showToast((e as Error).message ?? 'Failed to delete student');
    }
  };

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 3000); };

  const canEdit   = authUser?.role === 'super_admin' || authUser?.role === 'accountant' || authUser?.role === 'coach';
  const canCreate = authUser?.role === 'super_admin' || authUser?.role === 'accountant' || authUser?.role === 'coach';

  // Display batch: prefer batchIds[0], fallback to legacy batchId
  const getStudentBatchId = (student: User) => getStudentBatchIds(student)[0];
  const students = allStudents.filter((u) => {
    if (u.role !== 'student') return false;
    if (!u.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (!batchFilter) return true;
    return getStudentBatchId(u) === batchFilter;
  });

  const exportRows = students.map((s) => {
    const batchId = getStudentBatchId(s);
    return {
      studentId: s.student_id ?? '',
      name: s.name ?? '',
      email: s.email ?? '',
      phone: s.phone ?? '',
      batch: getBatchName(batchId) ?? '',
    };
  });

  const getExportFilename = (ext: 'csv' | 'xls') => {
    const date = new Date().toISOString().slice(0, 10);
    const batchPart = batchFilter ? `-${(getBatchName(batchFilter) ?? batchFilter).replace(/\s+/g, '_')}` : '-all';
    return `students${batchPart}-${date}.${ext}`;
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    if (exportRows.length === 0) {
      showToast('No students to export');
      return;
    }
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const header = ['Student ID', 'Name', 'Email', 'Phone', 'Batch'];
    const lines = [
      header.map(esc).join(','),
      ...exportRows.map((r) => [r.studentId, r.name, r.email, r.phone, r.batch].map(esc).join(',')),
    ];
    const csv = '\uFEFF' + lines.join('\n');
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), getExportFilename('csv'));
    showToast('CSV exported successfully');
  };

  const handleExportExcel = () => {
    if (exportRows.length === 0) {
      showToast('No students to export');
      return;
    }
    const esc = (v: string) =>
      String(v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const rowsHtml = exportRows.map((r) =>
      `<tr><td>${esc(r.studentId)}</td><td>${esc(r.name)}</td><td>${esc(r.email)}</td><td>${esc(r.phone)}</td><td>${esc(r.batch)}</td></tr>`
    ).join('');
    const table = `<table><tr><th>Student ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Batch</th></tr>${rowsHtml}</table>`;
    downloadBlob(new Blob([table], { type: 'application/vnd.ms-excel;charset=utf-8;' }), getExportFilename('xls'));
    showToast('Excel file exported successfully');
  };

  const canShowPending = authUser?.role === 'super_admin' || authUser?.role === 'accountant' || authUser?.role === 'coach';

  const handleTabChange = (nextTab: 'active' | 'pending') => {
    setTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'pending') nextParams.set('tab', 'pending');
    else nextParams.delete('tab');
    setSearchParams(nextParams, { replace: true });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Students</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{students.length} student{students.length !== 1 ? 's' : ''} enrolled</p>
        </div>
        {canCreate && tab === 'active' && (
          <button onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity shrink-0">
            <UserPlus className="h-4 w-4" />
            <span className="hidden sm:inline">Add Student</span>
          </button>
        )}
      </div>

      {/* Tabs — for superadmin / accountant / coach */}
      {canShowPending && (
        <div className="flex gap-1 bg-muted p-1 rounded-xl w-fit">
          <button
            onClick={() => handleTabChange('active')}
            className={cn(
              'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all',
              tab === 'active' ? 'bg-card shadow text-primary' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Users size={15} /> Active Students
          </button>
          <button
            onClick={() => handleTabChange('pending')}
            className={cn(
              'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all',
              tab === 'pending' ? 'bg-card shadow text-amber-700' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Clock size={15} /> Pending Admissions
            {pendingCount > 0 && (
              <span className="text-xs px-1.5 py-0.5 rounded-full font-bold bg-amber-500 text-white">
                {pendingCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Pending tab */}
      {canShowPending && tab === 'pending' ? (
        <PendingStudents onChanged={loadStudentsPageData} />
      ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative md:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name..."
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border bg-card text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <select
            value={batchFilter}
            onChange={e => setBatchFilter(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleExportCsv}
            disabled={students.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm font-medium hover:bg-muted disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
          <button
            onClick={handleExportExcel}
            disabled={students.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-card text-foreground text-sm font-medium hover:bg-muted disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Export Excel
          </button>
          <p className="text-xs text-muted-foreground">
            Exporting {students.length} student{students.length !== 1 ? 's' : ''}{batchFilter ? ` from ${getBatchName(batchFilter)}` : ''}.
          </p>
        </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => <div key={i} className="h-32 rounded-xl bg-muted animate-pulse" />)}
        </div>
      ) : students.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-muted-foreground text-sm">No students found.</p>
          {canCreate && (
            <button onClick={() => setShowCreate(true)} className="mt-4 flex items-center gap-1.5 px-4 py-2 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 mx-auto">
              <UserPlus className="h-4 w-4" /> Add First Student
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {students.map(s => (
            <div key={s.id} className={cn('bg-card rounded-xl p-5 shadow-card border border-border/50 hover:shadow-card-hover transition-all', editing?.id === s.id && 'ring-1 ring-primary/30 border-primary/30')}>
              <div className="flex items-start gap-3">
                <ProfileAvatar
                  src={resolveStudentAvatar(s)}
                  name={s.name}
                  className="h-10 w-10 shrink-0"
                  fallbackClassName="text-sm"
                />
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-foreground text-sm truncate">{s.name}</h3>
                  <p className="text-xs text-muted-foreground truncate">{s.email}</p>
                  {s.phone && <p className="text-xs text-muted-foreground mt-0.5">{s.phone}</p>}
                  {s.student_id && (
                    <div className="flex items-center gap-1 mt-1">
                      <Hash className="h-3 w-3 text-muted-foreground" />
                      <p className="text-xs text-muted-foreground font-mono">{s.student_id}</p>
                    </div>
                  )}
                  {getStudentBatchId(s) && (
                    <span className="inline-block mt-1.5 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-medium">
                      {getBatchName(getStudentBatchId(s)) ?? getStudentBatchId(s)}
                    </span>
                  )}
                </div>
                {canEdit && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => setEditing(s)} className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground" title="Edit student">
                      <Edit className="h-4 w-4" />
                    </button>
                    <button onClick={() => void handleDeleteStudent(s)} className="p-1.5 rounded-lg hover:bg-destructive/10 transition-colors text-destructive" title="Delete student">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <CreateStudentModal batches={batches} onClose={() => setShowCreate(false)}
          onCreated={s => { setAllStudents(prev => [s, ...prev]); showToast('Student created successfully'); }} />
      )}

      {editing && (
        <EditModal student={editing} batches={batches}
          onClose={() => setEditing(null)} onSave={handleSave} />
      )}

      {toast && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 bg-foreground text-background text-sm font-medium rounded-lg shadow-elevated animate-fade-in">
          {toast}
        </div>
      )}
      </>
      )}
    </div>
  );
}