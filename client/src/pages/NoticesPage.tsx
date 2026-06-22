import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type { Notice } from '@/types';
import { cn } from '@/lib/utils';
import ReactDOM from 'react-dom';
import {
  Bell, Plus, Trash2, Loader2, AlertTriangle, X,
  CheckCircle2, Info,
} from 'lucide-react';

// ─── Priority config ──────────────────────────────────────────────────────────
const PRIORITY_CFG = {
  high:   { label: 'High',   border: 'border-l-red-500',   badge: 'bg-red-100 text-red-700',    dot: 'bg-red-500' },
  medium: { label: 'Medium', border: 'border-l-amber-400', badge: 'bg-amber-100 text-amber-700', dot: 'bg-amber-400' },
  low:    { label: 'Low',    border: 'border-l-blue-400',  badge: 'bg-blue-100 text-blue-700',   dot: 'bg-blue-400' },
} as const;

// ─── Add Notice Modal ─────────────────────────────────────────────────────────
function AddNoticeModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (n: Notice) => void;
}) {
  const [title,    setTitle]    = useState('');
  const [content,  setContent]  = useState('');
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [saving,   setSaving]   = useState(false);
  const [error,    setError]    = useState('');

  const handleSubmit = async () => {
    if (!title.trim())   { setError('Title is required');   return; }
    if (!content.trim()) { setError('Content is required'); return; }
    setSaving(true); setError('');
    try {
      const notice = await api.createNotice({ title: title.trim(), content: content.trim(), priority }) as Notice;
      onCreated(notice);
      onClose();
    } catch (e) {
      setError((e as Error).message ?? 'Failed to create notice');
    } finally {
      setSaving(false);
    }
  };

  return ReactDOM.createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={saving ? undefined : onClose}
    >
      <div
        className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-lg max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Post New Notice</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              An email will be sent to all registered users
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Title *</label>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. Classes suspended on Monday"
              disabled={saving}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Priority</label>
            <div className="flex gap-2">
              {(['high', 'medium', 'low'] as const).map(p => (
                <button
                  key={p}
                  onClick={() => setPriority(p)}
                  disabled={saving}
                  className={cn(
                    'flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg border text-xs font-semibold transition-all',
                    priority === p
                      ? cn(PRIORITY_CFG[p].badge, 'border-current ring-1 ring-current/30')
                      : 'border-border bg-muted/30 text-muted-foreground hover:bg-muted',
                  )}
                >
                  <span className={cn('h-2 w-2 rounded-full', PRIORITY_CFG[p].dot)} />
                  {PRIORITY_CFG[p].label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Content *</label>
            <textarea
              value={content}
              onChange={e => setContent(e.target.value)}
              placeholder="Write the notice message here…"
              rows={5}
              disabled={saving}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50 resize-none"
            />
          </div>

          <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-blue-50 border border-blue-200">
            <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
            <p className="text-xs text-blue-700 leading-relaxed">
              Posting this notice will automatically send an email notification to all registered students, coaches and staff.
            </p>
          </div>

          {error && (
            <p className="text-xs text-destructive flex items-center gap-1">
              <AlertTriangle className="h-3 w-3" /> {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              onClick={onClose}
              disabled={saving}
              className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={saving || !title.trim() || !content.trim()}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {saving
                ? <><Loader2 className="h-4 w-4 animate-spin" /> Posting…</>
                : <><Bell className="h-4 w-4" /> Post Notice</>
              }
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ─── Individual Notice Card ───────────────────────────────────────────────────
function NoticeCard({
  notice,
  canDelete,
  onDeleted,
}: {
  notice: Notice;
  canDelete: boolean;
  onDeleted: (id: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [deleting,   setDeleting]   = useState(false);
  const cfg = PRIORITY_CFG[notice.priority] ?? PRIORITY_CFG.medium;

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.deleteNotice(notice.id);
      onDeleted(notice.id);
    } catch {
      setDeleting(false);
      setConfirming(false);
    }
  };

  return (
    <div
      className={cn(
        'bg-card rounded-xl p-5 shadow-card border border-border/50 border-l-4 transition-all',
        cfg.border,
        confirming && 'ring-1 ring-destructive/30',
      )}
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h3 className="font-semibold text-foreground leading-snug">{notice.title}</h3>
            <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-semibold', cfg.badge)}>
              {cfg.label}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            By <span className="font-medium">{notice.author}</span> · {notice.date}
          </p>
        </div>

        {canDelete && !confirming && (
          <button
            onClick={() => setConfirming(true)}
            className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors shrink-0"
            title="Delete notice"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">{notice.content}</p>

      {confirming && (
        <div className="mt-4 flex items-center gap-3 animate-fade-in">
          <p className="text-xs text-destructive flex items-center gap-1 flex-1">
            <AlertTriangle className="h-3 w-3 shrink-0" /> Delete this notice permanently?
          </p>
          <button
            onClick={() => setConfirming(false)}
            disabled={deleting}
            className="px-3 py-1.5 rounded-lg bg-muted text-foreground text-xs font-medium disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-destructive text-destructive-foreground text-xs font-semibold hover:bg-destructive/90 disabled:opacity-60"
          >
            {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function NoticesPage() {
  const { user } = useAuthStore();
  const canCreate = user?.role === 'super_admin' || user?.role === 'admin' || user?.role === 'coach' || user?.role === 'accountant';
  const canDelete = canCreate;

  const [notices,    setNotices]    = useState<Notice[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [success,    setSuccess]    = useState('');

  useEffect(() => {
    api.getNotices()
      .then(d => setNotices(d as Notice[]))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleCreated = (n: Notice) => {
    setNotices(prev => [n, ...prev]);
    setSuccess('Notice posted! Emails sent to all users.');
    setTimeout(() => setSuccess(''), 4000);
  };

  const handleDeleted = (id: string) => {
    setNotices(prev => prev.filter(n => n.id !== id));
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Notice Board</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Important announcements</p>
        </div>
        {canCreate && (
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity shadow-sm"
          >
            <Plus className="h-4 w-4" /> Add Notice
          </button>
        )}
      </div>

      {/* Success banner */}
      {success && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-green-50 border border-green-200 text-green-800 text-sm font-medium animate-fade-in">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {success}
        </div>
      )}

      {/* Notices list */}
      {loading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-28 rounded-xl bg-muted animate-pulse" />
          ))}
        </div>
      ) : notices.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 gap-4 text-center">
          <div className="h-14 w-14 rounded-2xl bg-muted flex items-center justify-center">
            <Bell className="h-7 w-7 text-muted-foreground" />
          </div>
          <div>
            <p className="font-semibold text-foreground">No notices yet</p>
            <p className="text-xs text-muted-foreground mt-1">
              {canCreate
                ? 'Post a notice — it will be emailed to all users.'
                : 'Check back later for announcements.'}
            </p>
          </div>
          {canCreate && (
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90"
            >
              <Plus className="h-4 w-4" /> Add Notice
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {notices.map(n => (
            <NoticeCard
              key={n.id}
              notice={n}
              canDelete={canDelete}
              onDeleted={handleDeleted}
            />
          ))}
        </div>
      )}

      {showCreate && (
        <AddNoticeModal
          onClose={() => setShowCreate(false)}
          onCreated={handleCreated}
        />
      )}
    </div>
  );
}
