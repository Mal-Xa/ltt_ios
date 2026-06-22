import { useEffect, useState, useCallback, useRef } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type { LiveClass } from '@/types';
import { CountdownTimer } from '@/components/cards/CountdownTimer';
import { LiveBadge } from '@/components/cards/LiveBadge';
import CreateLiveClass from './CreateLiveClass';
import {
  Video, Plus, Calendar, Clock, Users, BookOpen,
  ExternalLink, Pencil, Trash2, X, AlertCircle,
  CheckCircle2, PlayCircle, Radio,
} from 'lucide-react';

// ── Fullscreen Google Meet Modal ───────────────────────────────────────────────
function MeetModal({ liveClass, onClose }: { liveClass: LiveClass; onClose: () => void }) {
  const [phase, setPhase] = useState<'loading' | 'blocked' | 'launched'>('loading');
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  // Google blocks iframe embedding via X-Frame-Options / frame-ancestors.
  // When that happens, onLoad fires but the frame is blank/empty.
  // We detect this with a short timeout — if the frame content is inaccessible
  // after mount, treat it as blocked and switch to companion mode.
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        // If Google blocked it, accessing contentDocument throws or returns null
        const doc = iframeRef.current?.contentDocument;
        if (!doc || doc.body?.innerHTML === '') setPhase('blocked');
      } catch {
        setPhase('blocked');
      }
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  const handleIframeLoad = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      // Blank document = Google refused to embed
      if (!doc || doc.body?.innerHTML === '') {
        setPhase('blocked');
      }
    } catch {
      // Cross-origin block = page did load (good sign) but we can't read it
      // This means the iframe actually has content — keep showing it
      setPhase('launched');
    }
  };

  const handleIframeError = () => setPhase('blocked');

  const openInNewTab = () => {
    window.open(liveClass.meetLink, '_blank', 'noopener,noreferrer');
    setPhase('launched');
  };

  const fmtTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col bg-black">
      {/* ── LMS Header bar ── */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-card border-b border-border shrink-0 z-10">
        <div className="flex items-center gap-3">
          <div className="h-7 w-7 rounded-lg gradient-primary flex items-center justify-center shrink-0">
            <Video className="h-4 w-4 text-primary-foreground" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold">Live Class</p>
            <p className="text-sm font-bold text-foreground leading-tight truncate max-w-[200px] sm:max-w-none">{liveClass.title}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <LiveBadge />
          {phase !== 'loading' && (
            <button
              onClick={openInNewTab}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Reopen Meet
            </button>
          )}
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-destructive/10 text-destructive text-xs font-semibold hover:bg-destructive/20 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Leave Class</span>
            <span className="sm:hidden">Leave</span>
          </button>
        </div>
      </div>

      {/* ── Content area ── */}
      <div className="flex-1 relative overflow-hidden">

        {/* Always mount the iframe (hidden) so it attempts to load */}
        <iframe
          ref={iframeRef}
          src={liveClass.meetLink}
          className={`absolute inset-0 w-full h-full border-0 transition-opacity duration-500 ${
            phase === 'launched' ? 'opacity-100 z-10' : 'opacity-0 z-0'
          }`}
          allow="camera; microphone; display-capture; fullscreen; clipboard-read; clipboard-write"
          onLoad={handleIframeLoad}
          onError={handleIframeError}
          title={`Google Meet – ${liveClass.title}`}
        />

        {/* ── PHASE: Loading spinner ── */}
        {phase === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black gap-4 z-20">
            <div className="relative">
              <div className="h-16 w-16 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
              <Radio className="absolute inset-0 m-auto h-6 w-6 text-primary" />
            </div>
            <p className="text-sm text-zinc-400">Connecting to Google Meet…</p>
          </div>
        )}

        {/* ── PHASE: Blocked — companion mode ── */}
        {phase === 'blocked' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0f0f0f] z-20 p-6">
            {/* Decorative ring */}
            <div className="relative mb-8">
              <div className="h-32 w-32 rounded-full border border-primary/20 flex items-center justify-center">
                <div className="h-24 w-24 rounded-full border border-primary/30 flex items-center justify-center">
                  <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center">
                    <Video className="h-8 w-8 text-primary" />
                  </div>
                </div>
              </div>
              <div className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-live flex items-center justify-center animate-pulse">
                <div className="h-2 w-2 rounded-full bg-white" />
              </div>
            </div>

            <h2 className="text-xl font-bold text-white mb-2 text-center">{liveClass.title}</h2>
            <p className="text-sm text-zinc-400 mb-1">{liveClass.subject} · {liveClass.coachName}</p>
            <p className="text-xs text-zinc-600 mb-8">
              {fmtTime(liveClass.startTime)} – {fmtTime(liveClass.endTime)}
            </p>

            <div className="max-w-sm w-full space-y-3">
              {/* Primary CTA */}
              <button
                onClick={openInNewTab}
                className="w-full flex items-center justify-center gap-2.5 py-3.5 rounded-2xl gradient-primary text-primary-foreground font-bold text-base hover:opacity-90 active:scale-[0.98] transition-all shadow-lg shadow-primary/25"
              >
                <ExternalLink className="h-5 w-5" />
                Open Google Meet
              </button>

              <p className="text-center text-xs text-zinc-600 leading-relaxed">
                Google Meet will open in a new tab.<br />
                This LMS window stays open — come back anytime.
              </p>
            </div>

            {/* Info chip */}
            <div className="absolute bottom-6 left-0 right-0 flex justify-center px-4">
              <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-zinc-900 border border-zinc-800">
                <AlertCircle className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                <p className="text-xs text-zinc-500">
                  Google Meet blocks in-app embedding — this is expected behaviour.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ── PHASE: Launched — Meet opened in new tab ── */}
        {phase === 'launched' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0f0f0f] z-20 p-6">
            <div className="relative mb-8">
              <div className="h-24 w-24 rounded-full bg-success/10 border border-success/30 flex items-center justify-center">
                <CheckCircle2 className="h-12 w-12 text-success" />
              </div>
              <div className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-live animate-pulse flex items-center justify-center">
                <div className="h-2 w-2 rounded-full bg-white" />
              </div>
            </div>

            <h2 className="text-xl font-bold text-white mb-2 text-center">Class is open!</h2>
            <p className="text-sm text-zinc-400 mb-1 text-center">{liveClass.title}</p>
            <p className="text-xs text-zinc-600 mb-8 text-center">Google Meet opened in a new tab</p>

            <div className="max-w-sm w-full space-y-3">
              <button
                onClick={openInNewTab}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-zinc-800 text-zinc-200 font-semibold text-sm hover:bg-zinc-700 transition-colors"
              >
                <ExternalLink className="h-4 w-4" />
                Reopen Google Meet
              </button>
              <button
                onClick={onClose}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-destructive/10 text-destructive font-semibold text-sm hover:bg-destructive/20 transition-colors"
              >
                <X className="h-4 w-4" />
                Leave Class
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Status pill ───────────────────────────────────────────────────────────────
function StatusBadge({ isLive, startTime, endTime }: { isLive: boolean; startTime: string; endTime: string }) {
  const now = Date.now();
  const end = new Date(endTime).getTime();
  if (isLive) return <LiveBadge />;
  if (now > end) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground text-xs font-medium">
        <CheckCircle2 className="h-3 w-3" /> Completed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-medium">
      <Calendar className="h-3 w-3" /> Scheduled
    </span>
  );
}

// ── Live Class Card ───────────────────────────────────────────────────────────
interface CardProps {
  lc: LiveClass;
  role: string;
  onJoin: (lc: LiveClass) => void;
  onEdit?: (lc: LiveClass) => void;
  onDelete?: (id: string) => void;
}

function LiveClassCard({ lc, role, onJoin, onEdit, onDelete }: CardProps) {
  const now = Date.now();
  const start = new Date(lc.startTime).getTime();
  const end   = new Date(lc.endTime).getTime();
  const isCompleted = now > end;
  const canJoin = lc.isLive || (!isCompleted && role === 'coach');

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' });
  const fmtTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

  return (
    <div className={`
      relative bg-card rounded-2xl border overflow-hidden transition-all duration-200
      ${lc.isLive
        ? 'border-live/30 shadow-[0_0_0_1px_rgba(239,68,68,0.2),0_4px_24px_rgba(239,68,68,0.1)]'
        : 'border-border/50 shadow-card hover:shadow-card-hover hover:-translate-y-0.5'
      }
    `}>
      {/* Live glow strip */}
      {lc.isLive && (
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-live to-transparent" />
      )}

      <div className="p-5">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1.5">
              <StatusBadge isLive={lc.isLive} startTime={lc.startTime} endTime={lc.endTime} />
            </div>
            <h3 className="font-bold text-foreground text-base leading-snug line-clamp-2">{lc.title}</h3>
          </div>
          {(role === 'coach' || role === 'super_admin') && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => onEdit?.(lc)}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                title="Edit"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => onDelete?.(lc.id)}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                title="Delete"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-2 mb-4">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <BookOpen className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{lc.subject}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{lc.coachName}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground col-span-2">
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span>{fmtDate(lc.startTime)}</span>
            <span className="text-border">·</span>
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>{fmtTime(lc.startTime)} – {fmtTime(lc.endTime)}</span>
          </div>
        </div>

        {/* Countdown for upcoming */}
        {!lc.isLive && !isCompleted && (
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-primary/5 mb-3">
            <Clock className="h-4 w-4 text-primary shrink-0" />
            <span className="text-xs text-muted-foreground">Starts in</span>
            <CountdownTimer targetTime={lc.startTime} />
          </div>
        )}

        {/* Action button */}
        {!isCompleted ? (
          <button
            onClick={() => onJoin(lc)}
            disabled={!canJoin && role === 'student'}
            className={`
              w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all
              ${lc.isLive
                ? 'gradient-primary text-primary-foreground hover:opacity-90 animate-pulse-subtle'
                : canJoin
                  ? 'gradient-primary text-primary-foreground hover:opacity-90'
                  : 'bg-muted text-muted-foreground cursor-not-allowed opacity-50'
              }
            `}
          >
            {lc.isLive ? (
              <><Radio className="h-4 w-4" /> Join Now — Live</>
            ) : canJoin ? (
              <><PlayCircle className="h-4 w-4" /> Open Meet Link</>
            ) : (
              <><Clock className="h-4 w-4" /> Not Started Yet</>
            )}
          </button>
        ) : (
          <div className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-muted text-muted-foreground text-sm font-medium">
            <CheckCircle2 className="h-4 w-4" />
            Class Ended
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function LiveClassesPage() {
  const { user } = useAuthStore();
  const [classes, setClasses]   = useState<LiveClass[]>([]);
  const [loading, setLoading]   = useState(true);
  const [activeMeet, setActiveMeet] = useState<LiveClass | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<LiveClass | null>(null);
  const [filter, setFilter]     = useState<'all' | 'live' | 'upcoming' | 'completed'>('all');

  const fetchClasses = useCallback(() => {
    setLoading(true);
    api.getClasses()
      .then(d => setClasses(d as LiveClass[]))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchClasses(); }, [fetchClasses]);

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this live class?')) return;
    try {
      await api.deleteClass(id);
      setClasses(prev => prev.filter(c => c.id !== id));
    } catch (e: any) {
      alert(e.message ?? 'Failed to delete');
    }
  };

  const handleJoin = (lc: LiveClass) => {
    // Try modal first; fallback to new tab if blocked
    setActiveMeet(lc);
  };

  const now = Date.now();
  const filtered = classes.filter(c => {
    const start = new Date(c.startTime).getTime();
    const end   = new Date(c.endTime).getTime();
    if (filter === 'live')      return c.isLive;
    if (filter === 'upcoming')  return !c.isLive && now < start;
    if (filter === 'completed') return now > end;
    return true;
  });

  const liveCount     = classes.filter(c => c.isLive).length;
  const upcomingCount = classes.filter(c => !c.isLive && now < new Date(c.startTime).getTime()).length;

  const isCoachOrAdmin = user?.role === 'coach' || user?.role === 'super_admin';

  return (
    <>
      {/* Fullscreen Meet Modal */}
      {activeMeet && <MeetModal liveClass={activeMeet} onClose={() => setActiveMeet(null)} />}

      {/* Create / Edit Modal */}
      {(showCreate || editTarget) && (
        <CreateLiveClass
          editData={editTarget ?? undefined}
          onClose={() => { setShowCreate(false); setEditTarget(null); }}
          onSaved={() => { setShowCreate(false); setEditTarget(null); fetchClasses(); }}
        />
      )}

      <div className="space-y-6 animate-fade-in">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-foreground flex items-center gap-2">
              <Video className="h-6 w-6 text-primary" />
              Live Classes
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {isCoachOrAdmin ? 'Manage and host your live sessions' : 'Join your scheduled live classes'}
            </p>
          </div>
          {isCoachOrAdmin && (
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity shrink-0"
            >
              <Plus className="h-4 w-4" />
              Schedule Class
            </button>
          )}
        </div>

        {/* Stats row */}
        {!loading && classes.length > 0 && (
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Total',     value: classes.length,  icon: Video,    color: 'text-primary',  bg: 'bg-primary/10' },
              { label: 'Live Now',  value: liveCount,       icon: Radio,    color: 'text-live',     bg: 'bg-live/10'   },
              { label: 'Upcoming',  value: upcomingCount,   icon: Calendar, color: 'text-warning',  bg: 'bg-warning/10'},
            ].map(s => (
              <div key={s.label} className="bg-card rounded-xl p-3.5 border border-border/50 shadow-card">
                <div className={`h-8 w-8 rounded-lg ${s.bg} flex items-center justify-center mb-2`}>
                  <s.icon className={`h-4 w-4 ${s.color}`} />
                </div>
                <p className="text-2xl font-bold text-foreground">{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* Filter tabs */}
        <div className="flex items-center gap-1 p-1 bg-muted rounded-xl w-fit">
          {(['all', 'live', 'upcoming', 'completed'] as const).map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`
                px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all
                ${filter === f ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}
              `}
            >
              {f === 'live' && liveCount > 0 ? (
                <span className="flex items-center gap-1">
                  Live <span className="h-4 w-4 rounded-full bg-live text-white text-[9px] flex items-center justify-center font-bold">{liveCount}</span>
                </span>
              ) : f}
            </button>
          ))}
        </div>

        {/* Content */}
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-52 rounded-2xl bg-muted animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center mb-4">
              <Video className="h-8 w-8 text-muted-foreground" />
            </div>
            <h3 className="font-semibold text-foreground mb-1">
              {filter === 'all' ? 'No live classes yet' : `No ${filter} classes`}
            </h3>
            <p className="text-sm text-muted-foreground max-w-xs">
              {isCoachOrAdmin
                ? 'Click "Schedule Class" to create your first live session.'
                : 'Your coach hasn\'t scheduled any classes yet.'}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map(lc => (
              <LiveClassCard
                key={lc.id}
                lc={lc}
                role={user?.role ?? 'student'}
                onJoin={handleJoin}
                onEdit={isCoachOrAdmin ? (lc) => setEditTarget(lc) : undefined}
                onDelete={isCoachOrAdmin ? handleDelete : undefined}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
