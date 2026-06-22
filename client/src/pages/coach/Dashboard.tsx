// src/pages/coach/Dashboard.tsx
import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { DashboardCard } from '@/components/cards/DashboardCard';
import type { LiveClass, Lecture } from '@/types';
import { Users, Video, GraduationCap, BookOpen } from 'lucide-react';
import { Link } from 'react-router-dom';

interface CoachBatch {
  id: string; name: string;
  subjectName?: string | null;
  courseName?: string | null;
}

export default function CoachDashboard() {
  const { user } = useAuthStore();
  const [classes,   setClasses]   = useState<LiveClass[]>([]);
  const [lectures,  setLectures]  = useState<Lecture[]>([]);
  const [students,  setStudents]  = useState<unknown[]>([]);
  const [myBatches, setMyBatches] = useState<CoachBatch[]>([]);

  useEffect(() => {
    api.getClasses().then(d => setClasses(d as LiveClass[])).catch(() => {});
    api.getLectures().then(d => setLectures(d as Lecture[])).catch(() => {});
    api.getUsers().then(d => setStudents(d as unknown[])).catch(() => {});

    // Load coach's own batches with subject info
    if (user?.id) {
      api.getCoaches().then(coaches => {
        const me = (coaches as any[]).find(c => c.id === user.id);
        setMyBatches(me?.batches || []);
      }).catch(() => {});
    }
  }, [user]);

  const liveClasses = classes.filter(c => c.isLive);

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Admin Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Welcome back, {user?.name}</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <DashboardCard title="My Students"   value={students.length}  icon={<Users className="h-5 w-5" />} />
        <DashboardCard title="Live Classes"  value={liveClasses.length} icon={<Video className="h-5 w-5" />} />
        <DashboardCard title="Lectures"      value={lectures.length}  icon={<GraduationCap className="h-5 w-5" />} />
        <DashboardCard title="My Batches"    value={myBatches.length} icon={<BookOpen className="h-5 w-5" />} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* My Batches */}
        <div className="bg-card rounded-xl p-5 shadow-card border border-border/50">
          <h3 className="font-bold text-foreground mb-3">My Batches</h3>
          {myBatches.length === 0
            ? <p className="text-sm text-muted-foreground">No batches assigned yet.</p>
            : <div className="space-y-2">
                {myBatches.map(b => (
                  <div key={b.id} className="flex items-start justify-between p-3 rounded-lg bg-muted/50">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{b.name}</p>
                      {b.courseName && <p className="text-xs text-muted-foreground">{b.courseName}</p>}
                    </div>
                    {b.subjectName && (
                      <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium shrink-0 ml-2">
                        {b.subjectName}
                      </span>
                    )}
                  </div>
                ))}
              </div>
          }
        </div>

        {/* Quick Actions */}
        <div className="bg-card rounded-xl p-5 shadow-card border border-border/50">
          <h3 className="font-bold text-foreground mb-3">Quick Actions</h3>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'Content Manager', href: '/content-manager' },
              { label: 'Upload Lecture',  href: '/content-manager' },
              { label: 'View Students',   href: '/students' },
              { label: 'Upload Material', href: '/materials' },
            ].map(a => (
              <Link key={a.label} to={a.href}
                className="p-3 rounded-lg bg-muted hover:bg-primary/10 hover:text-primary text-foreground text-sm font-medium transition-colors text-left block">
                {a.label}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* Upcoming / Live Classes */}
      <div className="bg-card rounded-xl p-5 shadow-card border border-border/50">
        <h3 className="font-bold text-foreground mb-3">Classes</h3>
        {classes.length === 0
          ? <p className="text-sm text-muted-foreground">No classes scheduled.</p>
          : <div className="space-y-2">
              {classes.map(c => (
                <div key={c.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                  <div>
                    <p className="text-sm font-medium text-foreground">{c.title}</p>
                    <p className="text-xs text-muted-foreground">{c.subject}</p>
                  </div>
                  {c.isLive
                    ? <span className="px-2 py-0.5 rounded-full bg-live/10 text-live text-xs font-semibold">LIVE</span>
                    : <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-xs">Upcoming</span>}
                </div>
              ))}
            </div>
        }
      </div>
    </div>
  );
}
