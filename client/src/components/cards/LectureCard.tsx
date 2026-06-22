import { Play, Clock, User } from 'lucide-react';
import type { Lecture } from '@/types';
import { cn } from '@/lib/utils';

interface LectureCardProps {
  lecture: Lecture;
}

export function LectureCard({ lecture }: LectureCardProps) {
  return (
    <div className="bg-card rounded-xl shadow-card border border-border/50 hover:shadow-card-hover transition-all overflow-hidden group cursor-pointer">
      {/* Video placeholder */}
      <div className="relative aspect-video bg-muted flex items-center justify-center">
        <div className="h-12 w-12 rounded-full bg-primary/90 flex items-center justify-center group-hover:scale-110 transition-transform">
          <Play className="h-5 w-5 text-primary-foreground ml-0.5" />
        </div>
        {lecture.watched && (
          <div className="absolute top-2 right-2 px-2 py-0.5 rounded text-xs font-medium bg-success/90 text-success-foreground">
            Watched
          </div>
        )}
      </div>
      <div className="p-4">
        <h4 className="font-semibold text-foreground text-sm mb-1 truncate">{lecture.title}</h4>
        <p className="text-xs text-muted-foreground mb-2">{lecture.subject}{lecture.chapter ? ` • ${lecture.chapter}` : ''}</p>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{lecture.duration}</span>
          <span className="flex items-center gap-1"><User className="h-3 w-3" />{lecture.coachName}</span>
        </div>
      </div>
    </div>
  );
}
