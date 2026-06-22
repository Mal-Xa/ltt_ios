import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, User, CreditCard, GraduationCap, Radio, Bell, HelpCircle, BookOpen, Users, MoreHorizontal, Video, FolderOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useNotifications } from '@/components/notifications/NotificationContext';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const studentTabs = [
  { label: 'Home',      icon: Home,       path: '/dashboard' },
  { label: 'Quiz',      icon: HelpCircle, path: '/quizzes' },
  { label: 'Notice',    icon: Bell,       path: '/notices' },
  { label: 'Profile',   icon: User,       path: '/profile' },
];

const coachTabs = [
  { label: 'My Batch',   icon: BookOpen,   path: '/coach-batches' },
  { label: 'Students',   icon: Users,      path: '/students' },
  { label: 'Notices',    icon: Bell,       path: '/notices' },
];

const coachMoreTabs = [
  { label: 'Quizzes',       icon: HelpCircle, path: '/quizzes' },
  { label: 'All Materials', icon: FolderOpen, path: '/all-materials' },
  { label: 'All Videos',    icon: Video,      path: '/all-videos' },
];

const accountantTabs = [
  { label: 'Home',     icon: Home,          path: '/dashboard' },
  { label: 'Payments', icon: CreditCard,    path: '/payments' },
  { label: 'Notice',   icon: Bell,          path: '/notices' },
  { label: 'Coaches',  icon: GraduationCap, path: '/coaches' },
  { label: 'Profile',  icon: User,          path: '/profile' },
];

const adminTabs = [
  { label: 'Home',       icon: Home,       path: '/dashboard' },
  { label: 'Live',       icon: Radio,      path: '/live-classes' },
  { label: 'Notice',     icon: Bell,       path: '/notices' },
  { label: 'Payments',   icon: CreditCard, path: '/payments' },
  { label: 'Profile',    icon: User,       path: '/profile' },
];

export function BottomNavigation() {
  const { pathname } = useLocation();
  const { user }     = useAuthStore();
  const [coachMoreOpen, setCoachMoreOpen] = useState(false);
  const {
    noticeNotificationsCount,
    pendingAdmissionsCount,
    quizNotificationsCount,
    videoNotificationsCount,
    liveClassNotificationsCount,
  } = useNotifications();

  const tabs = user?.role === 'coach'       ? coachTabs
             : user?.role === 'accountant'  ? accountantTabs
             : (user?.role === 'super_admin' || user?.role === 'admin') ? adminTabs
             : studentTabs;

  const getBadgeCount = (path: string) => {
    if (path === '/dashboard' && user?.role === 'student') return videoNotificationsCount;
    if (path === '/notices') return noticeNotificationsCount;
    if (path === '/students') return pendingAdmissionsCount;
    if (path === '/quizzes') return quizNotificationsCount;
    if (path === '/videos' || path === '/all-videos') return videoNotificationsCount;
    if (path === '/live-classes') return liveClassNotificationsCount;
    return 0;
  };

  useEffect(() => {
    setCoachMoreOpen(false);
  }, [pathname]);

  const coachMoreActive = user?.role === 'coach' && coachMoreTabs.some(tab => pathname.startsWith(tab.path));

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-card shadow-elevated md:hidden">
      <div className="flex items-center justify-around py-1">
        {tabs.map(tab => {
          const active = pathname.startsWith(tab.path)
            || (user?.role === 'student' && tab.path === '/dashboard' && pathname.startsWith('/student-batches/'));
          const badgeCount = getBadgeCount(tab.path);
          return (
            <Link key={tab.path} to={tab.path}
              className={cn(
                'flex flex-col items-center gap-0.5 px-3 py-2 text-xs transition-colors rounded-lg min-w-[56px]',
                active ? 'text-primary font-semibold' : 'text-muted-foreground'
              )}>
              <div className="relative">
                <tab.icon className={cn('h-5 w-5', active && 'text-primary')} />
                {badgeCount > 0 && (
                  <span className="absolute -right-2 -top-2 min-w-[1rem] rounded-full bg-primary px-1 py-0.5 text-center text-[9px] font-bold leading-none text-primary-foreground shadow-sm">
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </div>
              <span>{tab.label}</span>
              {active && <div className="h-0.5 w-4 rounded-full bg-primary mt-0.5" />}
            </Link>
          );
        })}
        {user?.role === 'coach' && (
          <Popover open={coachMoreOpen} onOpenChange={setCoachMoreOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className={cn(
                  'flex min-w-[56px] flex-col items-center gap-0.5 rounded-lg px-3 py-2 text-xs transition-colors',
                  coachMoreActive || coachMoreOpen ? 'text-primary font-semibold' : 'text-muted-foreground',
                )}
                aria-label="Open more navigation"
              >
                <MoreHorizontal className={cn('h-5 w-5', (coachMoreActive || coachMoreOpen) && 'text-primary')} />
                <span>More</span>
                {(coachMoreActive || coachMoreOpen) && <div className="mt-0.5 h-0.5 w-4 rounded-full bg-primary" />}
              </button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="end"
              sideOffset={12}
              className="mb-1 w-52 rounded-xl p-2 shadow-elevated"
            >
              <div className="space-y-1">
                {coachMoreTabs.map(tab => {
                  const active = pathname.startsWith(tab.path);
                  const badgeCount = getBadgeCount(tab.path);
                  return (
                    <Link
                      key={tab.path}
                      to={tab.path}
                      className={cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                        active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                      )}
                    >
                      <div className="relative shrink-0">
                        <tab.icon className="h-5 w-5" />
                        {badgeCount > 0 && (
                          <span className="absolute -right-2 -top-2 min-w-[1rem] rounded-full bg-primary px-1 py-0.5 text-center text-[9px] font-bold leading-none text-primary-foreground shadow-sm">
                            {badgeCount > 99 ? '99+' : badgeCount}
                          </span>
                        )}
                      </div>
                      <span className="flex-1 truncate">{tab.label}</span>
                      {badgeCount > 0 && (
                        <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold leading-none text-primary-foreground">
                          {badgeCount > 99 ? '99+' : badgeCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </PopoverContent>
          </Popover>
        )}
      </div>
    </nav>
  );
}
