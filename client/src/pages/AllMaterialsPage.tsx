import { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type { FtpDirectory, FtpFile, FtpFolder, Batch, Preset, MaterialFolder } from '@/types';
import {
  Folder, FileText, FileVideo, File,
  ChevronRight, Upload, FolderPlus, Trash2, Pencil,
  Download, Home, Loader2, X, Check, RefreshCw,
  Search, ArrowUpToLine, Grid3X3, List, Eye, MoreHorizontal,
  Link, FolderOpen, LayoutGrid, Plus, BookOpen, BookmarkPlus,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const LONG_PRESS_MS = 450;

function ModalPortal({ children }: { children: React.ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}

function Toast({ msg, type = 'info' }: { msg: string; type?: 'info' | 'error' | 'success' }) {
  return (
    <div className={cn(
      'fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 text-sm font-medium rounded-lg shadow-elevated animate-fade-in whitespace-nowrap',
      type === 'error'   && 'bg-destructive text-destructive-foreground',
      type === 'success' && 'bg-green-600 text-white',
      type === 'info'    && 'bg-foreground text-background',
    )}>{msg}</div>
  );
}

function FileIcon({ ext, className }: { ext: string; className?: string }) {
  const cls = cn('shrink-0', className);
  if (['mp4','webm','mov','avi'].includes(ext)) return <FileVideo className={cn(cls,'text-purple-500')} />;
  if (['pdf'].includes(ext))                    return <FileText  className={cn(cls,'text-red-500')} />;
  if (['doc','docx','txt'].includes(ext))       return <FileText  className={cn(cls,'text-blue-500')} />;
  if (['ppt','pptx'].includes(ext))             return <FileText  className={cn(cls,'text-orange-500')} />;
  if (['jpg','jpeg','png','gif','webp'].includes(ext)) return <File className={cn(cls,'text-green-500')} />;
  return <File className={cn(cls,'text-muted-foreground')} />;
}

// ─── Bulk Add to Batch Modal ──────────────────────────────────────────────────
function BulkAddToBatchModal({ items, selectedBatch, onClose, onDone }: {
  items: (FtpFile | FtpFolder)[];
  selectedBatch?: { id: string; name: string } | null;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  // Each entry: { file, folderKey, folderName } — folderKey/Name set for files inside a folder
  const [fileEntries, setFileEntries] = useState<{ file: FtpFile; folderKey: string | null; folderName: string | null }[]>([]);
  const [folderItems, setFolderItems] = useState<(FtpFolder & { parentFolderKey?: string | null })[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [batches, setBatches] = useState<{ id: string; name: string }[]>([]);
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  // Picker is checkbox-based (multi-select, optional).
  const [targetBatchIds, setTargetBatchIds] = useState<string[]>([]);
  const [subjectId, setSubjectId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Fetch all files, tracking which folder each belongs to
  useEffect(() => {
    const fetchAllFiles = async () => {
      setLoadingFiles(true);
      const entries: { file: FtpFile; folderKey: string | null; folderName: string | null }[] = [];
      const folders: (FtpFolder & { parentFolderKey?: string | null })[] = [];
      const seenFolderKeys = new Set<string>();
      const seenFileKeys = new Set<string>();

      const collectFolder = async (folder: FtpFolder, parentFolderKey: string | null) => {
        if (!seenFolderKeys.has(folder.key)) {
          seenFolderKeys.add(folder.key);
          folders.push({ ...folder, parentFolderKey });
        }
        try {
          const folderContents = await api.ftpList(folder.path);
          folderContents.files?.forEach((f: FtpFile) => {
            if (seenFileKeys.has(f.key)) return;
            seenFileKeys.add(f.key);
            entries.push({ file: f, folderKey: folder.key, folderName: folder.name });
          });
          for (const childFolder of folderContents.folders ?? []) {
            await collectFolder(childFolder, folder.key);
          }
        } catch (err) {
          console.error(`Failed to list folder ${folder.name}:`, err);
        }
      };

      for (const item of items) {
        if (item.type === 'file') {
          if (seenFileKeys.has(item.key)) continue;
          seenFileKeys.add(item.key);
          entries.push({ file: item as FtpFile, folderKey: null, folderName: null });
        } else if (item.type === 'folder') {
          await collectFolder(item as FtpFolder, null);
        }
      }

      setFileEntries(entries);
      setFolderItems(folders);
      setLoadingFiles(false);
    };

    fetchAllFiles();
  }, [items]);

  useEffect(() => {
    Promise.all([
      api.getBatches() as Promise<{ id: string; name: string }[]>,
      api.getSubjects() as Promise<{ id: string; name: string }[]>,
    ]).then(([b, s]) => {
      setBatches(b);
      const preset = selectedBatch?.id;
      if (preset && b.some(x => x.id === preset)) setTargetBatchIds([preset]);
      setSubjects(s);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (selectedBatch?.id) setTargetBatchIds([selectedBatch.id]);
  }, [selectedBatch?.id]);

  const handleSubmit = async () => {
    if (fileEntries.length === 0) { setError('No files found to add'); return; }

    setSaving(true);
    setError('');
    try {
      if (targetBatchIds.length === 0) {
        onDone('No batch selected. Assignment skipped.');
        onClose();
        return;
      }

      // Build unique folder groups from selected folders
      const uniqueFolders = folderItems.map(f => ({
        folderName: f.name,
        folderKey: f.key,
        parentFolderKey: f.parentFolderKey ?? null,
      }));
      let assignedTotal = 0;
      let skippedTotal = 0;
      let foldersCreatedTotal = 0;

      for (const batchId of targetBatchIds) {
        const res = await api.bulkAssignMaterialsToBatch({
          batchId,
          subjectId: subjectId || undefined,
          folders: uniqueFolders.length > 0 ? uniqueFolders : undefined,
          items: fileEntries.map(e => ({
            fileKey:   e.file.key,
            fileUrl:   e.file.url,
            title:     e.file.name,
            folderKey: e.folderKey ?? undefined,
          })),
        }) as { assigned: number; skipped?: number; foldersCreated?: number };
        assignedTotal += res.assigned ?? 0;
        skippedTotal += res.skipped ?? 0;
        foldersCreatedTotal += res.foldersCreated ?? 0;
      }

      const folderMsg = foldersCreatedTotal > 0
        ? ` in ${foldersCreatedTotal} folder${foldersCreatedTotal !== 1 ? 's' : ''}`
        : '';
      const skippedMsg = skippedTotal > 0
        ? ` (${skippedTotal} duplicate${skippedTotal === 1 ? '' : 's'} skipped)`
        : '';
      onDone(
        `${assignedTotal} file${assignedTotal !== 1 ? 's' : ''} added across ${targetBatchIds.length} batch${targetBatchIds.length !== 1 ? 'es' : ''}${folderMsg}${skippedMsg}`
      );
      onClose();
    } catch (e) {
      setError((e as Error).message ?? 'Failed');
    } finally {
      setSaving(false);
    }
  };

  const totalFiles  = fileEntries.length;
  const totalFolders = folderItems.length;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-sm max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Add to Batch</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {loadingFiles ? (
                <span className="flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin"/> Loading files...
                </span>
              ) : (
                <>
                  {totalFiles} file{totalFiles !== 1 ? 's' : ''}
                  {totalFolders > 0 && ` · ${totalFolders} folder${totalFolders !== 1 ? 's' : ''} (preserved)`}
                </>
              )}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          {loadingFiles ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground"/>
            </div>
          ) : (
            <>
              {/* Folder preview */}
              {totalFolders > 0 && (
                <div className="rounded-lg bg-primary/5 border border-primary/20 px-3 py-2.5 space-y-1">
                  <p className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <FolderOpen className="h-3.5 w-3.5"/> Folder structure will be preserved
                  </p>
                  <div className="space-y-0.5">
                    {folderItems.map(f => (
                      <p key={f.key} className="text-xs text-muted-foreground pl-5">
                        📁 {f.name} ({fileEntries.filter(e => e.folderKey === f.key).length} files)
                      </p>
                    ))}
                    {fileEntries.filter(e => !e.folderKey).length > 0 && (
                      <p className="text-xs text-muted-foreground pl-5">
                        📄 {fileEntries.filter(e => !e.folderKey).length} loose file{fileEntries.filter(e => !e.folderKey).length !== 1 ? 's' : ''}
                      </p>
                    )}
                  </div>
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Batches (optional)</label>
                <div className="max-h-28 overflow-y-auto pr-1 space-y-2">
                  {batches.map(b => (
                    <label
                      key={b.id}
                      className="flex items-start gap-2.5 rounded-lg border border-border/40 bg-muted/20 px-3 py-2.5 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={targetBatchIds.includes(b.id)}
                        onChange={() => setTargetBatchIds(prev => prev.includes(b.id) ? prev.filter(id => id !== b.id) : [...prev, b.id])}
                        className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary/30"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-foreground truncate">{b.name}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              {subjects.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Subject (optional)</label>
                  <select value={subjectId} onChange={e => setSubjectId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
                    <option value="">— None —</option>
                    {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              )}
            </>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleSubmit} disabled={saving || loadingFiles || fileEntries.length === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>}
              {saving ? 'Adding…' : 'Save Assignment'}
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}

// ─── Add to Preset Modal ──────────────────────────────────────────────────────
function AddToPresetModal({ items, onClose, onDone }: {
  items: FtpFile[];
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [presets, setPresets]   = useState<Preset[]>([]);
  const [presetId, setPresetId] = useState('');
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');
  useEffect(() => {
    api.getPresets().then((p: unknown) => {
      const arr = p as Preset[];
      setPresets(arr);
      if (arr.length) setPresetId(arr[0].id);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);
  const handleAdd = async () => {
    if (!presetId) { setError('Select a preset'); return; }
    setSaving(true); setError('');
    try {
      let added = 0;
      for (const f of items) {
        try { await api.addPresetMaterial(presetId, { fileKey: f.key, fileUrl: f.url, title: f.name }); added++; }
        catch { /* skip duplicates */ }
      }
      onDone(`${added} material${added !== 1 ? 's' : ''} added to preset`);
      onClose();
    } catch (e) { setError((e as Error).message ?? 'Failed'); }
    finally { setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-sm" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Add to Preset</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{items.length} file{items.length !== 1 ? 's' : ''}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground"/></div>
          ) : presets.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No presets found. Create one in the Presets section first.</p>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Preset *</label>
              <select value={presetId} onChange={e => setPresetId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
                {presets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleAdd} disabled={saving || loading || presets.length === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <BookmarkPlus className="h-4 w-4"/>}
              {saving ? 'Adding…' : 'Add to Preset'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Existing single-assign modal ─────────────────────────────────────────────
function AssignMaterialBatchModal({ file, selectedBatch, onClose, onAssigned }: {
  file: FtpFile; selectedBatch?: { id: string; name: string } | null; onClose: () => void; onAssigned: (msg: string, type?: 'success' | 'info') => void;
}) {
  const [batches, setBatches] = useState<{ id: string; name: string }[]>([]);
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(true);
  const [assignedMaterialIdsByBatch, setAssignedMaterialIdsByBatch] = useState<Record<string, string[]>>({});
  // Checkbox-based batch picker (multi-select, optional).
  const [targetBatchIds, setTargetBatchIds] = useState<string[]>([]);
  const [subjectId, setSubjectId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([
      api.getBatches() as Promise<{ id: string; name: string }[]>,
      api.getSubjects() as Promise<{ id: string; name: string }[]>,
    ]).then(([b, s]) => {
      setBatches(b);
      setSubjects(s); if (s.length) setSubjectId(s[0].id);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingAssignments(true);
    api.getAllMaterials()
      .then((data) => {
        if (!active) return;
        const rows = (data as Array<{
          id: string;
          batchId?: string;
          subjectId?: string;
          ftpFileKey?: string;
        }>) || [];
        const related = rows.filter((row) => row.ftpFileKey === file.key && row.batchId);
        const byBatch: Record<string, string[]> = {};
        for (const row of related) {
          const batchId = row.batchId as string;
          if (!byBatch[batchId]) byBatch[batchId] = [];
          byBatch[batchId].push(row.id);
        }
        setAssignedMaterialIdsByBatch(byBatch);
        setTargetBatchIds(Object.keys(byBatch));
        if (related[0]?.subjectId) setSubjectId(related[0].subjectId);
      })
      .catch(() => {
        if (!active) return;
        setAssignedMaterialIdsByBatch({});
        setTargetBatchIds(selectedBatch?.id ? [selectedBatch.id] : []);
      })
      .finally(() => {
        if (active) setLoadingAssignments(false);
      });
    return () => {
      active = false;
    };
  }, [file.key, selectedBatch?.id]);

  const handleSubmit = async () => {
    setSaving(true); setError('');
    try {
      const existingBatchIds = Object.keys(assignedMaterialIdsByBatch);
      const selectedSet = new Set(targetBatchIds);
      const existingSet = new Set(existingBatchIds);

      const toAssign = targetBatchIds.filter((batchId) => !existingSet.has(batchId));
      const toUnassign = existingBatchIds.filter((batchId) => !selectedSet.has(batchId));

      let assigned = 0;
      let skipped = 0;
      let unassigned = 0;

      for (const batchId of toAssign) {
        const result = await api.ftpAssignToBatch({
          fileKey: file.key, fileUrl: file.url,
          title: file.name, batchId, subjectId,
        }) as { skipped?: boolean; message?: string };
        if (result?.skipped) skipped += 1;
        else assigned += 1;
      }

      for (const batchId of toUnassign) {
        const materialIds = assignedMaterialIdsByBatch[batchId] || [];
        for (const materialId of materialIds) {
          await api.removeMaterialFromBatch(materialId);
          unassigned += 1;
        }
      }

      if (assigned === 0 && unassigned === 0) {
        onAssigned('No changes made', 'info');
      } else {
        const parts: string[] = [];
        if (assigned > 0) parts.push(`${assigned} assigned`);
        if (unassigned > 0) parts.push(`${unassigned} unassigned`);
        if (skipped > 0) parts.push(`${skipped} duplicate${skipped === 1 ? '' : 's'} skipped`);
        onAssigned(parts.join(' · '), 'success');
      }
      onClose();
    } catch (e) { setError((e as Error).message ?? 'Failed'); }
    finally { setSaving(false); }
  };
  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-sm max-h-[85vh] overflow-y-auto" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Add to Batch</h2>
            <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-[220px]">{file.name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          {loadingAssignments ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground"/>
            </div>
          ) : (
            <>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Batches (optional)</label>
            <div className="max-h-28 overflow-y-auto pr-1 space-y-2">
              {batches.map(b => (
                <label
                  key={b.id}
                  className="flex items-start gap-2.5 rounded-lg border border-border/40 bg-muted/20 px-3 py-2.5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={targetBatchIds.includes(b.id)}
                    onChange={() => setTargetBatchIds(prev => prev.includes(b.id) ? prev.filter(id => id !== b.id) : [...prev, b.id])}
                    className="mt-0.5 h-4 w-4 rounded border-border text-primary focus:ring-primary/30"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground truncate">{b.name}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          {subjects.length>0&&(
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Subject (optional)</label>
              <select value={subjectId} onChange={e=>setSubjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
                <option value="">— None —</option>
                {subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}
            </>
          )}
          {error&&<p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleSubmit} disabled={saving || loadingAssignments}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving?<Loader2 className="h-4 w-4 animate-spin"/>:<Check className="h-4 w-4"/>}
              {saving?'Saving…':'Save Assignment'}
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}


function RenameModal({ item, onClose, onRenamed }: {
  item: FtpFile | FtpFolder; onClose: () => void; onRenamed: (n: string) => void;
}) {
  const [name, setName] = useState(item.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.select(); }, []);
  const submit = async () => {
    if (!name.trim()) { setError('Name cannot be empty'); return; }
    setSaving(true); setError('');
    try { await api.ftpRename(item.key, name.trim()); onRenamed(name.trim()); onClose(); }
    catch (e) { setError((e as Error).message ?? 'Rename failed'); }
    finally { setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-sm" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-bold text-foreground">Rename {item.type === 'folder' ? 'Folder' : 'File'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          <input ref={ref} value={name} onChange={e=>setName(e.target.value)} onKeyDown={e=>e.key==='Enter'&&submit()}
            className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={submit} disabled={saving}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>}
              {saving ? 'Saving…' : 'Rename'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function NewFolderModal({ currentPath, onClose, onCreated }: {
  currentPath: string; onClose: () => void; onCreated: (f: FtpFolder) => void;
}) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const submit = async () => {
    if (!name.trim()) { setError('Folder name is required'); return; }
    setSaving(true); setError('');
    try { const f = await api.ftpCreateFolder({ path: currentPath, name: name.trim() }); onCreated(f); onClose(); }
    catch (e) { setError((e as Error).message ?? 'Failed'); }
    finally { setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-sm" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-bold text-foreground">New Folder</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          <input ref={ref} value={name} onChange={e=>setName(e.target.value)} onKeyDown={e=>e.key==='Enter'&&submit()}
            placeholder="e.g. algebra"
            className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"/>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={submit} disabled={saving}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <FolderPlus className="h-4 w-4"/>}
              {saving ? 'Creating…' : 'Create'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function UploadModal({ currentPath, onClose, onUploaded }: {
  currentPath: string; onClose: () => void; onUploaded: (f: FtpFile) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<Record<string,'pending'|'done'|'error'>>({});
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const addFiles = (fl: FileList|null) => { if(fl) setFiles(p=>[...p,...Array.from(fl)]); };
  const handleUpload = async () => {
    if (!files.length) { setError('Select at least one file'); return; }
    setUploading(true); setError('');
    let last: FtpFile|null = null;
    for (const file of files) {
      setProgress(p=>({...p,[file.name]:'pending'}));
      try {
        const fd = new FormData(); fd.append('file',file); fd.append('path', currentPath.replace(/\/$/, ''));
        last = await api.ftpUpload(fd);
        setProgress(p=>({...p,[file.name]:'done'}));
      } catch { setProgress(p=>({...p,[file.name]:'error'})); }
    }
    setUploading(false);
    if (last) { onUploaded(last); onClose(); }
  };
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-md" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">Upload Files</h2>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono">/{currentPath||'materials'}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
        </div>
        <div className="p-5 space-y-4">
          <div
            onDragOver={e=>{e.preventDefault();setDragging(true);}}
            onDragLeave={()=>setDragging(false)}
            onDrop={e=>{e.preventDefault();setDragging(false);addFiles(e.dataTransfer.files);}}
            onClick={()=>fileRef.current?.click()}
            className={cn('flex flex-col items-center justify-center gap-3 py-10 rounded-xl border-2 border-dashed cursor-pointer transition-all',
              dragging?'border-primary bg-primary/5':'border-border hover:border-primary/40 hover:bg-muted/40')}>
            <ArrowUpToLine className={cn('h-8 w-8 transition-colors',dragging?'text-primary':'text-muted-foreground')}/>
            <div className="text-center">
              <p className="text-sm font-medium text-foreground">Drop files here</p>
              <p className="text-xs text-muted-foreground mt-0.5">or click to browse • max 500 MB</p>
            </div>
          </div>
          <input ref={fileRef} type="file" multiple className="hidden" onChange={e=>addFiles(e.target.files)}/>
          {files.length > 0 && (
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {files.map(f=>(
                <div key={f.name} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-muted/50 text-sm">
                  <FileIcon ext={f.name.split('.').pop()??''} className="h-4 w-4"/>
                  <span className="flex-1 truncate text-foreground text-xs">{f.name}</span>
                  <span className="text-muted-foreground text-xs shrink-0">{(f.size/1024/1024).toFixed(1)} MB</span>
                  {progress[f.name]==='done'    && <Check className="h-3.5 w-3.5 text-green-500 shrink-0"/>}
                  {progress[f.name]==='error'   && <X className="h-3.5 w-3.5 text-destructive shrink-0"/>}
                  {progress[f.name]==='pending' && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0"/>}
                </div>
              ))}
            </div>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium">Cancel</button>
            <button onClick={handleUpload} disabled={uploading||!files.length}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {uploading?<Loader2 className="h-4 w-4 animate-spin"/>:<Upload className="h-4 w-4"/>}
              {uploading?`Uploading ${files.length}…`:`Upload ${files.length||''} File(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function FilePreview({ file, onClose }: { file: FtpFile; onClose: () => void; }) {
  const [signedUrl, setSignedUrl] = useState<string|null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api.ftpSignedUrl(file.key).then(r=>setSignedUrl(r.url)).catch(()=>setSignedUrl(file.url)).finally(()=>setLoading(false));
  }, [file.key, file.url]);
  const isVideo = file.mediaType==='video';
  const isPdf   = file.ext==='pdf';
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-elevated border border-border/50 w-full max-w-2xl max-h-[90vh] flex flex-col" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileIcon ext={file.ext} className="h-5 w-5 shrink-0"/>
            <span className="text-sm font-semibold text-foreground truncate">{file.name}</span>
            <span className="text-xs text-muted-foreground shrink-0">{file.sizeFormatted}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 ml-2">
            {signedUrl && (
              <a href={signedUrl} download={file.name} target="_blank" rel="noreferrer"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-medium hover:bg-primary/20 transition-colors">
                <Download className="h-3.5 w-3.5"/> Download
              </a>
            )}
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-4 w-4"/></button>
          </div>
        </div>
        <div className="flex-1 overflow-hidden p-4">
          {loading ? (
            <div className="flex items-center justify-center h-48"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground"/></div>
          ) : isVideo && signedUrl ? (
            <video src={signedUrl} controls className="w-full rounded-lg max-h-[60vh]"/>
          ) : isPdf && signedUrl ? (
            <iframe src={signedUrl} className="w-full rounded-lg" style={{height:'60vh'}} title={file.name}/>
          ) : (
            <div className="flex flex-col items-center justify-center h-48 gap-3 text-muted-foreground">
              <FileIcon ext={file.ext} className="h-12 w-12"/>
              <p className="text-sm">Preview not available</p>
              {signedUrl && (
                <a href={signedUrl} download={file.name} target="_blank" rel="noreferrer"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg gradient-primary text-primary-foreground text-sm font-medium">
                  <Download className="h-4 w-4"/> Download to view
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function fmtDate(iso?: string) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

// ─── Item dropdown menu ───────────────────────────────────────────────────────
function ItemDropdown({ item, canWrite, onPreview, onCopyUrl, onDownload, onAssign, onAddToPreset, onRename, onDelete, onClose }: {
  item: FtpFile | FtpFolder; canWrite: boolean;
  onPreview?: () => void; onCopyUrl?: () => void; onDownload?: () => void;
  onAssign?: () => void; onAddToPreset?: () => void;
  onRename: () => void; onDelete: () => void; onClose: () => void;
}) {
  return (
    <div className="bg-card border border-border rounded-xl shadow-elevated py-1 min-w-[180px]" onClick={e=>e.stopPropagation()}>
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border mb-0.5">
        {item.type==='folder'
          ? <Folder className="h-4 w-4 text-amber-500 shrink-0"/>
          : <FileIcon ext={(item as FtpFile).ext} className="h-4 w-4"/>}
        <span className="text-xs font-semibold text-foreground truncate max-w-[120px]">{item.name}</span>
      </div>
      {item.type==='file' && onPreview && (
        <button onClick={()=>{onPreview();onClose();}} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors">
          <Eye className="h-4 w-4 text-muted-foreground"/> Preview
        </button>
      )}
      {item.type==='folder' && (
        <button onClick={onClose} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors">
          <FolderOpen className="h-4 w-4 text-muted-foreground"/> Open
        </button>
      )}
      {onCopyUrl && (
        <button onClick={()=>{onCopyUrl();onClose();}} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors">
          <Link className="h-4 w-4 text-muted-foreground"/> Copy URL
        </button>
      )}
      {onDownload && (
        <button onClick={()=>{onDownload();onClose();}} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors">
          <Download className="h-4 w-4 text-muted-foreground"/> Download
        </button>
      )}
      {onAssign && (
        <button onClick={()=>{onAssign();onClose();}} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors">
          <Plus className="h-4 w-4 text-muted-foreground"/> Add to Batch
        </button>
      )}
      {item.type==='file' && onAddToPreset && (
        <button onClick={()=>{onAddToPreset();onClose();}} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors">
          <BookmarkPlus className="h-4 w-4 text-muted-foreground"/> Add to Preset
        </button>
      )}
      {canWrite && (
        <button onClick={()=>{onRename();onClose();}} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors">
          <Pencil className="h-4 w-4 text-muted-foreground"/> Rename
        </button>
      )}
      {canWrite && (
        <>
          <div className="border-t border-border my-0.5"/>
          <button onClick={()=>{onDelete();onClose();}} className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors">
            <Trash2 className="h-4 w-4"/> Delete
          </button>
        </>
      )}
    </div>
  );
}

// ─── Grid Card with checkbox ──────────────────────────────────────────────────
function GridCard({ item, canWrite, onOpen, onPreview, onCopyUrl, onDownload, onAssign, onAddToPreset, onRename, onDelete, deleting, selected, onToggleSelect, selectionMode }: {
  item: FtpFile | FtpFolder; canWrite: boolean;
  onOpen?: () => void; onPreview?: () => void; onCopyUrl?: () => void; onDownload?: () => void;
  onAssign?: () => void; onAddToPreset?: () => void;
  onRename: () => void; onDelete: () => void; deleting: boolean;
  selected: boolean; onToggleSelect: () => void; selectionMode: boolean;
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
      // If button is within 220px of left edge, open dropdown to the right instead
      setDropLeft(rect.left < 220);
    }
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);
  const isFolder = item.type === 'folder';
  const file = item as FtpFile;
  const fileMeta = file as FtpFile & { updatedAt?: string };
  const handleClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (menuOpen) return;
    if (selectionMode) { onToggleSelect(); return; }
    if (isFolder && onOpen) onOpen(); else if (!isFolder && onPreview) onPreview();
  };
  const startLongPress = () => {
    if (selectionMode) return;
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      onToggleSelect();
    }, LONG_PRESS_MS);
  };
  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };
  return (
    <div className={cn(
      'group relative bg-card rounded-xl border transition-all cursor-pointer overflow-visible',
      selected ? 'border-primary ring-2 ring-primary/30 shadow-md' : 'border-border hover:border-primary/30 hover:shadow-card-hover'
    )}
      onTouchStart={startLongPress}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}>
      {/* Checkbox */}
      <div
        className={cn('absolute top-1.5 left-1.5 z-10 transition-opacity', selectionMode || selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}
        onClick={e => { e.stopPropagation(); onToggleSelect(); }}
      >
        <div className={cn('h-5 w-5 rounded flex items-center justify-center border-2 transition-colors shadow-sm',
          selected ? 'bg-primary border-primary text-primary-foreground' : 'bg-background/90 border-border/80 hover:border-primary/50')}>
          {selected && <Check className="h-3 w-3"/>}
        </div>
      </div>
      <div className="flex items-center justify-center bg-muted/40 rounded-t-xl" style={{height:'110px'}} onClick={handleClick}>
        {isFolder ? <Folder className="h-14 w-14 text-amber-400 drop-shadow-sm"/> : <FileIcon ext={file.ext} className="h-14 w-14"/>}
      </div>
      <div className="px-3 py-2.5" onClick={handleClick}>
        <p className="text-xs font-semibold text-foreground truncate">{item.name}</p>
        <div className="flex items-center justify-between mt-0.5 gap-1">
          <span className="text-[10px] text-muted-foreground">{!isFolder && file.sizeFormatted ? file.sizeFormatted : ''}</span>
          <span className="text-[10px] text-muted-foreground">{!isFolder && fileMeta.updatedAt ? fmtDate(fileMeta.updatedAt) : ''}</span>
        </div>
      </div>
      <div ref={menuRef} className="absolute top-1.5 right-1.5 z-10">
        {deleting ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground m-1"/> : (
          <button onClick={e=>{e.stopPropagation();setMenuOpen(v=>!v);}}
            className={cn('p-1 rounded-lg transition-all text-muted-foreground hover:bg-background/80 hover:text-foreground', menuOpen?'opacity-100 bg-background/80':'opacity-0 group-hover:opacity-100')}>
            <MoreHorizontal className="h-3.5 w-3.5"/>
          </button>
        )}
        {menuOpen && (
          <div className={cn('absolute top-7 z-50', dropLeft ? 'left-0' : 'right-0')}>
            <ItemDropdown item={item} canWrite={canWrite} onPreview={onPreview} onCopyUrl={onCopyUrl} onDownload={onDownload}
              onAssign={onAssign} onAddToPreset={onAddToPreset}
              onRename={onRename} onDelete={onDelete} onClose={()=>setMenuOpen(false)}/>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── List Row with checkbox ────────────────────────────────────────────────────
function ListRow({ item, canWrite, onOpen, onPreview, onCopyUrl, onDownload, onAssign, onAddToPreset, onRename, onDelete, deleting, selected, onToggleSelect, selectionMode }: {
  item: FtpFile | FtpFolder; canWrite: boolean;
  onOpen?: () => void; onPreview?: () => void; onCopyUrl?: () => void; onDownload?: () => void;
  onAssign?: () => void; onAddToPreset?: () => void;
  onRename: () => void; onDelete: () => void; deleting: boolean;
  selected: boolean; onToggleSelect: () => void; selectionMode: boolean;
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
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);
  const isFolder = item.type === 'folder';
  const file = item as FtpFile;
  const fileMeta = file as FtpFile & { updatedAt?: string };
  const handleMainClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (selectionMode) { onToggleSelect(); return; }
    if (isFolder && onOpen) onOpen(); else if (onPreview) onPreview();
  };
  const startLongPress = () => {
    if (selectionMode) return;
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      onToggleSelect();
    }, LONG_PRESS_MS);
  };
  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };
  return (
    <div className={cn('group flex items-center gap-3 px-4 py-2.5 border-b border-border/50 last:border-b-0 cursor-pointer transition-colors',
      selected ? 'bg-primary/5' : 'hover:bg-muted/40')}
      onTouchStart={startLongPress}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}>
      <div
        className={cn('shrink-0 transition-opacity', selectionMode || selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}
        onClick={e => { e.stopPropagation(); onToggleSelect(); }}
      >
        <div className={cn('h-4 w-4 rounded border-2 flex items-center justify-center transition-colors',
          selected ? 'bg-primary border-primary text-primary-foreground' : 'border-border hover:border-primary/50')}>
          {selected && <Check className="h-2.5 w-2.5"/>}
        </div>
      </div>
      {isFolder ? <Folder className="h-5 w-5 text-amber-500 shrink-0"/> : <FileIcon ext={file.ext} className="h-5 w-5 shrink-0"/>}
      <button onClick={handleMainClick} className="flex-1 text-left min-w-0">
        <span className="text-sm font-medium text-foreground truncate block hover:text-primary transition-colors">{item.name}</span>
      </button>
      <span className="text-xs text-muted-foreground text-right w-20 hidden sm:block">{!isFolder&&file.sizeFormatted?file.sizeFormatted:'—'}</span>
      <span className="text-xs text-muted-foreground text-right w-28 hidden md:block">{!isFolder&&fileMeta.updatedAt?fmtDate(fileMeta.updatedAt):'—'}</span>
      <div ref={menuRef} className="relative shrink-0">
        {deleting ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground"/> : (
          <button onClick={e=>{e.stopPropagation();setMenuOpen(v=>!v);}}
            className={cn('p-1.5 rounded-lg transition-all text-muted-foreground hover:bg-muted hover:text-foreground', menuOpen?'opacity-100':'opacity-0 group-hover:opacity-100')}>
            <MoreHorizontal className="h-4 w-4"/>
          </button>
        )}
        {menuOpen && (
          <div className={cn('absolute z-50', dropLeft ? 'left-0' : 'right-0')}>
            <ItemDropdown item={item} canWrite={canWrite} onPreview={onPreview} onCopyUrl={onCopyUrl} onDownload={onDownload}
              onAssign={onAssign} onAddToPreset={onAddToPreset}
              onRename={onRename} onDelete={onDelete} onClose={()=>setMenuOpen(false)}/>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function AllMaterialsPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const isCoach = user?.role === 'coach';
  const batchFilterEnabled = !isCoach;
  const [dir, setDir]                       = useState<FtpDirectory|null>(null);
  const [currentPath, setCurrentPath]       = useState('');
  const [loading, setLoading]               = useState(true);
  const [search, setSearch]                 = useState('');
  const [sortBy, setSortBy]                 = useState<'name' | 'date' | 'type' | 'size'>('name');
  const [viewMode, setViewMode]             = useState<'grid'|'list'>('grid');
  const [showUpload, setShowUpload]         = useState(false);
  const [showNewFolder, setShowNewFolder]   = useState(false);
  const [renameTarget, setRenameTarget]     = useState<FtpFile|FtpFolder|null>(null);
  const [previewFile, setPreviewFile]       = useState<FtpFile|null>(null);
  const [toast, setToast]                   = useState<{msg:string;type:'info'|'error'|'success'}|null>(null);
  const [deleting, setDeleting]             = useState<string|null>(null);
  const [assignTarget, setAssignTarget]     = useState<FtpFile|null>(null);
  const [presetSingleTarget, setPresetSingleTarget] = useState<FtpFile|null>(null);

  // Multi-select
  const [selectedKeys, setSelectedKeys]     = useState<Set<string>>(new Set());
  const selectionMode = selectedKeys.size > 0;
  const toggleSelect = useCallback((key: string) => {
    setSelectedKeys(prev => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  }, []);
  const clearSelection = useCallback(() => setSelectedKeys(new Set()), []);

  const [showBulkAddBatch, setShowBulkAddBatch] = useState(false);
  const [bulkAddItems, setBulkAddItems] = useState<(FtpFile | FtpFolder)[] | null>(null);
  const [showBulkPreset, setShowBulkPreset]     = useState(false);

  const getSelectedItems = useCallback((): (FtpFile|FtpFolder)[] => [
    ...(dir?.folders??[]).filter(f=>selectedKeys.has(f.key)),
    ...(dir?.files??[]).filter(f=>selectedKeys.has(f.key)),
  ], [dir, selectedKeys]);
  const getSelectedFiles = useCallback((): FtpFile[] =>
    (dir?.files??[]).filter(f=>selectedKeys.has(f.key)), [dir, selectedKeys]);
  const openBulkAddToBatch = useCallback((items: (FtpFile | FtpFolder)[]) => {
    setBulkAddItems(items);
    setShowBulkAddBatch(true);
  }, []);

  // Batch filter
  const [batches, setBatches]                       = useState<Batch[]>([]);
  const [selectedBatchId, setSelectedBatchId]       = useState('');
  const [batchMaterials, setBatchMaterials]         = useState<{id:string;title:string;fileUrl?:string;fileType?:string;folderId?:string|null}[]|null>(null);
  const [batchFolders, setBatchFolders]             = useState<MaterialFolder[]>([]);
  const [batchOpenFolderId, setBatchOpenFolderId]   = useState<string | null>(null);
  const [loadingBatchMats, setLoadingBatchMats]     = useState(false);
  const [removingFromBatch, setRemovingFromBatch]   = useState<string|null>(null);
  const [removingBatchFolderId, setRemovingBatchFolderId] = useState<string | null>(null);

  const showToast = useCallback((msg:string, type:'info'|'error'|'success'='info') => {
    setToast({msg,type}); setTimeout(()=>setToast(null),3000);
  },[]);

  useEffect(()=>{
    if (!batchFilterEnabled) {
      setBatches([]);
      return;
    }
    api.getBatches().then(b=>setBatches(b as Batch[])).catch(()=>{});
  },[batchFilterEnabled]);

  useEffect(()=>{
    if (!batchFilterEnabled) {
      setBatchMaterials(null);
      setBatchFolders([]);
      setBatchOpenFolderId(null);
      return;
    }
    if (!selectedBatchId) {
      setBatchMaterials(null);
      setBatchFolders([]);
      setBatchOpenFolderId(null);
      return;
    }
    setLoadingBatchMats(true);
    setBatchOpenFolderId(null);
    Promise.all([
      api.getMaterials({batchId:selectedBatchId}) as Promise<{id:string;title:string;fileUrl?:string;fileType?:string;folderId?:string|null}[]>,
      api.getMaterialFolders({batchId:selectedBatchId}) as Promise<MaterialFolder[]>,
    ])
      .then(([mats, folders]) => {
        setBatchMaterials(mats);
        setBatchFolders(folders);
      })
      .catch(() => {
        setBatchMaterials([]);
        setBatchFolders([]);
      })
      .finally(() => setLoadingBatchMats(false));
  },[batchFilterEnabled, selectedBatchId]);

  const currentPathRef = useRef(currentPath);
  useEffect(()=>{ currentPathRef.current=currentPath; },[currentPath]);

  const load = useCallback(async(path?:string)=>{
    const p = path!==undefined ? path : currentPathRef.current;
    setLoading(true); clearSelection();
    try { const d = await api.ftpList(p); setDir(d); setCurrentPath(p); }
    catch(e){ showToast((e as Error).message??'Failed to load','error'); }
    finally{ setLoading(false); }
  },[showToast,clearSelection]);

  useEffect(()=>{ load(''); },[]);// eslint-disable-line

  const canWrite = useCallback(()=>{
    return !!user && user.role !== 'student';
  },[user]);

  const handleDelete = useCallback(async(item:FtpFile|FtpFolder)=>{
    if(!confirm(`Delete "${item.name}"? This cannot be undone.`)) return;
    setDeleting(item.key);
    try {
      await api.ftpDelete(item.key);
      setDir(prev=>prev?{...prev,folders:prev.folders.filter(f=>f.key!==item.key),files:prev.files.filter(f=>f.key!==item.key)}:prev);
      showToast('Deleted','success');
    } catch(e){ showToast((e as Error).message??'Delete failed','error'); }
    finally{ setDeleting(null); }
  },[showToast]);

  const handleBulkDelete = async()=>{
    const items = getSelectedItems();
    if (!items.length) return;
    if (!confirm(`Delete ${items.length} item${items.length!==1?'s':''}? This cannot be undone.`)) return;
    let failed=0;
    for(const item of items){ try{ await api.ftpDelete(item.key); }catch{ failed++; } }
    clearSelection(); await load();
    showToast(failed>0?`Deleted with ${failed} error(s)`:`${items.length} item${items.length!==1?'s':''} deleted`, failed>0?'error':'success');
  };

  const handleRemoveFromBatch = async(matId:string)=>{
    setRemovingFromBatch(matId);
    try {
      await api.removeMaterialFromBatch(matId);
      setBatchMaterials(prev=>prev?prev.filter(m=>m.id!==matId):prev);
      showToast('Removed from batch','success');
    } catch(e){ showToast((e as Error).message??'Failed','error'); }
    finally{ setRemovingFromBatch(null); }
  };

  const handleRemoveFolderFromBatch = async (folderId: string) => {
    if (!batchMaterials) return;
    if (!confirm('Remove all files from this folder (including subfolders) from the batch?')) return;

    const collectDescendants = (id: string): string[] => {
      const children = batchFolders.filter(f => f.parentFolderId === id).map(f => f.id);
      return children.reduce<string[]>((acc, childId) => {
        acc.push(childId, ...collectDescendants(childId));
        return acc;
      }, []);
    };

    const targetFolderIds = new Set([folderId, ...collectDescendants(folderId)]);
    const targetFolderIdList = Array.from(targetFolderIds);
    const targetMaterialIds = batchMaterials
      .filter(m => m.folderId && targetFolderIds.has(m.folderId))
      .map(m => m.id);

    setRemovingBatchFolderId(folderId);
    try {
      let failed = 0;
      if (targetMaterialIds.length > 0) {
        for (const materialId of targetMaterialIds) {
          try {
            await api.removeMaterialFromBatch(materialId);
          } catch {
            failed += 1;
          }
        }
      }

      setBatchMaterials(prev => prev ? prev.filter(m => !targetMaterialIds.includes(m.id)) : prev);

      // Remove folder records too (deepest first), so empty folders don't linger in UI.
      const folderIdsByDepth = targetFolderIdList.sort((a, b) => {
        const depth = (id: string) => {
          let d = 0;
          let cursor = batchFolderById[id];
          while (cursor?.parentFolderId) {
            d += 1;
            cursor = batchFolderById[cursor.parentFolderId];
          }
          return d;
        };
        return depth(b) - depth(a);
      });
      for (const id of folderIdsByDepth) {
        try {
          await api.deleteMaterialFolder(id);
        } catch {
          // Folder delete can fail when already removed or not permitted; file cleanup still succeeds.
        }
      }

      setBatchFolders(prev => prev.filter(f => !targetFolderIds.has(f.id)));
      if (batchOpenFolderId && targetFolderIds.has(batchOpenFolderId)) {
        setBatchOpenFolderId(null);
      }

      if (targetMaterialIds.length === 0) {
        showToast('Folder removed', 'success');
      } else if (failed > 0) {
        showToast(`Removed ${targetMaterialIds.length - failed}/${targetMaterialIds.length} files`, 'error');
      } else {
        showToast(`Removed ${targetMaterialIds.length} file${targetMaterialIds.length !== 1 ? 's' : ''} and folder(s)`, 'success');
      }
    } finally {
      setRemovingBatchFolderId(null);
    }
  };

  const handleRenamed = useCallback((item:FtpFile|FtpFolder,newName:string)=>{
    setDir(prev=>{
      if(!prev) return prev;
      if(item.type==='folder') return{...prev,folders:prev.folders.map(f=>f.key===item.key?{...f,name:newName}:f)};
      return{...prev,files:prev.files.map(f=>f.key===item.key?{...f,name:newName}:f)};
    });
    showToast('Renamed','success');
  },[showToast]);

  const handleCopyUrl = useCallback(async(file:FtpFile)=>{
    try{ const r=await api.ftpSignedUrl(file.key); await navigator.clipboard.writeText(r.url); showToast('URL copied','success'); }
    catch{ showToast('Failed to copy URL','error'); }
  },[showToast]);

  const handleDownload = useCallback(async(file:FtpFile)=>{
    try{
      const r=await api.ftpSignedUrl(file.key);
      const a=document.createElement('a'); a.href=r.url; a.download=file.name; a.click();
    }catch{ showToast('Failed to get download URL','error'); }
  },[showToast]);

  const goUp=()=>{
    if(!currentPath) return;
    const parts=currentPath.replace(/\/$/,'').split('/'); parts.pop(); load(parts.join('/'));
  };

  const fFolders=(dir?.folders??[])
    .filter(f=>!search||f.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a,b)=>a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const fFiles  =(dir?.files??[])
    .filter(f=>!search||f.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a,b)=>{
      if (sortBy === 'size') return (b.size ?? 0) - (a.size ?? 0) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      if (sortBy === 'type') return (a.ext ?? '').localeCompare(b.ext ?? '', undefined, { sensitivity: 'base' }) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      if (sortBy === 'date') {
        const aMeta = a as FtpFile & { updatedAt?: string; lastModified?: string };
        const bMeta = b as FtpFile & { updatedAt?: string; lastModified?: string };
        const aTime = new Date(aMeta.updatedAt || aMeta.lastModified || 0).getTime();
        const bTime = new Date(bMeta.updatedAt || bMeta.lastModified || 0).getTime();
        return bTime - aTime || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  const batchFolderById = batchFolders.reduce<Record<string, MaterialFolder>>((acc, folder) => {
    acc[folder.id] = folder;
    return acc;
  }, {});
  const batchBreadcrumb: MaterialFolder[] = [];
  {
    let cursor = batchOpenFolderId ? batchFolderById[batchOpenFolderId] : undefined;
    while (cursor) {
      batchBreadcrumb.unshift(cursor);
      cursor = cursor.parentFolderId ? batchFolderById[cursor.parentFolderId] : undefined;
    }
  }
  const batchVisibleFolders = batchFolders
    .filter(f => (f.parentFolderId || null) === batchOpenFolderId)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const batchVisibleFiles = (batchMaterials ?? [])
    .filter(m => (m.folderId || null) === batchOpenFolderId)
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  const isEmpty =!loading&&fFolders.length===0&&fFiles.length===0;
  const allFilteredKeys=[...fFolders.map(f=>f.key),...fFiles.map(f=>f.key)];
  const allSelected=allFilteredKeys.length>0&&allFilteredKeys.every(k=>selectedKeys.has(k));
  const batchFilterActive = batchFilterEnabled && !!selectedBatchId;
  const selectedBatch = batchFilterActive ? batches.find(b => b.id === selectedBatchId) ?? null : null;

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Materials</h1>
          <p className="text-xs text-muted-foreground mt-0.5">{isAdmin?'Full filesystem access':'Browse all materials • upload to your folder'}</p>
        </div>
      </div>

      {/* Multi-select action bar */}
     {selectionMode && (
  <div className="sticky top-2 z-40 flex items-center gap-2 px-4 py-3 rounded-xl bg-card border border-primary/30 shadow-elevated ring-1 ring-primary/10 animate-fade-in flex-wrap">
    <div className="flex items-center gap-2">
      <div className={cn('h-5 w-5 rounded border-2 flex items-center justify-center bg-primary border-primary text-primary-foreground')}>
        <Check className="h-3 w-3"/>
      </div>
      <span className="text-sm font-semibold text-foreground">{selectedKeys.size} selected</span>
    </div>
    <div className="flex items-center gap-1.5 ml-auto flex-wrap">
      <button onClick={()=>allSelected?clearSelection():setSelectedKeys(new Set(allFilteredKeys))}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted text-xs font-medium text-foreground hover:bg-muted/80 transition-colors">
        {allSelected?'Deselect all':'Select all'}
      </button>
      {/* Change: Enable button when ANY items are selected (including folders) */}
      <button onClick={()=>openBulkAddToBatch(getSelectedItems())} disabled={getSelectedItems().length === 0}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-600 text-xs font-semibold hover:bg-blue-500/20 transition-colors disabled:opacity-40">
        <Plus className="h-3.5 w-3.5"/> Add to Batch
      </button>
      {/* Change: Keep preset for files only since Preset modal only accepts files */}
      <button onClick={()=>setShowBulkPreset(true)} disabled={getSelectedFiles().length === 0}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/10 text-purple-600 text-xs font-semibold hover:bg-purple-500/20 transition-colors disabled:opacity-40">
        <BookmarkPlus className="h-3.5 w-3.5"/> Add to Preset
      </button>
      {canWrite() && (
        <button onClick={handleBulkDelete}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-destructive/10 text-destructive text-xs font-semibold hover:bg-destructive/20 transition-colors">
          <Trash2 className="h-3.5 w-3.5"/> Delete
        </button>
      )}
      <button onClick={clearSelection}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">
        <X className="h-3.5 w-3.5"/> Cancel
      </button>
    </div>
  </div>
)}

      {/* Batch filter bar */}
      {batchFilterEnabled && batches.length>0&&(
        <div className="rounded-xl border border-border bg-card px-4 py-3">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground shrink-0">
              <BookOpen className="h-3.5 w-3.5"/> Filter by batch:
            </div>
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none flex-1">
              <button onClick={()=>setSelectedBatchId('')}
                className={cn('px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap',
                  !selectedBatchId?'bg-primary text-primary-foreground':'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground border border-border')}>
                All Files
              </button>
              {batches.map(b=>(
                <button key={b.id} onClick={()=>setSelectedBatchId(b.id)}
                  className={cn('px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap',
                    selectedBatchId===b.id?'bg-primary text-primary-foreground':'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground border border-border')}>
                  {b.name}
                </button>
              ))}
            </div>
            {loadingBatchMats&&<Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground shrink-0"/>}
          </div>
        </div>
      )}

      {/* Batch materials view */}
      {batchFilterActive&&(
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/30">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-foreground">
                {batches.find(b=>b.id===selectedBatchId)?.name??'Batch'} — Assigned Materials
              </span>
              {batchMaterials&&(
                <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                  {batchMaterials.length} file{batchMaterials.length!==1?'s':''}
                </span>
              )}
            </div>
            <button onClick={()=>setSelectedBatchId('')}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
              <X className="h-3.5 w-3.5"/> Clear filter
            </button>
          </div>
          <div className="p-4 min-h-32">
            {loadingBatchMats?(
              <div className="flex items-center justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-muted-foreground"/></div>
            ):!batchMaterials||batchMaterials.length===0?(
              <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
                <div className="h-12 w-12 rounded-xl bg-muted flex items-center justify-center"><Folder className="h-6 w-6 text-muted-foreground"/></div>
                <p className="text-sm font-semibold text-foreground">No materials assigned to this batch yet</p>
                <p className="text-xs text-muted-foreground">Use "Add to Batch" on any file below to assign it here.</p>
              </div>
            ):(
              <div className="space-y-3">
                <div className="flex items-center gap-1 text-xs text-muted-foreground border-b border-border pb-2">
                  <button
                    onClick={() => {
                      if (batchOpenFolderId === null) return;
                      const parentId = batchFolderById[batchOpenFolderId]?.parentFolderId ?? null;
                      setBatchOpenFolderId(parentId);
                    }}
                    disabled={batchOpenFolderId === null}
                    className="px-2 py-0.5 rounded border border-border bg-muted hover:bg-muted/80 text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Back
                  </button>
                  <button
                    onClick={() => setBatchOpenFolderId(null)}
                    className={cn(
                      'hover:text-foreground transition-colors',
                      batchOpenFolderId === null && 'text-foreground font-semibold'
                    )}
                  >
                    Root
                  </button>
                  {batchBreadcrumb.map(folder => (
                    <span key={folder.id} className="flex items-center gap-1">
                      <ChevronRight className="h-3 w-3" />
                      <button
                        onClick={() => setBatchOpenFolderId(folder.id)}
                        className={cn(
                          'hover:text-foreground transition-colors',
                          batchOpenFolderId === folder.id && 'text-foreground font-semibold'
                        )}
                      >
                        {folder.name}
                      </button>
                    </span>
                  ))}
                </div>

                {batchVisibleFolders.length === 0 && batchVisibleFiles.length === 0 ? (
                  <div className="text-center py-8 text-sm text-muted-foreground">This folder is empty</div>
                ) : (
                  <div className="divide-y divide-border/50">
                    {batchVisibleFolders.map(folder => {
                      const itemCount = (batchMaterials ?? []).filter(m => m.folderId === folder.id).length;
                      return (
                        <div key={folder.id} className="flex items-center gap-2 py-2.5 hover:bg-muted/30 rounded-lg px-2 transition-colors">
                          <button
                            onClick={() => setBatchOpenFolderId(folder.id)}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left"
                          >
                            <Folder className="h-5 w-5 text-amber-500 shrink-0" />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-foreground truncate">{folder.name}</p>
                              <p className="text-xs text-muted-foreground">{itemCount} file{itemCount !== 1 ? 's' : ''}</p>
                            </div>
                            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                          </button>
                          <button
                            onClick={() => handleRemoveFolderFromBatch(folder.id)}
                            disabled={removingBatchFolderId === folder.id}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-destructive/10 text-destructive text-xs font-medium hover:bg-destructive/20 transition-colors disabled:opacity-50"
                            title="Remove folder from batch"
                          >
                            {removingBatchFolderId === folder.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
                            Folder
                          </button>
                        </div>
                      );
                    })}

                    {batchVisibleFiles.map(mat => {
                      const ext=mat.fileUrl?mat.fileUrl.split('.').pop()?.toLowerCase()??'':'';
                      return(
                        <div key={mat.id} className="flex items-center gap-3 py-2.5 hover:bg-muted/30 rounded-lg px-2 transition-colors">
                          <FileIcon ext={ext} className="h-5 w-5 shrink-0"/>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-foreground truncate">{mat.title}</p>
                            {mat.fileType&&<p className="text-xs text-muted-foreground capitalize">{mat.fileType}</p>}
                          </div>
                          {mat.fileUrl&&(
                            <a href={mat.fileUrl} target="_blank" rel="noreferrer"
                              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-muted text-xs font-medium text-foreground hover:bg-primary/10 hover:text-primary transition-colors"
                              onClick={e=>e.stopPropagation()}>
                              <Download className="h-3.5 w-3.5"/> Download
                            </a>
                          )}
                          <button onClick={()=>handleRemoveFromBatch(mat.id)} disabled={removingFromBatch===mat.id}
                            title="Remove from batch"
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-destructive/10 text-destructive text-xs font-medium hover:bg-destructive/20 transition-colors disabled:opacity-50">
                            {removingFromBatch===mat.id?<Loader2 className="h-3.5 w-3.5 animate-spin"/>:<X className="h-3.5 w-3.5"/>}
                            Remove
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* File Manager Card */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {/* Breadcrumb */}
        <div className="flex items-center gap-1 px-4 py-2.5 bg-muted/30 border-b border-border overflow-x-auto scrollbar-none">
          <button onClick={()=>load('')}
            className="flex items-center gap-1 text-sm font-semibold text-primary hover:text-primary/80 transition-colors shrink-0">
            <Home className="h-3.5 w-3.5"/> materials
          </button>
          {(dir?.breadcrumb??[]).slice(1).map((crumb,i,arr)=>(
            <span key={crumb.path} className="flex items-center gap-1 shrink-0">
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50"/>
              <button onClick={()=>load(crumb.path)}
                className={cn('text-sm transition-colors',i===arr.length-1?'text-foreground font-medium cursor-default':'text-primary hover:text-primary/80')}>
                {crumb.name}
              </button>
            </span>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-1.5 px-3 py-2 border-b border-border flex-wrap bg-background/50">
          {canWrite()&&(
            <>
              <button onClick={()=>setShowUpload(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-medium transition-colors border border-border/60">
                <Upload className="h-3.5 w-3.5"/> Upload
              </button>
              <button onClick={()=>setShowNewFolder(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-medium transition-colors border border-border/60">
                <FolderPlus className="h-3.5 w-3.5"/> Create Folder
              </button>
            </>
          )}
          <button onClick={()=>load(currentPath)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-medium transition-colors border border-border/60">
            <RefreshCw className={cn('h-3.5 w-3.5',loading&&'animate-spin')}/>
          </button>
          {currentPath&&(
            <button onClick={goUp}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-medium transition-colors border border-border/60">
              <ArrowUpToLine className="h-3.5 w-3.5"/> Folder Up
            </button>
          )}
          <div className="relative ml-auto">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground"/>
            <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search files"
              className="pl-8 pr-7 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 w-44"/>
            {search&&<button onClick={()=>setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-3 w-3"/></button>}
          </div>
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as 'name' | 'date' | 'type' | 'size')}
            className="px-2.5 py-1.5 rounded-lg border border-border bg-background text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
            aria-label="Sort files"
          >
            <option value="name">Sort: Name</option>
            <option value="date">Sort: Date</option>
            <option value="type">Sort: Type</option>
            <option value="size">Sort: Size</option>
          </select>
          <div className="flex items-center border border-border rounded-lg overflow-hidden bg-muted">
            <button onClick={()=>setViewMode('list')}
              className={cn('p-1.5 transition-colors',viewMode==='list'?'bg-muted-foreground/20 text-foreground':'text-muted-foreground hover:text-foreground')}>
              <List className="h-3.5 w-3.5"/>
            </button>
            <button onClick={()=>setViewMode('grid')}
              className={cn('p-1.5 transition-colors border-l border-border',viewMode==='grid'?'bg-muted-foreground/20 text-foreground':'text-muted-foreground hover:text-foreground')}>
              <Grid3X3 className="h-3.5 w-3.5"/>
            </button>
            <button onClick={()=>setViewMode('grid')}
              className="p-1.5 transition-colors border-l border-border text-muted-foreground hover:text-foreground">
              <LayoutGrid className="h-3.5 w-3.5"/>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-4 min-h-64">
          {loading?(
            <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground"/></div>
          ):isEmpty?(
            <div className="flex flex-col items-center justify-center py-16 gap-4 text-center">
              <div className="h-14 w-14 rounded-2xl bg-muted flex items-center justify-center"><Folder className="h-7 w-7 text-muted-foreground"/></div>
              <div>
                <p className="font-semibold text-foreground">{search?'No matches found':'This folder is empty'}</p>
                <p className="text-xs text-muted-foreground mt-1">{search?'Try a different search term':canWrite()?'Upload files or create a folder':'Nothing here yet'}</p>
              </div>
              {canWrite()&&!search&&(
                <div className="flex gap-2">
                  <button onClick={()=>setShowNewFolder(true)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-muted text-foreground text-sm font-medium"><FolderPlus className="h-4 w-4"/> New Folder</button>
                  <button onClick={()=>setShowUpload(true)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg gradient-primary text-primary-foreground text-sm font-medium"><Upload className="h-4 w-4"/> Upload</button>
                </div>
              )}
            </div>
          ):viewMode==='list'?(
            <div className="rounded-xl border border-border overflow-hidden">
              <div className="grid px-4 py-2 bg-muted/50 text-xs font-medium text-muted-foreground border-b border-border items-center gap-3"
                style={{gridTemplateColumns:'1rem 1.5rem 1fr 5rem 7rem 2.5rem'}}>
                <button onClick={()=>allSelected?clearSelection():setSelectedKeys(new Set(allFilteredKeys))}
                  className="flex items-center justify-center">
                  <div className={cn('h-4 w-4 rounded border-2 flex items-center justify-center transition-colors',
                    allSelected?'bg-primary border-primary text-primary-foreground':'border-border hover:border-primary/50')}>
                    {allSelected&&<Check className="h-2.5 w-2.5"/>}
                  </div>
                </button>
                <span/><span>Name</span>
                <span className="text-right hidden sm:block">Size</span>
                <span className="text-right hidden md:block">Modified</span>
                <span/>
              </div>
              {fFolders.map(folder=>(
                <ListRow key={folder.key} item={folder} canWrite={canWrite()} onOpen={()=>load(folder.path)}
                  onAssign={()=>openBulkAddToBatch([folder])}
                  onRename={()=>setRenameTarget(folder)} onDelete={()=>handleDelete(folder)} deleting={deleting===folder.key}
                  selected={selectedKeys.has(folder.key)} onToggleSelect={()=>toggleSelect(folder.key)} selectionMode={selectionMode}/>
              ))}
              {fFiles.map(file=>(
                <ListRow key={file.key} item={file} canWrite={canWrite()} onPreview={()=>setPreviewFile(file)}
                  onCopyUrl={()=>handleCopyUrl(file)} onDownload={()=>handleDownload(file)}
                  onAssign={()=>setAssignTarget(file)} onAddToPreset={()=>setPresetSingleTarget(file)}
                  onRename={()=>setRenameTarget(file)} onDelete={()=>handleDelete(file)} deleting={deleting===file.key}
                  selected={selectedKeys.has(file.key)} onToggleSelect={()=>toggleSelect(file.key)} selectionMode={selectionMode}/>
              ))}
            </div>
          ):(
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
              {currentPath&&(
                <div className="bg-card rounded-xl border border-border hover:border-primary/30 transition-all cursor-pointer" onClick={goUp}>
                  <div className="flex items-center justify-center bg-muted/40 rounded-t-xl" style={{height:'110px'}}>
                    <ArrowUpToLine className="h-10 w-10 text-muted-foreground"/>
                  </div>
                  <div className="px-3 py-2.5 text-center"><p className="text-xs font-medium text-muted-foreground">Folder Up</p></div>
                </div>
              )}
              {fFolders.map(folder=>(
                <GridCard key={folder.key} item={folder} canWrite={canWrite()} onOpen={()=>load(folder.path)}
                  onAssign={()=>openBulkAddToBatch([folder])}
                  onRename={()=>setRenameTarget(folder)} onDelete={()=>handleDelete(folder)} deleting={deleting===folder.key}
                  selected={selectedKeys.has(folder.key)} onToggleSelect={()=>toggleSelect(folder.key)} selectionMode={selectionMode}/>
              ))}
              {fFiles.map(file=>(
                <GridCard key={file.key} item={file} canWrite={canWrite()} onPreview={()=>setPreviewFile(file)}
                  onCopyUrl={()=>handleCopyUrl(file)} onDownload={()=>handleDownload(file)}
                  onAssign={()=>setAssignTarget(file)} onAddToPreset={()=>setPresetSingleTarget(file)}
                  onRename={()=>setRenameTarget(file)} onDelete={()=>handleDelete(file)} deleting={deleting===file.key}
                  selected={selectedKeys.has(file.key)} onToggleSelect={()=>toggleSelect(file.key)} selectionMode={selectionMode}/>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        {dir&&!loading&&(
          <div className="flex items-center gap-3 text-xs text-muted-foreground font-mono px-4 py-2 border-t border-border bg-muted/20">
            <span>{fFolders.length} folder{fFolders.length!==1?'s':''}</span>
            <span>·</span>
            <span>{fFiles.length} file{fFiles.length!==1?'s':''}</span>
            {selectionMode&&(<><span>·</span><span className="text-primary font-semibold">{selectedKeys.size} selected</span></>)}
          </div>
        )}
      </div>

      {/* Modals */}
      {showUpload&&<UploadModal currentPath={currentPath} onClose={()=>setShowUpload(false)}
        onUploaded={f=>{setDir(p=>p?{...p,files:[...p.files.filter(x=>x.key!==f.key),f]}:p);showToast('Uploaded successfully','success');setShowUpload(false);}}/>}
      {showNewFolder&&<NewFolderModal currentPath={currentPath} onClose={()=>setShowNewFolder(false)}
        onCreated={f=>{setDir(p=>p?{...p,folders:[...p.folders,f]}:p);showToast('Folder created','success');}}/>}
      {renameTarget&&<RenameModal item={renameTarget} onClose={()=>setRenameTarget(null)}
        onRenamed={n=>{handleRenamed(renameTarget,n);setRenameTarget(null);}}/>}
      {previewFile&&<FilePreview file={previewFile} onClose={()=>setPreviewFile(null)}/>}
      {assignTarget&&<AssignMaterialBatchModal file={assignTarget} selectedBatch={selectedBatch} onClose={()=>setAssignTarget(null)}
        onAssigned={(msg, type='success')=>showToast(msg, type)}/>}
      {presetSingleTarget&&(
        <AddToPresetModal items={[presetSingleTarget]} onClose={()=>setPresetSingleTarget(null)}
          onDone={msg=>showToast(msg,'success')}/>
      )}
      {showBulkAddBatch&&(
        <BulkAddToBatchModal items={bulkAddItems ?? getSelectedItems()} selectedBatch={selectedBatch} onClose={()=>{setShowBulkAddBatch(false);setBulkAddItems(null);}}
          onDone={msg=>{showToast(msg,'success');clearSelection();setBulkAddItems(null);}}/>
      )}
      {showBulkPreset&&(
        <AddToPresetModal items={getSelectedFiles()} onClose={()=>setShowBulkPreset(false)}
          onDone={msg=>{showToast(msg,'success');clearSelection();}}/>
      )}
      {toast&&<Toast msg={toast.msg} type={toast.type}/>}
    </div>
  );
}
