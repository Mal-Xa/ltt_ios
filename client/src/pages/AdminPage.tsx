// src/pages/AdminPage.tsx
import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, Layers, GraduationCap, Users, Calculator, Bell } from 'lucide-react';
import { CourseManagement } from '@/components/admin/CourseManagement';
import { BatchManagement }  from '@/components/admin/BatchManagement';
import { CoachManagement }  from '@/components/admin/CoachManagement';
import { StudentManagement } from '@/components/admin/StudentManagement';
import { AccountantManagement } from '@/components/admin/AccountantManagement';
import { NoticeManagement } from '@/components/admin/NoticeManagement';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';

const TABS = [
  { id: 'courses',     label: 'Courses',     icon: BookOpen,      component: CourseManagement },
  { id: 'batches',     label: 'Batches',     icon: Layers,        component: BatchManagement },
  { id: 'coaches',     label: 'Coaches',     icon: GraduationCap, component: CoachManagement },
  { id: 'students',    label: 'Students',    icon: Users,         component: StudentManagement },
  { id: 'accountants', label: 'Accountants', icon: Calculator,    component: AccountantManagement },
  { id: 'notices',     label: 'Notices',     icon: Bell,          component: NoticeManagement },
] as const;

type TabId = typeof TABS[number]['id'];

export default function AdminPage() {
  const user = useAuthStore(s => s.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as TabId | null;
  const allowedTabs = useMemo(() => (
    user?.role === 'accountant'
      ? TABS.filter(t => t.id === 'students' || t.id === 'notices')
      : TABS
  ), [user?.role]);
  const defaultTab = user?.role === 'accountant' ? 'students' : 'courses';
  const validTab = allowedTabs.find(t => t.id === tabParam)?.id ?? defaultTab;
  const [activeTab, setActiveTab] = useState<TabId>(validTab);

  // Sync tab when URL param changes (e.g. from dashboard links)
  useEffect(() => {
    const t = searchParams.get('tab') as TabId | null;
    const v = allowedTabs.find(tab => tab.id === t)?.id ?? defaultTab;
    setActiveTab(v);
  }, [searchParams, allowedTabs, defaultTab]);

  const handleTabChange = (id: TabId) => {
    setActiveTab(id);
    setSearchParams({ tab: id }, { replace: true });
  };

  const ActiveComponent = allowedTabs.find(t => t.id === activeTab)?.component ?? allowedTabs[0].component;

  return (
    <div className="min-h-screen bg-background">
      {/* Tab Bar */}
      <div className="bg-card border-b border-border sticky top-0 z-10">
        <div className="flex overflow-x-auto scrollbar-none">
          {allowedTabs.map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id)}
                className={cn(
                  'flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors',
                  active
                    ? 'border-primary text-primary bg-primary/5'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50'
                )}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="animate-fade-in">
        <ActiveComponent />
      </div>
    </div>
  );
}
