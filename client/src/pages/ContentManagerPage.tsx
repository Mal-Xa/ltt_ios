import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type { Subject } from '@/types';
import { Plus, ChevronDown, ChevronRight, Video, FileText, HelpCircle, Calendar, X, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface CoachBatch {
  id: string; name: string; subjectId?: string | null; subjectName?: string | null;
  courseId?: string | null; courseName?: string | null;
}

export default function ContentManagerPage() {
  const { user } = useAuthStore();
  const [subjects,         setSubjects]         = useState<Subject[]>([]);
  const [selectedSubject,  setSelectedSubject]  = useState<Subject | null>(null);
  const [openChapters,     setOpenChapters]     = useState<Record<string, boolean>>({});
  const [showUploadModal,  setShowUploadModal]  = useState(false);
  const [showChapterModal, setShowChapterModal] = useState(false);
  const [chapterTitle,     setChapterTitle]     = useState('');
  const [chapterSaving,    setChapterSaving]    = useState(false);
  const [chapterError,     setChapterError]     = useState('');
  const [loading,          setLoading]          = useState(true);
  // Coach-specific: which batch is selected (for subject filtering)
  const [coachBatches,     setCoachBatches]     = useState<CoachBatch[]>([]);
  const [selectedBatchId,  setSelectedBatchId]  = useState<string>('');

  useEffect(() => {
    if (user?.role === 'coach') {
      // Load coach's batches first, then derive subjects from selected batch
      api.getCoaches()
        .then(coaches => {
          const me = (coaches as any[]).find(c => c.id === user.id);
          const batches: CoachBatch[] = me?.batches || [];
          setCoachBatches(batches);
          const firstBatch = batches[0];
          if (firstBatch) {
            setSelectedBatchId(firstBatch.id);
            loadSubjectsForBatch(firstBatch, me?.subjectIds || (me?.subjectId ? [me.subjectId] : []));
          } else {
            setLoading(false);
          }
        })
        .catch(() => setLoading(false));
    } else {
      api.getSubjects()
        .then(d => {
          const list = d as Subject[];
          setSubjects(list);
          if (list.length > 0) setSelectedSubject(list[0]);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [user]);

  // When coach switches batch, reload subjects relevant to that batch
  const loadSubjectsForBatch = async (batch: CoachBatch, allSubjectIds: string[]) => {
    setLoading(true);
    try {
      // Subjects for this batch: batch.subjectId takes priority, else all coach subjects
      const relevantIds: string[] = batch.subjectId
        ? [batch.subjectId]
        : allSubjectIds;

      if (!relevantIds.length) { setSubjects([]); setSelectedSubject(null); return; }

      // Fetch subjects by courseId if we have it, else fall back to fetching all coach subjects
      let all: Subject[] = [];
      if (batch.courseId) {
        all = (await api.getSubjects()) as Subject[];
        // Filter client-side to only relevant ones
        all = all.filter(s => relevantIds.includes(s.id));
      } else {
        all = await Promise.all(
          relevantIds.map(id => api.getSubjectById(id).catch(() => null))
        ).then(rs => rs.filter(Boolean) as Subject[]);
      }

      setSubjects(all);
      setSelectedSubject(all[0] ?? null);
    } catch {
      setSubjects([]);
    } finally {
      setLoading(false);
    }
  };

  const handleBatchChange = async (batchId: string) => {
    setSelectedBatchId(batchId);
    const batch = coachBatches.find(b => b.id === batchId);
    if (!batch) return;
    // Re-fetch coach to get subjectIds
    api.getCoaches().then(coaches => {
      const me = (coaches as any[]).find(c => c.id === user?.id);
      loadSubjectsForBatch(batch, me?.subjectIds || (me?.subjectId ? [me.subjectId] : []));
    });
  };

  // Reload full subject (with chapters) when tab changes
  useEffect(() => {
    if (!selectedSubject?.id) return;
    api.getSubjectById(selectedSubject.id)
      .then(d => setSelectedSubject(d as Subject))
      .catch(() => {});
  }, [selectedSubject?.id]);

  const toggle = (id: string) =>
    setOpenChapters(p => ({ ...p, [id]: !p[id] }));

  const reloadSubject = async (id: string) => {
    const fresh = await api.getSubjectById(id) as Subject;
    setSelectedSubject(fresh);
  };

  const handleAddChapter = async () => {
    if (!chapterTitle.trim()) { setChapterError('Chapter title is required'); return; }
    if (!selectedSubject)     { setChapterError('Please select a subject first'); return; }
    setChapterSaving(true);
    setChapterError('');
    try {
      const nextOrder = (selectedSubject.chapters?.length ?? 0) + 1;
      await api.createChapter({
        subjectId: selectedSubject.id,
        title:     chapterTitle.trim(),
        order:     nextOrder,
      });
      setChapterTitle('');
      setShowChapterModal(false);
      await reloadSubject(selectedSubject.id);
    } catch (e) {
      setChapterError((e as Error).message || 'Failed to create chapter');
    } finally {
      setChapterSaving(false);
    }
  };

  const openChapterModal = () => {
    setChapterTitle('');
    setChapterError('');
    setShowChapterModal(true);
  };

  if (loading) return <div className="h-64 rounded-xl bg-muted animate-pulse" />;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Content Manager</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Manage your course content</p>
        </div>
        <button
          onClick={() => setShowUploadModal(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          <Plus className="h-4 w-4" /> Add Content
        </button>
      </div>

      {/* Coach: batch selector */}
      {user?.role === 'coach' && coachBatches.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <span className="text-sm text-muted-foreground self-center shrink-0">Batch:</span>
          {coachBatches.map(b => (
            <button
              key={b.id}
              onClick={() => handleBatchChange(b.id)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors border',
                selectedBatchId === b.id
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-muted text-muted-foreground border-transparent hover:text-foreground',
              )}
            >
              {b.name}
              {b.subjectName && <span className="text-xs opacity-70 ml-1">({b.subjectName})</span>}
            </button>
          ))}
        </div>
      )}

      {/* Subject tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {subjects.map(s => (
          <button
            key={s.id}
            onClick={() => setSelectedSubject(s)}
            className={cn(
              'px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors',
              selectedSubject?.id === s.id
                ? 'bg-primary/10 text-primary'
                : 'bg-muted text-muted-foreground hover:text-foreground',
            )}
          >
            {s.icon} {s.name}
          </button>
        ))}
      </div>

      {/* Chapters */}
      <div className="space-y-3">
        {!selectedSubject || !selectedSubject.chapters || selectedSubject.chapters.length === 0 ? (
          <div className="bg-card rounded-xl p-8 shadow-card border border-border/50 text-center">
            <p className="text-muted-foreground">No chapters yet. Add a chapter to get started.</p>
          </div>
        ) : (
          selectedSubject.chapters.map((ch, i) => (
            <div key={ch.id} className="bg-card rounded-xl shadow-card border border-border/50">
              <button onClick={() => toggle(ch.id)} className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/30 transition-colors">
                <span className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-sm font-bold">{i + 1}</span>
                <div className="flex-1">
                  <p className="font-semibold text-foreground text-sm">{ch.title}</p>
                  <p className="text-xs text-muted-foreground">{ch.items?.length ?? 0} items</p>
                </div>
                {openChapters[ch.id]
                  ? <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
              </button>
              {openChapters[ch.id] && (
                <div className="px-4 pb-3 border-t border-border/50 space-y-2 pt-2">
                  {ch.items?.map(item => (
                    <div key={item.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/50 text-sm">
                      {item.type === 'lecture'    && <Video    className="h-4 w-4 text-primary" />}
                      {item.type === 'notes'      && <FileText className="h-4 w-4 text-warning" />}
                      {item.type === 'quiz'       && <HelpCircle className="h-4 w-4 text-success" />}
                      {item.type === 'live_class' && <Calendar  className="h-4 w-4 text-live" />}
                      <span className="text-foreground">{item.title}</span>
                      <span className="text-xs text-muted-foreground capitalize ml-auto">{item.type.replace('_', ' ')}</span>
                    </div>
                  ))}
                  <button className="w-full py-2 text-sm text-primary hover:bg-primary/5 rounded-lg transition-colors">
                    + Add item to this chapter
                  </button>
                </div>
              )}
            </div>
          ))
        )}

        {/* Add New Chapter — now wired up */}
        <button
          onClick={openChapterModal}
          className="w-full py-3 rounded-xl border-2 border-dashed border-border hover:border-primary/30 text-muted-foreground hover:text-primary text-sm font-medium transition-colors"
        >
          + Add New Chapter
        </button>
      </div>

      {/* ── Add Chapter Modal ─────────────────────────────────────────────── */}
      {showChapterModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/20 backdrop-blur-sm p-4"
          onClick={() => setShowChapterModal(false)}
        >
          <div
            className="bg-card rounded-2xl p-6 w-full max-w-sm shadow-elevated border border-border"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-foreground">Add New Chapter</h2>
              <button onClick={() => setShowChapterModal(false)} className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>

            {chapterError && (
              <p className="text-xs text-destructive bg-destructive/10 px-3 py-2 rounded-lg mb-3">{chapterError}</p>
            )}

            <div className="space-y-3">
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Subject</label>
                <select
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm"
                  value={selectedSubject?.id ?? ''}
                  onChange={e => {
                    const found = subjects.find(s => s.id === e.target.value);
                    if (found) setSelectedSubject(found);
                  }}
                >
                  {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Chapter Title *</label>
                <input
                  autoFocus
                  value={chapterTitle}
                  onChange={e => setChapterTitle(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleAddChapter(); }}
                  placeholder="e.g. Introduction to Calculus"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            </div>

            <div className="flex gap-2 mt-5">
              <button
                onClick={() => setShowChapterModal(false)}
                className="flex-1 py-2.5 rounded-lg bg-muted text-foreground font-medium text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleAddChapter}
                disabled={chapterSaving}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg gradient-primary text-primary-foreground font-semibold text-sm disabled:opacity-50"
              >
                {chapterSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {chapterSaving ? 'Adding…' : 'Add Chapter'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Upload Content Modal ──────────────────────────────────────────── */}
      {showUploadModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/20 backdrop-blur-sm p-4"
          onClick={() => setShowUploadModal(false)}
        >
          <div className="bg-card rounded-2xl p-6 w-full max-w-md shadow-elevated border border-border" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-bold text-foreground mb-4">Upload Content</h2>
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Subject</label>
                <select className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm">
                  {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Chapter</label>
                <select className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm">
                  <option>Select chapter...</option>
                  {selectedSubject?.chapters?.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Content Type</label>
                <div className="grid grid-cols-2 gap-2">
                  {['Lecture', 'Material', 'Quiz', 'Live Class'].map(t => (
                    <button key={t} className="p-3 rounded-lg border border-border hover:border-primary/30 hover:bg-primary/5 text-foreground text-sm transition-colors">
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1 block">Title</label>
                <input className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm" placeholder="Enter title..." />
              </div>
              <div className="flex gap-2">
                <button onClick={() => setShowUploadModal(false)} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground font-medium text-sm">Cancel</button>
                <button onClick={() => setShowUploadModal(false)} className="flex-1 py-2.5 rounded-lg gradient-primary text-primary-foreground font-semibold text-sm">Upload</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}