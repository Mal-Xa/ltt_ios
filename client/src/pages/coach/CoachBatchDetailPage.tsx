import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as tus from 'tus-js-client';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { SecureVideoPlayer } from '@/components/SecureVideoPlayer';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTheme } from 'next-themes';
import type { Batch, CourseVideo, Material, MaterialFolder, User, VideoAssignmentViews, VideoViewStudent } from '@/types';
import {
  AlertTriangle,
  Check,
  CopyPlus,
  Eye,
  FileText,
  FolderOpen,
  ChevronRight,
  Loader2,
  Plus,
  Search,
  Save,
  Settings,
  Trash2,
  Upload,
  UserMinus,
  Users,
  Video,
  ArrowLeft,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const MASTER_BATCH_KEY_PREFIX = 'coach-master-batch:';
const PRIMARY_BUTTON_CLASS = 'bg-primary text-primary-foreground hover:bg-primary/90';
const DANGER_BUTTON_CLASS = 'bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/70';
const VIDEO_CARD_THUMBNAIL = '/math-video-thumbnail.svg';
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

function fmtSize(bytes: number) {
  if (!bytes) return '0 MB';
  const mb = bytes / 1024 / 1024;
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(2)} MB`;
}

function getVideoAssignedTime(video: CourseVideo) {
  const time = new Date(video.assignedAt || 0).getTime();
  return Number.isFinite(time) ? time : 0;
}

function getVideoFolderName(video: CourseVideo) {
  return (video.virtualCollectionName || video.subjectName || '').trim();
}

function sortFoldersByName<T extends { name: string }>(folders: T[]) {
  return [...folders].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
}

function mapLibraryVideoToCourseVideo(video: {
  id: string;
  bunnyId: string;
  title: string;
  videoUrl: string;
  thumbnailUrl: string;
  uploadedAt?: string;
}, batchId: string): CourseVideo {
  return {
    id: video.id,
    videoId: video.id,
    title: video.title,
    bunnyId: video.bunnyId || video.id,
    playbackUrl: video.videoUrl,
    thumbnailUrl: video.thumbnailUrl,
    batchId,
    assignedAt: video.uploadedAt || new Date().toISOString(),
  };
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

function ViewedStudentsModal({
  video,
  loading,
  data,
  onClose,
}: {
  video: CourseVideo | null;
  loading: boolean;
  data: VideoAssignmentViews | null;
  onClose: () => void;
}) {
  if (!video) return null;
  return (
    <div className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-lg max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border sticky top-0 bg-card">
          <div>
            <h2 className="text-base font-bold text-foreground">Viewed Students</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{video.title}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="rounded-xl border border-border bg-muted/20 px-4 py-3">
            <p className="text-xs font-medium text-muted-foreground">Batch</p>
            <p className="text-sm font-semibold text-foreground mt-1">{data?.batch.name || 'Loading...'}</p>
          </div>
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between gap-3 mb-2">
                  <h3 className="text-sm font-semibold text-foreground">Viewed Students</h3>
                  <span className="text-xs font-medium text-muted-foreground">{data?.viewedStudents?.length ?? 0}</span>
                </div>
                {(data?.viewedStudents?.length ?? 0) === 0 ? (
                  <div className="rounded-xl border border-border/70 px-4 py-6 text-center">
                    <Eye className="mx-auto h-7 w-7 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium text-foreground">No students have viewed this video yet</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(data?.viewedStudents ?? []).map((student: VideoViewStudent) => (
                      <div key={student.id} className="flex items-center gap-3 rounded-xl border border-border/70 px-3 py-3">
                        {student.avatar ? (
                          <img src={student.avatar} alt={student.name} className="h-10 w-10 rounded-full object-cover shrink-0" />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary shrink-0">
                            {(student.name || 'S').trim().slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground truncate">{student.name}</p>
                          <p className="text-xs text-muted-foreground truncate">{student.student_id || student.email || 'Student'}</p>
                          {student.viewedAt && (
                            <p className="text-[11px] text-muted-foreground mt-1">Viewed {new Date(student.viewedAt).toLocaleString()}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <div className="flex items-center justify-between gap-3 mb-2">
                  <h3 className="text-sm font-semibold text-foreground">Not Viewed</h3>
                  <span className="text-xs font-medium text-muted-foreground">{data?.notViewedStudents?.length ?? 0}</span>
                </div>
                {(data?.notViewedStudents?.length ?? 0) === 0 ? (
                  <div className="rounded-xl border border-border/70 px-4 py-6 text-center">
                    <p className="text-sm font-medium text-foreground">Everyone in this batch has viewed this video</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(data?.notViewedStudents ?? []).map((student: VideoViewStudent) => (
                      <div key={student.id} className="flex items-center gap-3 rounded-xl border border-border/70 px-3 py-3">
                        {student.avatar ? (
                          <img src={student.avatar} alt={student.name} className="h-10 w-10 rounded-full object-cover shrink-0" />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-sm font-semibold text-muted-foreground shrink-0">
                            {(student.name || 'S').trim().slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground truncate">{student.name}</p>
                          <p className="text-xs text-muted-foreground truncate">{student.student_id || student.email || 'Student'}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function UploadVideoModal({
  batch,
  onClose,
  onUploaded,
}: {
  batch: Batch;
  onClose: () => void;
  onUploaded: (video: CourseVideo) => void;
}) {
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [stage, setStage] = useState<'idle' | 'preparing' | 'uploading' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const uploadRef = useRef<tus.Upload | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = stage === 'preparing' || stage === 'uploading';

  const handleSubmit = async () => {
    if (!title.trim()) { setError('Title is required'); return; }
    if (!file) { setError('Please select a video file'); return; }
    setStage('preparing'); setError('');
    try {
      const col = await api.getCoachCollection() as { id: string; name: string };
      const auth = await api.getVideoTusAuth({ title: title.trim(), collectionId: col.id }) as {
        videoId: string; libraryId: string; tusEndpoint: string;
        authorizationSignature: string; authorizationExpire: number;
      };
      setStage('uploading');
      await new Promise<void>((resolve, reject) => {
        const upload = new tus.Upload(file, {
          endpoint: auth.tusEndpoint,
          retryDelays: [0, 3000, 6000, 12000],
          chunkSize: 50 * 1024 * 1024,
          metadata: { filetype: file.type || 'video/mp4', title: title.trim(), collection: col.id },
          headers: {
            AuthorizationSignature: auth.authorizationSignature,
            AuthorizationExpire: String(auth.authorizationExpire),
            VideoId: auth.videoId,
            LibraryId: auth.libraryId,
          },
          onProgress(bytesUploaded, bytesTotal) { setProgress(Math.round((bytesUploaded / bytesTotal) * 100)); },
          onSuccess() { resolve(); },
          onError(err) { reject(err); },
        });
        uploadRef.current = upload;
        upload.start();
      });
      onUploaded({
        id: auth.videoId, videoId: auth.videoId, title: title.trim(), bunnyId: auth.videoId,
        playbackUrl: `https://iframe.mediadelivery.net/embed/${auth.libraryId}/${auth.videoId}`,
        thumbnailUrl: `https://vz-${auth.libraryId}.b-cdn.net/${auth.videoId}/thumbnail.jpg`,
        batchId: batch.id, assignedAt: new Date().toISOString(),
      });
      onClose();
    } catch (e) {
      setStage('error');
      setError((e as Error).message ?? 'Upload failed');
    }
  };

  const handleClose = () => { uploadRef.current?.abort(); onClose(); };

  return (
    <div className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={busy ? undefined : handleClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-md" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Add New Video</h2>
            <p className="text-xs text-muted-foreground mt-0.5">This upload will be added to master batch: {batch.name}</p>
          </div>
          <button onClick={handleClose} disabled={busy} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground disabled:opacity-40"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Video Title *</label>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Algebra Lecture 1" disabled={busy}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50" />
          </div>
          <div>
            <label className="text-xs font-medium text-foreground block mb-1.5">Video File *</label>
            <button onClick={() => !busy && fileRef.current?.click()} disabled={busy}
              className="w-full flex flex-col items-center justify-center gap-2 py-7 rounded-xl border-2 border-dashed border-border hover:border-primary/40 hover:bg-primary/5 transition-colors text-muted-foreground disabled:opacity-50">
              <Video className="h-6 w-6" />
              <span className="text-sm">{file ? file.name : 'Click to select video'}</span>
              {file ? <span className="text-xs">{fmtSize(file.size)}</span> : <span className="text-xs">MP4, MOV, MKV, WebM</span>}
            </button>
            <input ref={fileRef} type="file" accept="video/*" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (!f) return; setFile(f); if (!title) setTitle(f.name.replace(/\.[^.]+$/, '')); }} />
          </div>
          {busy && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  {stage === 'preparing' ? 'Preparing…' : 'Uploading to Bunny…'}
                </span>
                {stage === 'uploading' && <span className="font-mono font-semibold text-foreground">{progress}%</span>}
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <div className="h-full bg-primary transition-all duration-200 rounded-full"
                  style={{ width: `${stage === 'preparing' ? 5 : progress}%` }} />
              </div>
            </div>
          )}
          {error && <p className="text-xs text-destructive flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> {error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={handleClose} disabled={busy} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium disabled:opacity-50">Cancel</button>
            <button onClick={() => void handleSubmit()} disabled={busy || !file || !title.trim()}
              className={cn('flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50', PRIMARY_BUTTON_CLASS)}>
              {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> {stage === 'uploading' ? `${progress}%` : '…'}</> : <><Upload className="h-4 w-4" /> Upload</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AssignVideoModal({
  video, batches, masterBatchId, onClose, onAssigned,
}: {
  video: CourseVideo; batches: Batch[]; masterBatchId: string;
  onClose: () => void; onAssigned: (summary: { assigned: string[] }) => void;
}) {
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [existingAssignments, setExistingAssignments] = useState<Array<{ id: string; batchId: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.getVideoAssignments(video.videoId)
      .then(assignments => {
        if (!active) return;
        const norm = (assignments || [])
          .map(a => ({ id: a.id, batchId: a.batchId }))
          .filter((a): a is { id: string; batchId: string } => Boolean(a.id && a.batchId));
        setExistingAssignments(norm);
        setSelectedBatchIds([...new Set(norm.map(a => a.batchId))]);
      })
      .catch(() => { if (!active) return; setExistingAssignments([]); setSelectedBatchIds([]); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [video.videoId]);

  const targetBatches = batches.filter(b => b.id !== masterBatchId);
  const allSelected = targetBatches.length > 0 && selectedBatchIds.length === targetBatches.length;
  const someSelected = selectedBatchIds.length > 0 && !allSelected;
  const existingBatchIdSet = new Set(existingAssignments.map(a => a.batchId));
  const toggleBatch = (id: string) => {
    if (existingBatchIdSet.has(id)) return;
    setSelectedBatchIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  };
  const toggleAll = () => {
    if (allSelected) {
      setSelectedBatchIds(existingAssignments.map(a => a.batchId));
      return;
    }
    setSelectedBatchIds(targetBatches.map(b => b.id));
  };

  const handleAssign = async () => {
    setSaving(true); setError('');
    try {
      const byBatch = new Map(existingAssignments.map(a => [a.batchId, a]));
      const added = selectedBatchIds.filter(id => !byBatch.has(id));
      await Promise.all(added.map(id => api.assignVideoToBatch(video.videoId, { batchId: id })));
      onAssigned({ assigned: added });
      onClose();
    } catch (e) {
      setError((e as Error).message ?? 'Failed to update batch assignments');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={saving ? undefined : onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-lg" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Assign Video To Batch</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{video.title}</p>
          </div>
          <button onClick={onClose} disabled={saving} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground disabled:opacity-40"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : targetBatches.length === 0 ? (
            <p className="text-sm text-muted-foreground">Create another batch first to assign this video elsewhere.</p>
          ) : (
            <div className="space-y-2 max-h-[320px] overflow-y-auto">
              <label className={cn('flex items-center justify-between gap-3 rounded-xl border px-4 py-3',
                allSelected || someSelected ? 'border-primary/30 bg-primary/5' : 'border-border hover:bg-muted/30 cursor-pointer')}>
                <div>
                  <p className="text-sm font-medium text-foreground">Select All</p>
                      <p className="text-xs text-muted-foreground">
                        {allSelected ? `All ${targetBatches.length} batches selected`
                          : someSelected ? `${selectedBatchIds.length} of ${targetBatches.length} batches selected`
                          : `Select all ${targetBatches.length} batches`}
                      </p>
                </div>
                <input ref={(el) => { if (el) el.indeterminate = someSelected; }} type="checkbox"
                  disabled={saving} checked={allSelected} onChange={toggleAll} className="h-4 w-4 accent-primary" />
              </label>
              {targetBatches.map(batch => {
                const checked = selectedBatchIds.includes(batch.id);
                const alreadyAssigned = existingBatchIdSet.has(batch.id);
                return (
                  <label key={batch.id} className={cn('flex items-center justify-between gap-3 rounded-xl border px-4 py-3',
                    checked ? 'border-primary/30 bg-primary/5' : 'border-border hover:bg-muted/30 cursor-pointer')}>
                    <div>
                      <p className="text-sm font-medium text-foreground">{batch.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {alreadyAssigned ? 'Already assigned to this batch' : checked ? 'Will be added to this batch' : 'Not assigned to this batch'}
                      </p>
                    </div>
                    <input type="checkbox" disabled={saving || alreadyAssigned} checked={checked} onChange={() => toggleBatch(batch.id)} className="h-4 w-4 accent-primary" />
                  </label>
                );
              })}
            </div>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={onClose} disabled={saving} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium disabled:opacity-50">Cancel</button>
            <button onClick={() => void handleAssign()} disabled={saving || loading}
              className={cn('flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50', PRIMARY_BUTTON_CLASS)}>
              {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</> : <><CopyPlus className="h-4 w-4" /> Save Changes</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CoachBatchDetailPage() {
  const navigate = useNavigate();
  const { batchId } = useParams<{ batchId: string }>();
  const { user } = useAuthStore();
  const { theme } = useTheme();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [students, setStudents] = useState<User[]>([]);
  const [videos, setVideos] = useState<CourseVideo[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [materialFolders, setMaterialFolders] = useState<MaterialFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingVideos, setLoadingVideos] = useState(true);
  const [loadingMaterials, setLoadingMaterials] = useState(true);
  const [masterBatchId, setMasterBatchId] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [assigningVideo, setAssigningVideo] = useState<CourseVideo | null>(null);
  const [viewingVideo, setViewingVideo] = useState<CourseVideo | null>(null);
  const [videoViews, setVideoViews] = useState<VideoAssignmentViews | null>(null);
  const [loadingVideoViews, setLoadingVideoViews] = useState(false);
  const [playingVideo, setPlayingVideo] = useState<CourseVideo | null>(null);
  const [busyStudentId, setBusyStudentId] = useState<string | null>(null);
  const [busyVideoId, setBusyVideoId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'videos' | 'materials' | 'students' | 'settings'>('videos');
  const [videoSort, setVideoSort] = useState<'date-added' | 'name'>('date-added');
  const [videoSearch, setVideoSearch] = useState('');
  const [materialSearch, setMaterialSearch] = useState('');
  const [openVideoFolder, setOpenVideoFolder] = useState<string | null>(null);
  const [openMaterialFolderId, setOpenMaterialFolderId] = useState<string | null>(null);
  const [settingsWhatsappLink, setSettingsWhatsappLink] = useState('');
  const [settingsError, setSettingsError] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [deletingBatch, setDeletingBatch] = useState(false);
  const [bottomNavVisible, setBottomNavVisible] = useState(true);
  const [toast, setToast] = useState<{ msg: string; type: 'info' | 'error' | 'success' } | null>(null);
  const isDark = theme === 'dark';

  const showToast = useCallback((msg: string, type: 'info' | 'error' | 'success' = 'success') => {
    setToast({ msg, type });
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setMasterBatchId(window.localStorage.getItem(getMasterBatchStorageKey(user?.id)));
  }, [user?.id]);

  const persistMasterBatch = useCallback((nextBatchId: string | null) => {
    setMasterBatchId(nextBatchId);
    if (typeof window === 'undefined') return;
    const key = getMasterBatchStorageKey(user?.id);
    if (nextBatchId) window.localStorage.setItem(key, nextBatchId);
    else window.localStorage.removeItem(key);
  }, [user?.id]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [batchData, studentData] = await Promise.all([
        api.getBatches() as Promise<Batch[]>,
        api.getUsers() as Promise<User[]>,
      ]);
      const resolved = resolveMasterBatchId(batchData, masterBatchId);
      setBatches(sortCoachBatches(batchData, resolved));
      setStudents(studentData.filter(s => s.role === 'student'));
      if (batchId && !batchData.some(b => b.id === batchId)) navigate('/coach-batches', { replace: true });
      if (resolved !== masterBatchId) persistMasterBatch(resolved);
    } catch {
      showToast('Failed to load batch detail', 'error');
    } finally {
      setLoading(false);
    }
  }, [batchId, masterBatchId, navigate, persistMasterBatch, showToast]);

  useEffect(() => { void load(); }, [load]);

  const selectedBatch = useMemo(
    () => (batchId ? batches.find(b => b.id === batchId) ?? null : null),
    [batchId, batches],
  );

  useEffect(() => {
    setSettingsWhatsappLink(selectedBatch?.whatsappGroupLink || '');
    setSettingsError('');
  }, [selectedBatch?.id, selectedBatch?.whatsappGroupLink]);

  const selectedBatchStudents = useMemo(
    () => (!batchId ? [] : students.filter(s => (s.batchIds || []).includes(batchId))),
    [batchId, students],
  );

  const resolvedMasterBatchId = useMemo(
    () => resolveMasterBatchId(batches, masterBatchId),
    [batches, masterBatchId],
  );
  const isSelectedMasterBatch = !!batchId && batchId === resolvedMasterBatchId;
  const isBatchVideoSourceReady = !loading && !!selectedBatch;

  useEffect(() => {
    setOpenVideoFolder(null);
    setOpenMaterialFolderId(null);
  }, [batchId]);

  const uniqueVideos = useMemo(
    () => videos.filter((video, index, arr) => {
      const key = video.videoId || video.bunnyId || video.id;
      return arr.findIndex((v) => (v.videoId || v.bunnyId || v.id) === key) === index;
    }),
    [videos],
  );

  const sortedVideos = useMemo(() => {
    const q = videoSearch.trim().toLowerCase();
    const filtered = q ? uniqueVideos.filter(v => v.title.toLowerCase().includes(q)) : uniqueVideos;
    return [...filtered].sort((a, b) => {
      if (videoSort === 'name') return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      const diff = getVideoAssignedTime(b) - getVideoAssignedTime(a);
      return diff || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    });
  }, [uniqueVideos, videoSearch, videoSort]);

  const videoFolders = useMemo(() => {
    const names = new Set(uniqueVideos.map(getVideoFolderName).filter(Boolean));
    return [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
  }, [uniqueVideos]);

  const visibleVideoFolders = useMemo(() => {
    const q = videoSearch.trim();
    if (q || openVideoFolder || isSelectedMasterBatch) return [];
    return videoFolders;
  }, [isSelectedMasterBatch, openVideoFolder, videoFolders, videoSearch]);

  const visibleVideoItems = useMemo(() => {
    if (videoSearch.trim() || isSelectedMasterBatch) return sortedVideos;
    if (openVideoFolder) return sortedVideos.filter(video => getVideoFolderName(video) === openVideoFolder);
    return sortedVideos.filter(video => !getVideoFolderName(video));
  }, [isSelectedMasterBatch, openVideoFolder, sortedVideos, videoSearch]);

  const visibleMaterials = useMemo(() => {
    const nonVideo = materials.filter((item) => item.mediaType !== 'video' && item.fileType !== 'video');
    return nonVideo.filter((item, index, arr) => {
      const key = item.sourceMaterialId || item.fileUrl || item.signedUrl || item.title;
      return arr.findIndex((m) => (m.sourceMaterialId || m.fileUrl || m.signedUrl || m.title) === key) === index;
    });
  }, [materials]);

  const filteredMaterials = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    const filtered = q ? visibleMaterials.filter((item) => item.title.toLowerCase().includes(q)) : visibleMaterials;
    return [...filtered].sort((a, b) => {
      const aTime = new Date(a.uploadedAt || 0).getTime();
      const bTime = new Date(b.uploadedAt || 0).getTime();
      const diff = (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
      return diff || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    });
  }, [materialSearch, visibleMaterials]);

  const materialFolderById = useMemo(() => {
    return materialFolders.reduce<Record<string, MaterialFolder>>((acc, folder) => {
      acc[folder.id] = folder;
      return acc;
    }, {});
  }, [materialFolders]);

  const materialBreadcrumb = useMemo(() => {
    const crumbs: MaterialFolder[] = [];
    let cursor = openMaterialFolderId ? materialFolderById[openMaterialFolderId] : null;
    while (cursor) {
      crumbs.unshift(cursor);
      cursor = cursor.parentFolderId ? materialFolderById[cursor.parentFolderId] : null;
    }
    return crumbs;
  }, [materialFolderById, openMaterialFolderId]);

  const visibleMaterialFolders = useMemo(() => {
    const q = materialSearch.trim();
    if (q) return [];
    return sortFoldersByName(
      materialFolders.filter(folder => (folder.parentFolderId || null) === openMaterialFolderId),
    );
  }, [materialFolders, materialSearch, openMaterialFolderId]);

  const visibleMaterialItems = useMemo(() => {
    if (materialSearch.trim()) return filteredMaterials;
    return filteredMaterials.filter(material => (material.folderId || null) === openMaterialFolderId);
  }, [filteredMaterials, materialSearch, openMaterialFolderId]);

  useEffect(() => {
    if (!batchId || !isBatchVideoSourceReady) return;
    let active = true;
    setLoadingVideos(true);
    setLoadingMaterials(true);
    setVideos([]);
    setMaterials([]);
    setMaterialFolders([]);
    const applyLibraryVideos = (data: unknown) => {
      if (!active) return;
      setVideos(((data as Array<{
        id: string;
        bunnyId: string;
        title: string;
        videoUrl: string;
        thumbnailUrl: string;
        uploadedAt?: string;
      }>) ?? []).map(video => mapLibraryVideoToCourseVideo(video, batchId)));
    };

    const applyCourseVideos = (data: unknown) => {
      if (!active) return;
      setVideos((data as CourseVideo[]) ?? []);
    };

    const loader = isSelectedMasterBatch
      ? api.getAllLibraryVideosCached(applyLibraryVideos).then(applyLibraryVideos)
      : api.getCourseVideosByBatchCached(batchId, applyCourseVideos).then(applyCourseVideos);

    loader
      .catch(() => { setVideos([]); showToast('Failed to load batch videos', 'error'); })
      .finally(() => { if (active) setLoadingVideos(false); });

    Promise.all([
      api.getMaterials({ batchId }),
      api.getMaterialFolders({ batchId }),
    ])
      .then(([data, folders]) => {
        if (!active) return;
        setMaterials((data as Material[]) ?? []);
        setMaterialFolders((folders as MaterialFolder[]) ?? []);
      })
      .catch(() => {
        if (!active) return;
        setMaterials([]);
        setMaterialFolders([]);
        showToast('Failed to load batch materials', 'error');
      })
      .finally(() => {
        if (active) setLoadingMaterials(false);
      });

    return () => {
      active = false;
    };
  }, [batchId, isBatchVideoSourceReady, isSelectedMasterBatch, showToast]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const d = y - lastY;
      if (y < 80) setBottomNavVisible(true);
      else if (d > 8) setBottomNavVisible(false);
      else if (d < -8) setBottomNavVisible(true);
      lastY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleStudentRemoved = useCallback((studentId: string, tbId: string) => {
    setStudents(prev => prev.map(s => s.id === studentId
      ? { ...s, batchIds: (s.batchIds || []).filter(id => id !== tbId) } : s));
  }, []);

  const handleRemoveStudent = async (student: User) => {
    if (!selectedBatch) return;
    if (!window.confirm(`Remove ${student.name} from ${selectedBatch.name}?`)) return;
    setBusyStudentId(student.id);
    try {
      await api.updateStudent(student.id, { batchIds: (student.batchIds || []).filter(id => id !== selectedBatch.id) });
      handleStudentRemoved(student.id, selectedBatch.id);
      showToast(`${student.name} removed from batch`, 'success');
    } catch (e) {
      showToast((e as Error).message ?? 'Failed to remove student', 'error');
    } finally {
      setBusyStudentId(null);
    }
  };

  const handleUnassignVideo = async (video: CourseVideo) => {
    if (!selectedBatch) return;
    if (!window.confirm(`Remove "${video.title}" from ${selectedBatch.name}?`)) return;
    setBusyVideoId(video.id);
    try {
      await api.deleteVideoAssignment(video.id);
      setVideos(prev => prev.filter(v => v.id !== video.id));
      showToast('Video removed from batch', 'success');
    } catch (e) {
      showToast((e as Error).message ?? 'Failed to remove video', 'error');
    } finally {
      setBusyVideoId(null);
    }
  };

  const handleOpenViewedStudents = async (video: CourseVideo) => {
    if (!selectedBatch) return;
    setViewingVideo(video); setVideoViews(null); setLoadingVideoViews(true);
    try {
      const data = await api.getVideoAssignmentViews(video.id) as VideoAssignmentViews;
      setVideoViews(data);
    } catch {
      setVideoViews({
        assignmentId: video.id,
        batch: { id: selectedBatch.id, name: selectedBatch.name },
        classroomCount: 0, totalViews: 0, viewedStudents: [], notViewedStudents: [],
      });
    } finally {
      setLoadingVideoViews(false);
    }
  };

  const handleSaveSettings = async () => {
    if (!selectedBatch) return;
    if (settingsWhatsappLink.trim()) {
      try {
        const url = new URL(settingsWhatsappLink.trim());
        if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid link');
      } catch { setSettingsError('Please enter a valid WhatsApp group link.'); return; }
    }
    setSavingSettings(true); setSettingsError('');
    try {
      const updates = { whatsappGroupLink: settingsWhatsappLink.trim() || null };
      await api.updateBatch(selectedBatch.id, updates);
      setBatches(prev => prev.map(b => b.id === selectedBatch.id ? { ...b, ...updates } : b));
      showToast('Batch settings updated', 'success');
    } catch (e) {
      setSettingsError((e as Error).message ?? 'Failed to update batch');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDeleteCurrentBatch = async () => {
    if (!selectedBatch) return;
    if (selectedBatch.id === resolvedMasterBatchId) { showToast('Master batch cannot be deleted', 'error'); return; }
    if (!window.confirm(`Delete "${selectedBatch.name}"?`)) return;
    setDeletingBatch(true);
    try {
      await api.deleteBatch(selectedBatch.id);
      if (resolvedMasterBatchId === selectedBatch.id) persistMasterBatch(null);
      showToast(`Batch "${selectedBatch.name}" deleted`, 'success');
      navigate('/coach-batches');
    } catch (e) {
      showToast((e as Error).message ?? 'Failed to delete batch', 'error');
    } finally {
      setDeletingBatch(false);
    }
  };

  const emptyState = (
    <div className="flex flex-col items-center justify-center py-14 text-center bg-card rounded-xl border border-border">
      <Video className="h-10 w-10 text-muted-foreground mb-3" />
      <p className="text-sm font-semibold text-foreground">No videos in this batch</p>
      <p className="text-xs text-muted-foreground mt-1">
        {isSelectedMasterBatch ? 'Upload your first video to the master batch.' : 'Assign videos from the master batch to see them here.'}
      </p>
    </div>
  );

  if (loading || !selectedBatch) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-4 pb-28 md:p-6 md:pb-32">
      <div className="mx-auto max-w-7xl space-y-6">

        {/* ── Header ── */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <button onClick={() => navigate('/coach-batches')}
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-4 w-4" />
              Back To My Batches
            </button>
            <div className="mt-3 flex items-center gap-2">
              <h1 className="text-2xl md:text-3xl font-bold text-foreground">{selectedBatch.name}</h1>
              {isSelectedMasterBatch && (
                <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold uppercase tracking-[0.18em]">Master Batch</span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            {isSelectedMasterBatch && (
              <button onClick={() => setShowUpload(true)}
                className={cn('inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold', PRIMARY_BUTTON_CLASS)}>
                <Upload className="h-4 w-4" />
                Add New Video
              </button>
            )}
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'videos' | 'materials' | 'students' | 'settings')}>
          <div className={cn('rounded-2xl border p-3 mt-2',
            isSelectedMasterBatch ? 'border-primary/50 bg-primary/10 ring-1 ring-primary/20' : 'border-border bg-card')}>

            {/* ── Videos tab ── */}
            <TabsContent value="videos" className="mt-0 space-y-4">
              {loadingVideos ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="space-y-3">
                  {!isSelectedMasterBatch && openVideoFolder && (
                    <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-background/70 px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setOpenVideoFolder(null)}
                        className="text-sm font-semibold text-muted-foreground hover:text-foreground"
                      >
                        Videos
                      </button>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-semibold text-foreground">{openVideoFolder}</span>
                    </div>
                  )}

                  {/* Search / sort bar */}
                  <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-background/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
                      <p className="text-sm font-semibold text-foreground">Total Videos: {uniqueVideos.length}</p>
                      <label className="relative flex-1 sm:max-w-sm">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <input value={videoSearch} onChange={e => setVideoSearch(e.target.value)} placeholder="Search videos"
                          className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <label htmlFor="video-sort" className="text-xs font-medium text-muted-foreground">Sort</label>
                      <select id="video-sort" value={videoSort} onChange={e => setVideoSort(e.target.value as 'date-added' | 'name')}
                        className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30">
                        <option value="date-added">Date Added</option>
                        <option value="name">Name</option>
                      </select>
                    </div>
                  </div>

                  {visibleVideoFolders.map((folderName) => {
                    const count = uniqueVideos.filter(video => getVideoFolderName(video) === folderName).length;
                    return (
                      <button
                        key={folderName}
                        type="button"
                        onClick={() => setOpenVideoFolder(folderName)}
                        className="flex w-full items-center gap-3 rounded-xl border border-border bg-background px-4 py-3 text-left transition-colors hover:bg-muted/30"
                      >
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <FolderOpen className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-foreground">{folderName}</span>
                          <span className="text-xs text-muted-foreground">{count} video{count !== 1 ? 's' : ''}</span>
                        </span>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </button>
                    );
                  })}

                    {uniqueVideos.length === 0 ? emptyState : visibleVideoFolders.length === 0 && visibleVideoItems.length === 0 ? (
                    <div className="rounded-xl border border-border/70 bg-background/70 px-4 py-8 text-center text-sm text-muted-foreground">
                      No videos match your search.
                    </div>
                  ) : visibleVideoItems.map(video => (
                    <article
                      key={video.id}
                      className={cn(
                        'relative overflow-hidden rounded-2xl border p-2.5 shadow-[0_4px_24px_rgba(0,0,0,0.22)] sm:p-6',
                        isDark
                          ? 'border-indigo-950/40 bg-indigo-900 bg-gradient-to-r from-[#17134d] via-[#312E81] to-[#4338CA]'
                          : 'border-emerald-900/30 bg-emerald-600 bg-gradient-to-r from-[#064E3B] via-[#059669] to-[#10B981]',
                      )}
                    >
                      {/* ── Decorative overlay ── */}
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                        {/* Sheen: top-left diagonal light sweep */}
                        <div className="absolute inset-0 bg-[linear-gradient(135deg,_rgba(255,255,255,0.13)_0%,_rgba(255,255,255,0.03)_38%,_rgba(255,255,255,0)_70%)]" />
                        {/* Diagonal light bands */}
                        <div className="absolute -left-10 top-0 h-12 w-[135%] rotate-[8deg] bg-white/[0.06]" />
                        <div className="absolute -left-12 top-7 h-6 w-[130%] rotate-[8deg] bg-white/[0.04]" />
                        {/* Rings */}
                        <div className="absolute -right-16 -top-28 h-56 w-56 rounded-full border-[34px] border-white/[0.07]" />
                        <div className="absolute right-8 -top-10 h-36 w-36 rounded-full border-[22px] border-white/[0.05]" />
                        <div className="absolute -left-10 -bottom-10 h-40 w-40 rounded-full border-[20px] border-white/[0.05]" />
                        {/* Floating dots */}
                        <div className="absolute left-[22%] top-[28%] h-2.5 w-2.5 rounded-full bg-white/[0.16]" />
                        <div className="absolute left-[29%] top-[55%] h-2 w-2 rounded-full bg-white/[0.12]" />
                        <div className="absolute left-[18%] top-[68%] h-1.5 w-1.5 rounded-full bg-white/[0.10]" />
                        <div className="absolute left-[33%] top-[22%] h-1.5 w-1.5 rounded-full bg-white/[0.10]" />
                      </div>

                      {/* ── Card content ── */}
                      <div
                        role="button" tabIndex={0}
                        onClick={() => setPlayingVideo(video)}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPlayingVideo(video); } }}
                        className="relative z-10 flex w-full min-w-0 items-start gap-2.5 sm:items-center sm:gap-4"
                      >
                        {/* Thumbnail */}
                        <div className={cn(
                          'h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg sm:h-20 sm:w-20 sm:rounded-xl',
                          'border border-white/30 bg-white/10',
                        )}>
                          <img
                            src={VIDEO_CARD_THUMBNAIL}
                            alt={`${video.title} thumbnail`}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        </div>

                        {/* Title + actions */}
                        <div className="min-w-0 flex flex-1 flex-col">
                          <p className="line-clamp-2 text-sm font-semibold leading-5 text-white sm:text-lg sm:leading-6">
                            {video.title}
                          </p>

                          <div
                            className="mt-2 flex flex-wrap gap-1.5 sm:mt-3 sm:justify-end sm:gap-3"
                            onClick={e => e.stopPropagation()}
                          >
                            {!isSelectedMasterBatch && (
                              <button type="button" onClick={() => void handleOpenViewedStudents(video)}
                                className="flex h-8 items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-2.5 text-xs text-white backdrop-blur-sm sm:h-10 sm:gap-2 sm:px-4 sm:text-sm">
                                <Eye className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                                View
                              </button>
                            )}

                            {isSelectedMasterBatch && (
                              <button type="button" onClick={() => setAssigningVideo(video)}
                                className="flex h-8 items-center gap-1.5 rounded-full bg-white/20 px-2.5 text-xs font-medium text-white ring-1 ring-white/30 shadow-lg backdrop-blur-sm sm:h-10 sm:gap-2 sm:px-4 sm:text-sm">
                                <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                                Assign
                              </button>
                            )}

                            {!isSelectedMasterBatch && (
                              <button type="button" disabled={busyVideoId === video.id}
                                onClick={() => void handleUnassignVideo(video)}
                                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-sm disabled:opacity-50 sm:h-10 sm:w-10">
                                {busyVideoId === video.id
                                  ? <Loader2 className="h-3.5 w-3.5 animate-spin sm:h-4 sm:w-4" />
                                  : <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </TabsContent>

            {/* ── Material tab ── */}
            <TabsContent value="materials" className="mt-0 space-y-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-background/70 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setOpenMaterialFolderId(null)}
                    className={cn('text-sm font-semibold', openMaterialFolderId ? 'text-muted-foreground hover:text-foreground' : 'text-foreground')}
                  >
                    Material
                  </button>
                  {materialBreadcrumb.map(folder => (
                    <span key={folder.id} className="flex items-center gap-2">
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      <button
                        type="button"
                        onClick={() => setOpenMaterialFolderId(folder.id)}
                        className={cn('text-sm font-semibold', openMaterialFolderId === folder.id ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
                      >
                        {folder.name}
                      </button>
                    </span>
                  ))}
                </div>

                <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-background/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm font-semibold text-foreground">Total Material: {visibleMaterials.length}</p>
                  <label className="relative w-full sm:max-w-sm">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      value={materialSearch}
                      onChange={e => setMaterialSearch(e.target.value)}
                      placeholder="Search material"
                      className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </label>
                </div>

                {loadingMaterials ? (
                  <div className="flex items-center justify-center py-10">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : visibleMaterialFolders.length === 0 && visibleMaterialItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-background/70 px-4 py-8 text-center text-sm text-muted-foreground">
                    {visibleMaterials.length === 0 ? 'No material in this batch.' : 'No material matches your search.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {visibleMaterialFolders.map(folder => {
                      const itemCount = visibleMaterials.filter(material => material.folderId === folder.id).length;
                      const childCount = materialFolders.filter(child => child.parentFolderId === folder.id).length;
                      return (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => setOpenMaterialFolderId(folder.id)}
                          className="flex w-full items-center gap-3 rounded-xl border border-border bg-background px-4 py-3 text-left transition-colors hover:bg-muted/30"
                        >
                          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <FolderOpen className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-foreground">{folder.name}</span>
                            <span className="text-xs text-muted-foreground">{itemCount + childCount} item{itemCount + childCount !== 1 ? 's' : ''}</span>
                          </span>
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        </button>
                      );
                    })}
                    {visibleMaterialItems.map((material) => (
                      <a
                        key={material.id}
                        href={material.signedUrl || material.fileUrl || '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-3 rounded-xl border border-border bg-background px-4 py-3 transition-colors hover:bg-muted/30"
                      >
                        <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <FileText className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">{material.title}</p>
                          <p className="text-xs text-muted-foreground">{material.fileType?.toUpperCase() || 'FILE'}</p>
                        </div>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* ── Students tab ── */}
            <TabsContent value="students" className="mt-0 space-y-3 ">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Student Management</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Manage students in this batch from this page.</p>
              </div>
              <div className="rounded-xl border border-border overflow-hidden">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,70px)_auto] gap-1 px-2 py-2 bg-muted/40 text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <span>Name</span><span className="text-right pr-1">ID</span><span className="text-right">Action</span>
                </div>
                {selectedBatchStudents.length === 0 ? (
                  <div className="px-2 py-8 text-center text-sm text-muted-foreground">No students assigned to this batch yet.</div>
                ) : selectedBatchStudents.map(student => (
                  <div key={student.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,50px)_auto] gap-1 items-center px-2 py-2 border-t border-border">
                    <div className="min-w-0 flex items-center gap-1">
                      <ProfileAvatar src={resolveStudentAvatar(student)} name={student.name} className="h-7 w-7 shrink-0" fallbackClassName="text-xs" />
                      <div className="min-w-0">
                        <p className="text-[8px] sm:text-xs font-medium text-foreground truncate">{student.name}</p>
                        <p className="text-[7px] text-muted-foreground truncate">{student.email || student.phone || 'No contact info'}</p>
                      </div>
                    </div>
                    <p className="text-[8px] sm:text-xs text-foreground truncate text-right pr-1">{student.student_id || 'N/A'}</p>
                    <div className="flex justify-end">
                      <button onClick={() => void handleRemoveStudent(student)} disabled={busyStudentId === student.id}
                        className={cn('inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50', DANGER_BUTTON_CLASS)}>
                        {busyStudentId === student.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserMinus className="h-3.5 w-3.5" />}
                        <span className="hidden sm:inline">Remove</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </TabsContent>

            {/* ── Settings tab ── */}
            <TabsContent value="settings" className="mt-0 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Batch Settings</h3>
                <p className="text-xs text-muted-foreground mt-1">Only batch settings are shown here, without the main dashboard navbar.</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">Batch Name</label>
                    <input value={selectedBatch.name} readOnly
                      className="w-full cursor-not-allowed rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground focus:outline-none" />
                    {isSelectedMasterBatch && (
                      <p className="text-xs text-muted-foreground">Master batch name is fixed and cannot be changed.</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">WhatsApp Group Link</label>
                    <input value={settingsWhatsappLink} onChange={e => setSettingsWhatsappLink(e.target.value)}
                      placeholder="https://chat.whatsapp.com/..."
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
                  </div>
                  {settingsError && <p className="text-xs text-destructive bg-destructive/10 px-3 py-2 rounded-lg">{settingsError}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => void handleSaveSettings()} disabled={savingSettings}
                      className={cn('inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50', PRIMARY_BUTTON_CLASS)}>
                      {savingSettings ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      Save Changes
                    </button>
                    {!isSelectedMasterBatch && (
                      <button onClick={() => void handleDeleteCurrentBatch()} disabled={deletingBatch}
                        className={cn('inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50', DANGER_BUTTON_CLASS)}>
                        {deletingBatch ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                        Delete Batch
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </TabsContent>
          </div>

          {/* ── Bottom tab bar ── */}
          <div className={cn(
            'fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-2 transition-transform duration-300',
            bottomNavVisible ? 'translate-y-2' : 'translate-y-[120%]',
          )}>
            <TabsList className="grid h-auto w-full max-w-md grid-cols-4 rounded-2xl border border-primary/20 bg-background/90 p-1.5 shadow-2xl backdrop-blur-xl">
              <TabsTrigger value="videos"
                className="flex flex-col gap-1 rounded-xl py-3 text-xs sm:text-sm text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <Video className="h-4 w-4" /><span>Video</span>
              </TabsTrigger>
              <TabsTrigger value="materials"
                className="flex flex-col gap-1 rounded-xl py-3 text-xs sm:text-sm text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <FileText className="h-4 w-4" /><span>Material</span>
              </TabsTrigger>
              <TabsTrigger value="students"
                className="flex flex-col gap-1 rounded-xl py-3 text-xs sm:text-sm text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <Users className="h-4 w-4" /><span>Student</span>
              </TabsTrigger>
              <TabsTrigger value="settings"
                className="flex flex-col gap-1 rounded-xl py-3 text-xs sm:text-sm text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <Settings className="h-4 w-4" /><span>Setting</span>
              </TabsTrigger>
            </TabsList>
          </div>
        </Tabs>
      </div>

      {showUpload && isSelectedMasterBatch && (
        <UploadVideoModal batch={selectedBatch} onClose={() => setShowUpload(false)}
          onUploaded={video => { setVideos(prev => [video, ...prev]); showToast('Video uploaded to master batch', 'success'); }} />
      )}

      {assigningVideo && resolvedMasterBatchId && (
        <AssignVideoModal video={assigningVideo} batches={batches} masterBatchId={resolvedMasterBatchId}
          onClose={() => setAssigningVideo(null)}
          onAssigned={({ assigned }) => {
            const changes = [];
            if (assigned.length) changes.push(`added to ${assigned.length} batch${assigned.length === 1 ? '' : 'es'}`);
            showToast(changes.length ? `Video ${changes.join(' and ')}` : 'No batch changes made', 'success');
          }} />
      )}

      <ViewedStudentsModal video={viewingVideo} loading={loadingVideoViews} data={videoViews}
        onClose={() => { setViewingVideo(null); setVideoViews(null); setLoadingVideoViews(false); }} />

      {playingVideo && user && (
        <SecureVideoPlayer id={playingVideo.id} title={playingVideo.title} streamUrl={playingVideo.playbackUrl}
          videoId={playingVideo.videoId} localRecord={null} userId={user.id}
          watermarkText={user.email || user.id} onClose={() => setPlayingVideo(null)} />
      )}

      {toast && <Toast msg={toast.msg} type={toast.type} />}
    </div>
  );
}
