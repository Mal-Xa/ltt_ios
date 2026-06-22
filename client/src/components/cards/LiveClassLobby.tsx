import { LiveBadge } from './LiveBadge';
import { CountdownTimer } from './CountdownTimer';
import type { LiveClass } from '@/types';
import { Video, UserCircle, Clock } from 'lucide-react';

interface LiveClassLobbyProps {
  liveClass: LiveClass;
}

export function LiveClassLobby({ liveClass }: LiveClassLobbyProps) {
  const handleJoin = () => window.open(liveClass.meetLink, '_blank');

  return (
    <div className="bg-card rounded-xl p-5 shadow-card border border-border/50 hover:shadow-card-hover transition-all">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-foreground">
          {liveClass.isLive ? '🔴 Live Now' : 'Next Live Class'}
        </h3>
        {liveClass.isLive && <LiveBadge />}
      </div>

      <h4 className="text-lg font-bold text-foreground mb-2">{liveClass.title}</h4>

      <div className="space-y-2 mb-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Video className="h-4 w-4" />
          <span>{liveClass.subject}</span>
          {liveClass.chapter && <span>• {liveClass.chapter}</span>}
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <UserCircle className="h-4 w-4" />
          <span>{liveClass.coachName}</span>
        </div>
        {!liveClass.isLive && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="h-4 w-4" />
            <span>Starts in </span>
            <CountdownTimer targetTime={liveClass.startTime} />
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <button
          onClick={handleJoin}
          className="flex-1 py-2.5 rounded-lg gradient-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-opacity"
        >
          Join Class
        </button>
        <button className="px-4 py-2.5 rounded-lg bg-success/10 text-success font-semibold text-sm hover:bg-success/20 transition-colors">
          Mark Attendance
        </button>
      </div>
    </div>
  );
}
