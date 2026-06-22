import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type { Batch, User } from '@/types';
import { AlertTriangle, BookOpen, Check, ChevronRight, Loader2, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const MASTER_BATCH_KEY_PREFIX = 'coach-master-batch:';
const MASTER_BATCH_NAME_CANDIDATES = [
  'masterbatch',
  'master batch',
  "lushai tutorial",
  'lushai tutorial',
];

function getMasterBatchStorageKey(userId?: string) {
  return `${MASTER_BATCH_KEY_PREFIX}${userId || 'unknown'}`;
}

function normalizeBatchName(name?: string | null) {
  return (name || '').trim().toLowerCase();
}

function isSpecialBatch(batch: Batch) {
  const normalized = normalizeBatchName(batch.name).replace(/\s+/g, ' ');
  const compact = normalized.replace(/\s+/g, '');
  return normalized.startsWith('reasoning')
    || normalized.startsWith('general knowledge')
    || compact.startsWith('gk')
    || compact.startsWith('generalknowledge');
}

function sortCoachBatches(items: Batch[], masterBatchId: string | null) {
  return [...items].sort((a, b) => {
    if (a.id === masterBatchId) return -1;
    if (b.id === masterBatchId) return 1;

    const aSpecial = isSpecialBatch(a);
    const bSpecial = isSpecialBatch(b);
    if (aSpecial !== bSpecial) return aSpecial ? -1 : 1;

    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
}

function resolveMasterBatchId(batches: Batch[], storedBatchId: string | null) {
  if (storedBatchId && batches.some((batch) => batch.id === storedBatchId)) {
    return storedBatchId;
  }

  const matchedBatch = batches.find((batch) => {
    const normalized = normalizeBatchName(batch.name);
    return MASTER_BATCH_NAME_CANDIDATES.includes(normalized) || normalized.includes('master');
  });

  return matchedBatch?.id || null;
}

function getBatchPlaceholder(name?: string | null) {
  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) return 'B';

  const label = parts
    .slice(0, 2)
    .map((part) => {
      const alpha = part.match(/[A-Za-z]/)?.[0] ?? '';
      const digit = part.match(/\d+/)?.[0] ?? '';
      return `${alpha}${digit}` || part.slice(0, 1);
    })
    .join('');

  return label.slice(0, 3).toUpperCase();
}

function Toast({ msg, type = 'info' }: { msg: string; type?: 'info' | 'error' | 'success' }) {
  return (
    <div className={cn(
      'fixed bottom-6 right-6 z-[120] max-w-xs rounded-xl px-4 py-3 text-sm font-medium shadow-2xl animate-fade-in flex items-center gap-2',
      type === 'error'
        ? 'bg-destructive text-destructive-foreground'
        : type === 'success'
          ? 'bg-green-600 text-white'
          : 'bg-card border border-border text-foreground',
    )}>
      {type === 'success' && <Check className="h-3.5 w-3.5 shrink-0" />}
      {type === 'error' && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
      <span>{msg}</span>
    </div>
  );
}

function CreateBatchModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (batch: Batch) => void;
}) {
  const [name, setName] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (!name.trim()) { setError('Batch name is required'); return; }
    setSaving(true); setError('');
    try {
      const batch = await api.createBatch({ name: name.trim(), year }) as Batch;
      onCreated(batch);
      onClose();
    } catch (e) {
      setError((e as Error).message ?? 'Failed to create batch');
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-sm" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-bold text-foreground">Create New Batch</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Batch Name *</label>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSubmit()}
              placeholder="e.g. Batch A"
              autoFocus
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Year</label>
            <input
              type="number"
              value={year}
              onChange={e => setYear(parseInt(e.target.value, 10) || new Date().getFullYear())}
              min={2020}
              max={2099}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          {error && <p className="text-xs text-destructive flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> {error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button
              onClick={() => void handleSubmit()}
              disabled={saving || !name.trim()}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating…</> : <><Plus className="h-4 w-4" /> Create Batch</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function BatchCard({
  batch,
  studentCount,
  isMaster,
  onOpen,
}: {
  batch: Batch;
  studentCount: number;
  isMaster: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      onClick={onOpen}
      className={cn(
        'w-full rounded-2xl border p-4 text-left transition-all',
        isMaster
          ? 'border-primary/50 bg-primary/10 shadow-[0_14px_28px_hsl(var(--primary)/0.18)] ring-1 ring-primary/20 hover:border-primary/70'
          : 'border-border bg-card hover:border-primary/30 hover:bg-muted/30',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex items-start gap-3">
          <div
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold uppercase tracking-[0.08em]',
              isMaster
                ? 'bg-primary text-primary-foreground shadow-[0_8px_20px_hsl(var(--primary)/0.28)]'
                : 'bg-muted text-foreground',
            )}
          >
            {getBatchPlaceholder(batch.name)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-foreground truncate">{batch.name}</p>
              {isMaster && <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold uppercase tracking-[0.18em]">Master</span>}
            </div>
            <p className="text-xs text-muted-foreground mt-1">{studentCount} students</p>
          </div>
        </div>
        <ChevronRight className={cn('h-4 w-4 shrink-0', isMaster ? 'text-primary' : 'text-muted-foreground')} />
      </div>
    </button>
  );
}

export default function CoachBatchesPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [students, setStudents] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateBatch, setShowCreateBatch] = useState(false);
  const [masterBatchId, setMasterBatchId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'info' | 'error' | 'success' } | null>(null);

  const showToast = useCallback((msg: string, type: 'info' | 'error' | 'success' = 'success') => {
    setToast({ msg, type });
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setMasterBatchId(window.localStorage.getItem(getMasterBatchStorageKey(user?.id)));
  }, [user?.id]);

  const persistMasterBatch = useCallback((batchId: string | null) => {
    setMasterBatchId(batchId);
    if (typeof window === 'undefined') return;
    const key = getMasterBatchStorageKey(user?.id);
    if (batchId) window.localStorage.setItem(key, batchId);
    else window.localStorage.removeItem(key);
  }, [user?.id]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [batchData, studentData] = await Promise.all([
        api.getBatches() as Promise<Batch[]>,
        api.getUsers() as Promise<User[]>,
      ]);
      setBatches(batchData);
      setStudents(studentData.filter(student => student.role === 'student'));
      const resolvedMasterBatchId = resolveMasterBatchId(batchData, masterBatchId);
      if (resolvedMasterBatchId !== masterBatchId) {
        persistMasterBatch(resolvedMasterBatchId);
      }
    } catch {
      showToast('Failed to load coach batches', 'error');
    } finally {
      setLoading(false);
    }
  }, [masterBatchId, persistMasterBatch, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const batchStudentCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    students.forEach(student => {
      (student.batchIds || []).forEach(batchId => {
        counts[batchId] = (counts[batchId] || 0) + 1;
      });
    });
    return counts;
  }, [students]);

  const orderedBatches = useMemo(() => {
    const resolvedMasterBatchId = resolveMasterBatchId(batches, masterBatchId);
    return sortCoachBatches(batches, resolvedMasterBatchId);
  }, [batches, masterBatchId]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-xl font-bold text-foreground ml-2">My Batches</h1>
      
        </div>
        <button
          onClick={() => setShowCreateBatch(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 shrink-0"
        >
          <Plus className="h-4 w-4" />
          Create Batch
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Batches', value: batches.length },
          { label: 'Students', value: students.length },
        ].map(card => (
          <div key={card.label} className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
            <p className="mt-2 text-lg font-bold text-foreground break-words">{loading ? '...' : card.value}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : batches.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-4 text-center bg-card rounded-xl border border-border">
          <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center">
            <BookOpen className="h-8 w-8 text-muted-foreground" />
          </div>
          <div>
            <p className="font-semibold text-foreground">No batches yet</p>
            <p className="text-sm text-muted-foreground mt-1">Create your first batch to start managing coach content.</p>
          </div>
          <button
            onClick={() => setShowCreateBatch(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Create Batch
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {orderedBatches.map(batch => (
            <BatchCard
              key={batch.id}
              batch={batch}
              studentCount={batchStudentCounts[batch.id] || 0}
              isMaster={resolveMasterBatchId(batches, masterBatchId) === batch.id}
              onOpen={() => navigate(`/coach-batches/${batch.id}`)}
            />
          ))}
        </div>
      )}

      {showCreateBatch && (
        <CreateBatchModal
          onClose={() => setShowCreateBatch(false)}
          onCreated={(batch) => {
            setBatches(prev => [...prev, batch]);
            navigate(`/coach-batches/${batch.id}`);
            showToast(`Batch "${batch.name}" created`, 'success');
          }}
        />
      )}

      {toast && <Toast msg={toast.msg} type={toast.type} />}
    </div>
  );
}
