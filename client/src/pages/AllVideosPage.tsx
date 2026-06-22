import { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import * as tus from 'tus-js-client';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { SecureVideoPlayer } from '@/components/SecureVideoPlayer';
import type { VideoFolder, VideoFile, VideoListResponse, Batch, Preset } from '@/types';
import {
  Folder, Video, Upload, Plus, Trash2, Pencil, ChevronRight, BookCopy, FolderOpen,
  Loader2, X, Play, Check, AlertTriangle,
  MoreHorizontal, Grid3X3, List, RefreshCw, Search, Link, Download,
  ArrowLeft, HardDrive, Film,
  Clock, Eye, Wifi, BookmarkPlus,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const LONG_PRESS_MS = 450;
const COLLECTION_FOLDER_ASSIGNMENTS_KEY = 'allVideos.collectionVirtualFolders.v1';
const MASTER_BATCH_NAME_CANDIDATES = [
  'masterbatch',
  'master batch',
  "lushai tutorial",
  'lushai tutorial',
];
const VIRTUAL_COLLECTION_FOLDERS = [
  { id: 'gk', name: 'GK', aliases: ['gk', 'general knowledge', 'current affairs'] },
  { id: 'reasoning', name: 'Reasoning', aliases: ['reasoning', 'logical reasoning', 'verbal reasoning', 'non verbal'] },
  { id: 'maths', name: 'Maths', aliases: ['maths', 'math', 'mathematics', 'quant', 'quantitative aptitude', 'arithmetic'] },
  { id: 'english', name: 'English', aliases: ['english', 'grammar', 'vocabulary'] },
  { id: 'computer', name: 'Computer', aliases: ['computer', 'computer science', 'cs', 'it', 'information technology'] },
] as const;
type VirtualCollectionFolderId = typeof VIRTUAL_COLLECTION_FOLDERS[number]['id'];

/* ─── Helpers ─────────────────────────────────────────────────────────────── */
const normalizeBatchName = (name?: string | null) => (name || '').trim().replace(/\s+/g, ' ').toLowerCase();
const readCollectionFolderAssignments = (): Record<string, VirtualCollectionFolderId> => {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(COLLECTION_FOLDER_ASSIGNMENTS_KEY) || '{}');
    return sanitizeCollectionFolderAssignments(parsed);
  } catch {
    return {};
  }
};
const writeCollectionFolderAssignments = (assignments: Record<string, VirtualCollectionFolderId>) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COLLECTION_FOLDER_ASSIGNMENTS_KEY, JSON.stringify(assignments));
  } catch {
    // Local persistence is a convenience for virtual grouping; collection creation still succeeds.
  }
};
const inferCollectionFolderId = (folder: Pick<VideoFolder, 'id' | 'name'>, assignments: Record<string, VirtualCollectionFolderId>) => {
  if (assignments[folder.id]) return assignments[folder.id];
  return null;
};
const sanitizeCollectionFolderAssignments = (assignments: Record<string, unknown>): Record<string, VirtualCollectionFolderId> => {
  const validIds = new Set(VIRTUAL_COLLECTION_FOLDERS.map(folder => folder.id));
  return Object.fromEntries(
    Object.entries(assignments).filter((entry): entry is [string, VirtualCollectionFolderId] =>
      typeof entry[0] === 'string' && typeof entry[1] === 'string' && validIds.has(entry[1] as VirtualCollectionFolderId),
    ),
  );
};
const isMasterBatch = (batch: Batch) => {
  const normalized = normalizeBatchName(batch.name);
  return MASTER_BATCH_NAME_CANDIDATES.includes(normalized) || normalized.includes('master');
};
const isSpecialBatch = (batch: Batch) => {
  const normalized = normalizeBatchName(batch.name);
  const compact = normalized.replace(/\s+/g, '');
  return normalized.startsWith('reasoning')
    || normalized.startsWith('general knowledge')
    || compact.startsWith('gk')
    || compact.startsWith('generalknowledge');
};
const sortCoachBatches = (items: Batch[]) => [...items].sort((a, b) => {
  const aMaster = isMasterBatch(a);
  const bMaster = isMasterBatch(b);
  if (aMaster !== bMaster) return aMaster ? -1 : 1;

  const aSpecial = isSpecialBatch(a);
  const bSpecial = isSpecialBatch(b);
  if (aSpecial !== bSpecial) return aSpecial ? -1 : 1;

  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
});

function ModalPortal({ children }: { children: React.ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}

const fmtSize = (bytes: number) => {
  if (!bytes) return '0 MB';
  const mb = bytes / 1024 / 1024;
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(2)} MB`;
};

const fmtDuration = (secs: number) => {
  if (!secs) return '—';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

/* ─── Toast ───────────────────────────────────────────────────────────────── */
function Toast({ msg, type = 'info' }: { msg: string; type?: 'info' | 'error' }) {
  return (
    <div className={cn(
      'fixed bottom-6 right-6 z-[100] px-4 py-3 text-sm font-medium rounded-xl shadow-2xl animate-fade-in flex items-center gap-2 max-w-xs',
      type === 'error' ? 'bg-destructive text-destructive-foreground' : 'bg-card border border-border text-foreground',
    )}>
      {type !== 'error' && <div className="h-2 w-2 rounded-full bg-green-500 shrink-0"/>}
      {msg}
    </div>
  );
}

/* ─── Upload progress bottom bar ─────────────────────────────────────────── */
function UploadBar({ fileName, progress, onClear }: { fileName: string; progress: number; onClear: () => void }) {
  return (
    <div className="fixed bottom-6 right-6 z-[100] bg-card border border-border rounded-xl shadow-2xl w-80">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <HardDrive className="h-3.5 w-3.5 text-muted-foreground"/> File Upload
        </div>
        {progress === 100 && (
          <button onClick={onClear} className="text-xs text-muted-foreground hover:text-foreground transition-colors">Clear completed</button>
        )}
      </div>
      <div className="px-4 py-3 space-y-2">
        <div className="flex items-center gap-2">
          <Film className="h-4 w-4 text-muted-foreground shrink-0"/>
          <span className="text-xs text-foreground truncate flex-1">{fileName}</span>
          <span className="text-xs font-bold text-foreground shrink-0">{progress} %</span>
          {progress === 100 && (
            <div className="h-4 w-4 rounded-full bg-green-500 flex items-center justify-center shrink-0">
              <Check className="h-2.5 w-2.5 text-white"/>
            </div>
          )}
        </div>
        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
          <div className="h-full bg-green-500 transition-all duration-300 rounded-full" style={{ width: `${progress}%` }}/>
        </div>
      </div>
    </div>
  );
}

/* ─── Upload Modal (TUS direct-to-Bunny) ──────────────────────────────────── */
function UploadModal({ folderId, folderName, onClose, onUploaded }: {
  folderId: string | null; folderName?: string; onClose: () => void; onUploaded: (v: VideoFile) => void;
}) {
  const [title, setTitle]       = useState('');
  const [file, setFile]         = useState<File | null>(null);
  const [stage, setStage]       = useState<'idle' | 'preparing' | 'uploading' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError]       = useState('');
  const uploadRef = useRef<tus.Upload | null>(null);
  const fileRef   = useRef<HTMLInputElement>(null);

  const busy = stage === 'preparing' || stage === 'uploading';

  const handleClose = () => { uploadRef.current?.abort(); onClose(); };

  const handleSubmit = async () => {
    if (!title.trim()) { setError('Title is required'); return; }
    if (!file)         { setError('Please select a video file'); return; }
    setStage('preparing'); setError('');
    try {
      // Step 1: tiny JSON request → Firebase creates Bunny slot + signs TUS auth
      const auth = await api.getVideoTusAuth({
        title: title.trim(),
        collectionId: folderId ?? undefined,
      }) as { videoId: string; libraryId: string; tusEndpoint: string; authorizationSignature: string; authorizationExpire: number; };

      setStage('uploading');

      // Step 2: file goes DIRECTLY from browser to Bunny — bypasses Firebase entirely
      await new Promise<void>((resolve, reject) => {
        const upload = new tus.Upload(file, {
          endpoint:    auth.tusEndpoint,
          retryDelays: [0, 3000, 6000, 12000],
          chunkSize:   50 * 1024 * 1024,
          metadata: {
            filetype:   file.type || 'video/mp4',
            title:      title.trim(),
            ...(folderId ? { collection: folderId } : {}),
          },
          headers: {
            AuthorizationSignature: auth.authorizationSignature,
            AuthorizationExpire:    String(auth.authorizationExpire),
            VideoId:                auth.videoId,
            LibraryId:              auth.libraryId,
          },
          onProgress(bytesUploaded, bytesTotal) {
            setProgress(Math.round((bytesUploaded / bytesTotal) * 100));
          },
          onSuccess() { resolve(); },
          onError(e)  { reject(e); },
        });
        uploadRef.current = upload;
        upload.start();
      });

      setStage('done');
      onUploaded({
        id: auth.videoId, bunnyId: auth.videoId, title: title.trim(),
        videoUrl: `https://iframe.mediadelivery.net/embed/${auth.libraryId}/${auth.videoId}`,
        thumbnailUrl: `https://vz-${auth.libraryId}.b-cdn.net/${auth.videoId}/thumbnail.jpg`,
        folderId, views: 0, length: 0, fileSize: file.size,
        status: 1, encodeProgress: 0, uploadedAt: new Date().toISOString(),
      } as unknown as VideoFile);
      onClose();
    } catch (e) {
      setStage('error');
      setError((e as Error).message ?? 'Upload failed');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={busy ? undefined : handleClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-md" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Upload a Video</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {folderName ? `Uploading to: ${folderName}` : 'Direct upload to Bunny Stream CDN'}
            </p>
          </div>
          <button onClick={handleClose} disabled={busy} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground disabled:opacity-40"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Title *</label>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Algebra Lecture 1"
              disabled={busy}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"/>
          </div>
          <div>
            <label className="text-xs font-medium text-foreground block mb-1.5">Video File *</label>
            <button onClick={() => !busy && fileRef.current?.click()} disabled={busy}
              className="w-full flex flex-col items-center justify-center gap-2 py-8 rounded-xl border-2 border-dashed border-border hover:border-primary/40 hover:bg-primary/5 transition-colors text-muted-foreground disabled:opacity-50 disabled:cursor-not-allowed">
              <Video className="h-7 w-7"/>
              <span className="text-sm font-medium">{file ? file.name : 'Click to select video'}</span>
              {file ? <span className="text-xs">{fmtSize(file.size)}</span> : <span className="text-xs">MP4, MKV, WebM, MOV — any size</span>}
            </button>
            <input ref={fileRef} type="file" accept="video/*" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) { setFile(f); if (!title) setTitle(f.name.replace(/\.[^.]+$/, '')); } }}/>
          </div>
          {busy && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{stage === 'preparing' ? 'Preparing…' : 'Uploading directly to CDN…'}</span>
                <span className="font-mono font-semibold text-foreground">{stage === 'preparing' ? '' : `${progress}%`}</span>
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <div className="h-full bg-primary transition-all duration-200 rounded-full"
                  style={{ width: `${stage === 'preparing' ? 4 : progress}%` }}/>
              </div>
              {file && stage === 'uploading' && (
                <p className="text-[10px] text-center text-muted-foreground">
                  {fmtSize(Math.round(file.size * progress / 100))} / {fmtSize(file.size)}
                </p>
              )}
            </div>
          )}
          {error && <p className="text-xs text-destructive flex items-center gap-1"><AlertTriangle className="h-3 w-3"/>{error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={handleClose} disabled={busy} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium disabled:opacity-50">Cancel</button>
            <button onClick={handleSubmit} disabled={busy || !file || !title.trim()}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {stage === 'preparing' ? <><Loader2 className="h-4 w-4 animate-spin"/> Preparing…</>
                : stage === 'uploading' ? <><Loader2 className="h-4 w-4 animate-spin"/> {progress}%</>
                : <><Upload className="h-4 w-4"/> Upload</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


function ImportCollectionsModal({ virtualFolderName, collections, alreadyImportedIds, onClose, onImported }: {
  virtualFolderName: string;
  collections: VideoFolder[];
  alreadyImportedIds: Set<string>;
  onClose: () => void;
  onImported: (collectionIds: string[]) => void | Promise<void>;
}) {
  const availableCollections = collections.filter(collection => !alreadyImportedIds.has(collection.id));
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');

  const toggle = (id: string) => {
    setError('');
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleImport = async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) { setError('Select at least one collection'); return; }
    try {
      await onImported(ids);
      onClose();
    } catch (e) {
      setError((e as Error).message ?? 'Failed to import collections');
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-md max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground">Import Collections</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Add existing Bunny collections to {virtualFolderName}.
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          {availableCollections.length === 0 ? (
            <div className="rounded-xl border border-border bg-muted/30 px-4 py-6 text-center">
              <FolderOpen className="h-8 w-8 text-muted-foreground mx-auto mb-2"/>
              <p className="text-sm font-semibold text-foreground">No collections available</p>
              <p className="text-xs text-muted-foreground mt-1">Every Bunny collection is already imported into a folder.</p>
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto pr-1 space-y-2">
              {availableCollections.map(collection => (
                <label
                  key={collection.id}
                  className="flex items-start gap-3 rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5 cursor-pointer hover:bg-muted/40 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.has(collection.id)}
                    onChange={() => toggle(collection.id)}
                    className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary/30"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground truncate">{collection.name}</span>
                    <span className="mt-0.5 flex items-center gap-3 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1"><Film className="h-3 w-3"/> {collection.videoCount}</span>
                      <span className="flex items-center gap-1"><HardDrive className="h-3 w-3"/> {fmtSize(collection.totalSize)}</span>
                    </span>
                  </span>
                </label>
              ))}
            </div>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleImport} disabled={availableCollections.length === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              <Download className="h-4 w-4"/>
              Import
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}

function CreateCollectionModal({ virtualFolderName, onClose, onCreated }: {
  virtualFolderName: string;
  onClose: () => void;
  onCreated: (folder: VideoFolder) => void | Promise<void>;
}) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (!name.trim()) { setError('Name is required'); return; }
    setSaving(true);
    setError('');
    try {
      const folder = await api.createVideoFolder({ name: name.trim(), parentId: null }) as VideoFolder;
      await onCreated(folder);
      onClose();
    } catch (e) {
      setError((e as Error).message ?? 'Failed to create collection');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-md" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground">Add Collection</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Create inside {virtualFolderName}.</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Algebra" autoFocus
            onKeyDown={e => e.key === 'Enter' && handleSubmit()}
            className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"/>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} disabled={saving} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium disabled:opacity-50">Cancel</button>
            <button onClick={handleSubmit} disabled={saving}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Plus className="h-4 w-4"/>}
              {saving ? 'Creating...' : 'Create'}
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}

/* ─── Rename Modal ─────────────────────────────────────────────────────────── */
function RenameModal({ id, type, currentName, onClose, onRenamed }: {
  id: string; type: 'video' | 'folder'; currentName: string; onClose: () => void; onRenamed: () => void;
}) {
  const [name, setName] = useState(currentName); const [saving, setSaving] = useState(false); const [error, setError] = useState('');
  const handleSubmit = async () => {
    if (!name.trim() || name.trim() === currentName) { onClose(); return; }
    setSaving(true); setError('');
    try {
      if (type === 'video') await api.renameVideo(id, name.trim());
      else await api.renameVideoFolder(id, name.trim());
      onRenamed(); onClose();
    } catch (e) { setError((e as Error).message ?? 'Rename failed'); } finally { setSaving(false); }
  };
  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-sm max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-bold text-foreground">Rename {type === 'video' ? 'Video' : 'Collection'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          <input value={name} onChange={e => setName(e.target.value)} autoFocus
            onKeyDown={e => e.key === 'Enter' && handleSubmit()}
            className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"/>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleSubmit} disabled={saving}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>}
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}

/* ─── Assign to Batch Modal ────────────────────────────────────────────────── */
interface SubjectOption { id: string; name: string; }
interface BatchWithCourse extends Batch { courseId?: string; }
interface VideoAssignmentSummary {
  id: string;
  batchId: string;
  subjectName?: string;
  virtualCollectionName?: string;
}

const OTHERS_VALUE = '__others__';

function getResolvedVideoId(video: VideoFile) {
  return ('videoId' in video && typeof video.videoId === 'string' && video.videoId) ? video.videoId : video.id;
}

function getCommonBatchIds(assignmentGroups: VideoAssignmentSummary[][]) {
  if (!assignmentGroups.length) return [];
  const [first, ...rest] = assignmentGroups;
  const common = new Set(first.map((assignment) => assignment.batchId).filter(Boolean));
  for (const group of rest) {
    const batchIds = new Set(group.map((assignment) => assignment.batchId).filter(Boolean));
    for (const batchId of [...common]) {
      if (!batchIds.has(batchId)) common.delete(batchId);
    }
  }
  return [...common];
}

function AssignModal({ video, folderName, virtualFolderName, selectedBatch, onClose, onAssigned }: { video: VideoFile; folderName?: string; virtualFolderName?: string; selectedBatch?: Batch | null; onClose: () => void; onAssigned: () => void }) {
  const resolvedVideoId = getResolvedVideoId(video);
  const [batches,        setBatches]        = useState<BatchWithCourse[]>([]);
  const [targetBatchIds, setTargetBatchIds] = useState<string[]>(() => selectedBatch?.id ? [selectedBatch.id] : []);
  const [subjectOptions, setSubjectOptions] = useState<SubjectOption[]>([]);
  const [selectedSubj,   setSelectedSubj]   = useState('');
  const [customSubj,     setCustomSubj]     = useState('');
  const defaultVirtualCol = virtualFolderName && folderName
    ? `${virtualFolderName} > ${folderName}`
    : folderName ?? '';
  const [virtualCol,     setVirtualCol]     = useState(defaultVirtualCol);
  const [loadingSubj,    setLoadingSubj]    = useState(false);
  const [saving,         setSaving]         = useState(false);
  const [error,          setError]          = useState('');
  const [existingAssignments, setExistingAssignments] = useState<VideoAssignmentSummary[]>([]);

  // Load batches on mount and preserve an explicitly preselected batch when provided.
  useEffect(() => {
    api.getBatches().then((b: unknown) => {
      const arr = b as BatchWithCourse[];
      setBatches(arr);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;

    api.getVideoAssignments(resolvedVideoId)
      .then((assignments) => {
        if (cancelled) return;
        console.log('[AssignModal] loaded assignments', {
          videoId: resolvedVideoId,
          assignments,
          selectedBatchId: selectedBatch?.id || null,
        });
        const assignedBatchIds = [...new Set((assignments || []).map((assignment) => assignment.batchId).filter(Boolean))];
        if (assignedBatchIds.length) {
          setExistingAssignments(assignments || []);
          setTargetBatchIds(assignedBatchIds);
          const firstAssignment = assignments.find((assignment) => assignment.batchId === assignedBatchIds[0]);
          if (firstAssignment?.subjectName) setSelectedSubj(firstAssignment.subjectName);
          if (firstAssignment?.virtualCollectionName) setVirtualCol(firstAssignment.virtualCollectionName);
          return;
        }
        setExistingAssignments([]);
        if (selectedBatch?.id) setTargetBatchIds([selectedBatch.id]);
      })
      .catch(() => {
        console.log('[AssignModal] failed to load assignments', {
          videoId: resolvedVideoId,
          selectedBatchId: selectedBatch?.id || null,
        });
        setExistingAssignments([]);
        if (!cancelled && selectedBatch?.id) setTargetBatchIds([selectedBatch.id]);
      });

    return () => {
      cancelled = true;
    };
  }, [resolvedVideoId, selectedBatch?.id]);

  const primaryBatchId = targetBatchIds[0] ?? '';
  const existingBatchIdSet = new Set(existingAssignments.map((assignment) => assignment.batchId));
  const toggleBatchSelection = (batchId: string) => {
    if (existingBatchIdSet.has(batchId)) return;
    setTargetBatchIds(prev => prev.includes(batchId) ? prev.filter(id => id !== batchId) : [...prev, batchId]);
  };

  // When targetBatchId changes → find courseId → fetch only that course's subjects
  useEffect(() => {
    setSubjectOptions([]);
    setCustomSubj('');
    if (!primaryBatchId) return;
    if (targetBatchIds.length > 1) {
      setSelectedSubj(OTHERS_VALUE);
      return;
    }
    const batch = batches.find(b => b.id === primaryBatchId);
    if (!batch?.courseId) {
      // No course linked — go straight to Others (free-text)
      setSelectedSubj(OTHERS_VALUE);
      return;
    }
    setLoadingSubj(true);
    api.getSubjects(undefined, batch.courseId)
      .then((s: unknown) => {
        const arr = s as SubjectOption[];
        setSubjectOptions(arr);
        setSelectedSubj((prev) => {
          if (prev && prev !== OTHERS_VALUE && arr.some((subject) => subject.name === prev)) return prev;
          return arr.length ? arr[0].name : OTHERS_VALUE;
        });
      })
      .catch(() => { setSubjectOptions([]); setSelectedSubj(OTHERS_VALUE); })
      .finally(() => setLoadingSubj(false));
  }, [primaryBatchId, targetBatchIds.length, batches]);

  const resolvedSubject = selectedSubj === OTHERS_VALUE ? customSubj.trim() : selectedSubj;

  const handleSubmit = async () => {
    setSaving(true); setError('');
    console.log('[AssignModal] submitting', {
      videoId: resolvedVideoId,
      targetBatchIds,
      resolvedSubject,
      virtualCollectionName: virtualCol.trim() || '',
    });
    try {
      const existingByBatchId = new Map(existingAssignments.map((assignment) => [assignment.batchId, assignment]));
      const toAdd = targetBatchIds.filter((batchId) => !existingByBatchId.has(batchId));
      const toUpdate = targetBatchIds.filter((batchId) => existingByBatchId.has(batchId));

      await Promise.all([
        ...toAdd.map((batchId) => api.assignVideoToBatch(resolvedVideoId, {
          batchId,
          subjectName: resolvedSubject || undefined,
          virtualCollectionName: virtualCol.trim() || undefined,
        })),
        ...toUpdate.map((batchId) => api.assignVideoToBatch(resolvedVideoId, {
          batchId,
          subjectName: resolvedSubject || undefined,
          virtualCollectionName: virtualCol.trim() || undefined,
        })),
      ]);
      console.log('[AssignModal] submit success', {
        videoId: resolvedVideoId,
        targetBatchIds,
      });
      onAssigned(); onClose();
    } catch (e) {
      console.log('[AssignModal] submit failed', {
        videoId: resolvedVideoId,
        targetBatchIds,
        error: (e as Error).message ?? 'Assign failed',
      });
      setError((e as Error).message ?? 'Assign failed');
    }
    finally { setSaving(false); }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="flex min-h-full items-center justify-center p-4">
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-sm max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Assign to Batch</h2>
            <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-[220px]">{video.title}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">

          {/* Batch selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Batch</label>
            <div className="max-h-28 overflow-y-auto pr-1 space-y-2">
              {batches.map(b => (
                <label
                  key={b.id}
                  className="flex items-start gap-2.5 rounded-lg border border-border/40 bg-muted/20 px-3 py-2.5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={targetBatchIds.includes(b.id)}
                    disabled={existingBatchIdSet.has(b.id)}
                    onChange={() => { setError(''); toggleBatchSelection(b.id); }}
                    className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary/30"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground truncate">{b.name}</span>
                    {existingBatchIdSet.has(b.id) && (
                      <span className="block text-[11px] text-muted-foreground">Already assigned</span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Subject selector — shown once a batch is picked */}
          {targetBatchIds.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Subject</label>
              {loadingSubj ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin"/> Loading subjects…
                </div>
              ) : (
                <>
                  {targetBatchIds.length > 1 && (
                    <p className="text-[11px] text-muted-foreground">
                      Multiple batches selected. Use a custom subject name if needed.
                    </p>
                  )}
                  <select
                    value={selectedSubj}
                    onChange={e => { setSelectedSubj(e.target.value); setCustomSubj(''); }}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    {/* Only the subjects belonging to this batch's course */}
                    {subjectOptions.map(s => (
                      <option key={s.id} value={s.name}>{s.name}</option>
                    ))}
                    {/* Always present as last option */}
                    <option value={OTHERS_VALUE}>Others (custom)</option>
                  </select>

                  {/* Free-text input revealed only when Others is chosen */}
                  {selectedSubj === OTHERS_VALUE && (
                    <input
                      value={customSubj}
                      onChange={e => setCustomSubj(e.target.value)}
                      placeholder="Type subject name…"
                      autoFocus
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  )}
                </>
              )}
            </div>
          )}

          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Virtual Collection <span className="text-muted-foreground font-normal">(optional)</span>
            </label>
            <input
              value={virtualCol}
              onChange={e => setVirtualCol(e.target.value)}
              placeholder="e.g. Week 1, Chapter 3…"
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {folderName && (
              <p className="text-[10px] text-muted-foreground">
                {virtualFolderName
                  ? `Pre-filled as ${virtualFolderName} > ${folderName} (folder path visible to students)`
                  : 'Pre-filled from current folder'}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleSubmit} disabled={saving}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>}
              {saving ? 'Assigning...' : 'Assign'}
            </button>
          </div>
        </div>
      </div>
      </div>
    </div>
    </ModalPortal>
  );
}

function BulkAssignModal({ videos, folderName, virtualFolderName, selectedBatch, onClose, onAssigned }: {
  videos: VideoFile[];
  folderName?: string;
  virtualFolderName?: string;
  selectedBatch?: Batch | null;
  onClose: () => void;
  onAssigned: (msg: string) => void;
}) {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [targetBatchIds, setTargetBatchIds] = useState<string[]>([]);
  const defaultVirtualCollectionName = virtualFolderName && folderName
    ? `${virtualFolderName} > ${folderName}`
    : folderName ?? '';
  const [virtualCollectionName, setVirtualCollectionName] = useState(defaultVirtualCollectionName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [existingAssignmentsByVideoId, setExistingAssignmentsByVideoId] = useState<Record<string, VideoAssignmentSummary[]>>({});
  const [loadingAssignments, setLoadingAssignments] = useState(true);

  useEffect(() => {
    api.getBatches().then((b) => {
      const arr = b as Batch[];
      setBatches(sortCoachBatches(arr));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    const resolvedVideoIds = videos.map(getResolvedVideoId);

    if (!resolvedVideoIds.length) {
      setExistingAssignmentsByVideoId({});
      setTargetBatchIds(selectedBatch?.id ? [selectedBatch.id] : []);
      setLoadingAssignments(false);
      return;
    }

    setLoadingAssignments(true);
    Promise.all(resolvedVideoIds.map((videoId) => api.getVideoAssignments(videoId)))
      .then((assignmentGroups) => {
        if (cancelled) return;
        const nextAssignmentsByVideoId = Object.fromEntries(
          assignmentGroups.map((assignments, index) => [resolvedVideoIds[index], assignments || []]),
        );
        setExistingAssignmentsByVideoId(nextAssignmentsByVideoId);
        const commonBatchIds = getCommonBatchIds(assignmentGroups);
        console.log('[BulkAssignModal] loaded assignments', {
          videoIds: resolvedVideoIds,
          commonBatchIds,
          assignmentGroups,
        });
        if (commonBatchIds.length) setTargetBatchIds(commonBatchIds);
        else if (selectedBatch?.id) setTargetBatchIds([selectedBatch.id]);
        else setTargetBatchIds([]);
        setLoadingAssignments(false);
      })
      .catch((e) => {
        if (cancelled) return;
        console.log('[BulkAssignModal] failed to load assignments', {
          videoIds: resolvedVideoIds,
          error: (e as Error).message ?? 'Failed',
        });
        setExistingAssignmentsByVideoId({});
        setTargetBatchIds(selectedBatch?.id ? [selectedBatch.id] : []);
        setLoadingAssignments(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedBatch?.id, videos]);

  const toggleBatchSelection = (batchId: string) => {
    if (targetBatchIds.includes(batchId) && videos.every((video) => {
      const resolvedVideoId = getResolvedVideoId(video);
      return (existingAssignmentsByVideoId[resolvedVideoId] || []).some((assignment) => assignment.batchId === batchId);
    })) return;
    setTargetBatchIds(prev => prev.includes(batchId) ? prev.filter(id => id !== batchId) : [...prev, batchId]);
  };

  const handleAssign = async () => {
    if (videos.length === 0) { setError('Select at least one video'); return; }
    setSaving(true); setError('');
    try {
      let assigned = 0;
      const removed = 0;
      let lastError = '';
      for (const video of videos) {
        const resolvedVideoId = getResolvedVideoId(video);
        const existingAssignments = existingAssignmentsByVideoId[resolvedVideoId] || [];
        const existingByBatchId = new Map(existingAssignments.map((assignment) => [assignment.batchId, assignment]));
        const toAddOrUpdate = targetBatchIds;

        for (const batchId of toAddOrUpdate) {
          try {
            await api.assignVideoToBatch(resolvedVideoId, {
              batchId,
              virtualCollectionName: virtualCollectionName.trim() || undefined,
            });
            if (!existingByBatchId.has(batchId)) assigned += 1;
          } catch (e) {
            lastError = (e as Error).message ?? 'Assign failed';
          }
        }
      }
      if (assigned === 0 && removed === 0) {
        setError(lastError || 'No batch changes were made');
        return;
      }
      const parts = [];
      if (assigned > 0) parts.push(`${assigned} assignment${assigned !== 1 ? 's' : ''} added`);
      if (removed > 0) parts.push(`${removed} assignment${removed !== 1 ? 's' : ''} removed`);
      onAssigned(parts.join(', '));
      onClose();
    } catch (e) {
      setError((e as Error).message ?? 'Assign failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="flex min-h-full items-center justify-center p-4">
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-sm max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Add to Batch</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{videos.length} video{videos.length !== 1 ? 's' : ''} selected</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Batch</label>
            {loadingAssignments ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin"/> Loading saved batch selection…
              </div>
            ) : (
              <div className="max-h-28 overflow-y-auto pr-1 space-y-2">
                {batches.map(b => (
                  <label
                    key={b.id}
                    className="flex items-start gap-2.5 rounded-lg border border-border/40 bg-muted/20 px-3 py-2.5 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={targetBatchIds.includes(b.id)}
                      onChange={() => { setError(''); toggleBatchSelection(b.id); }}
                      className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary/30"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-foreground truncate">{b.name}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Virtual Collection <span className="text-muted-foreground font-normal">(optional)</span></label>
            <input
              value={virtualCollectionName}
              onChange={e => setVirtualCollectionName(e.target.value)}
              placeholder="e.g. Week 1"
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {folderName && (
              <p className="text-[10px] text-muted-foreground">
                {virtualFolderName
                  ? `Pre-filled as ${virtualFolderName} > ${folderName} (folder path visible to students)`
                  : 'Pre-filled from current folder'}
              </p>
            )}
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleAssign} disabled={saving || loadingAssignments || videos.length === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>}
              {saving ? 'Adding...' : 'Add to Batch'}
            </button>
          </div>
        </div>
      </div>
      </div>
    </div>
    </ModalPortal>
  );
}

type BulkCollection = { collectionId: string; collectionName: string; videos: VideoFile[] };

/* ─── Bulk Assign (collections -> batch) ──────────────────────────────────
 * Organises videos by setting `virtualCollectionName` to the collection name,
 * so the batch view groups them like material folder structure does.
 */
function BulkAssignCollectionsModal({
  collections,
  virtualFolderName,
  selectedBatch,
  onClose,
  onAssigned,
}: {
  collections: BulkCollection[];
  virtualFolderName?: string;
  selectedBatch?: Batch | null;
  onClose: () => void;
  onAssigned: (msg: string) => void;
}) {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [targetBatchIds, setTargetBatchIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [existingAssignmentsByVideoId, setExistingAssignmentsByVideoId] = useState<Record<string, VideoAssignmentSummary[]>>({});
  const [loadingAssignments, setLoadingAssignments] = useState(true);

  useEffect(() => {
    api.getBatches().then((b) => {
      const arr = b as Batch[];
      setBatches(sortCoachBatches(arr));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    const allVideos = collections.flatMap((collection) => collection.videos);
    const resolvedVideoIds = allVideos.map(getResolvedVideoId);

    if (!resolvedVideoIds.length) {
      setExistingAssignmentsByVideoId({});
      setTargetBatchIds(selectedBatch?.id ? [selectedBatch.id] : []);
      setLoadingAssignments(false);
      return;
    }

    setLoadingAssignments(true);
    Promise.all(resolvedVideoIds.map((videoId) => api.getVideoAssignments(videoId)))
      .then((assignmentGroups) => {
        if (cancelled) return;
        const nextAssignmentsByVideoId = Object.fromEntries(
          assignmentGroups.map((assignments, index) => [resolvedVideoIds[index], assignments || []]),
        );
        setExistingAssignmentsByVideoId(nextAssignmentsByVideoId);
        const commonBatchIds = getCommonBatchIds(assignmentGroups);
        console.log('[BulkAssignCollectionsModal] loaded assignments', {
          videoIds: resolvedVideoIds,
          commonBatchIds,
          assignmentGroups,
        });
        if (commonBatchIds.length) setTargetBatchIds(commonBatchIds);
        else if (selectedBatch?.id) setTargetBatchIds([selectedBatch.id]);
        else setTargetBatchIds([]);
        setLoadingAssignments(false);
      })
      .catch((e) => {
        if (cancelled) return;
        console.log('[BulkAssignCollectionsModal] failed to load assignments', {
          videoIds: resolvedVideoIds,
          error: (e as Error).message ?? 'Failed',
        });
        setExistingAssignmentsByVideoId({});
        setTargetBatchIds(selectedBatch?.id ? [selectedBatch.id] : []);
        setLoadingAssignments(false);
      });

    return () => {
      cancelled = true;
    };
  }, [collections, selectedBatch?.id]);

  const toggleBatchSelection = (batchId: string) => {
    setTargetBatchIds((prev) => {
      if (prev.includes(batchId) && collections.every((collection) =>
        collection.videos.every((video) => {
          const resolvedVideoId = getResolvedVideoId(video);
          return (existingAssignmentsByVideoId[resolvedVideoId] || []).some((assignment) => assignment.batchId === batchId);
        }))) {
        return prev;
      }
      const next = prev.includes(batchId) ? prev.filter((id) => id !== batchId) : [...prev, batchId];
      console.log('[BulkAssignCollectionsModal] toggle batch', {
        batchId,
        prev,
        next,
      });
      return next;
    });
  };

  const totalVideos = collections.reduce((sum, c) => sum + c.videos.length, 0);

  const handleAssign = async () => {
    if (!collections.length || totalVideos === 0) { setError('No videos found in selected collections'); return; }
    setSaving(true);
    setError('');
    console.log('[BulkAssignCollectionsModal] submitting', {
      targetBatchIds,
      totalVideos,
      collectionNames: collections.map((collection) => collection.collectionName),
      existingAssignmentsByVideoId,
    });

    try {
      let assigned = 0;
      const removed = 0;
      let lastError = '';

      for (const col of collections) {
        for (const video of col.videos) {
          const resolvedVideoId = getResolvedVideoId(video);
          const existingAssignments = existingAssignmentsByVideoId[resolvedVideoId] || [];
          const existingByBatchId = new Map(existingAssignments.map((assignment) => [assignment.batchId, assignment]));
          const colName = (col.collectionName ?? '').trim();
          const orgName = virtualFolderName && colName
            ? `${virtualFolderName} > ${colName}`
            : colName;

          for (const batchId of targetBatchIds) {
            try {
              await api.assignVideoToBatch(resolvedVideoId, {
                batchId,
                subjectName: orgName || undefined,
                // This is what makes the batch organised by collection name.
                virtualCollectionName: orgName || undefined,
              });
              if (!existingByBatchId.has(batchId)) assigned += 1;
            } catch (e) {
              lastError = (e as Error).message ?? 'Assign failed';
            }
          }
        }
      }

      if (assigned === 0 && removed === 0) {
        setError(lastError || 'No batch changes were made');
        return;
      }

      const parts = [];
      if (assigned > 0) parts.push(`${assigned} assignment${assigned !== 1 ? 's' : ''} added`);
      if (removed > 0) parts.push(`${removed} assignment${removed !== 1 ? 's' : ''} removed`);
      console.log('[BulkAssignCollectionsModal] submit success', {
        targetBatchIds,
        assigned,
        removed,
      });
      onAssigned(parts.join(', '));
      onClose();
    } catch (e) {
      console.log('[BulkAssignCollectionsModal] submit failed', {
        targetBatchIds,
        error: (e as Error).message ?? 'Assign failed',
      });
      setError((e as Error).message ?? 'Assign failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-sm max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Add to Batch</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {totalVideos} video{totalVideos !== 1 ? 's' : ''} selected across {collections.length} collection{collections.length !== 1 ? 's' : ''}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Batch</label>
            {loadingAssignments ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin"/> Loading saved batch selection…
              </div>
            ) : (
              <div className="max-h-28 overflow-y-auto pr-1 space-y-2">
                {batches.map((b) => (
                  <label
                    key={b.id}
                    className="flex items-start gap-2.5 rounded-lg border border-border/40 bg-muted/20 px-3 py-2.5 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={targetBatchIds.includes(b.id)}
                      onChange={() => { setError(''); toggleBatchSelection(b.id); }}
                      className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary/30"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-foreground truncate">{b.name}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-lg bg-primary/5 border border-primary/20 px-3 py-2 space-y-1">
            <p className="text-xs font-semibold text-primary flex items-center gap-1">
              <FolderOpen className="h-3.5 w-3.5" />
              Organisation
            </p>
            <div className="space-y-0.5">
              {collections.map((c) => (
                <p key={c.collectionId} className="text-xs text-muted-foreground pl-4 truncate">
                  {virtualFolderName ? `${virtualFolderName} > ${c.collectionName}` : c.collectionName} ({c.videos.length} video{c.videos.length !== 1 ? 's' : ''})
                </p>
              ))}
            </div>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button
              onClick={handleAssign}
              disabled={saving || loadingAssignments || totalVideos === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>}
              {saving ? 'Adding...' : 'Add to Batch'}
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}

/* ─── Add to Preset Modal ──────────────────────────────────────────────────── */
function AddToPresetModal({ video, onClose, onAdded }: { video: VideoFile; onClose: () => void; onAdded: (msg: string) => void }) {
  const [presets,   setPresets]   = useState<Preset[]>([]);
  const [presetId,  setPresetId]  = useState('');
  const [folders,   setFolders]   = useState<{ id: string; name: string }[]>([]);
  const [folderId,  setFolderId]  = useState<string>('');
  const [loading,   setLoading]   = useState(true);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [saving,    setSaving]    = useState(false);
  const [error,     setError]     = useState('');

  useEffect(() => {
    api.getPresets().then((p: unknown) => {
      const arr = p as Preset[];
      setPresets(arr);
      if (arr.length) setPresetId(arr[0].id);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  // Load folders for selected preset
  useEffect(() => {
    if (!presetId) { setFolders([]); setFolderId(''); return; }
    setLoadingFolders(true);
    api.getPreset(presetId).then((p: unknown) => {
      const preset = p as Preset;
      const f = preset.folders || [];
      setFolders(f);
      setFolderId('');
    }).catch(() => setFolders([])).finally(() => setLoadingFolders(false));
  }, [presetId]);

  const handleAdd = async () => {
    if (!presetId) { setError('Select a preset'); return; }
    setSaving(true); setError('');
    try {
      const resolvedVideoId = getResolvedVideoId(video);
      await api.addPresetVideo(presetId, {
        videoId: resolvedVideoId,
        videoTitle: video.title,
        thumbnailUrl: video.thumbnailUrl,
        videoUrl: video.videoUrl,
        folderId: folderId || null,
      });
      onAdded(`✓ "${video.title}" added to preset`);
      onClose();
    } catch (e) { setError((e as Error).message ?? 'Failed to add'); } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-sm" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Add to Preset</h2>
            <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-[220px]">{video.title}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground"/></div>
          ) : presets.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No presets found. Create a preset first in the Presets section.</p>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Preset *</label>
                <select value={presetId} onChange={e => setPresetId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
                  {presets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Folder (optional)</label>
                {loadingFolders ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground py-1"><Loader2 className="h-3.5 w-3.5 animate-spin"/> Loading…</div>
                ) : (
                  <select value={folderId} onChange={e => setFolderId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
                    <option value="">— No folder (root) —</option>
                    {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                )}
              </div>
            </>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleAdd} disabled={saving || loading || presets.length === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <BookmarkPlus className="h-4 w-4"/>}
              {saving ? 'Adding...' : 'Add to Preset'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


function ImportPresetModal({ onClose, onApplied }: { onClose: () => void; onApplied: (msg: string) => void }) {
  const [presets,  setPresets]  = useState<Preset[]>([]);
  const [batches,  setBatches]  = useState<Batch[]>([]);
  const [presetId, setPresetId] = useState('');
  const [batchId,  setBatchId]  = useState('');
  const [subject,  setSubject]  = useState('');
  const [loading,  setLoading]  = useState(true);
  const [applying, setApplying] = useState(false);
  const [error,    setError]    = useState('');

  useEffect(() => {
    Promise.all([
      api.getPresets(),
      api.getBatches(),
    ]).then(([p, b]) => {
      const pa = p as Preset[]; const ba = b as Batch[];
      setPresets(pa); setBatches(ba);
      if (pa.length) setPresetId(pa[0].id);
      if (ba.length) setBatchId(ba[0].id);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const handleApply = async () => {
    if (!presetId || !batchId) { setError('Select both a preset and a batch'); return; }
    setApplying(true); setError('');
    try {
      const result = await api.applyPresetToBatch(presetId, { batchId, subjectName: subject.trim() }) as { assigned: number; skipped: number };
      onApplied(`✓ ${result.assigned} video${result.assigned !== 1 ? 's' : ''} assigned to batch${result.skipped > 0 ? ` (${result.skipped} skipped)` : ''}`);
      onClose();
    } catch (e) { setError((e as Error).message ?? 'Failed'); }
    finally { setApplying(false); }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-sm" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <BookCopy className="h-4 w-4 text-primary"/> Import from Preset
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">Bulk-assign all preset videos to a batch</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-6"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground"/></div>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Preset *</label>
                {presets.length === 0
                  ? <p className="text-xs text-muted-foreground">No presets found. Create presets in the Presets section.</p>
                  : <select value={presetId} onChange={e => setPresetId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
                      {presets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                }
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Batch *</label>
                {batches.length === 0
                  ? <p className="text-xs text-muted-foreground">No batches found.</p>
                  : <select value={batchId} onChange={e => setBatchId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
                      {batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                }
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Subject tag (optional)</label>
                <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. C Programming"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"/>
              </div>
            </>
          )}
          {error && <p className="text-xs text-destructive flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5"/>{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleApply} disabled={applying || loading || !presetId || !batchId}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {applying ? <Loader2 className="h-4 w-4 animate-spin"/> : <BookCopy className="h-4 w-4"/>}
              {applying ? 'Importing…' : 'Import Preset'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Delete Confirm ───────────────────────────────────────────────────────── */
function DeleteConfirm({ name, type, onCancel, onConfirm, deleting }: {
  name: string; type: 'video' | 'folder'; onCancel: () => void; onConfirm: () => void; deleting: boolean;
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onCancel}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-sm p-5 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
            <AlertTriangle className="h-5 w-5 text-destructive"/>
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Delete {type === 'folder' ? 'Collection' : 'Video'}?</p>
            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
              "{name}"{type === 'folder' ? ' and all its videos will be permanently deleted from Bunny Stream.' : ' will be permanently deleted from Bunny Stream.'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={onCancel} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
          <button onClick={onConfirm} disabled={deleting}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-60">
            {deleting ? <Loader2 className="h-4 w-4 animate-spin"/> : <Trash2 className="h-4 w-4"/>}
            {deleting ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Folder Card ─────────────────────────────────────────────────────────── */
function SubjectFolderCard({ name, collectionCount, videoCount, totalSize, onOpen }: {
  name: string;
  collectionCount: number;
  videoCount: number;
  totalSize: number;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group text-left bg-card rounded-xl border border-border hover:shadow-lg transition-all duration-200 overflow-hidden"
    >
      <div className="h-[130px] bg-gradient-to-br from-amber-400 via-cyan-500 to-emerald-600 flex items-center justify-center">
        <FolderOpen className="h-12 w-12 text-white drop-shadow-sm transition-transform group-hover:scale-105" />
      </div>
      <div className="px-3 py-3">
        <p className="text-sm font-semibold text-foreground truncate">{name}</p>
        <div className="flex items-center gap-3 mt-1.5">
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Folder className="h-3 w-3" /> {collectionCount}
          </span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Film className="h-3 w-3" /> {videoCount}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{fmtSize(totalSize)}</p>
      </div>
    </button>
  );
}

function SubjectFolderListRow({ name, collectionCount, videoCount, totalSize, onOpen }: {
  name: string;
  collectionCount: number;
  videoCount: number;
  totalSize: number;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full items-center gap-3 px-4 py-2.5 hover:bg-muted/40 border-b border-border/50 last:border-b-0 text-left"
    >
      <FolderOpen className="h-5 w-5 text-amber-500 shrink-0" />
      <span className="flex-1 text-sm font-medium text-foreground truncate">{name}</span>
      <span className="flex items-center gap-1 text-xs text-muted-foreground hidden sm:flex w-20">
        <Folder className="h-3 w-3" /> {collectionCount}
      </span>
      <span className="flex items-center gap-1 text-xs text-muted-foreground hidden sm:flex w-16">
        <Film className="h-3 w-3" /> {videoCount}
      </span>
      <span className="text-xs text-muted-foreground hidden md:block w-24 text-right">{fmtSize(totalSize)}</span>
    </button>
  );
}

function FolderCard({ folder, canWrite, canDelete, onOpen, onRename, onDelete, selected, selectionMode, onToggleSelect }: {
  folder: VideoFolder; canWrite: boolean; canDelete: boolean;
  onOpen: () => void; onRename: () => void; onDelete: () => void;
  selected?: boolean;
  selectionMode?: boolean;
  onToggleSelect?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dropLeft, setDropLeft] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);
  useEffect(() => {
    if (!menuOpen) return;
    if (menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect();
      setDropLeft(rect.left < 220);
    }
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, [menuOpen]);

  const preview = folder.previewImageUrls?.[0];
  const handleMainClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (selectionMode) {
      onToggleSelect?.();
      return;
    }
    onOpen();
  };
  const startLongPress = () => {
    if (selectionMode) return;
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      onToggleSelect?.();
    }, LONG_PRESS_MS);
  };
  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  return (
    <div className="group relative bg-card rounded-xl border border-border hover:shadow-lg transition-all duration-200 cursor-pointer overflow-visible"
      onTouchStart={startLongPress}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}>
      {/* Checkbox for multiselect (collections) */}
      <div
        className={cn(
          'absolute top-2 left-2 z-20 transition-opacity',
          selectionMode || selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
        )}
        onClick={(e) => { e.stopPropagation(); onToggleSelect?.(); }}
      >
        <div
          className={cn(
            'h-5 w-5 rounded border-2 flex items-center justify-center shadow-sm transition-colors cursor-pointer',
            selected ? 'bg-primary border-primary text-primary-foreground' : 'bg-white/90 border-white/60 hover:border-primary',
          )}
        >
          {selected && <Check className="h-3 w-3" />}
        </div>
      </div>

      {/* Thumbnail — clicking opens the folder */}
      <div className="relative rounded-t-xl overflow-hidden" style={{ height: '130px' }} onClick={handleMainClick}>
        {preview
          ? <img src={preview} alt={folder.name} className="w-full h-full object-cover"/>
          : <div className="w-full h-full bg-gradient-to-br from-sky-400 to-blue-600"/>}
      </div>

      {/* ··· menu — lives OUTSIDE overflow-hidden so the dropdown isn't clipped */}
      {(canWrite || canDelete) && (
        <div ref={menuRef} className="absolute top-2 right-2 z-30">
          <button onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
            className={cn('h-7 w-7 rounded-lg bg-white/90 flex items-center justify-center shadow text-foreground hover:bg-white',
              menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}>
            <MoreHorizontal className="h-3.5 w-3.5"/>
          </button>
          {menuOpen && (
            <div className={cn('absolute top-9 bg-card border border-border rounded-xl shadow-xl py-1 min-w-[160px] z-30', dropLeft ? 'left-0' : 'right-0')} onClick={e => e.stopPropagation()}>
              <div className="flex items-center gap-2 px-3 py-2 border-b border-border mb-0.5">
                <Folder className="h-3.5 w-3.5 text-amber-500 shrink-0"/>
                <span className="text-xs font-semibold text-foreground truncate max-w-[110px]">{folder.name}</span>
              </div>
              <button onClick={() => { setMenuOpen(false); onOpen(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted">
                <Folder className="h-4 w-4 text-muted-foreground"/> Open
              </button>
              {canWrite && <button onClick={() => { setMenuOpen(false); onRename(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted">
                <Pencil className="h-4 w-4 text-muted-foreground"/> Rename Collection
              </button>}
              {canDelete && <><div className="border-t border-border my-0.5"/>
                <button onClick={() => { setMenuOpen(false); onDelete(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-destructive hover:bg-destructive/10">
                  <Trash2 className="h-4 w-4"/> Delete Collection
                </button></>}
            </div>
          )}
        </div>
      )}

      <div className="px-3 py-3" onClick={handleMainClick}>
        <p className="text-sm font-semibold text-foreground truncate">{folder.name}</p>
        <div className="flex items-center gap-3 mt-1.5">
          <span className="flex items-center gap-1 text-xs text-muted-foreground"><Film className="h-3 w-3"/> {folder.videoCount}</span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground"><HardDrive className="h-3 w-3"/> {fmtSize(folder.totalSize)}</span>
        </div>
      </div>
    </div>
  );
}

/* ─── Video Card ───────────────────────────────────────────────────────────── */
function VideoCard({ video, canWrite, canDelete, onPlay, onLongPress, onAssign, onCopyUrl, onDownload, onRename, onDelete, onAddToPreset }: {
  video: VideoFile; canWrite: boolean; canDelete: boolean;
  onPlay: () => void; onLongPress: () => void; onAssign: () => void; onCopyUrl: () => void; onDownload: () => void;
  onRename: () => void; onDelete: () => void; onAddToPreset: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false); const [imgErr, setImgErr] = useState(false);
  const [dropLeft, setDropLeft] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);
  useEffect(() => {
    if (!menuOpen) return;
    if (menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect();
      setDropLeft(rect.left < 220);
    }
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, [menuOpen]);

  const isReady    = video.status === 4;
  const isEncoding = video.status > 0 && video.status < 4;
  const handlePlay = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    onPlay();
  };
  const startLongPress = () => {
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      onLongPress();
    }, LONG_PRESS_MS);
  };
  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  return (
    <div className="group relative bg-card rounded-xl border border-border hover:shadow-lg transition-all duration-200 cursor-pointer overflow-visible"
      onTouchStart={startLongPress}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}>
      {/* Thumbnail — clicking plays the video */}
      <div className="relative rounded-t-xl overflow-hidden" style={{ height: '130px' }} onClick={handlePlay}>
        {video.thumbnailUrl && !imgErr
          ? <img src={video.thumbnailUrl} alt={video.title} className="w-full h-full object-cover" onError={() => setImgErr(true)}/>
          : <div className="w-full h-full bg-gradient-to-br from-sky-400 to-blue-600"/>}

        {/* Hover play */}
        <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="h-10 w-10 rounded-full bg-white/95 flex items-center justify-center shadow-lg">
            <Play className="h-4 w-4 text-foreground ml-0.5"/>
          </div>
        </div>

        {/* Views badge */}
        <div className="absolute top-2 left-2">
          <span className="flex items-center gap-1 px-2 py-0.5 bg-white/90 rounded-full text-[10px] font-semibold text-foreground shadow-sm">
            <Eye className="h-2.5 w-2.5"/> {video.views ?? 0} views
          </span>
        </div>

        {/* Encoding badge */}
        {isEncoding && (
          <div className="absolute bottom-2 left-2 right-2">
            <div className="bg-black/70 rounded-lg px-2 py-1.5">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] text-white flex items-center gap-1"><Wifi className="h-2.5 w-2.5"/> Encoding…</span>
                <span className="text-[10px] text-white">{video.encodeProgress}%</span>
              </div>
              <div className="h-0.5 bg-white/20 rounded-full overflow-hidden">
                <div className="h-full bg-white rounded-full" style={{ width: `${video.encodeProgress}%` }}/>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ··· menu — lives OUTSIDE overflow-hidden so the dropdown isn't clipped */}
      <div ref={menuRef} className="absolute top-2 right-2 z-30">
        <button onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
          className={cn('h-7 w-7 rounded-lg bg-white/90 flex items-center justify-center shadow text-foreground hover:bg-white',
            menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}>
          <MoreHorizontal className="h-3.5 w-3.5"/>
        </button>
        {menuOpen && (
          <div className={cn('absolute top-9 bg-card border border-border rounded-xl shadow-xl py-1 min-w-[175px] z-30', dropLeft ? 'left-0' : 'right-0')} onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border mb-0.5">
              <Video className="h-3.5 w-3.5 text-purple-500 shrink-0"/>
              <span className="text-xs font-semibold text-foreground truncate max-w-[120px]">{video.title}</span>
            </div>
            {[
              { label: 'Play', icon: Play, fn: onPlay, show: isReady },
              { label: 'Download', icon: Download, fn: onDownload, show: true },
              { label: 'Copy embed URL', icon: Link, fn: onCopyUrl, show: true },
              { label: 'Assign to Batch', icon: Plus, fn: onAssign, show: isReady },
              { label: 'Add to Preset', icon: BookmarkPlus, fn: onAddToPreset, show: isReady },
            ].filter(x => x.show).map(({ label, icon: Icon, fn }) => (
              <button key={label} onClick={() => { setMenuOpen(false); fn(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted">
                <Icon className="h-4 w-4 text-muted-foreground"/> {label}
              </button>
            ))}
            {canWrite && <button onClick={() => { setMenuOpen(false); onRename(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted">
              <Pencil className="h-4 w-4 text-muted-foreground"/> Rename
            </button>}
            {canDelete && <><div className="border-t border-border my-0.5"/>
              <button onClick={() => { setMenuOpen(false); onDelete(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-destructive hover:bg-destructive/10">
                <Trash2 className="h-4 w-4"/> Delete
              </button></>}
          </div>
        )}
      </div>

      <div className="px-3 py-3" onClick={handlePlay}>
        <p className="text-xs font-semibold text-primary line-clamp-2 leading-snug hover:underline">{video.title}</p>
        <div className="flex items-center gap-3 mt-1.5">
          <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
            <Clock className="h-3 w-3"/> {video.length ? fmtDuration(video.length) : '—'}
          </span>
          {video.fileSize > 0 && (
            <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <HardDrive className="h-3 w-3"/> {fmtSize(video.fileSize)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─── Video List Row ───────────────────────────────────────────────────────── */
function VideoListRow({ video, canWrite, canDelete, onPlay, onLongPress, onAssign, onCopyUrl, onDownload, onRename, onDelete, onAddToPreset }: {
  video: VideoFile; canWrite: boolean; canDelete: boolean;
  onPlay: () => void; onLongPress: () => void; onAssign: () => void; onCopyUrl: () => void; onDownload: () => void;
  onRename: () => void; onDelete: () => void; onAddToPreset: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dropLeft, setDropLeft] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);
  useEffect(() => {
    if (!menuOpen) return;
    if (menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect();
      setDropLeft(rect.left < 220);
    }
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, [menuOpen]);
  const handleMainClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    onPlay();
  };
  const startLongPress = () => {
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      onLongPress();
    }, LONG_PRESS_MS);
  };
  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };
  return (
    <div className="group flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 border-b border-border/50 last:border-b-0 cursor-pointer"
      onClick={handleMainClick}
      onTouchStart={startLongPress}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}>
      <div className="h-10 w-16 rounded-md overflow-hidden bg-gradient-to-br from-sky-400 to-blue-600 shrink-0 relative">
        {video.thumbnailUrl && <img src={video.thumbnailUrl} alt={video.title} className="w-full h-full object-cover"/>}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20">
          <Play className="h-3 w-3 text-white"/>
        </div>
      </div>
      <span className="flex-1 text-sm font-medium text-primary truncate hover:underline">{video.title}</span>
      <span className="flex items-center gap-1 text-xs text-muted-foreground hidden sm:flex w-16">
        <Eye className="h-3 w-3"/> {video.views ?? 0}
      </span>
      <span className="flex items-center gap-1 text-xs text-muted-foreground hidden sm:flex w-16">
        <Clock className="h-3 w-3"/> {video.length ? fmtDuration(video.length) : '—'}
      </span>
      <span className="text-xs text-muted-foreground hidden md:block w-24 text-right">{fmtSize(video.fileSize)}</span>
      <div ref={menuRef} className="relative shrink-0">
        <button onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
          className={cn('p-1.5 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground', menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}>
          <MoreHorizontal className="h-4 w-4"/>
        </button>
        {menuOpen && (
          <div className={cn('absolute z-50 bg-card border border-border rounded-xl shadow-xl py-1 min-w-[175px]', dropLeft ? 'left-0' : 'right-0')} onClick={e => e.stopPropagation()}>
            {[{ label: 'Play', icon: Play, fn: onPlay }, { label: 'Download', icon: Download, fn: onDownload },
              { label: 'Copy embed URL', icon: Link, fn: onCopyUrl }, { label: 'Assign to Batch', icon: Plus, fn: onAssign }, { label: 'Add to Preset', icon: BookmarkPlus, fn: onAddToPreset }
            ].map(({ label, icon: Icon, fn }) => (
              <button key={label} onClick={() => { setMenuOpen(false); fn(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted">
                <Icon className="h-4 w-4 text-muted-foreground"/> {label}
              </button>
            ))}
            {canWrite && <button onClick={() => { setMenuOpen(false); onRename(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted"><Pencil className="h-4 w-4 text-muted-foreground"/> Rename</button>}
            {canDelete && <><div className="border-t border-border my-0.5"/>
              <button onClick={() => { setMenuOpen(false); onDelete(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4"/> Delete</button></>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Folder List Row ──────────────────────────────────────────────────────── */
function FolderListRow({ folder, canWrite, canDelete, onOpen, onRename, onDelete, selected, selectionMode, onToggleSelect }: {
  folder: VideoFolder; canWrite: boolean; canDelete: boolean;
  onOpen: () => void; onRename: () => void; onDelete: () => void;
  selected?: boolean;
  selectionMode?: boolean;
  onToggleSelect?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dropLeft, setDropLeft] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);
  useEffect(() => {
    if (!menuOpen) return;
    if (menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect();
      setDropLeft(rect.left < 220);
    }
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, [menuOpen]);
  const handleMainClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (selectionMode) {
      onToggleSelect?.();
      return;
    }
    onOpen();
  };
  const startLongPress = () => {
    if (selectionMode) return;
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      onToggleSelect?.();
    }, LONG_PRESS_MS);
  };
  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  return (
    <div
      className="group flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 border-b border-border/50 last:border-b-0 cursor-pointer"
      onClick={handleMainClick}
      onTouchStart={startLongPress}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}
    >
      {/* Checkbox for multiselect (collections) */}
      <div
        className={cn(
          'shrink-0 transition-opacity',
          selectionMode || selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
        )}
        onClick={(e) => { e.stopPropagation(); onToggleSelect?.(); }}
      >
        <div
          className={cn(
            'h-4 w-4 rounded border-2 flex items-center justify-center transition-colors cursor-pointer',
            selected ? 'bg-primary border-primary text-primary-foreground' : 'border-border hover:border-primary/50',
          )}
        >
          {selected && <Check className="h-2.5 w-2.5" />}
        </div>
      </div>

      <Folder className="h-5 w-5 text-amber-500 shrink-0"/>
      <span className="flex-1 text-sm font-medium text-foreground truncate">{folder.name}</span>
      <span className="flex items-center gap-1 text-xs text-muted-foreground hidden sm:flex w-16"><Film className="h-3 w-3"/> {folder.videoCount}</span>
      <span className="text-xs text-muted-foreground hidden md:block w-24 text-right">{fmtSize(folder.totalSize)}</span>
      <div ref={menuRef} className="relative shrink-0">
        <button onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
          className={cn('p-1.5 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground', menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}>
          <MoreHorizontal className="h-4 w-4"/>
        </button>
        {menuOpen && (
          <div className={cn('absolute z-50 bg-card border border-border rounded-xl shadow-xl py-1 min-w-[160px]', dropLeft ? 'left-0' : 'right-0')} onClick={e => e.stopPropagation()}>
            <button onClick={() => { setMenuOpen(false); onOpen(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted"><Folder className="h-4 w-4 text-muted-foreground"/> Open</button>
            {canWrite && <button onClick={() => { setMenuOpen(false); onRename(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted"><Pencil className="h-4 w-4 text-muted-foreground"/> Rename</button>}
            {canDelete && <><div className="border-t border-border my-0.5"/>
              <button onClick={() => { setMenuOpen(false); onDelete(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4"/> Delete</button></>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Overview tab ─────────────────────────────────────────────────────────── */
function OverviewTab({ data }: { data: VideoListResponse | null }) {
  const folders    = data?.folders ?? [];
  const videos     = data?.videos ?? [];
  const totalSize  = folders.reduce((s, f) => s + (f.totalSize ?? 0), 0);
  const totalViews = videos.reduce((s, v) => s + (v.views ?? 0), 0);
  return (
    <div className="p-6 space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Collections',   value: folders.length,           icon: Folder,    color: 'text-amber-600',  bg: 'bg-amber-500/10'  },
          { label: 'Total Videos', value: folders.reduce((s,f) => s+(f.videoCount??0),0), icon: Film, color: 'text-purple-600', bg: 'bg-purple-500/10' },
          { label: 'Storage Used', value: fmtSize(totalSize),        icon: HardDrive, color: 'text-blue-600',   bg: 'bg-blue-500/10'   },
          { label: 'Total Views',  value: totalViews.toLocaleString(), icon: Eye,       color: 'text-green-600',  bg: 'bg-green-500/10'  },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} className="bg-muted/40 rounded-xl p-4 flex items-center gap-3 border border-border/50">
            <div className={cn('h-10 w-10 rounded-xl flex items-center justify-center shrink-0', bg)}>
              <Icon className={cn('h-5 w-5', color)}/>
            </div>
            <div>
              <p className="text-xl font-bold text-foreground leading-none">{value}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
            </div>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground text-center py-2">
        Switch to <strong className="text-foreground">Collections</strong> or <strong className="text-foreground">Videos</strong> to manage your Bunny Stream library.
      </p>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   MAIN PAGE
   ══════════════════════════════════════════════════════════════════════════ */
type Tab = 'overview' | 'collections' | 'videos';

export default function AllVideosPage() {
  const { user }  = useAuthStore();
  const isAdmin   = user?.role === 'super_admin';
  const isCoach   = user?.role === 'coach';
  const canWrite  = isAdmin || isCoach;
  const batchFilterEnabled = !isCoach;

  const [tab,           setTab]           = useState<Tab>('collections');
  const [data,          setData]          = useState<VideoListResponse | null>(null);
  const [loading,       setLoading]       = useState(true);
  const [currentFolder, setCurrentFolder] = useState<string | null>(null);
  const [activeVirtualFolder, setActiveVirtualFolder] = useState<VirtualCollectionFolderId | null>(null);
  const [collectionFolderAssignments, setCollectionFolderAssignments] = useState<Record<string, VirtualCollectionFolderId>>(() => readCollectionFolderAssignments());
  const collectionFolderAssignmentsRef = useRef(collectionFolderAssignments);
  const [search,        setSearch]        = useState('');
  const [viewMode,      setViewMode]      = useState<'grid' | 'list'>('grid');
  const [playVideo,     setPlayVideo]     = useState<VideoFile | null>(null);
  const [showUpload,    setShowUpload]    = useState(false);
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [showImportCollections, setShowImportCollections] = useState(false);
  const [renameTarget,  setRenameTarget]  = useState<{ id: string; type: 'video' | 'folder'; name: string } | null>(null);
  const [deleteTarget,  setDeleteTarget]  = useState<{ id: string; type: 'video' | 'folder'; name: string } | null>(null);
  const [assignTarget,  setAssignTarget]  = useState<VideoFile | null>(null);
  const [presetTarget,  setPresetTarget]  = useState<VideoFile | null>(null);
  const [showImportPreset, setShowImportPreset] = useState(false);
  const [showBulkAssignModal, setShowBulkAssignModal] = useState(false);
  const [deleting,      setDeleting]      = useState(false);
  const [toast,         setToast]         = useState<{ msg: string; type?: 'info' | 'error' } | null>(null);
  const [uploadDone,    setUploadDone]    = useState<{ fileName: string } | null>(null);

  // Multi-select
  const [selectedIds, setSelectedIds]           = useState<Set<string>>(new Set());
  const selectionMode = selectedIds.size > 0;
  const toggleVideoSelect = (id: string) => {
    setSelectedIds(prev => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const clearVideoSelection = () => setSelectedIds(new Set());

  // Multi-select collections (folders) when browsing the collections tab.
  const [selectedCollectionIds, setSelectedCollectionIds] = useState<Set<string>>(new Set());
  const collectionSelectionMode = selectedCollectionIds.size > 0;
  const toggleCollectionSelect = (id: string) => {
    setSelectedCollectionIds(prev => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const clearCollectionSelection = () => setSelectedCollectionIds(new Set());

  // Batch filter state
  const [batches,         setBatches]         = useState<Batch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [batchVideos,     setBatchVideos]     = useState<VideoFile[] | null>(null);
  const [loadingBatch,    setLoadingBatch]    = useState(false);
  const [removingFromBatch, setRemovingFromBatch] = useState<string | null>(null);

  // When filtering by batch, show "virtual collections" (virtualCollectionName/subjectName)
  // as folders. Only show videos after opening a collection.
  const [openBatchCollection, setOpenBatchCollection] = useState<string | null>(null);

  // Bulk actions for selected collections.
  const [showBulkAssignCollectionsModal, setShowBulkAssignCollectionsModal] = useState(false);
  const [bulkAssignCollections, setBulkAssignCollections] = useState<{ collectionId: string; collectionName: string; videos: VideoFile[] }[]>([]);
  const [loadingBulkAssignCollections, setLoadingBulkAssignCollections] = useState(false);
  const [bulkDeletingCollections, setBulkDeletingCollections] = useState(false);

  // Load batches for filter dropdown
  useEffect(() => {
    collectionFolderAssignmentsRef.current = collectionFolderAssignments;
  }, [collectionFolderAssignments]);

  useEffect(() => {
    let cancelled = false;

    api.getVideoCollectionFolderAssignments()
      .then(async (remote) => {
        if (cancelled) return;
        const savedAssignments = sanitizeCollectionFolderAssignments(remote);
        const localAssignments = readCollectionFolderAssignments();
        const merged = { ...savedAssignments };
        const missingLocalAssignments = Object.entries(localAssignments)
          .filter(([collectionId]) => !merged[collectionId]);

        for (const [collectionId, virtualFolderId] of missingLocalAssignments) {
          merged[collectionId] = virtualFolderId;
          api.saveVideoCollectionFolderAssignment(collectionId, virtualFolderId).catch(() => {});
        }

        setCollectionFolderAssignments(merged);
        writeCollectionFolderAssignments(merged);
      })
      .catch(() => {
        // Keep the local cache as a fallback if the server is unavailable.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!batchFilterEnabled) {
      setBatches([]);
      return;
    }
    api.getBatches().then(b => setBatches(b as Batch[])).catch(() => {});
  }, [batchFilterEnabled]);

  // Load videos for selected batch
  useEffect(() => {
    if (!batchFilterEnabled) {
      setBatchVideos(null);
      return;
    }
    if (!selectedBatchId) { setBatchVideos(null); return; }
    setLoadingBatch(true);
    api.getCourseVideosByBatch(selectedBatchId)
      .then((vids: VideoFile[]) => setBatchVideos(vids))
      .catch(() => setBatchVideos([]))
      .finally(() => setLoadingBatch(false));
  }, [batchFilterEnabled, selectedBatchId]);

  const showToast = (msg: string, type: 'info' | 'error' = 'info') => {
    setToast({ msg, type }); setTimeout(() => setToast(null), 3500);
  };

  const assignCollectionToVirtualFolder = useCallback(async (collectionId: string, virtualFolderId: VirtualCollectionFolderId) => {
    setCollectionFolderAssignments(prev => {
      const next = { ...prev, [collectionId]: virtualFolderId };
      writeCollectionFolderAssignments(next);
      return next;
    });

    try {
      await api.saveVideoCollectionFolderAssignment(collectionId, virtualFolderId);
    } catch (e) {
      const previous = collectionFolderAssignmentsRef.current;
      setCollectionFolderAssignments(previous);
      writeCollectionFolderAssignments(previous);
      throw e;
    }
  }, []);

  const removeCollectionVirtualFolderAssignmentLocally = useCallback((collectionId: string) => {
    setCollectionFolderAssignments(prev => {
      const next = { ...prev };
      delete next[collectionId];
      writeCollectionFolderAssignments(next);
      return next;
    });
  }, []);

  const load = useCallback(async (collectionId: string | null) => {
    setLoading(true);
    try {
      const res = await api.getVideos(collectionId) as VideoListResponse;
      setData(res); setCurrentFolder(collectionId);
    } catch (e) { showToast((e as Error).message ?? 'Failed to load', 'error'); }
    finally { setLoading(false); }
  }, []);
  const openVirtualFolder = (folderId: VirtualCollectionFolderId) => {
    clearVideoSelection();
    clearCollectionSelection();
    setSearch('');
    setActiveVirtualFolder(folderId);
    setCurrentFolder(null);
  };
  const openCollectionFolder = (folderId: string) => {
    clearVideoSelection();
    clearCollectionSelection();
    setCurrentFolder(folderId);
    load(folderId);
  };
  const backToVirtualFolders = () => {
    clearVideoSelection();
    clearCollectionSelection();
    setSearch('');
    setActiveVirtualFolder(null);
    setCurrentFolder(null);
  };
  const backToCollectionsInVirtualFolder = () => {
    clearVideoSelection();
    setSearch('');
    load(null);
  };

  useEffect(() => { load(null); }, []); // eslint-disable-line
  useEffect(() => {
    clearVideoSelection();
    clearCollectionSelection();
    setOpenBatchCollection(null);
    if (tab !== 'collections') setActiveVirtualFolder(null);
  }, [tab, currentFolder, selectedBatchId]);

  useEffect(() => {
    // Safety: don't allow removing/unassigning videos outside the currently opened folder.
    clearVideoSelection();
  }, [openBatchCollection]);

  const handleDelete = async () => {
    if (!deleteTarget) return; setDeleting(true);
    try {
      if (deleteTarget.type === 'folder') {
        await api.deleteVideoFolder(deleteTarget.id);
        removeCollectionVirtualFolderAssignmentLocally(deleteTarget.id);
      } else await api.deleteVideo(deleteTarget.id);
      showToast(`${deleteTarget.type === 'folder' ? 'Collection' : 'Video'} deleted from Bunny Stream`);
      setDeleteTarget(null); load(currentFolder);
    } catch (e) { showToast((e as Error).message ?? 'Delete failed', 'error'); }
    finally { setDeleting(false); }
  };

  const handleRemoveBatchVideo = async (assignmentId: string) => {
    setRemovingFromBatch(assignmentId);
    try {
      await api.deleteVideoAssignment(assignmentId);
      setBatchVideos(prev => prev ? prev.filter(v => v.id !== assignmentId) : prev);
      showToast('Video removed from batch');
    } catch (e) { showToast((e as Error).message ?? 'Failed to remove', 'error'); }
    finally { setRemovingFromBatch(null); }
  };

  const handleBulkDeleteVideos = async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    if (!confirm(`Delete ${ids.length} video${ids.length !== 1 ? 's' : ''} from Bunny Stream? This cannot be undone.`)) return;
    let failed = 0;
    for (const id of ids) {
      try { await api.deleteVideo(id); }
      catch { failed++; }
    }
    clearVideoSelection();
    load(currentFolder);
    showToast(failed > 0 ? `Deleted with ${failed} error(s)` : `${ids.length} video${ids.length !== 1 ? 's' : ''} deleted`, failed > 0 ? 'error' : 'info');
  };

  const handleBulkDeleteCollections = async () => {
    const ids = Array.from(selectedCollectionIds);
    if (!ids.length) return;
    if (!confirm(`Delete ${ids.length} collection${ids.length !== 1 ? 's' : ''}? This cannot be undone.`)) return;
    setBulkDeletingCollections(true);
    try {
      let failed = 0;
      for (const id of ids) {
        try {
          await api.deleteVideoFolder(id);
          removeCollectionVirtualFolderAssignmentLocally(id);
        }
        catch { failed++; }
      }
      clearCollectionSelection();
      load(null);
      showToast(failed > 0 ? `Deleted with ${failed} error(s)` : `${ids.length} collection${ids.length !== 1 ? 's' : ''} deleted`, failed > 0 ? 'error' : 'info');
    } finally {
      setBulkDeletingCollections(false);
    }
  };

  const openBulkAssignFromCollections = async () => {
    const collectionIds = Array.from(selectedCollectionIds);
    if (!collectionIds.length) return;
    setLoadingBulkAssignCollections(true);
    try {
      const foldersById = new Map<string, VideoFolder>(
        (data?.folders ?? []).map((f: VideoFolder) => [f.id, f]),
      );

      // Global dedupe:
      // If the same video appears in more than one selected Bunny collection,
      // we keep the *first* collection name encountered so organisation is stable.
      const chosenByVideoId = new Map<string, { collectionId: string; collectionName: string; video: VideoFile }>();

      for (const cid of collectionIds) {
        const folder = foldersById.get(cid);
        const collectionName = folder?.name ?? cid;
        const res = await api.getVideos(cid) as VideoListResponse;
        const vids = (res.videos ?? []) as VideoFile[];

        for (const v of vids) {
          if (chosenByVideoId.has(v.id)) continue;
          chosenByVideoId.set(v.id, {
            collectionId: cid,
            collectionName,
            video: v,
          });
        }
      }

      if (!chosenByVideoId.size) {
        showToast('No videos found inside selected collections', 'error');
        return;
      }

      const grouped = new Map<string, { collectionId: string; collectionName: string; videos: VideoFile[] }>();
      for (const { collectionId, collectionName, video } of chosenByVideoId.values()) {
        const key = `${collectionId}::${collectionName}`;
        const curr = grouped.get(key);
        if (curr) curr.videos.push(video);
        else grouped.set(key, { collectionId, collectionName, videos: [video] });
      }

      setBulkAssignCollections(Array.from(grouped.values()));
      setShowBulkAssignCollectionsModal(true);
    } catch (e) {
      showToast((e as Error).message ?? 'Failed to load videos from collections', 'error');
    } finally {
      setLoadingBulkAssignCollections(false);
    }
  };

  const handleCopyUrl = (video: VideoFile) => {
    const url = video.videoUrl;
    if (url) navigator.clipboard.writeText(url).then(() => showToast('Embed URL copied to clipboard'));
    else showToast('No URL available', 'error');
  };

  const handleDownload = async (video: VideoFile) => {
    showToast('Preparing download from Bunny Storage…');
    const targetVideoId = ('videoId' in video && typeof video.videoId === 'string') ? video.videoId : video.id;
    try { await api.downloadVideo(targetVideoId, video.title); }
    catch (e) { showToast((e as Error).message ?? 'Download failed', 'error'); }
  };

  // Filter
  const rawFolders = data?.folders ?? [];
  const importedCollectionIds = new Set(
    Object.entries(collectionFolderAssignments)
      .filter(([, folderId]) => VIRTUAL_COLLECTION_FOLDERS.some(folder => folder.id === folderId))
      .map(([collectionId]) => collectionId),
  );
  const virtualFolderStats = VIRTUAL_COLLECTION_FOLDERS.map(virtualFolder => {
    const collections = rawFolders.filter(folder => inferCollectionFolderId(folder, collectionFolderAssignments) === virtualFolder.id);
    return {
      ...virtualFolder,
      collections,
      collectionCount: collections.length,
      videoCount: collections.reduce((sum, folder) => sum + (folder.videoCount ?? 0), 0),
      totalSize: collections.reduce((sum, folder) => sum + (folder.totalSize ?? 0), 0),
    };
  });
  const visibleVirtualFolders = virtualFolderStats.filter(folder => !search || folder.name.toLowerCase().includes(search.toLowerCase()));
  const activeVirtualFolderObj = activeVirtualFolder
    ? virtualFolderStats.find(folder => folder.id === activeVirtualFolder) ?? null
    : null;
  const folders = rawFolders
    .filter(folder => !activeVirtualFolder || inferCollectionFolderId(folder, collectionFolderAssignments) === activeVirtualFolder)
    .filter(folder => !search || folder.name.toLowerCase().includes(search.toLowerCase()));
  // In folder view: show only videos in this folder; in videos tab: show all
  const allVideos = (data?.videos ?? []);
  const folderVideos = currentFolder ? allVideos.filter(v => v.folderId === currentFolder) : allVideos;
  const batchFilterActive = batchFilterEnabled && !!selectedBatchId;

  // When a batch is selected, use batch-scoped videos instead of raw CDN list
  const baseVideos = batchFilterActive && batchVideos !== null ? batchVideos : (tab === 'videos' ? allVideos : folderVideos);
  const displayVideos = baseVideos.filter(v => !search || v.title.toLowerCase().includes(search.toLowerCase()));

  const breadcrumb  = data?.breadcrumb ?? [];
  const insideFolder = currentFolder !== null;
  const inVirtualFolder = tab === 'collections' && activeVirtualFolder !== null && !insideFolder;
  const atVirtualFolderRoot = tab === 'collections' && activeVirtualFolder === null && !insideFolder;
  const currentFolderObj = rawFolders.find(f => f.id === currentFolder);
  const selectedBatch = batchFilterActive ? batches.find(b => b.id === selectedBatchId) ?? null : null;
  const batchCollectionGroups = batchFilterActive
    ? displayVideos.reduce<Record<string, VideoFile[]>>((acc, v) => {
        const keyedVideo = v as VideoFile & { virtualCollectionName?: string; subjectName?: string };
        const key = keyedVideo.virtualCollectionName || keyedVideo.subjectName || 'General';
        (acc[key] = acc[key] || []).push(v);
        return acc;
      }, {})
    : {};

  const batchCollectionKeys = Object.keys(batchCollectionGroups);
  const visibleBatchVideos =
    batchFilterActive && openBatchCollection
      ? (batchCollectionGroups[openBatchCollection] ?? [])
      : displayVideos;

  const selectedVideos = visibleBatchVideos.filter(v => selectedIds.has(v.id));

  return (
    <div className="animate-fade-in min-h-screen bg-background">

      {/* ── Header ── */}
      <div className="border-b border-border bg-card sticky top-0 z-30">
        <div className="flex items-center justify-between px-6 py-4">
          <h1 className="text-xl font-bold text-foreground">Manage library</h1>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {canWrite && (insideFolder || inVirtualFolder) && (
              <div className="relative flex items-center gap-2 shrink-0 max-w-full">
                {insideFolder ? (
                  <button
                    onClick={() => setShowUpload(true)}
                    className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 whitespace-nowrap min-w-0"
                  >
                    <Upload className="h-4 w-4"/> Upload a Video
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() => setShowNewCollection(true)}
                      className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 whitespace-nowrap min-w-0"
                    >
                      <Plus className="h-4 w-4"/> Add Collection
                    </button>
                    <button
                      onClick={() => setShowImportCollections(true)}
                      className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg border border-border bg-card text-foreground text-sm font-semibold hover:bg-muted whitespace-nowrap min-w-0"
                    >
                      <Download className="h-4 w-4"/> Import
                    </button>
                  </>
                )}
              </div>
            )}
      
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-6">
          {(['overview', 'collections', /*'videos'*/] as Tab[]).map(t => (
            <button key={t} onClick={() => { setTab(t); setSearch(''); if (t !== 'collections') setCurrentFolder(null); }}
              className={cn('px-4 py-2.5 text-sm font-medium border-b-2 transition-all capitalize',
                tab === t ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/30')}>
              {t}
            </button>
          ))}
        </div>

        {/* Batch filter bar */}
        {batchFilterEnabled && batches.length > 0 && (
          <div className="flex items-center gap-3 px-6 py-2.5 border-t border-border bg-muted/30">
            <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">Filter by batch:</span>
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
              <button
                onClick={() => setSelectedBatchId('')}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap',
                  !batchFilterActive
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground border border-border'
                )}
              >
                All Videos
              </button>
              {batches.map(b => (
                <button
                  key={b.id}
                  onClick={() => { setSelectedBatchId(b.id); setTab('videos'); }}
                  className={cn(
                    'px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap',
                    selectedBatchId === b.id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground border border-border'
                  )}
                >
                  {b.name}
                </button>
              ))}
            </div>
            {batchFilterActive && loadingBatch && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground shrink-0" />}
          </div>
        )}
      </div>

      {/* ── Body ── */}
      <div className="p-6">

        {/* Overview */}
        {tab === 'overview' && <div className="max-w-3xl"><OverviewTab data={data}/></div>}

        {/* All Videos (flat) */}
        {tab === 'videos' && (
          <div className="space-y-4">
            {/* Multi-select action bar */}
            {selectionMode && (
              <div className="sticky top-2 z-40 flex items-center gap-2 px-4 py-3 rounded-xl bg-card border border-primary/30 shadow-elevated ring-1 ring-primary/10 animate-fade-in flex-wrap">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-5 rounded border-2 bg-primary border-primary text-primary-foreground flex items-center justify-center">
                    <Check className="h-3 w-3"/>
                  </div>
                  <span className="text-sm font-semibold text-foreground">{selectedIds.size} selected</span>
                </div>
                <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                  <button
                    onClick={() => {
                      const allIds = visibleBatchVideos.map(v => v.id);
                      const allSel = allIds.every(id => selectedIds.has(id));
                      if (allSel) clearVideoSelection(); else setSelectedIds(new Set(allIds));
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted text-xs font-medium text-foreground hover:bg-muted/80 transition-colors"
                  >
                    {visibleBatchVideos.every(v => selectedIds.has(v.id)) ? 'Deselect all' : 'Select all'}
                  </button>
                  {!batchFilterActive && (
                    <button
                      onClick={() => setShowBulkAssignModal(true)}
                      disabled={selectedVideos.length === 0}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-600 text-xs font-semibold hover:bg-blue-500/20 transition-colors disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5"/> Add to Batch
                    </button>
                  )}
                  {batchFilterActive ? (
                    <button
                      onClick={async () => {
                        const ids = Array.from(selectedIds);
                        if (!confirm(`Remove ${ids.length} video${ids.length !== 1 ? 's' : ''} from this batch?`)) return;
                        let failed = 0;
                        for (const id of ids) {
                          try { await api.deleteVideoAssignment(id); }
                          catch { failed++; }
                        }
                        clearVideoSelection();
                        setBatchVideos(prev => prev ? prev.filter(v => !ids.includes(v.id)) : prev);
                        showToast(failed > 0 ? `Removed with ${failed} error(s)` : `${ids.length - failed} video${ids.length - failed !== 1 ? 's' : ''} removed from batch`, failed > 0 ? 'error' : 'info');
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-destructive/10 text-destructive text-xs font-semibold hover:bg-destructive/20 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5"/> Remove from Batch
                    </button>
                  ) : (
                    <>
                      {canWrite && (
                        <button onClick={handleBulkDeleteVideos}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-destructive/10 text-destructive text-xs font-semibold hover:bg-destructive/20 transition-colors">
                          <Trash2 className="h-3.5 w-3.5"/> Delete
                        </button>
                      )}
                    </>
                  )}
                  <button onClick={clearVideoSelection}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">
                    <X className="h-3.5 w-3.5"/> Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Batch active filter badge */}
            {batchFilterActive && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Showing videos for:</span>
                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                  {batches.find(b => b.id === selectedBatchId)?.name ?? 'Batch'}
                  <button onClick={() => setSelectedBatchId('')} className="hover:text-destructive transition-colors">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              </div>
            )}
            {batchFilterActive && openBatchCollection && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setOpenBatchCollection(null)}
                  className="px-3 py-1 rounded-lg bg-muted text-xs text-foreground font-medium hover:bg-muted/80 transition-colors"
                >
                  Back to collections
                </button>
                <span className="text-xs text-muted-foreground">Folder:</span>
                <span className="text-xs font-semibold text-primary truncate">
                  {openBatchCollection}
                </span>
              </div>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex-1 min-w-48 max-w-xs">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/>
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search videos"
                  className="pl-9 pr-8 py-2 w-full rounded-lg border border-border bg-card text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"/>
                {search && <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5"/></button>}
              </div>
              <button onClick={() => load(null)} className="p-2 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground transition-colors">
                <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')}/>
              </button>
              <div className="flex items-center border border-border rounded-lg overflow-hidden bg-card ml-auto">
                <button onClick={() => setViewMode('grid')} className={cn('p-2', viewMode === 'grid' ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground')}>
                  <Grid3X3 className="h-4 w-4"/>
                </button>
                <button onClick={() => setViewMode('list')} className={cn('p-2 border-l border-border', viewMode === 'list' ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground')}>
                  <List className="h-4 w-4"/>
                </button>
              </div>
            </div>

            {(loading || (batchFilterActive && loadingBatch)) ? (
              <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground"/></div>
            ) : displayVideos.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
                <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center"><Video className="h-8 w-8 text-muted-foreground"/></div>
                <p className="font-semibold text-foreground">{search ? 'No results' : batchFilterActive ? 'No videos assigned to this batch yet' : 'No videos in your Bunny Stream library'}</p>
                <p className="text-sm text-muted-foreground">{canWrite ? 'Upload a video to get started.' : 'Nothing here yet.'}</p>
              </div>
            ) : batchFilterActive && !openBatchCollection ? (
              /* ── Batch "folders" (collections) ───────────────────────────── */
              viewMode === 'grid' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                  {batchCollectionKeys.map(key => (
                    <button
                      key={key}
                      onClick={() => {
                        setOpenBatchCollection(key);
                        clearVideoSelection();
                      }}
                      className="text-left bg-card rounded-xl border border-border hover:border-primary/30 hover:bg-muted/40 p-4 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <FolderOpen className="h-5 w-5 text-purple-500 shrink-0" />
                        <p className="text-sm font-bold text-foreground truncate">{key}</p>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1.5">
                        {batchCollectionGroups[key]?.length ?? 0} video{(batchCollectionGroups[key]?.length ?? 0) !== 1 ? 's' : ''}
                      </p>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-border overflow-hidden bg-card">
                  <div className="grid px-4 py-2.5 bg-muted/50 text-xs font-medium text-muted-foreground border-b border-border"
                    style={{ gridTemplateColumns: '1fr 7rem' }}>
                    <span>Collection</span>
                    <span className="text-right">Videos</span>
                  </div>
                  {batchCollectionKeys.map(key => (
                    <button
                      key={key}
                      onClick={() => {
                        setOpenBatchCollection(key);
                        clearVideoSelection();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 transition-colors border-b border-border/50 last:border-b-0"
                    >
                      <FolderOpen className="h-5 w-5 text-purple-500 shrink-0" />
                      <span className="flex-1 min-w-0 text-sm font-medium text-foreground truncate">{key}</span>
                      <span className="text-xs text-muted-foreground text-right w-20">
                        {batchCollectionGroups[key]?.length ?? 0}
                      </span>
                    </button>
                  ))}
                </div>
              )
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {visibleBatchVideos.map(v => (
                  <div key={v.id} className="relative group/sel">
                    {/* Checkbox overlay */}
                    <div
                      className={cn('absolute top-2 left-2 z-20 transition-opacity',
                        selectionMode || selectedIds.has(v.id) ? 'opacity-100' : 'opacity-0 group-hover/sel:opacity-100')}
                      onClick={e => { e.stopPropagation(); toggleVideoSelect(v.id); }}
                    >
                      <div className={cn('h-5 w-5 rounded border-2 flex items-center justify-center shadow-sm transition-colors cursor-pointer',
                        selectedIds.has(v.id) ? 'bg-primary border-primary text-primary-foreground' : 'bg-white/90 border-white/60 hover:border-primary')}>
                        {selectedIds.has(v.id) && <Check className="h-3 w-3"/>}
                      </div>
                    </div>
                    <VideoCard video={v} canWrite={canWrite} canDelete={canWrite && !batchFilterActive}
                      onPlay={() => selectionMode ? toggleVideoSelect(v.id) : setPlayVideo(v)}
                      onLongPress={() => toggleVideoSelect(v.id)}
                      onAssign={() => setAssignTarget(v)} onAddToPreset={() => setPresetTarget(v)}
                      onCopyUrl={() => handleCopyUrl(v)} onDownload={() => handleDownload(v)}
                      onRename={() => setRenameTarget({ id: getResolvedVideoId(v), type: 'video', name: v.title })}
                      onDelete={() => setDeleteTarget({ id: v.id, type: 'video', name: v.title })}/>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-border overflow-hidden bg-card">
                <div className="grid px-4 py-2.5 bg-muted/50 text-xs font-medium text-muted-foreground border-b border-border items-center gap-3"
                  style={{ gridTemplateColumns: '1rem 4rem 1fr 4.5rem 5rem 6rem 2.5rem' }}>
                  <button onClick={() => {
                    const allIds = visibleBatchVideos.map(v => v.id);
                    const allSel = allIds.every(id => selectedIds.has(id));
                    if (allSel) clearVideoSelection();
                    else setSelectedIds(new Set(allIds));
                  }} className="flex items-center justify-center">
                    <div className={cn('h-4 w-4 rounded border-2 flex items-center justify-center transition-colors',
                      visibleBatchVideos.length > 0 && visibleBatchVideos.every(v => selectedIds.has(v.id))
                        ? 'bg-primary border-primary text-primary-foreground' : 'border-border hover:border-primary/50')}>
                      {visibleBatchVideos.length > 0 && visibleBatchVideos.every(v => selectedIds.has(v.id)) && <Check className="h-2.5 w-2.5"/>}
                    </div>
                  </button>
                  <span/><span>Title</span>
                  <span className="hidden sm:block">Views</span>
                  <span className="hidden sm:block">Duration</span>
                  <span className="hidden md:block text-right">Size</span>
                  <span/>
                </div>
                {visibleBatchVideos.map(v => (
                  <div key={v.id} className={cn('flex items-center gap-2 border-b border-border/50 last:border-b-0 transition-colors group/lrow',
                    selectedIds.has(v.id) ? 'bg-primary/5' : '')}>
                    <div className="pl-3 shrink-0"
                      onClick={e => { e.stopPropagation(); toggleVideoSelect(v.id); }}>
                      <div className={cn('h-4 w-4 rounded border-2 flex items-center justify-center transition-colors cursor-pointer',
                        selectionMode || selectedIds.has(v.id) ? 'opacity-100' : 'opacity-0 group-hover/lrow:opacity-100',
                        selectedIds.has(v.id) ? 'bg-primary border-primary text-primary-foreground' : 'border-border hover:border-primary/50')}>
                        {selectedIds.has(v.id) && <Check className="h-2.5 w-2.5"/>}
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <VideoListRow video={v} canWrite={canWrite} canDelete={canWrite && !batchFilterActive}
                        onPlay={() => selectionMode ? toggleVideoSelect(v.id) : setPlayVideo(v)}
                        onLongPress={() => toggleVideoSelect(v.id)}
                        onAssign={() => setAssignTarget(v)} onAddToPreset={() => setPresetTarget(v)}
                        onCopyUrl={() => handleCopyUrl(v)} onDownload={() => handleDownload(v)}
                        onRename={() => setRenameTarget({ id: getResolvedVideoId(v), type: 'video', name: v.title })}
                        onDelete={() => setDeleteTarget({ id: v.id, type: 'video', name: v.title })}/>
                    </div>
                    {batchFilterActive && (
                      <button
                        onClick={e => { e.stopPropagation(); handleRemoveBatchVideo(v.id); }}
                        disabled={removingFromBatch === v.id}
                        title="Remove from batch"
                        className="shrink-0 mr-3 flex items-center gap-1 px-2 py-1 rounded-lg bg-destructive/10 text-destructive text-xs font-medium hover:bg-destructive/20 transition-colors disabled:opacity-50 opacity-0 group-hover/lrow:opacity-100"
                      >
                        {removingFromBatch === v.id ? <Loader2 className="h-3 w-3 animate-spin"/> : <X className="h-3 w-3"/>}
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {!loading && visibleBatchVideos.length > 0 && (
              <p className="text-xs text-muted-foreground px-1">{visibleBatchVideos.length} video{visibleBatchVideos.length !== 1 ? 's' : ''}</p>
            )}
          </div>
        )}

        {/* Collections */}
        {tab === 'collections' && (
          <div className="space-y-4">
            {insideFolder && selectionMode && (
              <div className="sticky top-2 z-40 flex items-center gap-2 px-4 py-3 rounded-xl bg-card border border-primary/30 shadow-elevated ring-1 ring-primary/10 animate-fade-in flex-wrap">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-5 rounded border-2 bg-primary border-primary text-primary-foreground flex items-center justify-center">
                    <Check className="h-3 w-3"/>
                  </div>
                  <span className="text-sm font-semibold text-foreground">{selectedIds.size} selected</span>
                </div>
                <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                  <button
                    onClick={() => {
                      const allIds = displayVideos.map(v => v.id);
                      const allSel = allIds.length > 0 && allIds.every(id => selectedIds.has(id));
                      if (allSel) clearVideoSelection(); else setSelectedIds(new Set(allIds));
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted text-xs font-medium text-foreground hover:bg-muted/80 transition-colors"
                  >
                    {displayVideos.length > 0 && displayVideos.every(v => selectedIds.has(v.id)) ? 'Deselect all' : 'Select all'}
                  </button>
                  <button
                    onClick={() => setShowBulkAssignModal(true)}
                    disabled={selectedVideos.length === 0}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-600 text-xs font-semibold hover:bg-blue-500/20 transition-colors disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5"/> Add to Batch
                  </button>
                  {canWrite && (
                    <button onClick={handleBulkDeleteVideos}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-destructive/10 text-destructive text-xs font-semibold hover:bg-destructive/20 transition-colors">
                      <Trash2 className="h-3.5 w-3.5"/> Delete
                    </button>
                  )}
                  <button onClick={clearVideoSelection}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">
                    <X className="h-3.5 w-3.5"/> Cancel
                  </button>
                </div>
              </div>
            )}

            {inVirtualFolder && collectionSelectionMode && (
              <div className="sticky top-2 z-40 flex items-center gap-2 px-4 py-3 rounded-xl bg-card border border-primary/30 shadow-elevated ring-1 ring-primary/10 animate-fade-in flex-wrap">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-5 rounded border-2 bg-primary border-primary text-primary-foreground flex items-center justify-center">
                    <Check className="h-3 w-3"/>
                  </div>
                  <span className="text-sm font-semibold text-foreground">{selectedCollectionIds.size} selected</span>
                </div>
                <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                  <button
                    onClick={() => {
                      const allIds = folders.map(f => f.id);
                      const allSel = allIds.length > 0 && allIds.every(id => selectedCollectionIds.has(id));
                      if (allSel) clearCollectionSelection();
                      else setSelectedCollectionIds(new Set(allIds));
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted text-xs font-medium text-foreground hover:bg-muted/80 transition-colors"
                  >
                    {folders.length > 0 && folders.every(f => selectedCollectionIds.has(f.id)) ? 'Deselect all' : 'Select all'}
                  </button>
                  <button
                    onClick={openBulkAssignFromCollections}
                    disabled={selectedCollectionIds.size === 0 || loadingBulkAssignCollections}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-600 text-xs font-semibold hover:bg-blue-500/20 transition-colors disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5"/>
                    {loadingBulkAssignCollections ? 'Loading…' : 'Add to Batch'}
                  </button>
                  {canWrite && (
                    <button
                      onClick={handleBulkDeleteCollections}
                      disabled={bulkDeletingCollections}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-destructive/10 text-destructive text-xs font-semibold hover:bg-destructive/20 transition-colors disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5"/>
                      {bulkDeletingCollections ? 'Deleting…' : 'Delete'}
                    </button>
                  )}
                  <button
                    onClick={clearCollectionSelection}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <X className="h-3.5 w-3.5"/> Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Breadcrumb */}
            {(insideFolder || inVirtualFolder) && (
              <div className="flex items-center gap-2">
                <button onClick={insideFolder ? backToCollectionsInVirtualFolder : backToVirtualFolders} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
                  <ArrowLeft className="h-4 w-4"/>
                </button>
                <div className="flex items-center gap-1 text-sm">
                  <button onClick={backToVirtualFolders} className="text-primary hover:underline font-medium">videos</button>
                  {activeVirtualFolderObj && (
                    <span className="flex items-center gap-1">
                      <ChevronRight className="h-3.5 w-3.5 text-muted-foreground"/>
                      <button
                        onClick={insideFolder ? backToCollectionsInVirtualFolder : undefined}
                        className={cn('font-medium text-foreground', insideFolder && 'hover:underline')}
                      >
                        {activeVirtualFolderObj.name}
                      </button>
                    </span>
                  )}
                  {insideFolder && breadcrumb.map((crumb) => (
                    <span key={crumb.key} className="flex items-center gap-1">
                      <ChevronRight className="h-3.5 w-3.5 text-muted-foreground"/>
                      <span className="font-medium text-foreground">{crumb.name}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Toolbar */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex-1 min-w-48 max-w-xs">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/>
                <input value={search} onChange={e => setSearch(e.target.value)}
                  placeholder={insideFolder ? 'Search videos' : inVirtualFolder ? 'Search collections' : 'Search folders'}
                  className="pl-9 pr-8 py-2 w-full rounded-lg border border-border bg-card text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"/>
                {search && <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5"/></button>}
              </div>
              <button onClick={() => load(currentFolder)} className="p-2 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground transition-colors">
                <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')}/>
              </button>
              <div className="flex items-center border border-border rounded-lg overflow-hidden bg-card ml-auto">
                <button onClick={() => setViewMode('grid')} className={cn('p-2', viewMode === 'grid' ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground')}>
                  <Grid3X3 className="h-4 w-4"/>
                </button>
                <button onClick={() => setViewMode('list')} className={cn('p-2 border-l border-border', viewMode === 'list' ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground')}>
                  <List className="h-4 w-4"/>
                </button>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground"/></div>
            ) : atVirtualFolderRoot && visibleVirtualFolders.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
                <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center"><FolderOpen className="h-8 w-8 text-muted-foreground"/></div>
                <p className="font-semibold text-foreground">No folders found</p>
                <p className="text-sm text-muted-foreground">Try another search.</p>
              </div>
            ) : inVirtualFolder && folders.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
                <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center"><Folder className="h-8 w-8 text-muted-foreground"/></div>
                <p className="font-semibold text-foreground">{search ? 'No collections found' : 'No collections yet'}</p>
                <p className="text-sm text-muted-foreground">{canWrite ? `Create a collection inside ${activeVirtualFolderObj?.name ?? 'this folder'}.` : 'Nothing here yet.'}</p>
              </div>
            ) : insideFolder && displayVideos.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
                <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center"><Film className="h-8 w-8 text-muted-foreground"/></div>
                <p className="font-semibold text-foreground">{search ? 'No videos found' : 'This folder is empty'}</p>
                <p className="text-sm text-muted-foreground">{canWrite ? 'Upload a video to this folder.' : 'Nothing here yet.'}</p>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="space-y-6">
                {/* Subject folders (root only) */}
                {atVirtualFolderRoot && visibleVirtualFolders.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                    {visibleVirtualFolders.map(folder => (
                      <SubjectFolderCard
                        key={folder.id}
                        name={folder.name}
                        collectionCount={folder.collectionCount}
                        videoCount={folder.videoCount}
                        totalSize={folder.totalSize}
                        onOpen={() => openVirtualFolder(folder.id)}
                      />
                    ))}
                  </div>
                )}
                {/* Collection grid */}
                {inVirtualFolder && folders.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                    {folders.map(f => (
                      <FolderCard
                        key={f.id}
                        folder={f}
                        canWrite={canWrite}
                        canDelete={canWrite}
                        onOpen={() => openCollectionFolder(f.id)}
                        onRename={() => setRenameTarget({ id: f.id, type: 'folder', name: f.name })}
                        onDelete={() => setDeleteTarget({ id: f.id, type: 'folder', name: f.name })}
                        selected={selectedCollectionIds.has(f.id)}
                        selectionMode={collectionSelectionMode}
                        onToggleSelect={() => toggleCollectionSelect(f.id)}
                      />
                    ))}
                  </div>
                )}
                {/* Videos inside folder */}
                {insideFolder && displayVideos.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                    {displayVideos.map(v => (
                      <div key={v.id} className="relative group/sel">
                        <div
                          className={cn('absolute top-2 left-2 z-20 transition-opacity',
                            selectionMode || selectedIds.has(v.id) ? 'opacity-100' : 'opacity-0 group-hover/sel:opacity-100')}
                          onClick={e => { e.stopPropagation(); toggleVideoSelect(v.id); }}
                        >
                          <div className={cn('h-5 w-5 rounded border-2 flex items-center justify-center shadow-sm transition-colors cursor-pointer',
                            selectedIds.has(v.id) ? 'bg-primary border-primary text-primary-foreground' : 'bg-white/90 border-white/60 hover:border-primary')}>
                            {selectedIds.has(v.id) && <Check className="h-3 w-3"/>}
                          </div>
                        </div>
                        <VideoCard video={v} canWrite={canWrite} canDelete={canWrite}
                          onPlay={() => selectionMode ? toggleVideoSelect(v.id) : setPlayVideo(v)} onLongPress={() => toggleVideoSelect(v.id)} onAssign={() => setAssignTarget(v)} onAddToPreset={() => setPresetTarget(v)}
                          onCopyUrl={() => handleCopyUrl(v)} onDownload={() => handleDownload(v)}
                          onRename={() => setRenameTarget({ id: getResolvedVideoId(v), type: 'video', name: v.title })}
                          onDelete={() => setDeleteTarget({ id: v.id, type: 'video', name: v.title })}/>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-border overflow-hidden bg-card">
                <div className="grid px-4 py-2.5 bg-muted/50 text-xs font-medium text-muted-foreground border-b border-border"
                  style={{ gridTemplateColumns: '1.5rem 1fr 4.5rem 6rem 2.5rem', gap: '0 0.75rem', alignItems: 'center' }}>
                  <span/><span>Name</span>
                  <span className="hidden sm:block">Count</span>
                  <span className="hidden md:block text-right">Size</span>
                  <span/>
                </div>
                {atVirtualFolderRoot && visibleVirtualFolders.map(folder => (
                  <SubjectFolderListRow
                    key={folder.id}
                    name={folder.name}
                    collectionCount={folder.collectionCount}
                    videoCount={folder.videoCount}
                    totalSize={folder.totalSize}
                    onOpen={() => openVirtualFolder(folder.id)}
                  />
                ))}
                {inVirtualFolder && folders.map(f => (
                  <FolderListRow key={f.id} folder={f} canWrite={canWrite} canDelete={canWrite}
                    onOpen={() => openCollectionFolder(f.id)}
                    onRename={() => setRenameTarget({ id: f.id, type: 'folder', name: f.name })}
                    onDelete={() => setDeleteTarget({ id: f.id, type: 'folder', name: f.name })}
                    selected={selectedCollectionIds.has(f.id)}
                    selectionMode={collectionSelectionMode}
                    onToggleSelect={() => toggleCollectionSelect(f.id)}
                  />
                ))}
                {insideFolder && displayVideos.map(v => (
                  <div key={v.id} className={cn('flex items-center gap-2 border-b border-border/50 last:border-b-0 transition-colors group/lrow',
                    selectedIds.has(v.id) ? 'bg-primary/5' : '')}>
                    <div className="pl-3 shrink-0"
                      onClick={e => { e.stopPropagation(); toggleVideoSelect(v.id); }}>
                      <div className={cn('h-4 w-4 rounded border-2 flex items-center justify-center transition-colors cursor-pointer',
                        selectionMode || selectedIds.has(v.id) ? 'opacity-100' : 'opacity-0 group-hover/lrow:opacity-100',
                        selectedIds.has(v.id) ? 'bg-primary border-primary text-primary-foreground' : 'border-border hover:border-primary/50')}>
                        {selectedIds.has(v.id) && <Check className="h-2.5 w-2.5"/>}
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <VideoListRow video={v} canWrite={canWrite} canDelete={canWrite}
                        onPlay={() => selectionMode ? toggleVideoSelect(v.id) : setPlayVideo(v)} onLongPress={() => toggleVideoSelect(v.id)} onAssign={() => setAssignTarget(v)} onAddToPreset={() => setPresetTarget(v)}
                        onCopyUrl={() => handleCopyUrl(v)} onDownload={() => handleDownload(v)}
                        onRename={() => setRenameTarget({ id: getResolvedVideoId(v), type: 'video', name: v.title })}
                        onDelete={() => setDeleteTarget({ id: v.id, type: 'video', name: v.title })}/>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Footer */}
            {!loading && (
              <p className="text-xs text-muted-foreground px-1">
                {atVirtualFolderRoot
                  ? `${visibleVirtualFolders.length} folder${visibleVirtualFolders.length !== 1 ? 's' : ''}`
                  : inVirtualFolder
                  ? `${folders.length} collection${folders.length !== 1 ? 's' : ''}`
                  : `${displayVideos.length} video${displayVideos.length !== 1 ? 's' : ''}${currentFolderObj ? ` in "${currentFolderObj.name}"` : ''}`}
              </p>
            )}
          </div>
        )}
      </div>

      {/* ── Modals ── */}
      {playVideo && user && (
        <SecureVideoPlayer
          id={getResolvedVideoId(playVideo)}
          title={playVideo.title}
          streamUrl={playVideo.videoUrl}
          videoId={getResolvedVideoId(playVideo)}
          localRecord={null}
          userId={user.id}
          watermarkText={user.email || user.student_id || user.id}
          onClose={() => setPlayVideo(null)}
        />
      )}

      {showUpload && (
        <UploadModal
          folderId={currentFolder}
          folderName={currentFolderObj?.name}
          onClose={() => setShowUpload(false)}
          onUploaded={v => { setUploadDone({ fileName: v.title }); showToast('Uploaded to Bunny Stream!'); load(currentFolder); }}
        />
      )}

      {showNewCollection && activeVirtualFolder && activeVirtualFolderObj && (
        <CreateCollectionModal
          virtualFolderName={activeVirtualFolderObj.name}
          onClose={() => setShowNewCollection(false)}
          onCreated={async (folder) => {
            await assignCollectionToVirtualFolder(folder.id, activeVirtualFolder);
            showToast(`Collection added to ${activeVirtualFolderObj.name}`);
            load(null);
          }}
        />
      )}

      {showImportCollections && activeVirtualFolder && activeVirtualFolderObj && (
        <ImportCollectionsModal
          virtualFolderName={activeVirtualFolderObj.name}
          collections={rawFolders}
          alreadyImportedIds={importedCollectionIds}
          onClose={() => setShowImportCollections(false)}
          onImported={async (collectionIds) => {
            await Promise.all(collectionIds.map(collectionId =>
              assignCollectionToVirtualFolder(collectionId, activeVirtualFolder),
            ));
            showToast(`${collectionIds.length} collection${collectionIds.length !== 1 ? 's' : ''} imported to ${activeVirtualFolderObj.name}`);
            load(null);
          }}
        />
      )}

      {renameTarget && (
        <RenameModal id={renameTarget.id} type={renameTarget.type} currentName={renameTarget.name}
          onClose={() => setRenameTarget(null)}
          onRenamed={() => { showToast('Renamed on Bunny Stream'); load(currentFolder); }}/>
      )}

      {deleteTarget && (
        <DeleteConfirm name={deleteTarget.name} type={deleteTarget.type}
          onCancel={() => setDeleteTarget(null)} onConfirm={handleDelete} deleting={deleting}/>
      )}

      {assignTarget && (
        <AssignModal video={assignTarget} folderName={currentFolderObj?.name} virtualFolderName={activeVirtualFolderObj?.name} selectedBatch={selectedBatch} onClose={() => setAssignTarget(null)}
          onAssigned={() => showToast('Assigned to batch!')}/>
      )}

      {showBulkAssignModal && (
        <BulkAssignModal
          videos={selectedVideos}
          folderName={currentFolderObj?.name}
          virtualFolderName={activeVirtualFolderObj?.name}
          selectedBatch={selectedBatch}
          onClose={() => setShowBulkAssignModal(false)}
          onAssigned={(msg) => { showToast(msg); clearVideoSelection(); }}
        />
      )}

      {showBulkAssignCollectionsModal && (
        <BulkAssignCollectionsModal
          collections={bulkAssignCollections}
          virtualFolderName={activeVirtualFolderObj?.name}
          selectedBatch={selectedBatch}
          onClose={() => { setShowBulkAssignCollectionsModal(false); setBulkAssignCollections([]); }}
          onAssigned={(msg) => { showToast(msg); clearCollectionSelection(); }}
        />
      )}

      {presetTarget && (
        <AddToPresetModal video={presetTarget} onClose={() => setPresetTarget(null)}
          onAdded={msg => showToast(msg)}/>
      )}

      {uploadDone && (
        <UploadBar fileName={uploadDone.fileName} progress={100} onClear={() => setUploadDone(null)}/>
      )}

      {showImportPreset && (
        <ImportPresetModal onClose={() => setShowImportPreset(false)} onApplied={msg => showToast(msg)}/>
      )}
      {toast && <Toast msg={toast.msg} type={toast.type}/>}
    </div>
  );
}
