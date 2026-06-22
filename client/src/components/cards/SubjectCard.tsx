import { ProgressBar } from './ProgressBar';
import type { Subject } from '@/types';
import { useNavigate } from 'react-router-dom';
import { BookOpen, ArrowRight } from 'lucide-react';

interface SubjectCardProps {
  subject: Subject;
}

export function SubjectCard({ subject }: SubjectCardProps) {
  const navigate = useNavigate();

  return (
    <div
      onClick={() => navigate(`/subjects/${subject.id}`)}
      className="bg-card rounded-xl p-5 shadow-card border border-border/50 hover:shadow-card-hover transition-all duration-300 cursor-pointer group"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="text-3xl">{subject.icon}</div>
        <div className="p-1.5 rounded-lg bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary transition-colors">
          <ArrowRight className="h-4 w-4" />
        </div>
      </div>

      <h3 className="font-bold text-lg text-foreground mb-1">{subject.name}</h3>
      <p className="text-sm text-muted-foreground mb-3">{subject.description}</p>

      <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
        <BookOpen className="h-3.5 w-3.5" />
        <span>{subject.completedChapters}/{subject.totalChapters} chapters</span>
      </div>

      <ProgressBar value={subject.progress || 0} size="sm" />
    </div>
  );
}
