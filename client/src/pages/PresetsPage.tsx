import { useEffect, useState, useRef, useCallback } from 'react';
import {
  BookCopy, Plus, Trash2, Pencil, X, Loader2, FolderPlus, Video,
  ChevronRight, ArrowLeft, GripVertical, Check, AlertTriangle, Folder,
  Play, Search, FolderOpen, Layers, MoreHorizontal, ChevronDown,
  FileText, FileVideo, File, Download, BookmarkPlus,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type { Preset, PresetFolder, PresetVideo, PresetMaterial, VideoFile, VideoListResponse, Batch } from '@/types';

/* ─── Helpers ─────────────────────────────────────────────────────────────── */
function Toast({ msg, type = 'info' }: { msg: string; type?: 'info' | 'error' | 'success' }) {
  return (
    <div className={cn(
      'fixed bottom-6 right-6 z-[100] px-4 py-3 text-sm font-medium rounded-xl shadow-2xl animate-fade-in flex items-center gap-2 max-w-xs',
      type === 'error' ? 'bg-destructive text-destructive-foreground' : 'bg-card border border-border text-foreground',
    )}>
      {type !== 'error' && <div className={cn('h-2 w-2 rounded-full shrink-0', type === 'success' ? 'bg-green-500' : 'bg-primary')} />}
      {msg}
    </div>
  );
}

/* ─── Material file icon ──────────────────────────────────────────────────── */
function MatFileIcon({ url, className }: { url?: string; className?: string }) {
  const ext = url?.split('.').pop()?.toLowerCase() ?? '';
  const cls = cn('shrink-0', className);
  if (['mp4','webm','mov'].includes(ext)) return <FileVideo className={cn(cls,'text-purple-500')} />;
  if (ext === 'pdf')                      return <FileText  className={cn(cls,'text-red-500')} />;
  if (['doc','docx'].includes(ext))       return <FileText  className={cn(cls,'text-blue-500')} />;
  if (['ppt','pptx'].includes(ext))       return <FileText  className={cn(cls,'text-orange-500')} />;
  return <File className={cn(cls,'text-muted-foreground')} />;
}

/* ─── FTP Material Picker Modal ───────────────────────────────────────────── */
interface FtpEntry { key: string; name: string; url: string; type: 'file' | 'folder'; path?: string; ext?: string; }

function MaterialPickerModal({
  presetId, onClose, onAdded,
}: {
  presetId: string;
  onClose: () => void;
  onAdded: (m: PresetMaterial) => void;
}) {
  const [items,    setItems]    = useState<FtpEntry[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [path,     setPath]     = useState('');
  const [search,   setSearch]   = useState('');
  const [adding,   setAdding]   = useState<string | null>(null);
  const [error,    setError]    = useState('');

  const loadPath = async (p: string) => {
    setLoading(true); setError('');
    try {
      const d = await api.ftpList(p) as any;
      const folders: FtpEntry[] = (d.folders || []).map((f: any) => ({
        key: f.key, name: f.name, url: f.url || '', type: 'folder', path: f.path,
      }));
      const files: FtpEntry[] = (d.files || []).map((f: any) => ({
        key: f.key, name: f.name, url: f.url || '', type: 'file', ext: f.ext,
      }));
      setItems([...folders, ...files]);
      setPath(p);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  };

  useEffect(() => { loadPath(''); }, []); // eslint-disable-line

  const handleAdd = async (item: FtpEntry) => {
    setAdding(item.key); setError('');
    try {
      const result = await api.addPresetMaterial(presetId, {
        fileKey: item.key, fileUrl: item.url, title: item.name,
      }) as PresetMaterial;
      onAdded(result);
    } catch (e) {
      const msg = (e as Error).message ?? 'Failed';
      if (msg.includes('already in preset')) setError('This material is already in the preset');
      else setError(msg);
    } finally { setAdding(null); }
  };

  const goUp = () => {
    const parts = path.replace(/\/$/, '').split('/'); parts.pop(); loadPath(parts.join('/'));
  };

  const filtered = items.filter(i => !search || i.name.toLowerCase().includes(search.toLowerCase()));
  const folders  = filtered.filter(i => i.type === 'folder');
  const files    = filtered.filter(i => i.type === 'file');

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-2xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
          <div>
            <h2 className="text-base font-bold text-foreground">Add Material from Library</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Browse your FTP materials and add them to this preset</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>

        <div className="px-5 pt-4 pb-3 border-b border-border/50 space-y-3 shrink-0">
          {path && (
            <div className="flex items-center gap-2">
              <button onClick={goUp} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
              <span className="text-xs text-muted-foreground font-mono truncate">/{path}</span>
            </div>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search files…"
              className="pl-9 pr-8 py-2 w-full rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
            {search && <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-1 min-h-0">
          {error && <p className="text-xs text-destructive mb-3 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</p>}
          {loading ? (
            <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : (
            <>
              {folders.map(f => (
                <button key={f.key} onClick={() => loadPath(f.path || f.key)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted text-left group">
                  <Folder className="h-5 w-5 text-amber-500 shrink-0" />
                  <span className="flex-1 text-sm font-medium text-foreground truncate">{f.name}</span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 shrink-0" />
                </button>
              ))}
              {files.map(f => (
                <div key={f.key} className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/60 group">
                  <MatFileIcon url={f.url} className="h-5 w-5" />
                  <span className="flex-1 text-sm font-medium text-foreground truncate">{f.name}</span>
                  <button
                    onClick={() => handleAdd(f)}
                    disabled={!!adding}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 disabled:opacity-50 shrink-0"
                  >
                    {adding === f.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                    Add
                  </button>
                </div>
              ))}
              {!loading && folders.length === 0 && files.length === 0 && (
                <div className="text-center py-10 text-muted-foreground text-sm">
                  {search ? 'No results found' : 'This folder is empty'}
                </div>
              )}
            </>
          )}
        </div>

        <div className="p-4 border-t border-border shrink-0">
          <button onClick={onClose} className="w-full py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium hover:bg-muted/80">Done</button>
        </div>
      </div>
    </div>
  );
}

/* ─── Video picker modal (browse Bunny library) ──────────────────────────── */
function VideoPickerModal({
  presetId, folderId, folderName, onClose, onAdded,
}: {
  presetId: string;
  folderId: string | null;
  folderName?: string;
  onClose: () => void;
  onAdded: (v: PresetVideo) => void;
}) {
  const [data,    setData]    = useState<VideoListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search,  setSearch]  = useState('');
  const [curFolder, setCurFolder] = useState<string | null>(null);
  const [adding,  setAdding]  = useState<string | null>(null);
  const [error,   setError]   = useState('');

  const load = useCallback(async (fid: string | null) => {
    setLoading(true);
    try {
      const res = await api.getVideos(fid) as VideoListResponse;
      setData(res); setCurFolder(fid);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(null); }, []); // eslint-disable-line

  const handleAdd = async (v: VideoFile) => {
    setAdding(v.id);
    try {
      const result = await api.addPresetVideo(presetId, {
        videoId: v.id,
        videoTitle: v.title,
        thumbnailUrl: v.thumbnailUrl,
        videoUrl: v.videoUrl,
        folderId: folderId || null,
      }) as PresetVideo;
      onAdded(result);
    } catch (e) {
      const msg = (e as Error).message ?? 'Failed';
      if (msg.includes('already in preset')) setError('This video is already in the preset');
      else setError(msg);
    } finally { setAdding(null); }
  };

  const folders = (data?.folders ?? []).filter(f => !search || f.name.toLowerCase().includes(search.toLowerCase()));
  const videos  = (curFolder ? (data?.videos ?? []).filter(v => v.folderId === curFolder) : (data?.videos ?? []))
    .filter(v => !search || v.title.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-2xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
          <div>
            <h2 className="text-base font-bold text-foreground">Add Video from Library</h2>
            {folderName && <p className="text-xs text-muted-foreground mt-0.5">Will be added to folder: {folderName}</p>}
            {!folderName && <p className="text-xs text-muted-foreground mt-0.5">Will be added to preset root (no folder)</p>}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>

        {/* Breadcrumb & search */}
        <div className="px-5 pt-4 pb-3 border-b border-border/50 space-y-3 shrink-0">
          {curFolder && (
            <button onClick={() => load(null)} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Collections
            </button>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…"
              className="pl-9 pr-8 py-2 w-full rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
            {search && <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {error && <p className="text-xs text-destructive mb-3 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</p>}

          {loading ? (
            <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : (
            <div className="space-y-1">
              {/* Collections */}
              {!curFolder && folders.map(f => (
                <button key={f.id} onClick={() => load(f.id)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted text-left group">
                  <Folder className="h-5 w-5 text-amber-500 shrink-0" />
                  <span className="flex-1 text-sm font-medium text-foreground truncate">{f.name}</span>
                  <span className="text-xs text-muted-foreground">{f.videoCount} videos</span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 shrink-0" />
                </button>
              ))}
              {/* Videos */}
              {videos.map(v => (
                <div key={v.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/60 group">
                  <div className="h-10 w-16 rounded-md overflow-hidden bg-gradient-to-br from-sky-400 to-blue-600 shrink-0">
                    {v.thumbnailUrl && <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />}
                  </div>
                  <span className="flex-1 text-sm font-medium text-foreground truncate">{v.title}</span>
                  <button
                    onClick={() => handleAdd(v)}
                    disabled={!!adding}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 disabled:opacity-50 shrink-0"
                  >
                    {adding === v.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                    Add
                  </button>
                </div>
              ))}
              {!loading && folders.length === 0 && videos.length === 0 && (
                <div className="text-center py-10 text-muted-foreground text-sm">
                  {search ? 'No results found' : 'No videos in library'}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-border shrink-0">
          <button onClick={onClose} className="w-full py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium hover:bg-muted/80">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Apply Preset to Batch Modal ────────────────────────────────────────── */
function ApplyPresetModal({ preset, onClose, onApplied }: {
  preset: Preset; onClose: () => void; onApplied: (result: { assigned: number; skipped: number }) => void;
}) {
  const [batches, setBatches]   = useState<Batch[]>([]);
  const [batchId, setBatchId]   = useState('');
  const [subject, setSubject]   = useState('');
  const [applying, setApplying] = useState(false);
  const [error,    setError]    = useState('');

  useEffect(() => {
    api.getBatches().then((b: unknown) => {
      const arr = b as Batch[];
      setBatches(arr);
      if (arr.length) setBatchId(arr[0].id);
    }).catch(() => {});
  }, []);

  const handleApply = async () => {
    if (!batchId) { setError('Select a batch'); return; }
    setApplying(true); setError('');
    try {
      const result = await api.applyPresetToBatch(preset.id, { batchId, subjectName: subject.trim() }) as { assigned: number; skipped: number };
      // Also assign preset materials to batch
      if (preset.materials && preset.materials.length > 0) {
        try {
          await api.bulkAssignMaterialsToBatch({
            batchId,
            items: preset.materials.map(m => ({ fileKey: m.fileKey, fileUrl: m.fileUrl, title: m.title })),
          });
        } catch { /* non-fatal: materials assignment may partially fail */ }
      }
      onApplied(result);
      onClose();
    } catch (e) { setError((e as Error).message ?? 'Failed'); }
    finally { setApplying(false); }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-sm" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Apply Preset to Batch</h2>
            <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-[220px]">{preset.name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-sm text-muted-foreground">
            All videos from this preset will be assigned to the selected batch. Already-assigned videos will be skipped.
          </p>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Batch *</label>
            <select value={batchId} onChange={e => setBatchId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
              {batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Subject tag (optional)</label>
            <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. C Programming"
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          {error && <p className="text-xs text-destructive flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleApply} disabled={applying || !batchId}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {applying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {applying ? 'Applying…' : 'Apply Preset'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Draggable Video Row ─────────────────────────────────────────────────── */
function DraggableVideoRow({ pv, canEdit, onRemove, onMove, allFolders, onDragStart, onDragOver, onDrop, isDragOver }: {
  pv: PresetVideo;
  canEdit: boolean;
  onRemove: () => void;
  onMove: (folderId: string | null) => void;
  allFolders: PresetFolder[];
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  isDragOver: boolean;
}) {
  const [showMove, setShowMove] = useState(false);
  const moveRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showMove) return;
    const h = (e: MouseEvent) => { if (moveRef.current && !moveRef.current.contains(e.target as Node)) setShowMove(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, [showMove]);

  return (
    <div
      draggable={canEdit}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={cn(
        'flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors group',
        isDragOver ? 'bg-primary/10 border-2 border-primary/30 border-dashed' : 'hover:bg-muted/50',
        canEdit && 'cursor-grab active:cursor-grabbing'
      )}
    >
      {canEdit && <GripVertical className="h-4 w-4 text-muted-foreground shrink-0 opacity-40 group-hover:opacity-100" />}
      <div className="h-9 w-14 rounded-md overflow-hidden bg-gradient-to-br from-sky-400 to-blue-600 shrink-0">
        {pv.thumbnailUrl && <img src={pv.thumbnailUrl} alt={pv.videoTitle} className="w-full h-full object-cover" />}
      </div>
      <span className="flex-1 text-sm font-medium text-foreground truncate">{pv.videoTitle}</span>
      {canEdit && (
        <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
          {/* Move to folder */}
          {allFolders.length > 0 && (
            <div ref={moveRef} className="relative">
              <button onClick={() => setShowMove(v => !v)}
                className="flex items-center gap-1 px-2 py-1 rounded text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
                <FolderOpen className="h-3.5 w-3.5" />
                <ChevronDown className="h-3 w-3" />
              </button>
              {showMove && (
                <div className="absolute right-0 top-7 bg-card border border-border rounded-xl shadow-xl py-1 min-w-[150px] z-30">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase px-3 py-1">Move to…</p>
                  <button onClick={() => { onMove(null); setShowMove(false); }}
                    className={cn('flex items-center gap-2 w-full px-3 py-2 text-xs hover:bg-muted', !pv.folderId && 'text-primary font-semibold')}>
                    No folder (root)
                  </button>
                  {allFolders.map(f => (
                    <button key={f.id} onClick={() => { onMove(f.id); setShowMove(false); }}
                      className={cn('flex items-center gap-2 w-full px-3 py-2 text-xs hover:bg-muted', pv.folderId === f.id && 'text-primary font-semibold')}>
                      <Folder className="h-3 w-3 text-amber-500" /> {f.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <button onClick={onRemove} className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

/* ─── Preset Editor ──────────────────────────────────────────────────────── */
function PresetEditor({ preset: initialPreset, onBack, onUpdated, showToast }: {
  preset: Preset;
  onBack: () => void;
  onUpdated: (p: Preset) => void;
  showToast: (msg: string, type?: 'info' | 'error' | 'success') => void;
}) {
  const { user } = useAuthStore();
  const [preset,    setPreset]    = useState<Preset>(initialPreset);
  const [loading,   setLoading]   = useState(false);

  // Edit name
  const [editingName, setEditingName] = useState(false);
  const [newName,      setNewName]    = useState(preset.name);

  // Folder actions
  const [addFolderOpen,    setAddFolderOpen]    = useState(false);
  const [newFolderName,    setNewFolderName]    = useState('');
  const [editingFolder,    setEditingFolder]    = useState<PresetFolder | null>(null);
  const [editFolderName,   setEditFolderName]   = useState('');
  const [deletingFolderId, setDeletingFolderId] = useState<string | null>(null);

  // Video picker
  const [pickerOpen,   setPickerOpen]   = useState(false);
  const [pickerFolder, setPickerFolder] = useState<{ id: string | null; name?: string } | null>(null);

  // Drag
  const dragItem = useRef<{ type: 'folder' | 'video'; id: string } | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Material picker
  const [matPickerOpen, setMatPickerOpen] = useState(false);

  // Apply modal
  const [showApply, setShowApply] = useState(false);

  const canEdit = user?.role === 'super_admin' || preset.createdBy === user?.uid;

  const reload = async () => {
    setLoading(true);
    try {
      const p = await api.getPreset(preset.id) as Preset;
      setPreset(p); onUpdated(p);
    } finally { setLoading(false); }
  };

  // Rename preset
  const handleRenameSave = async () => {
    if (!newName.trim() || newName === preset.name) { setEditingName(false); return; }
    try {
      await api.updatePreset(preset.id, { name: newName.trim() });
      setPreset(p => ({ ...p, name: newName.trim() }));
      onUpdated({ ...preset, name: newName.trim() });
      showToast('Preset renamed', 'success');
    } catch (e) { showToast((e as Error).message, 'error'); }
    setEditingName(false);
  };

  // Add folder
  const handleAddFolder = async () => {
    if (!newFolderName.trim()) return;
    try {
      await api.addPresetFolder(preset.id, { name: newFolderName.trim() });
      showToast('Folder added', 'success');
      setNewFolderName(''); setAddFolderOpen(false);
      reload();
    } catch (e) { showToast((e as Error).message, 'error'); }
  };

  // Rename folder
  const handleRenameFolder = async () => {
    if (!editingFolder || !editFolderName.trim()) return;
    try {
      await api.renamePresetFolder(preset.id, editingFolder.id, editFolderName.trim());
      showToast('Folder renamed', 'success');
      setEditingFolder(null);
      reload();
    } catch (e) { showToast((e as Error).message, 'error'); }
  };

  // Delete folder
  const handleDeleteFolder = async (folderId: string) => {
    setDeletingFolderId(folderId);
    try {
      await api.deletePresetFolder(preset.id, folderId);
      showToast('Folder deleted (videos moved to root)', 'success');
      reload();
    } catch (e) { showToast((e as Error).message, 'error'); }
    finally { setDeletingFolderId(null); }
  };

  // Remove video
  const handleRemoveVideo = async (pvId: string) => {
    try {
      await api.removePresetVideo(preset.id, pvId);
      showToast('Video removed', 'success');
      reload();
    } catch (e) { showToast((e as Error).message, 'error'); }
  };

  // Remove material from preset
  const handleRemoveMaterial = async (pmId: string) => {
    try {
      await api.removePresetMaterial(preset.id, pmId);
      setPreset(p => ({ ...p, materials: (p.materials || []).filter(m => m.id !== pmId) }));
      showToast('Material removed', 'success');
    } catch (e) { showToast((e as Error).message, 'error'); }
  };

  // Move video to folder
  const handleMoveVideo = async (pvId: string, folderId: string | null) => {
    try {
      await api.movePresetVideo(preset.id, pvId, folderId);
      reload();
    } catch (e) { showToast((e as Error).message, 'error'); }
  };

  // Drag and drop folders
  const handleFolderDrop = async (targetId: string) => {
    if (!dragItem.current || dragItem.current.id === targetId) return;
    const folders = [...(preset.folders || [])];
    const fromIdx = folders.findIndex(f => f.id === dragItem.current!.id);
    const toIdx   = folders.findIndex(f => f.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    const reordered = [...folders];
    const [moved]   = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);

    const updates = reordered.map((f, i) => ({ id: f.id, orderIndex: i }));
    setPreset(p => ({ ...p, folders: reordered.map((f, i) => ({ ...f, orderIndex: i })) }));
    setDragOverId(null);
    try {
      await api.reorderPreset(preset.id, { folders: updates, videos: [] });
    } catch (e) { showToast((e as Error).message, 'error'); reload(); }
  };

  // Drag and drop videos within a section
  const handleVideoDrop = async (targetPvId: string, inFolderId: string | null) => {
    if (!dragItem.current || dragItem.current.id === targetPvId) return;
    const videos     = [...(preset.videos || [])];
    const sectionVids = videos.filter(v => (v.folderId ?? null) === inFolderId);
    const fromIdx    = sectionVids.findIndex(v => v.id === dragItem.current!.id);
    const toIdx      = sectionVids.findIndex(v => v.id === targetPvId);
    if (fromIdx === -1 || toIdx === -1) return;

    const reordered = [...sectionVids];
    const [moved]   = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);

    const updates = reordered.map((v, i) => ({ id: v.id, orderIndex: i, folderId: v.folderId }));
    const newVideos = videos.map(v => {
      const match = updates.find(u => u.id === v.id);
      return match ? { ...v, orderIndex: match.orderIndex } : v;
    });
    setPreset(p => ({ ...p, videos: newVideos }));
    setDragOverId(null);
    try {
      await api.reorderPreset(preset.id, { folders: [], videos: updates });
    } catch (e) { showToast((e as Error).message, 'error'); reload(); }
  };

  const folders = (preset.folders || []).sort((a, b) => a.orderIndex - b.orderIndex);
  const rootVideos = (preset.videos || []).filter(v => !v.folderId).sort((a, b) => a.orderIndex - b.orderIndex);
  const videosInFolder = (fid: string) =>
    (preset.videos || []).filter(v => v.folderId === fid).sort((a, b) => a.orderIndex - b.orderIndex);
  const totalVideos = (preset.videos || []).length;

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="h-4 w-4" /> Presets
        </button>
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {editingName ? (
            <div className="flex items-center gap-2 flex-1">
              <input
                autoFocus
                value={newName}
                onChange={e => setNewName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleRenameSave(); if (e.key === 'Escape') setEditingName(false); }}
                className="flex-1 px-2 py-1 rounded border border-border bg-background text-foreground font-bold text-xl focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <button onClick={handleRenameSave} className="p-1.5 rounded-lg bg-primary text-primary-foreground hover:opacity-90"><Check className="h-4 w-4" /></button>
              <button onClick={() => setEditingName(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-foreground truncate">{preset.name}</h1>
              {canEdit && (
                <button onClick={() => { setNewName(preset.name); setEditingName(true); }}
                  className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground opacity-60 hover:opacity-100">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-muted-foreground bg-muted px-2.5 py-1 rounded-full">
            {totalVideos} video{totalVideos !== 1 ? 's' : ''}
          </span>
          {(preset.materials || []).length > 0 && (
            <span className="text-xs text-muted-foreground bg-blue-500/10 text-blue-600 px-2.5 py-1 rounded-full">
              {(preset.materials || []).length} material{(preset.materials || []).length !== 1 ? 's' : ''}
            </span>
          )}
          <button
            onClick={() => setShowApply(true)}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90"
          >
            <Check className="h-4 w-4" /> Apply to Batch
          </button>
          {canEdit && (
            <button
              onClick={() => { setPickerFolder({ id: null }); setPickerOpen(true); }}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted text-foreground text-sm font-medium hover:bg-muted/80"
            >
              <Plus className="h-4 w-4" /> Add Video
            </button>
          )}
          {canEdit && (
            <button
              onClick={() => setMatPickerOpen(true)}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted text-foreground text-sm font-medium hover:bg-muted/80"
            >
              <FileText className="h-4 w-4" /> Add Material
            </button>
          )}
          {canEdit && (
            <button
              onClick={() => setAddFolderOpen(true)}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted text-foreground text-sm font-medium hover:bg-muted/80"
            >
              <FolderPlus className="h-4 w-4" /> Add Folder
            </button>
          )}
        </div>
      </div>

      {/* Add folder inline form */}
      {addFolderOpen && (
        <div className="mb-4 flex items-center gap-2 p-3 bg-muted/50 rounded-xl border border-border">
          <FolderPlus className="h-4 w-4 text-muted-foreground shrink-0" />
          <input
            autoFocus
            value={newFolderName}
            onChange={e => setNewFolderName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleAddFolder(); if (e.key === 'Escape') { setAddFolderOpen(false); setNewFolderName(''); } }}
            placeholder="Folder name…"
            className="flex-1 px-3 py-1.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <button onClick={handleAddFolder} disabled={!newFolderName.trim()}
            className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 disabled:opacity-50">
            Create
          </button>
          <button onClick={() => { setAddFolderOpen(false); setNewFolderName(''); }}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}

      {!loading && totalVideos === 0 && folders.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
          <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center">
            <BookCopy className="h-8 w-8 text-muted-foreground" />
          </div>
          <p className="font-semibold text-foreground">Preset is empty</p>
          <p className="text-sm text-muted-foreground">Add folders and videos to build your preset.</p>
        </div>
      )}

      {/* Folders */}
      {folders.map(folder => (
        <div key={folder.id}
          draggable={canEdit}
          onDragStart={() => { dragItem.current = { type: 'folder', id: folder.id }; }}
          onDragOver={e => { e.preventDefault(); setDragOverId(folder.id); }}
          onDrop={() => handleFolderDrop(folder.id)}
          onDragLeave={() => setDragOverId(null)}
          className={cn(
            'mb-4 rounded-xl border transition-all',
            dragOverId === folder.id ? 'border-primary/50 bg-primary/5' : 'border-border bg-card'
          )}
        >
          {/* Folder header */}
          <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
            {canEdit && <GripVertical className="h-4 w-4 text-muted-foreground shrink-0 cursor-grab opacity-50 hover:opacity-100" />}
            <Folder className="h-4 w-4 text-amber-500 shrink-0" />
            {editingFolder?.id === folder.id ? (
              <div className="flex items-center gap-2 flex-1">
                <input autoFocus value={editFolderName} onChange={e => setEditFolderName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleRenameFolder(); if (e.key === 'Escape') setEditingFolder(null); }}
                  className="flex-1 px-2 py-0.5 rounded border border-border bg-background text-foreground text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-primary/30" />
                <button onClick={handleRenameFolder} className="p-1 rounded bg-primary text-primary-foreground hover:opacity-90"><Check className="h-3.5 w-3.5" /></button>
                <button onClick={() => setEditingFolder(null)} className="p-1 rounded hover:bg-muted text-muted-foreground"><X className="h-3.5 w-3.5" /></button>
              </div>
            ) : (
              <>
                <span className="flex-1 text-sm font-semibold text-foreground">{folder.name}</span>
                <span className="text-xs text-muted-foreground">{videosInFolder(folder.id).length} video{videosInFolder(folder.id).length !== 1 ? 's' : ''}</span>
              </>
            )}
            {canEdit && !editingFolder && (
              <div className="flex items-center gap-1">
                <button onClick={() => { setPickerFolder({ id: folder.id, name: folder.name }); setPickerOpen(true); }}
                  className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground" title="Add video">
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => { setEditingFolder(folder); setEditFolderName(folder.name); }}
                  className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => handleDeleteFolder(folder.id)} disabled={deletingFolderId === folder.id}
                  className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive">
                  {deletingFolderId === folder.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                </button>
              </div>
            )}
          </div>

          {/* Videos in folder */}
          <div className="p-2">
            {videosInFolder(folder.id).length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-3">No videos in this folder. Click + to add.</p>
            ) : (
              videosInFolder(folder.id).map(pv => (
                <DraggableVideoRow key={pv.id} pv={pv} canEdit={canEdit}
                  onRemove={() => handleRemoveVideo(pv.id)}
                  onMove={fid => handleMoveVideo(pv.id, fid)}
                  allFolders={folders}
                  onDragStart={() => { dragItem.current = { type: 'video', id: pv.id }; }}
                  onDragOver={e => { e.preventDefault(); setDragOverId(pv.id); }}
                  onDrop={() => handleVideoDrop(pv.id, folder.id)}
                  isDragOver={dragOverId === pv.id}
                />
              ))
            )}
          </div>
        </div>
      ))}

      {/* Root-level videos (no folder) */}
      {(rootVideos.length > 0 || folders.length === 0) && (
        <div className="rounded-xl border border-border bg-card mb-4">
          <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
            <Video className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-sm font-semibold text-foreground flex-1">
              {folders.length > 0 ? 'Videos (no folder)' : 'Videos'}
            </span>
            <span className="text-xs text-muted-foreground">{rootVideos.length} video{rootVideos.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="p-2">
            {rootVideos.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-3">No root-level videos.</p>
            ) : (
              rootVideos.map(pv => (
                <DraggableVideoRow key={pv.id} pv={pv} canEdit={canEdit}
                  onRemove={() => handleRemoveVideo(pv.id)}
                  onMove={fid => handleMoveVideo(pv.id, fid)}
                  allFolders={folders}
                  onDragStart={() => { dragItem.current = { type: 'video', id: pv.id }; }}
                  onDragOver={e => { e.preventDefault(); setDragOverId(pv.id); }}
                  onDrop={() => handleVideoDrop(pv.id, null)}
                  isDragOver={dragOverId === pv.id}
                />
              ))
            )}
          </div>
        </div>
      )}

      {/* Materials Section */}
      {((preset.materials || []).length > 0 || canEdit) && (
        <div className="rounded-xl border border-border bg-card mb-4">
          <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
            <FileText className="h-4 w-4 text-blue-500 shrink-0" />
            <span className="text-sm font-semibold text-foreground flex-1">Study Materials</span>
            <span className="text-xs text-muted-foreground">{(preset.materials || []).length} material{(preset.materials || []).length !== 1 ? 's' : ''}</span>
            {canEdit && (
              <button
                onClick={() => setMatPickerOpen(true)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
                title="Add material"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="p-2">
            {(preset.materials || []).length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-3">No materials added yet. Click + to add files from your library.</p>
            ) : (
              (preset.materials || [])
                .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
                .map(m => (
                  <div key={m.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/50 group">
                    <MatFileIcon url={m.fileUrl} className="h-4 w-4" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{m.title}</p>
                      <p className="text-[10px] text-muted-foreground truncate">{m.fileKey}</p>
                    </div>
                    {m.fileUrl && (
                      <a href={m.fileUrl} target="_blank" rel="noreferrer"
                        className="p-1 rounded text-muted-foreground hover:text-primary opacity-0 group-hover:opacity-100 transition-all"
                        onClick={e => e.stopPropagation()}>
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {canEdit && (
                      <button
                        onClick={() => handleRemoveMaterial(m.id)}
                        className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      {pickerOpen && pickerFolder !== undefined && (
        <VideoPickerModal
          presetId={preset.id}
          folderId={pickerFolder?.id ?? null}
          folderName={pickerFolder?.name}
          onClose={() => { setPickerOpen(false); setPickerFolder(null); }}
          onAdded={pv => {
            setPreset(p => ({ ...p, videos: [...(p.videos || []), pv] }));
            showToast('Video added to preset', 'success');
          }}
        />
      )}
      {showApply && (
        <ApplyPresetModal
          preset={preset}
          onClose={() => setShowApply(false)}
          onApplied={({ assigned, skipped }) =>
            showToast(`✓ ${assigned} video${assigned !== 1 ? 's' : ''} assigned${skipped > 0 ? `, ${skipped} skipped (already assigned)` : ''}`, 'success')
          }
        />
      )}
      {matPickerOpen && (
        <MaterialPickerModal
          presetId={preset.id}
          onClose={() => setMatPickerOpen(false)}
          onAdded={m => {
            setPreset(p => ({ ...p, materials: [...(p.materials || []), m] }));
            showToast('Material added to preset', 'success');
          }}
        />
      )}
    </div>
  );
}

/* ─── Preset Card ─────────────────────────────────────────────────────────── */
function PresetCard({ preset, onOpen, onDelete, canDelete }: {
  preset: Preset; onOpen: () => void; onDelete: () => void; canDelete: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, [menuOpen]);

  return (
    <div onClick={onOpen} className="group relative bg-card rounded-2xl border border-border hover:shadow-lg transition-all duration-200 cursor-pointer overflow-hidden p-5">
      <div className="flex items-start gap-3">
        <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
          <BookCopy className="h-5 w-5 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-foreground truncate">{preset.name}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {preset.creatorRole === 'super_admin' ? 'Superadmin preset' : 'Admin preset'}
          </p>
        </div>
        {canDelete && (
          <div ref={menuRef} className="relative shrink-0" onClick={e => e.stopPropagation()}>
            <button onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
              className={cn('h-7 w-7 rounded-lg bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground', menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}>
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-9 bg-card border border-border rounded-xl shadow-xl py-1 min-w-[140px] z-30">
                <button onClick={onOpen} className="flex items-center gap-2 w-full px-3 py-2 text-sm text-foreground hover:bg-muted">
                  <Pencil className="h-4 w-4 text-muted-foreground" /> Edit
                </button>
                <div className="border-t border-border my-0.5" />
                <button onClick={() => { setMenuOpen(false); onDelete(); }} className="flex items-center gap-2 w-full px-3 py-2 text-sm text-destructive hover:bg-destructive/10">
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="mt-3 flex items-center gap-1.5">
        <ChevronRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
        <span className="text-xs text-muted-foreground group-hover:text-primary transition-colors">Open &amp; Edit</span>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   MAIN PAGE
   ══════════════════════════════════════════════════════════════════════════ */
export default function PresetsPage() {
  const { user } = useAuthStore();
  const [presets,  setPresets]  = useState<Preset[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [selected, setSelected] = useState<Preset | null>(null);
  const [search,   setSearch]   = useState('');

  // Create
  const [createOpen, setCreateOpen] = useState(false);
  const [newName,    setNewName]    = useState('');
  const [creating,   setCreating]   = useState(false);

  // Delete
  const [deleteTarget, setDeleteTarget] = useState<Preset | null>(null);
  const [deleting,     setDeleting]     = useState(false);

  const [toast, setToast] = useState<{ msg: string; type?: 'info' | 'error' | 'success' } | null>(null);

  const showToast = (msg: string, type: 'info' | 'error' | 'success' = 'info') => {
    setToast({ msg, type }); setTimeout(() => setToast(null), 3500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = await api.getPresets() as Preset[];
      setPresets(p);
    } catch (e) { showToast((e as Error).message, 'error'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, []); // eslint-disable-line

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const p = await api.createPreset({ name: newName.trim() }) as Preset;
      setPresets(prev => [p, ...prev]);
      setNewName(''); setCreateOpen(false);
      showToast('Preset created', 'success');
      // Open it immediately for editing
      const full = await api.getPreset(p.id) as Preset;
      setSelected(full);
    } catch (e) { showToast((e as Error).message, 'error'); }
    finally { setCreating(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deletePreset(deleteTarget.id);
      setPresets(prev => prev.filter(p => p.id !== deleteTarget.id));
      showToast('Preset deleted');
      setDeleteTarget(null);
    } catch (e) { showToast((e as Error).message, 'error'); }
    finally { setDeleting(false); }
  };

  const filtered = presets.filter(p => !search || p.name.toLowerCase().includes(search.toLowerCase()));

  // If a preset is selected, show the editor
  if (selected) {
    return (
      <div className="animate-fade-in min-h-screen bg-background p-6">
        <PresetEditor
          preset={selected}
          onBack={() => setSelected(null)}
          onUpdated={p => setPresets(prev => prev.map(x => x.id === p.id ? p : x))}
          showToast={showToast}
        />
        {toast && <Toast msg={toast.msg} type={toast.type} />}
      </div>
    );
  }

  return (
    <div className="animate-fade-in min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border bg-card sticky top-0 z-30">
        <div className="flex items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-xl font-bold text-foreground">Video Presets</h1>
            <p className="text-xs text-muted-foreground mt-0.5">Create reusable video collections to apply to batches quickly</p>
          </div>
          <button
            onClick={() => setCreateOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
            <Plus className="h-4 w-4" /> New Preset
          </button>
        </div>
      </div>

      <div className="p-6">
        {/* Search */}
        <div className="relative max-w-xs mb-6">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search presets…"
            className="pl-9 pr-8 py-2 w-full rounded-lg border border-border bg-card text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
          {search && <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>}
        </div>

        {/* Create form */}
        {createOpen && (
          <div className="mb-6 flex items-center gap-2 p-4 bg-card rounded-xl border border-border shadow-sm">
            <BookCopy className="h-5 w-5 text-primary shrink-0" />
            <input autoFocus value={newName} onChange={e => setNewName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleCreate(); if (e.key === 'Escape') { setCreateOpen(false); setNewName(''); } }}
              placeholder="Preset name, e.g. C Programming Course"
              className="flex-1 px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
            <button onClick={handleCreate} disabled={!newName.trim() || creating}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Create
            </button>
            <button onClick={() => { setCreateOpen(false); setNewName(''); }}
              className="p-2 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
          </div>
        )}

        {/* Preset list */}
        {loading ? (
          <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
            <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center">
              <Layers className="h-8 w-8 text-muted-foreground" />
            </div>
            <p className="font-semibold text-foreground">{search ? 'No presets found' : 'No presets yet'}</p>
            <p className="text-sm text-muted-foreground">
              {search ? 'Try a different search term.' : 'Create your first preset to quickly assign structured video sets to batches.'}
            </p>
            {!search && (
              <button onClick={() => setCreateOpen(true)}
                className="mt-2 flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
                <Plus className="h-4 w-4" /> Create Preset
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filtered.map(p => (
              <PresetCard key={p.id} preset={p}
                canDelete={user?.role === 'super_admin' || p.createdBy === user?.uid}
                onOpen={async () => {
                  const full = await api.getPreset(p.id) as Preset;
                  setSelected(full);
                }}
                onDelete={() => setDeleteTarget(p)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Delete confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setDeleteTarget(null)}>
          <div className="bg-card rounded-2xl shadow-2xl border border-border w-full max-w-sm p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Delete Preset?</p>
                <p className="text-xs text-muted-foreground mt-0.5">"{deleteTarget.name}" and all its folders and videos will be removed from this preset.</p>
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setDeleteTarget(null)} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
              <button onClick={handleDelete} disabled={deleting}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-60">
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <Toast msg={toast.msg} type={toast.type} />}
    </div>
  );
}
