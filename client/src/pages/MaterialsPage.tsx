import { useEffect, useState, useRef } from 'react';
import { api } from '@/services/api';
import { FileCard } from '@/components/cards/FileCard';
import { useAuthStore } from '@/stores/authStore';
import type { Material, MaterialFolder } from '@/types';
import {
  FolderOpen, FolderPlus, Upload, Plus, X, ChevronRight,
  Home, FileText, Loader2, Search, Trash2, AlertTriangle, FileUp,
  MoreHorizontal, RefreshCw, Grid3X3, List, LayoutGrid, Folder,
  Link2, Link2Off, ExternalLink,
} from 'lucide-react';
import { cn } from '@/lib/utils';

function Toast({ msg }: { msg: string }) {
  return (
    <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 bg-foreground text-background text-sm font-medium rounded-lg shadow-elevated animate-fade-in">
      {msg}
    </div>
  );
}

// ─── Folder Grid Card ─────────────────────────────────────────────────────────
function FolderGridCard({ folder, onOpen, onDelete, canDelete }: {
  folder: MaterialFolder; onOpen: () => void; onDelete?: (id: string) => Promise<void>; canDelete: boolean;
}) {
  const [menuOpen, setMenuOpen]     = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting]     = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const handleDelete = async () => {
    if (!onDelete) return;
    setDeleting(true);
    try { await onDelete(folder.id); } finally { setDeleting(false); setConfirming(false); setMenuOpen(false); }
  };

  return (
    <div className={cn('group relative bg-card rounded-xl border transition-all cursor-pointer overflow-visible',
      confirming ? 'border-destructive/40 ring-1 ring-destructive/20' : 'border-border hover:border-primary/30 hover:shadow-card-hover')}>
      <div className="flex items-center justify-center bg-muted/40 rounded-t-xl" style={{ height: '100px' }} onClick={onOpen}>
        <Folder className="h-12 w-12 text-amber-400 drop-shadow-sm" />
      </div>
      <div className="px-3 py-2.5" onClick={onOpen}>
        <p className="text-xs font-semibold text-foreground truncate">{folder.name}</p>
        <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{folder.subjectId}</p>
      </div>
      {confirming && (
        <div className="px-3 pb-3 space-y-2 animate-fade-in">
          <p className="text-xs text-destructive flex items-center gap-1"><AlertTriangle className="h-3 w-3" />Delete folder and all files?</p>
          <div className="flex gap-1.5">
            <button onClick={() => setConfirming(false)} className="flex-1 py-1 rounded-md text-xs font-medium bg-muted hover:bg-muted/80">Cancel</button>
            <button onClick={handleDelete} disabled={deleting}
              className="flex-1 py-1 rounded-md text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-60 flex items-center justify-center gap-1">
              {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : null}{deleting ? '…' : 'Delete'}
            </button>
          </div>
        </div>
      )}
      {canDelete && !confirming && (
        <div ref={menuRef} className="absolute top-1.5 right-1.5 z-10">
          <button onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
            className={cn('p-1 rounded-lg transition-all text-muted-foreground hover:bg-background/80 hover:text-foreground', menuOpen ? 'opacity-100 bg-background/80' : 'opacity-0 group-hover:opacity-100')}>
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-7 bg-card border border-border rounded-xl shadow-elevated py-1 min-w-[150px]" onClick={e => e.stopPropagation()}>
              <div className="flex items-center gap-2 px-3 py-2 border-b border-border mb-0.5">
                <Folder className="h-4 w-4 text-amber-500 shrink-0" />
                <span className="text-xs font-semibold text-foreground truncate max-w-[100px]">{folder.name}</span>
              </div>
              <button onClick={() => { setMenuOpen(false); onOpen(); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors">
                <FolderOpen className="h-4 w-4 text-muted-foreground" /> Open
              </button>
              <div className="border-t border-border my-0.5" />
              <button onClick={() => { setMenuOpen(false); setConfirming(true); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors">
                <Trash2 className="h-4 w-4" /> Delete
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── File Grid Card ───────────────────────────────────────────────────────────
function FileGridCard({ material, onDelete, canDelete }: {
  material: Material; onDelete?: (id: string) => Promise<void>; canDelete: boolean;
}) {
  const [menuOpen, setMenuOpen]     = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting]     = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const isLinked = !!material.isLink;

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const ext = material.fileUrl?.split('.').pop()?.toLowerCase() ?? 'file';
  const iconColor = ext === 'pdf' ? 'text-red-500' : ext === 'doc' || ext === 'docx' ? 'text-blue-500' : ext === 'ppt' || ext === 'pptx' ? 'text-orange-500' : 'text-muted-foreground';

  return (
    <div className={cn('group relative bg-card rounded-xl border transition-all cursor-pointer overflow-visible',
      confirming ? 'border-destructive/40 ring-1 ring-destructive/20' : 'border-border hover:border-primary/30 hover:shadow-card-hover')}>
      <a href={material.fileUrl ?? undefined} target="_blank" rel="noopener noreferrer" className="block">
        <div className="relative flex items-center justify-center bg-muted/40 rounded-t-xl" style={{ height: '100px' }}>
          <FileText className={cn('h-12 w-12', iconColor)} />
          {isLinked && (
            <span className="absolute top-1.5 left-1.5 flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 text-[9px] font-semibold">
              <Link2 className="h-2.5 w-2.5" /> Linked
            </span>
          )}
        </div>
        <div className="px-3 py-2.5">
          <p className="text-xs font-semibold text-foreground truncate">{material.title}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5 uppercase">{ext}</p>
        </div>
      </a>
      {confirming && (
        <div className="px-3 pb-3 space-y-2 animate-fade-in">
          <p className="text-xs text-destructive flex items-center gap-1">
            <AlertTriangle className="h-3 w-3" />
            {isLinked ? 'Remove this link?' : 'Permanently delete this file?'}
          </p>
          <div className="flex gap-1.5">
            <button onClick={() => setConfirming(false)} className="flex-1 py-1 rounded-md text-xs font-medium bg-muted hover:bg-muted/80">Cancel</button>
            <button onClick={async () => { if (!onDelete) return; setDeleting(true); try { await onDelete(material.id); } finally { setDeleting(false); setConfirming(false); } }}
              disabled={deleting}
              className="flex-1 py-1 rounded-md text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-60 flex items-center justify-center gap-1">
              {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : null}{deleting ? '…' : isLinked ? 'Remove' : 'Delete'}
            </button>
          </div>
        </div>
      )}
      {canDelete && !confirming && (
        <div ref={menuRef} className="absolute top-1.5 right-1.5 z-10">
          <button onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
            className={cn('p-1 rounded-lg transition-all text-muted-foreground hover:bg-background/80 hover:text-foreground', menuOpen ? 'opacity-100 bg-background/80' : 'opacity-0 group-hover:opacity-100')}>
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-7 bg-card border border-border rounded-xl shadow-elevated py-1 min-w-[160px]" onClick={e => e.stopPropagation()}>
              <div className="flex items-center gap-2 px-3 py-2 border-b border-border mb-0.5">
                <FileText className={cn('h-4 w-4 shrink-0', iconColor)} />
                <span className="text-xs font-semibold text-foreground truncate max-w-[100px]">{material.title}</span>
              </div>
              {isLinked && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-border">
                  <Link2 className="h-3 w-3 text-blue-500 shrink-0" />
                  <span className="text-[10px] text-blue-600 font-medium">Imported link</span>
                </div>
              )}
              <a href={material.fileUrl ?? undefined} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors" onClick={() => setMenuOpen(false)}>
                <ExternalLink className="h-4 w-4 text-muted-foreground" /> Open
              </a>
              <div className="border-t border-border my-0.5" />
              <button onClick={() => { setMenuOpen(false); setConfirming(true); }} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors">
                {isLinked ? <><Link2Off className="h-4 w-4" /> Remove Link</> : <><Trash2 className="h-4 w-4" /> Delete</>}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Import from AllMaterial Modal ────────────────────────────────────────────
function ImportMaterialModal({ folderId, onClose, onImported }: {
  folderId?: string | null; onClose: () => void; onImported: (m: Material) => void;
}) {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [linking, setLinking]     = useState<string | null>(null);
  const [error, setError]         = useState('');

  useEffect(() => {
    api.getAllMaterials()
      .then(all => setMaterials((all as Material[]).filter(m => m.mediaType !== 'video')))
      .catch(() => setError('Failed to load materials'))
      .finally(() => setLoading(false));
  }, []);

  const filtered = materials.filter(m =>
    !search || m.title.toLowerCase().includes(search.toLowerCase())
  );

  const handleImport = async (m: Material) => {
    setLinking(m.id); setError('');
    try {
      const linked = await api.linkMaterial({ sourceMaterialId: m.id, folderId: folderId ?? undefined }) as Material;
      onImported(linked);
      onClose();
    } catch (e) { setError((e as Error).message ?? 'Failed to import'); }
    finally { setLinking(null); }
  };

  const getExt = (url?: string | null) => url?.split('.').pop()?.toLowerCase() ?? 'file';
  const iconColor = (e: string) => e === 'pdf' ? 'text-red-500' : e === 'doc' || e === 'docx' ? 'text-blue-500' : e === 'ppt' || e === 'pptx' ? 'text-orange-500' : 'text-muted-foreground';

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-lg max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
          <div>
            <h2 className="text-base font-bold text-foreground">Import from All Materials</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Copy a link — no file duplication, no storage cost</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="px-5 pt-4 pb-2 shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search materials..."
              className="w-full pl-8 pr-4 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-5 space-y-1 min-h-0 mt-2">
          {loading ? (
            <div className="flex items-center justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">No materials found</div>
          ) : filtered.map(m => {
            const e = getExt(m.fileUrl);
            return (
              <div key={m.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/50 transition-colors group">
                <FileText className={cn('h-5 w-5 shrink-0', iconColor(e))} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{m.title}</p>
                  <p className="text-[10px] text-muted-foreground uppercase">{e} · {m.fileSize || '—'}</p>
                </div>
                {m.isLink && (
                  <span className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-600 text-[9px] font-semibold shrink-0">
                    <Link2 className="h-2.5 w-2.5" /> Link
                  </span>
                )}
                <button onClick={() => handleImport(m)} disabled={linking === m.id}
                  className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg gradient-primary text-primary-foreground text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-all opacity-0 group-hover:opacity-100">
                  {linking === m.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Link2 className="h-3 w-3" />}
                  {linking === m.id ? 'Importing…' : 'Import'}
                </button>
              </div>
            );
          })}
        </div>
        {error && <div className="px-5 pb-4 shrink-0"><p className="text-xs text-destructive">{error}</p></div>}
      </div>
    </div>
  );
}

function CreateFolderModal({ subjects, batches, parentFolderId, onClose, onCreated }: {
  subjects: { id: string; name: string }[]; batches: { id: string; name: string }[];
  parentFolderId?: string | null; onClose: () => void; onCreated: (folder: MaterialFolder) => void;
}) {
  const [name, setName]           = useState('');
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? '');
  const [batchId, setBatchId]     = useState(batches[0]?.id ?? '');
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState('');
  useEffect(() => { if (subjects.length && !subjectId) setSubjectId(subjects[0].id); }, [subjects]);
  useEffect(() => { if (batches.length && !batchId) setBatchId(batches[0].id); }, [batches]);
  const handleSubmit = async () => {
    if (!name.trim()) { setError('Folder name is required'); return; }
    if (!subjectId)   { setError('Please select a subject'); return; }
    setSaving(true); setError('');
    try {
      const payload: Record<string, string> = { name: name.trim(), subjectId, batchId };
      if (parentFolderId) payload.parentFolderId = parentFolderId;
      const folder = await api.createMaterialFolder(payload) as MaterialFolder;
      onCreated(folder); onClose();
    } catch (e) { setError((e as Error).message ?? 'Failed to create folder'); }
    finally { setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-md" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div><h2 className="text-base font-bold text-foreground">{parentFolderId ? 'New Subfolder' : 'New Folder'}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Organise materials into a folder</p></div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Folder Name *</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Chapter 1 Notes"
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Subject</label>
            <select value={subjectId} onChange={e => setSubjectId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
              {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          {batches.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Batch</label>
              <select value={batchId} onChange={e => setBatchId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
                {batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleSubmit} disabled={saving}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderPlus className="h-4 w-4" />}
              {saving ? 'Creating...' : 'Create Folder'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function UploadFileModal({ subjects, batches, defaultFolderId, onClose, onUploaded }: {
  subjects: { id: string; name: string }[]; batches: { id: string; name: string }[];
  defaultFolderId?: string; onClose: () => void; onUploaded: (m: Material) => void;
}) {
  const [title, setTitle]         = useState('');
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? '');
  const [batchId, setBatchId]     = useState(batches[0]?.id ?? '');
  const [folderId]                = useState(defaultFolderId ?? '');
  const [file, setFile]           = useState<File | null>(null);
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (subjects.length && !subjectId) setSubjectId(subjects[0].id); }, [subjects]);
  useEffect(() => { if (batches.length && !batchId) setBatchId(batches[0].id); }, [batches]);
  const handleSubmit = async () => {
    if (!title.trim()) { setError('Title is required'); return; }
    if (!file)         { setError('Please select a file'); return; }
    setSaving(true); setError('');
    try {
      const fd = new FormData();
      fd.append('file', file); fd.append('title', title.trim()); fd.append('subjectId', subjectId); fd.append('batchId', batchId);
      if (folderId) fd.append('folderId', folderId);
      const mat = await api.uploadMaterial(fd) as Material;
      onUploaded(mat); onClose();
    } catch (e) { setError((e as Error).message ?? 'Upload failed'); }
    finally { setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-md" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div><h2 className="text-base font-bold text-foreground">Upload Document</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Notes, PDFs and slides only</p></div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-500/10 text-blue-600 text-xs font-medium">
            <FileUp className="h-3.5 w-3.5" /> Stored in Cloudflare R2 · for videos use All Videos
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Title *</label>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Newton's Laws – Notes"
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Subject</label>
            {subjects.length === 0 ? (
              <div className="w-full px-3 py-2 rounded-lg border border-border bg-muted text-muted-foreground text-sm flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />Loading subjects...
              </div>
            ) : (
              <select value={subjectId} onChange={e => setSubjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
                {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            )}
          </div>
          {batches.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Batch</label>
              <select value={batchId} onChange={e => setBatchId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
                {batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="text-xs font-medium text-foreground block mb-1.5">Document *</label>
            <button onClick={() => fileRef.current?.click()}
              className="w-full flex flex-col items-center justify-center gap-2 py-6 rounded-xl border-2 border-dashed border-border hover:border-primary/40 hover:bg-primary/5 transition-colors text-muted-foreground">
              <Upload className="h-6 w-6" />
              <span className="text-sm">{file ? file.name : 'Click to select file'}</span>
              {file && <span className="text-xs">{(file.size / 1024 / 1024).toFixed(1)} MB</span>}
            </button>
            <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.txt" className="hidden" onChange={e => setFile(e.target.files?.[0] ?? null)} />
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleSubmit} disabled={saving}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {saving ? 'Uploading...' : 'Upload'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function MaterialsPage() {
  const { user } = useAuthStore();
  const isCoachOrAdmin = user?.role === 'coach' || user?.role === 'super_admin';

  const [folders, setFolders]             = useState<MaterialFolder[]>([]);
  const [materials, setMaterials]         = useState<Material[]>([]);
  const [subjects, setSubjects]           = useState<{ id: string; name: string }[]>([]);
  const [batches, setBatches]             = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading]             = useState(true);
  const [search, setSearch]               = useState('');
  const [viewMode, setViewMode]           = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy]               = useState<'name' | 'date' | 'type' | 'size'>('name');
  const [folderStack, setFolderStack]     = useState<MaterialFolder[]>([]);
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [showUpload, setShowUpload]       = useState(false);
  const [showImport, setShowImport]       = useState(false);
  const [toast, setToast]                 = useState<string | null>(null);

  const showToastMsg = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3000); };

  const activeFolder = folderStack.length > 0 ? folderStack[folderStack.length - 1] : null;
  const openFolder   = (f: MaterialFolder) => { setSearch(''); setFolderStack(prev => [...prev, f]); };
  const goBack       = () => setFolderStack(prev => prev.slice(0, -1));
  const goToRoot     = () => setFolderStack([]);
  const goToDepth    = (depth: number) => setFolderStack(prev => prev.slice(0, depth + 1));

  const loadData = () => {
    setLoading(true);
    Promise.all([api.getMaterialFolders().catch(() => []), api.getMaterials().catch(() => [])]).then(([f, m]) => {
      const docs = (m as Material[]).filter(mat => mat.mediaType !== 'video');
      setFolders(f as MaterialFolder[]);
      setMaterials(docs);
    }).finally(() => setLoading(false));
  };

  useEffect(() => {
    if (isCoachOrAdmin) {
      Promise.all([api.getSubjects().catch(() => []), api.getBatches().catch(() => [])]).then(([s, b]) => {
        setSubjects(s as { id: string; name: string }[]); setBatches(b as { id: string; name: string }[]);
      });
    }
  }, [isCoachOrAdmin]);

  useEffect(() => { loadData(); }, []);

  const handleDeleteMaterial = async (id: string) => {
    const m = materials.find(x => x.id === id);
    await api.deleteMaterial(id);
    setMaterials(prev => prev.filter(x => x.id !== id));
    showToastMsg(m?.isLink ? 'Link removed' : 'File deleted');
  };
  const handleDeleteFolder = async (id: string) => {
    await api.deleteMaterialFolder(id);
    setFolders(prev => prev.filter(f => f.id !== id));
    setMaterials(prev => prev.filter(m => m.folderId !== id));
    if (activeFolder?.id === id) goBack();
    showToastMsg('Folder deleted');
  };

  const visibleMaterials = materials.filter(m => {
    const folderMatch = activeFolder ? m.folderId === activeFolder.id : !m.folderId;
    const searchMatch = !search || m.title.toLowerCase().includes(search.toLowerCase());
    return folderMatch && searchMatch;
  });

  const parseSizeToBytes = (size?: string | null) => {
    // Server stores human-readable sizes (e.g. "12.3 MB") in `fileSize`.
    // Sorting only needs a best-effort numeric conversion.
    if (!size) return 0;
    const s = String(size).trim();
    if (!s || s === '—') return 0;

    const normal = s.replace(/,/g, '').toUpperCase();
    const m = normal.match(/^([\d.]+)\s*(B|KB|MB|GB|TB)?$/);
    if (!m) return 0;

    const value = Number.parseFloat(m[1]);
    const unit = (m[2] ?? 'B') as string;
    const mul =
      unit === 'B' ? 1 :
      unit === 'KB' ? 1024 :
      unit === 'MB' ? 1024 ** 2 :
      unit === 'GB' ? 1024 ** 3 :
      unit === 'TB' ? 1024 ** 4 : 1;
    return Number.isFinite(value) ? value * mul : 0;
  };

  const visibleMaterialsSorted = [...visibleMaterials].sort((a, b) => {
    if (sortBy === 'size') {
      const aBytes = parseSizeToBytes(a.fileSize);
      const bBytes = parseSizeToBytes(b.fileSize);
      return (bBytes - aBytes) || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'type') {
      const aType = a.fileType ?? '';
      const bType = b.fileType ?? '';
      return aType.localeCompare(bType, undefined, { sensitivity: 'base' }) || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'date') {
      const aTime = new Date(a.uploadedAt || 0).getTime();
      const bTime = new Date(b.uploadedAt || 0).getTime();
      return (bTime - aTime) || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    }
    // name
    return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  });
  const visibleFolders = folders.filter(f => {
    const parentMatch = activeFolder ? f.parentFolderId === activeFolder.id : !f.parentFolderId;
    const searchMatch = !search || f.name.toLowerCase().includes(search.toLowerCase());
    return parentMatch && searchMatch;
  });

  const linkedCount = visibleMaterialsSorted.filter(m => m.isLink).length;

  return (
    <div className="space-y-4 animate-fade-in">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Study Materials</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Notes, PDFs and documents for your batch</p>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {/* Breadcrumb */}
        <div className="flex items-center gap-1 px-4 py-2.5 bg-muted/30 border-b border-border overflow-x-auto scrollbar-none">
          <button onClick={goToRoot}
            className={cn('flex items-center gap-1 text-sm font-semibold transition-colors shrink-0',
              activeFolder ? 'text-primary hover:text-primary/80' : 'text-foreground cursor-default')}>
            <Home className="h-3.5 w-3.5" /> Materials
          </button>
          {folderStack.map((f, i) => (
            <span key={f.id} className="flex items-center gap-1 shrink-0">
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50" />
              {i === folderStack.length - 1 ? (
                <span className="text-sm text-foreground font-medium flex items-center gap-1">
                  <FolderOpen className="h-3.5 w-3.5 text-amber-500" /> {f.name}
                </span>
              ) : (
                <button onClick={() => goToDepth(i)} className="text-sm text-primary hover:text-primary/80 font-medium flex items-center gap-1">
                  <Folder className="h-3.5 w-3.5 text-amber-400" /> {f.name}
                </button>
              )}
            </span>
          ))}
        </div>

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
                <Link2 className="h-3.5 w-3.5" /> Add from AllMaterial
              </button>
              <button onClick={() => setShowCreateFolder(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-medium transition-colors border border-border/60">
                <FolderPlus className="h-3.5 w-3.5" /> {activeFolder ? 'New Subfolder' : 'Create Folder'}
              </button>
            </>
          )}
          <button onClick={loadData}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-medium transition-colors border border-border/60">
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          </button>
          {activeFolder && (
            <button onClick={goBack}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-medium transition-colors border border-border/60">
              <ChevronRight className="h-3.5 w-3.5 rotate-180" /> Back
            </button>
          )}
          <div className="relative ml-auto">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={activeFolder ? 'Search files...' : 'Search folders and files...'}
              className="pl-8 pr-7 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 w-48" />
            {search && <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-3 w-3" /></button>}
          </div>
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as 'name' | 'date' | 'type' | 'size')}
            className="px-2.5 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
            aria-label="Sort materials"
          >
            <option value="name">Sort: Name</option>
            <option value="date">Sort: Date</option>
            <option value="type">Sort: Type</option>
            <option value="size">Sort: Size</option>
          </select>
          <div className="flex items-center border border-border rounded-lg overflow-hidden bg-muted">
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
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
            </div>
          ) : visibleFolders.length === 0 && visibleMaterials.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-4 text-center">
              <div className="h-14 w-14 rounded-2xl bg-muted flex items-center justify-center">
                {activeFolder ? <FolderOpen className="h-7 w-7 text-muted-foreground" /> : <FileText className="h-7 w-7 text-muted-foreground" />}
              </div>
              <p className="font-semibold text-foreground">{search ? 'No results found' : activeFolder ? 'This folder is empty' : 'No materials yet.'}</p>
              {isCoachOrAdmin && !search && (
                <div className="flex gap-2 flex-wrap justify-center">
                  <button onClick={() => setShowCreateFolder(true)} className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors">
                    <FolderPlus className="h-4 w-4" /> {activeFolder ? 'New Subfolder' : 'New Folder'}
                  </button>
                  <button onClick={() => setShowUpload(true)} className="flex items-center gap-1.5 px-4 py-2 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
                    <Upload className="h-4 w-4" /> Upload
                  </button>
                  <button onClick={() => setShowImport(true)} className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-blue-500/30 text-blue-600 bg-blue-500/10 text-sm font-semibold hover:bg-blue-500/20">
                    <Link2 className="h-4 w-4" /> Import
                  </button>
                </div>
              )}
            </div>
          ) : viewMode === 'list' ? (
            <div className="space-y-6">
              {visibleFolders.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Folders</p>
                  <div className="rounded-xl border border-border overflow-hidden">
                    {visibleFolders.map(f => (
                      <div key={f.id} className="group flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 border-b border-border/50 last:border-b-0 cursor-pointer" onClick={() => openFolder(f)}>
                        <Folder className="h-5 w-5 text-amber-500 shrink-0" />
                        <span className="flex-1 text-sm font-medium text-foreground truncate hover:text-primary">{f.name}</span>
                        <span className="text-xs text-muted-foreground hidden sm:block">{f.subjectId}</span>
                        {isCoachOrAdmin && (
                          <button onClick={e => { e.stopPropagation(); handleDeleteFolder(f.id); }} className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-all">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {visibleMaterialsSorted.length > 0 && (
                <div>
                  {!activeFolder && visibleFolders.length > 0 && <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Loose Files</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {visibleMaterialsSorted.map(m => (
                      <FileCard key={m.id} material={m} onDelete={isCoachOrAdmin ? handleDeleteMaterial : undefined} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {visibleFolders.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Folders</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                    {visibleFolders.map(f => (
                      <FolderGridCard key={f.id} folder={f} onOpen={() => openFolder(f)}
                        canDelete={isCoachOrAdmin} onDelete={isCoachOrAdmin ? handleDeleteFolder : undefined} />
                    ))}
                  </div>
                </div>
              )}
              {visibleMaterialsSorted.length > 0 && (
                <div>
                  {!activeFolder && visibleFolders.length > 0 && <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Files</p>}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                    {visibleMaterialsSorted.map(m => (
                      <FileGridCard key={m.id} material={m} canDelete={isCoachOrAdmin} onDelete={isCoachOrAdmin ? handleDeleteMaterial : undefined} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {!loading && (
          <div className="flex items-center gap-3 text-xs text-muted-foreground font-mono px-4 py-2 border-t border-border bg-muted/20">
            <span>{visibleFolders.length} folder{visibleFolders.length !== 1 ? 's' : ''}</span>
            <span>·</span>
            <span>{visibleMaterialsSorted.length} file{visibleMaterialsSorted.length !== 1 ? 's' : ''}</span>
            {linkedCount > 0 && (
              <><span>·</span><span className="flex items-center gap-1 text-blue-600"><Link2 className="h-3 w-3" />{linkedCount} linked</span></>
            )}
          </div>
        )}
      </div>

      {showCreateFolder && <CreateFolderModal subjects={subjects} batches={batches} parentFolderId={activeFolder?.id ?? null}
        onClose={() => setShowCreateFolder(false)} onCreated={folder => { setFolders(prev => [folder, ...prev]); showToastMsg('Folder created'); }} />}
      {showUpload && <UploadFileModal subjects={subjects} batches={batches} defaultFolderId={activeFolder?.id}
        onClose={() => setShowUpload(false)} onUploaded={mat => { setMaterials(prev => [mat, ...prev]); showToastMsg('Uploaded successfully'); }} />}
      {showImport && <ImportMaterialModal folderId={activeFolder?.id ?? null}
        onClose={() => setShowImport(false)} onImported={mat => { setMaterials(prev => [mat, ...prev]); showToastMsg('Material imported successfully'); }} />}
      {toast && <Toast msg={toast} />}
    </div>
  );
}