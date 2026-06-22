import { useEffect, useMemo, useRef, useState } from 'react';
import * as tus from 'tus-js-client';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { PrivacyScreen } from '@/plugins/privacyScreen';
import { SecureVideoPlayer } from '@/components/SecureVideoPlayer';
import type { CourseVideo, Batch, VideoFile, VideoFolder } from '@/types';
import {
  Video, Play, Search, Loader2, Layers, X, ChevronDown, Filter,
  Grid3X3, List, LayoutGrid, MoreHorizontal, Upload, Link2,
  AlertTriangle, Trash2, Plus, FolderPlus, FolderOpen, Film,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useBackNavigationHandler } from '@/hooks/backNavigation';

/* ─── Helpers ─────────────────────────────────────────────────────────────── */

const fmtSize = (bytes: number) => {
  if (!bytes) return '';
  const mb = bytes / 1024 / 1024;
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb.toFixed(1)} MB`;
};

const getVideoSortTime = (video: CourseVideo) => {
  const time = new Date(video.assignedAt || 0).getTime();
  return Number.isFinite(time) ? time : 0;
};

/* ─── Toast ───────────────────────────────────────────────────────────────── */

function Toast({ msg }: { msg: string }) {
  return (
    <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 bg-foreground text-background text-sm font-medium rounded-lg shadow-elevated animate-fade-in">
      {msg}
    </div>
  );
}

/* ─── Video Grid Card ─────────────────────────────────────────────────────── */

function VideoGridCard({
  cv, onPlay, onRemove, canRemove,
}: {
  cv: CourseVideo;
  onPlay: () => void;
  onRemove?: () => void;
  canRemove: boolean;
}) {
  const [imgError, setImgError]       = useState(false);
  const [menuOpen, setMenuOpen]       = useState(false);
  const [confirming, setConfirming]   = useState(false);
  const [removing, setRemoving]       = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  return (
    <div className={cn(
      'group relative bg-card rounded-xl border transition-all cursor-pointer overflow-visible',
      confirming
        ? 'border-destructive/40 ring-1 ring-destructive/20'
        : 'border-border hover:border-primary/30 hover:shadow-card-hover',
    )}>
      {/* Thumbnail */}
      <div
        className="relative flex items-center justify-center bg-muted/40 rounded-t-xl overflow-hidden"
        style={{ height: '110px' }}
        onClick={onPlay}
      >
        {cv.thumbnailUrl && !imgError
          ? <img src={cv.thumbnailUrl} alt={cv.title} className="w-full h-full object-cover" onError={() => setImgError(true)} />
          : <Video className="h-10 w-10 text-muted-foreground" />}

        <div className="absolute inset-0 bg-black/25 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="h-9 w-9 rounded-full bg-white/90 flex items-center justify-center shadow-md hover:scale-105 transition-transform">
            <Play className="h-4 w-4 text-foreground ml-0.5" />
          </div>
        </div>
      </div>

      {/* Info row */}
      <div className="px-3 py-2.5" onClick={onPlay}>
        <p className="text-xs font-semibold text-foreground line-clamp-2 leading-snug">{cv.title}</p>
        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
          {cv.virtualCollectionName && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-purple-500/10 text-purple-600 text-[10px] font-medium">
              {cv.virtualCollectionName}
            </span>
          )}
        </div>
      </div>

      {/* Remove confirm */}
      {confirming && (
        <div className="px-3 pb-3 space-y-2 animate-fade-in">
          <p className="text-xs text-destructive flex items-center gap-1">
            <AlertTriangle className="h-3 w-3" />Remove from this batch?
          </p>
          <div className="flex gap-1.5">
            <button
              onClick={() => setConfirming(false)}
              className="flex-1 py-1 rounded-md text-xs font-medium bg-muted hover:bg-muted/80"
            >Cancel</button>
            <button
              onClick={async () => {
                if (!onRemove) return;
                setRemoving(true);
                try { await onRemove(); } finally { setRemoving(false); setConfirming(false); }
              }}
              disabled={removing}
              className="flex-1 py-1 rounded-md text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-60 flex items-center justify-center gap-1"
            >
              {removing ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
              {removing ? '…' : 'Remove'}
            </button>
          </div>
        </div>
      )}

      {/* Context menu */}
      <div ref={menuRef} className="absolute top-1.5 right-1.5 z-10">
        <button
          onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
          className={cn(
            'p-1 rounded-lg transition-all text-white hover:bg-black/30',
            menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
          )}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>
        {menuOpen && (
          <div
            className="absolute right-0 top-7 bg-card border border-border rounded-xl shadow-elevated py-1 min-w-[160px] z-20"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border mb-0.5">
              <Video className="h-4 w-4 text-purple-500 shrink-0" />
              <span className="text-xs font-semibold text-foreground truncate max-w-[100px]">{cv.title}</span>
            </div>
            <button
              onClick={() => { setMenuOpen(false); onPlay(); }}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors"
            >
              <Play className="h-4 w-4 text-muted-foreground" /> Watch
            </button>
            {canRemove && !confirming && (
              <>
                <div className="border-t border-border my-0.5" />
                <button
                  onClick={() => { setMenuOpen(false); setConfirming(true); }}
                  className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <Trash2 className="h-4 w-4" /> Remove from Batch
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Upload Modal (unchanged) ───────────────────────────────────────────── */

function UploadVideoModal({ batches, onClose, onUploaded }: {
  batches: Batch[]; onClose: () => void; onUploaded: (cv: CourseVideo) => void;
}) {
  const [title, setTitle]                       = useState('');
  const [batchId, setBatchId]                   = useState(batches[0]?.id ?? '');
  const [subject, setSubject]                   = useState('');
  const [virtualCollection, setVirtualCollection] = useState('');
  const [file, setFile]                         = useState<File | null>(null);
  const [stage, setStage]                       = useState<'idle' | 'preparing' | 'uploading' | 'assigning' | 'done' | 'error'>('idle');
  const [progress, setProgress]                 = useState(0);
  const [error, setError]                       = useState('');
  const uploadRef = useRef<tus.Upload | null>(null);
  const fileRef   = useRef<HTMLInputElement>(null);
  const busy      = stage === 'preparing' || stage === 'uploading' || stage === 'assigning';

  const handleSubmit = async () => {
    if (!title.trim()) { setError('Title is required'); return; }
    if (!file)         { setError('Please select a video file'); return; }
    if (!batchId)      { setError('Please select a batch'); return; }
    setStage('preparing'); setError('');
    try {
      const col  = await api.getCoachCollection() as { id: string; name: string };
      const auth = await api.getVideoTusAuth({ title: title.trim(), collectionId: col.id }) as {
        videoId: string; libraryId: string; tusEndpoint: string;
        authorizationSignature: string; authorizationExpire: number;
      };
      setStage('uploading');
      await new Promise<void>((resolve, reject) => {
        const upload = new tus.Upload(file, {
          endpoint:    auth.tusEndpoint,
          retryDelays: [0, 3000, 6000, 12000],
          chunkSize:   50 * 1024 * 1024,
          metadata: { filetype: file.type || 'video/mp4', title: title.trim(), collection: col.id },
          headers: {
            AuthorizationSignature: auth.authorizationSignature,
            AuthorizationExpire:    String(auth.authorizationExpire),
            VideoId:                auth.videoId,
            LibraryId:              auth.libraryId,
          },
          onProgress(b, t) { setProgress(Math.round((b / t) * 100)); },
          onSuccess() { resolve(); },
          onError(e)  { reject(e); },
        });
        uploadRef.current = upload;
        upload.start();
      });
      setStage('assigning');
      const assignment = await api.assignVideoToBatch(auth.videoId, {
        batchId,
        subjectName:           subject.trim() || undefined,
        virtualCollectionName: virtualCollection.trim() || undefined,
      }) as { id: string };
      setStage('done');
      onUploaded({
        id:                   assignment.id,
        videoId:              auth.videoId,
        title:                title.trim(),
        bunnyId:              auth.videoId,
        playbackUrl:          `https://iframe.mediadelivery.net/embed/${auth.libraryId}/${auth.videoId}`,
        thumbnailUrl:         `https://vz-${auth.libraryId}.b-cdn.net/${auth.videoId}/thumbnail.jpg`,
        batchId,
        subjectName:          subject.trim() || undefined,
        virtualCollectionName: virtualCollection.trim() || undefined,
        assignedAt:           new Date().toISOString(),
      });
      onClose();
    } catch (e) {
      setStage('error');
      setError((e as Error).message ?? 'Upload failed');
    }
  };

  const handleClose = () => { uploadRef.current?.abort(); onClose(); };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={busy ? undefined : handleClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-md" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Upload Video</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Uploads to your personal Bunny collection</p>
          </div>
          <button onClick={handleClose} disabled={busy} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground disabled:opacity-40"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Title *</label>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Algebra Lecture 1" disabled={busy}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50" />
          </div>
          <div>
            <label className="text-xs font-medium text-foreground block mb-1.5">Video File *</label>
            <button onClick={() => !busy && fileRef.current?.click()} disabled={busy}
              className="w-full flex flex-col items-center justify-center gap-2 py-6 rounded-xl border-2 border-dashed border-border hover:border-primary/40 hover:bg-primary/5 transition-colors text-muted-foreground disabled:opacity-50">
              <Film className="h-6 w-6" />
              <span className="text-sm">{file ? file.name : 'Click to select video'}</span>
              {file && <span className="text-xs">{fmtSize(file.size)}</span>}
            </button>
            <input ref={fileRef} type="file" accept="video/*" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) { setFile(f); if (!title) setTitle(f.name.replace(/\.[^.]+$/, '')); } }} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Batch *</label>
              <select value={batchId} onChange={e => setBatchId(e.target.value)} disabled={busy}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50">
                {batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Subject</label>
              <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. Physics" disabled={busy}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50" />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Virtual Collection <span className="text-muted-foreground font-normal">(optional)</span></label>
            <input value={virtualCollection} onChange={e => setVirtualCollection(e.target.value)} placeholder="e.g. Week 1, Chapter 3…" disabled={busy}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50" />
          </div>
          {busy && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  {stage === 'preparing' ? 'Preparing…' : stage === 'uploading' ? 'Uploading to CDN…' : 'Assigning to batch…'}
                </span>
                {stage === 'uploading' && <span className="font-mono font-semibold text-foreground">{progress}%</span>}
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <div className="h-full bg-primary transition-all duration-200 rounded-full"
                  style={{ width: `${stage === 'preparing' ? 4 : stage === 'assigning' ? 98 : progress}%` }} />
              </div>
            </div>
          )}
          {error && <p className="text-xs text-destructive flex items-center gap-1"><AlertTriangle className="h-3 w-3" />{error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={handleClose} disabled={busy} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium disabled:opacity-50">Cancel</button>
            <button onClick={handleSubmit} disabled={busy || !file || !title.trim() || !batchId}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> {stage === 'uploading' ? `${progress}%` : '…'}</> : <><Upload className="h-4 w-4" /> Upload</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Import Modal (unchanged) ───────────────────────────────────────────── */

function ImportVideoModal({ batches, onClose, onImported }: {
  batches: Batch[]; onClose: () => void; onImported: (cv: CourseVideo) => void;
}) {
  const [videos, setVideos]         = useState<VideoFile[]>([]);
  const [folders, setFolders]       = useState<VideoFolder[]>([]);
  const [loading, setLoading]       = useState(true);
  const [search, setSearch]         = useState('');
  const [batchId, setBatchId]       = useState(batches[0]?.id ?? '');
  const [subject, setSubject]       = useState('');
  const [virtualCol, setVirtualCol] = useState('');
  const [selected, setSelected]     = useState<VideoFile | null>(null);
  const [assigning, setAssigning]   = useState(false);
  const [error, setError]           = useState('');

  useEffect(() => {
    api.getVideos()
      .then(res => {
        const r = res as { folders: VideoFolder[]; videos: VideoFile[] };
        setFolders(r.folders || []); setVideos(r.videos || []);
      })
      .catch(() => setError('Failed to load videos'))
      .finally(() => setLoading(false));
  }, []);

  const filtered = videos.filter(v => !search || v.title.toLowerCase().includes(search.toLowerCase()));

  const handleAssign = async () => {
    if (!selected || !batchId) return;
    setAssigning(true); setError('');
    try {
      const assignment = await api.assignVideoToBatch(selected.id, {
        batchId,
        subjectName:           subject.trim() || undefined,
        virtualCollectionName: virtualCol.trim() || undefined,
      }) as { id: string };

      const LIB = import.meta.env.VITE_BUNNY_LIBRARY_ID || '';
      onImported({
        id:          assignment.id,
        videoId:     selected.id,
        title:       selected.title,
        bunnyId:     selected.bunnyId,
        playbackUrl: selected.videoUrl,
        thumbnailUrl: selected.thumbnailUrl,
        batchId,
        subjectName:           subject.trim() || undefined,
        virtualCollectionName: virtualCol.trim() || undefined,
        assignedAt:  new Date().toISOString(),
      });
      onClose();
    } catch (e) { setError((e as Error).message ?? 'Failed to import'); }
    finally { setAssigning(false); }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={assigning ? undefined : onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-2xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
          <div>
            <h2 className="text-base font-bold text-foreground">Import from All Videos</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Pick a video and assign it to a batch</p>
          </div>
          <button onClick={onClose} disabled={assigning} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground disabled:opacity-40"><X className="h-4 w-4" /></button>
        </div>
        <div className="px-5 pt-4 pb-3 border-b border-border shrink-0">
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Batch *', value: batchId, setter: setBatchId, type: 'select' as const },
              { label: 'Subject', value: subject, setter: setSubject, type: 'text' as const, placeholder: 'e.g. Physics' },
              { label: 'Virtual Collection', value: virtualCol, setter: setVirtualCol, type: 'text' as const, placeholder: 'e.g. Week 1' },
            ].map(({ label, value, setter, type, placeholder }) => (
              <div key={label} className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">{label}</label>
                {type === 'select'
                  ? <select value={value} onChange={e => setter(e.target.value)} disabled={assigning}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50">
                      {batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  : <input value={value} onChange={e => setter(e.target.value)} placeholder={placeholder} disabled={assigning}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50" />}
              </div>
            ))}
          </div>
        </div>
        <div className="px-5 pt-3 pb-2 shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search videos…"
              className="w-full pl-8 pr-4 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-3 space-y-1 min-h-0">
          {loading ? (
            <div className="flex items-center justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">No videos found</div>
          ) : filtered.map(v => (
            <div key={v.id}
              onClick={() => setSelected(sel => sel?.id === v.id ? null : v)}
              className={cn('flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors cursor-pointer',
                selected?.id === v.id ? 'bg-primary/10 border border-primary/30' : 'hover:bg-muted/50 border border-transparent')}>
              <div className="relative h-12 w-20 rounded-md overflow-hidden bg-muted shrink-0 flex items-center justify-center">
                {v.thumbnailUrl ? <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" /> : <Video className="h-5 w-5 text-muted-foreground" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{v.title}</p>
                <p className="text-[10px] text-muted-foreground">{fmtSize(v.fileSize)}</p>
              </div>
              {v.status !== 4 && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/10 text-amber-600 font-medium shrink-0">Encoding…</span>}
            </div>
          ))}
        </div>
        {error && <div className="px-5 pb-2 shrink-0"><p className="text-xs text-destructive">{error}</p></div>}
        <div className="px-5 pb-5 pt-2 flex gap-2 shrink-0 border-t border-border">
          <button onClick={onClose} disabled={assigning} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium disabled:opacity-50">Cancel</button>
          <button onClick={handleAssign} disabled={!selected || !batchId || assigning}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
            {assigning ? <><Loader2 className="h-4 w-4 animate-spin" /> Importing…</> : <><Link2 className="h-4 w-4" /> Import to Batch</>}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   MAIN PAGE
   ══════════════════════════════════════════════════════════════════════════ */

export default function VideosPage() {
  const { user } = useAuthStore();
  const isCoach        = user?.role === 'coach';
  const isStudent      = user?.role === 'student';
  const isCoachOrAdmin = isCoach || user?.role === 'super_admin';

  const [videos, setVideos]           = useState<CourseVideo[]>([]);
  const [batches, setBatches]         = useState<Batch[]>([]);
  const [loading, setLoading]         = useState(true);
  const [search, setSearch]           = useState('');
  const [colFilter, setColFilter]     = useState('');
  // Collection "folder" navigation (videos only appear after opening).
  const [openCollection, setOpenCollection] = useState<string | null>(null);
  const [playing, setPlaying]         = useState<CourseVideo | null>(null);
  const [viewMode, setViewMode]       = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy]           = useState<'assigned' | 'name'>('assigned');
  const [showUpload, setShowUpload]   = useState(false);
  const [showImport, setShowImport]   = useState(false);
  const [toast, setToast]             = useState<string | null>(null);

  const showToastMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const handleRemove = async (cv: CourseVideo) => {
    await api.deleteVideoAssignment(cv.id);
    setVideos(prev => prev.filter(v => v.id !== cv.id));
    showToastMsg('Video removed from batch');
  };

  const handlePlay = (cv: CourseVideo) => {
    setPlaying(cv);
  };

  const load = async () => {
    setLoading(true);
    try {
      const [vids, bList] = await Promise.all([
        api.getCourseVideos() as Promise<CourseVideo[]>,
        api.getBatches() as Promise<Batch[]>,
      ]);
      setVideos(vids);
      setBatches(bList);
    } catch {
      setVideos([]);
      setBatches([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // Reset folder navigation when search changes.
  useEffect(() => { setOpenCollection(null); }, [search]);

  useBackNavigationHandler(() => {
    if (playing) {
      setPlaying(null);
      return true;
    }

    if (showImport) {
      setShowImport(false);
      return true;
    }

    if (showUpload) {
      setShowUpload(false);
      return true;
    }

    if (openCollection) {
      setOpenCollection(null);
      setColFilter('');
      return true;
    }

    return false;
  });

  const collections = [...new Set(
    videos.map(v => v.virtualCollectionName || v.subjectName).filter(Boolean),
  )] as string[];

  const filtered = useMemo(() => {
    const visibleVideos = videos.filter(v => {
      const matchSearch = !search || v.title.toLowerCase().includes(search.toLowerCase());
      const matchCol = !colFilter || (v.virtualCollectionName || v.subjectName) === colFilter;
      return matchSearch && matchCol;
    });

    if (!isStudent) return visibleVideos;

    return [...visibleVideos].sort((a, b) => {
      if (sortBy === 'name') {
        return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      }

      const timeDiff = getVideoSortTime(b) - getVideoSortTime(a);
      return timeDiff || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    });
  }, [colFilter, isStudent, search, sortBy, videos]);

  const batchName = (id: string) => batches.find(b => b.id === id)?.name ?? id;

  const grouped = filtered.reduce<Record<string, CourseVideo[]>>((acc, v) => {
    const key = v.virtualCollectionName || v.subjectName || 'General';
    (acc[key] = acc[key] || []).push(v);
    return acc;
  }, {});

  const openVideos = isStudent ? filtered : (openCollection ? (grouped[openCollection] ?? []) : []);

  /* ── Render ────────────────────────────────────────────────────────────── */
  return (
    <div className="space-y-4 animate-fade-in">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Videos</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          {isStudent ? 'Learning videos assigned to your batch' : 'Videos assigned to your batches'}
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-card rounded-xl p-4 shadow-card border border-border/50 flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-purple-500/10 flex items-center justify-center shrink-0">
            <Video className="h-4 w-4 text-purple-600" />
          </div>
          <div>
            <p className="text-lg font-bold text-foreground leading-none">{videos.length}</p>
            <p className="text-xs text-muted-foreground mt-0.5">Total Videos</p>
          </div>
        </div>
        <div className="bg-card rounded-xl p-4 shadow-card border border-border/50 flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0">
            <Layers className="h-4 w-4 text-blue-600" />
          </div>
          <div>
            <p className="text-lg font-bold text-foreground leading-none">{collections.length}</p>
            <p className="text-xs text-muted-foreground mt-0.5">Collections</p>
          </div>
        </div>
      </div>

      {/* File Manager Card */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {/* Toolbar */}
        <div className="flex items-center gap-1.5 px-3 py-2 border-b border-border flex-wrap bg-background/50">
          {isCoachOrAdmin && (
            <>
              <button onClick={() => setShowUpload(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-medium transition-colors border border-border/60">
                <Plus className="h-3.5 w-3.5" /> Upload
              </button>
              <button onClick={() => setShowImport(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 text-xs font-semibold transition-colors border border-blue-500/20">
                <Link2 className="h-3.5 w-3.5" /> Import
              </button>
            </>
          )}
          <div className="relative flex-1 min-w-36">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search videos"
              className="pl-8 pr-7 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 w-full" />
            {search && <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-3 w-3" /></button>}
          </div>
          {!isStudent && collections.length > 0 && (
            <div className="relative">
              <Filter className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground pointer-events-none" />
              <select
                value={colFilter}
                onChange={e => {
                  const next = e.target.value;
                  setColFilter(next);
                  setOpenCollection(next || null);
                }}
                className="pl-7 pr-6 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 appearance-none">
                <option value="">All Collections</option>
                {collections.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground pointer-events-none" />
            </div>
          )}
          {isStudent && (
            <div className="relative">
              <Filter className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground pointer-events-none" />
              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value as 'assigned' | 'name')}
                className="pl-7 pr-6 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 appearance-none"
                aria-label="Sort videos"
              >
                <option value="assigned">Newest Assigned</option>
                <option value="name">Name</option>
              </select>
              <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground pointer-events-none" />
            </div>
          )}
          <div className="flex items-center border border-border rounded-lg overflow-hidden bg-muted ml-auto">
            <button onClick={() => setViewMode('list')} className={cn('p-1.5 transition-colors', viewMode === 'list' ? 'bg-muted-foreground/20 text-foreground' : 'text-muted-foreground hover:text-foreground')}>
              <List className="h-3.5 w-3.5" />
            </button>
            <button onClick={() => setViewMode('grid')} className={cn('p-1.5 transition-colors border-l border-border', viewMode === 'grid' ? 'bg-muted-foreground/20 text-foreground' : 'text-muted-foreground hover:text-foreground')}>
              <Grid3X3 className="h-3.5 w-3.5" />
            </button>
            <button onClick={() => setViewMode('grid')} className="p-1.5 transition-colors border-l border-border text-muted-foreground hover:text-foreground">
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-4 min-h-64">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-4 text-center">
              <div className="h-14 w-14 rounded-2xl bg-muted flex items-center justify-center">
                <Video className="h-7 w-7 text-muted-foreground" />
              </div>
              <div>
                <p className="font-semibold text-foreground">
                  {search || colFilter ? 'No results found' : 'No videos yet'}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {isCoachOrAdmin
                    ? 'Upload a new video or import from All Videos.'
                    : "Your coach hasn't assigned any videos to your batch yet."}
                </p>
              </div>
            </div>
          ) : isStudent ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
              {filtered.map(cv => (
                <VideoGridCard
                  key={cv.id}
                  cv={cv}
                  onPlay={() => handlePlay(cv)}
                  onRemove={isCoachOrAdmin ? () => handleRemove(cv) : undefined}
                  canRemove={isCoachOrAdmin}
                />
              ))}
            </div>
          ) : viewMode === 'list' ? (
            /* ── List View (folders) ───────────────────────────────────────── */
            <div className="space-y-6">
              {openCollection ? (
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <button
                      onClick={() => { setOpenCollection(null); setColFilter(''); }}
                      className="px-2 py-1 rounded border border-border bg-muted hover:bg-muted/80 text-xs text-foreground"
                    >
                      Back
                    </button>
                    <h2 className="text-sm font-bold text-foreground">{openCollection}</h2>
                    <span className="px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground text-[10px] font-medium">{openVideos.length}</span>
                  </div>
                  <div className="rounded-xl border border-border overflow-hidden">
                    {openVideos.map(cv => (
                      <div
                        key={cv.id}
                        className="group flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 border-b border-border/50 last:border-b-0 cursor-pointer"
                        onClick={() => handlePlay(cv)}
                      >
                        <Video className="h-5 w-5 text-purple-500 shrink-0" />
                        <span className="flex-1 text-sm font-medium text-foreground truncate hover:text-primary">{cv.title}</span>
                        {cv.assignedAt && (
                          <span className="text-xs text-muted-foreground hidden md:block">
                            {new Date(cv.assignedAt).toLocaleDateString()}
                          </span>
                        )}
                        {isCoachOrAdmin && (
                          <button
                            onClick={e => { e.stopPropagation(); handleRemove(cv); }}
                            className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-all"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          onClick={e => { e.stopPropagation(); handlePlay(cv); }}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg gradient-primary text-primary-foreground text-xs font-semibold hover:opacity-90 opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <Play className="h-3 w-3" /> Watch
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {Object.entries(grouped).map(([collection, colVideos]) => (
                    <button
                      key={collection}
                      onClick={() => { setOpenCollection(collection); setColFilter(collection); }}
                      className="w-full text-left flex items-center gap-3 px-4 py-3 rounded-xl border border-border bg-card hover:border-primary/30 hover:bg-muted/40 transition-colors"
                    >
                      <FolderOpen className="h-4 w-4 text-purple-500 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-foreground truncate">{collection}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{colVideos.length} video{colVideos.length !== 1 ? 's' : ''}</p>
                      </div>
                      {isCoach && (
                        <div className="flex gap-1.5 flex-wrap justify-end">
                          {[...new Set(colVideos.map(v => v.batchId))].map(bid => (
                            <span key={bid} className="px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px]">
                              {batchName(bid)}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* ── Grid View (folders) ───────────────────────────────────────── */
            <div className="space-y-6">
              {openCollection ? (
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <button
                      onClick={() => { setOpenCollection(null); setColFilter(''); }}
                      className="px-2 py-1 rounded border border-border bg-muted hover:bg-muted/80 text-xs text-foreground"
                    >
                      Back
                    </button>
                    <FolderOpen className="h-4 w-4 text-purple-500 shrink-0" />
                    <h2 className="text-sm font-bold text-foreground">{openCollection}</h2>
                    <span className="px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground text-[10px] font-medium">{openVideos.length}</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                    {openVideos.map(cv => (
                      <VideoGridCard
                        key={cv.id}
                        cv={cv}
                        onPlay={() => handlePlay(cv)}
                        onRemove={isCoachOrAdmin ? () => handleRemove(cv) : undefined}
                        canRemove={isCoachOrAdmin}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {Object.entries(grouped).map(([collection, colVideos]) => (
                    <div
                      key={collection}
                      role="button"
                      tabIndex={0}
                      onClick={() => { setOpenCollection(collection); setColFilter(collection); }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setOpenCollection(collection);
                          setColFilter(collection);
                        }
                      }}
                      className="text-left bg-card rounded-xl border border-border hover:border-primary/30 hover:bg-muted/40 p-3 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/30"
                    >
                      <div className="flex items-center gap-2">
                        <FolderOpen className="h-4 w-4 text-purple-500 shrink-0" />
                        <p className="text-sm font-bold text-foreground truncate">{collection}</p>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground text-[10px] font-medium">
                          {colVideos.length} video{colVideos.length !== 1 ? 's' : ''}
                        </span>
                        {isCoach && (
                          <span className="text-[10px] text-primary font-semibold hidden sm:inline">
                            {batchName([...new Set(colVideos.map(v => v.batchId))].slice(0, 1)[0] || '')}
                          </span>
                        )}
                      </div>
                      {isCoach && [...new Set(colVideos.map(v => v.batchId))].length > 1 && (
                        <div className="mt-1 text-[10px] text-muted-foreground">
                          +{[...new Set(colVideos.map(v => v.batchId))].length - 1} batch(es)
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {!loading && (
          <div className="flex items-center gap-3 text-xs text-muted-foreground font-mono px-4 py-2 border-t border-border bg-muted/20">
            <span>{filtered.length} video{filtered.length !== 1 ? 's' : ''}</span>
            <span>·</span>
            <span>{Object.keys(grouped).length} collection{Object.keys(grouped).length !== 1 ? 's' : ''}</span>
          </div>
        )}
      </div>

      {isStudent && batches.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          {batches.map(b => (
            <span key={b.id} className="inline-flex items-center px-2.5 py-1 rounded-full bg-muted text-foreground text-xs font-medium">{b.name}</span>
          ))}
        </div>
      )}

      {/* Secure video player */}
      {playing && user && (
        <SecureVideoPlayer
          id={playing.id}
          title={playing.title}
          streamUrl={playing.playbackUrl}
          videoId={playing.videoId}
          localRecord={null}
          userId={user.id}
          watermarkText={user.email || user.student_id || user.id}
          onClose={() => setPlaying(null)}
        />
      )}

      {showUpload && isCoachOrAdmin && (
        <UploadVideoModal
          batches={batches}
          onClose={() => setShowUpload(false)}
          onUploaded={cv => {
            setVideos(prev => [cv, ...prev]);
            showToastMsg('Video uploaded and assigned');
          }}
        />
      )}
      {showImport && isCoachOrAdmin && (
        <ImportVideoModal
          batches={batches}
          onClose={() => setShowImport(false)}
          onImported={cv => {
            setVideos(prev => [cv, ...prev]);
            showToastMsg('Video imported to batch');
          }}
        />
      )}
      {toast && <Toast msg={toast} />}
    </div>
  );
}
