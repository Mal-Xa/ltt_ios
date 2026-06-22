// src/pages/admin/Dashboard.tsx
import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { DashboardCard } from '@/components/cards/DashboardCard';
import type { Notice, User } from '@/types';
import { Users, BookOpen, GraduationCap, CreditCard } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function AdminDashboard() {
  const [students, setStudents] = useState<User[]>([]);
  const [batches,  setBatches]  = useState<unknown[]>([]);
  const [coaches,  setCoaches]  = useState<unknown[]>([]);
  const [notices,  setNotices]  = useState<Notice[]>([]);

  useEffect(() => {
    api.getUsers().then(d => setStudents((d as User[]).filter(u => u.role === 'student'))).catch(() => {});
    api.getBatches().then(d => setBatches(d as unknown[])).catch(() => {});
    api.getCoaches().then(d => setCoaches(d as unknown[])).catch(() => {});
    api.getNotices().then(d => setNotices(d as Notice[])).catch(() => {});
  }, []);

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Admin Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Platform overview</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <DashboardCard title="Total Students" value={students.length} icon={<Users className="h-5 w-5" />} />
        <DashboardCard title="Batches"        value={batches.length}  icon={<BookOpen className="h-5 w-5" />} />
        <DashboardCard title="Coaches"        value={coaches.length}  icon={<GraduationCap className="h-5 w-5" />} />
        <DashboardCard title="Revenue"        value="—"               icon={<CreditCard className="h-5 w-5" />} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-card rounded-xl p-5 shadow-card border border-border/50">
          <h3 className="font-bold text-foreground mb-3">Quick Actions</h3>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'Manage Courses', href: '/admin?tab=courses' },
              { label: 'Create Batch',   href: '/admin?tab=batches' },
              { label: 'Add Coach',      href: '/admin?tab=coaches' },
              { label: 'Add Student',    href: '/admin?tab=students' },
            ].map(a => (
              <Link key={a.label} to={a.href}
                className="p-3 rounded-lg bg-muted hover:bg-primary/10 hover:text-primary text-foreground text-sm font-medium transition-colors text-left block">
                {a.label}
              </Link>
            ))}
          </div>
        </div>

        <div className="bg-card rounded-xl p-5 shadow-card border border-border/50">
          <h3 className="font-bold text-foreground mb-3">Recent Notices</h3>
          {notices.length === 0
            ? <p className="text-sm text-muted-foreground">No notices yet.</p>
            : notices.slice(0, 4).map(n => (
                <div key={n.id} className="p-3 rounded-lg bg-muted/50 mb-2 last:mb-0">
                  <p className="text-sm font-medium text-foreground">{n.title}</p>
                  <p className="text-xs text-muted-foreground">{n.date} • {n.author}</p>
                </div>
              ))
          }
        </div>
      </div>
    </div>
  );
}
