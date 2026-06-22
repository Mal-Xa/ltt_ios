import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import type { Subject } from '@/types';
import { ProgressBar } from '@/components/cards/ProgressBar';
import { LearningItemCard } from '@/components/cards/LearningItemCard';
import { ArrowLeft, ChevronDown, ChevronRight, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function SubjectDetailPage() {
  const { id }          = useParams();
  const navigate        = useNavigate();
  const [subject, setSubject] = useState<Subject | null>(null);
  const [loading, setLoading] = useState(true);
  const [openChapters, setOpenChapters] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!id) return;
    api.getSubjectById(id)
      .then((d) => {
        const s = d as Subject;
        setSubject(s);
        // Open first incomplete chapter by default
        const first = s.chapters?.find(c => !c.completed);
        if (first) setOpenChapters({ [first.id]: true });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  const toggle = (cid: string) =>
    setOpenChapters(prev => ({ ...prev, [cid]: !prev[cid] }));

  if (loading)  return <div className="p-6 text-foreground">Loading...</div>;
  if (!subject) return <div className="p-6 text-foreground">Subject not found</div>;

  return (
    <div className="space-y-6 animate-fade-in">
      <button
        onClick={() => navigate('/subjects')}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Subjects
      </button>

      <div className="bg-card rounded-xl p-5 shadow-card border border-border/50">
        <div className="flex items-center gap-3 mb-3">
          <span className="text-3xl">{subject.icon}</span>
          <div>
            <h1 className="text-xl font-bold text-foreground">{subject.name}</h1>
            <p className="text-sm text-muted-foreground">{subject.description}</p>
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm text-muted-foreground mb-2">
          <span>{subject.completedChapters}/{subject.totalChapters} chapters completed</span>
        </div>
        <ProgressBar value={subject.progress ?? 0} />
      </div>

      {(!subject.chapters || subject.chapters.length === 0) ? (
        <p className="text-muted-foreground">No chapters added yet.</p>
      ) : (
        <div className="space-y-3">
          {subject.chapters.map((chapter, idx) => (
            <div key={chapter.id} className="bg-card rounded-xl shadow-card border border-border/50 overflow-hidden">
              <button
                onClick={() => toggle(chapter.id)}
                className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/30 transition-colors"
              >
                <div className={cn(
                  'h-8 w-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0',
                  chapter.completed ? 'bg-success/10 text-success' : 'bg-primary/10 text-primary',
                )}>
                  {chapter.completed ? <Check className="h-4 w-4" /> : idx + 1}
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-foreground text-sm">{chapter.title}</p>
                  <p className="text-xs text-muted-foreground">{chapter.items?.length ?? 0} items</p>
                </div>
                {openChapters[chapter.id]
                  ? <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
              </button>
              {openChapters[chapter.id] && (
                <div className="px-4 pb-3 border-t border-border/50">
                  {chapter.items?.map(item => (
                    <LearningItemCard key={item.id} item={item} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
