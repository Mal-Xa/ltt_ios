import { Play, FileText, HelpCircle, Video, Check } from 'lucide-react';
import type { LearningItem as LearningItemType } from '@/types';
import { cn } from '@/lib/utils';

const icons = {
  lecture: Play,
  notes: FileText,
  quiz: HelpCircle,
  live_class: Video,
};

interface LearningItemProps {
  item: LearningItemType;
}

export function LearningItemCard({ item }: LearningItemProps) {
  const Icon = icons[item.type];

  return (
    <div className={cn(
      'flex items-center gap-3 p-3 rounded-lg hover:bg-muted/50 transition-colors cursor-pointer',
      item.completed && 'opacity-75'
    )}>
      <div className={cn(
        'h-8 w-8 rounded-full flex items-center justify-center shrink-0',
        item.completed ? 'bg-success/10 text-success' : 'bg-primary/10 text-primary'
      )}>
        {item.completed ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className={cn('text-sm font-medium truncate', item.completed ? 'text-muted-foreground line-through' : 'text-foreground')}>
          {item.title}
        </p>
        <p className="text-xs text-muted-foreground capitalize">{item.type.replace('_', ' ')}{item.duration ? ` • ${item.duration}` : ''}</p>
      </div>
    </div>
  );
}
