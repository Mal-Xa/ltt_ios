import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, BookOpen, FolderOpen, HelpCircle, Megaphone,
  ClipboardCheck, User, ChevronLeft, ChevronRight, GraduationCap,
  Users, CreditCard, Settings, ShieldCheck, Video, X, BookCopy, Download, LogOut,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useEffect, useRef, useState } from 'react';
import { useNotifications } from '@/components/notifications/NotificationContext';

const studentNav = [
  { label: 'Dashboard',   icon: LayoutDashboard, path: '/dashboard' },
  { label: 'Quizzes',     icon: HelpCircle,      path: '/quizzes' },
  { label: 'Notices',     icon: Megaphone,       path: '/notices' },
  { label: 'Profile',     icon: User,            path: '/profile' },
];

const coachNav = [
  { label: 'My Batch',   icon: BookOpen,        path: '/coach-batches' },
 // { label: 'Live Classes',icon: Video,           path: '/live-classes' },
  { label: 'Videos',     icon: Video,           path: '/all-videos' },
  { label: 'Materials',  icon: FolderOpen,      path: '/all-materials' },
  //{ label: 'Downloads',  icon: Download,        path: '/downloads' },
  { label: 'Quizzes',     icon: HelpCircle,      path: '/quizzes' },

  //{ label: 'Presets',    icon: BookCopy,        path: '/presets' },
  { label: 'Students',   icon: Users,           path: '/students' },
  { label: 'Notices',    icon: Megaphone,       path: '/notices' },
  { label: 'Profile',    icon: User,            path: '/profile' },
];

const adminNav = [
  { label: 'Dashboard',     icon: LayoutDashboard, path: '/dashboard' },
  { label: 'Admin Panel',   icon: ShieldCheck,     path: '/admin' },
  { label: 'All Videos',    icon: Video,           path: '/all-videos' },
  { label: 'All Materials', icon: FolderOpen,      path: '/all-materials' },
  { label: 'Downloads',     icon: Download,        path: '/downloads' },
  { label: 'Presets',       icon: BookCopy,        path: '/presets' },
  { label: 'Students',      icon: Users,           path: '/students' },
  { label: 'Admins',       icon: GraduationCap,   path: '/coaches' },
  { label: 'Payments',      icon: CreditCard,      path: '/payments' },
  { label: 'Notices',       icon: Megaphone,       path: '/notices' },
  { label: 'Settings',      icon: Settings,        path: '/settings' },
];

const accountantNav = [
  { label: 'Dashboard', icon: LayoutDashboard, path: '/dashboard' },
  { label: 'Admin Panel', icon: ShieldCheck,   path: '/admin' },
  { label: 'Payments',  icon: CreditCard,      path: '/payments' },
  { label: 'Students',  icon: Users,           path: '/students' },
  { label: 'Downloads', icon: Download,        path: '/downloads' },
  { label: 'Notices',   icon: Megaphone,       path: '/notices' },
  { label: 'Coaches',   icon: GraduationCap,   path: '/coaches' },
  { label: 'Support',   icon: HelpCircle,      path: '/support' },
];

type AppSidebarProps = {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
};

export function AppSidebar({ mobileOpen = false, onCloseMobile }: AppSidebarProps) {
  const { user, logout } = useAuthStore();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const desktopSidebarRef = useRef<HTMLElement | null>(null);
  const {
    noticeNotificationsCount,
    pendingAdmissionsCount,
    quizNotificationsCount,
    videoNotificationsCount,
    liveClassNotificationsCount,
  } = useNotifications();

  const navItems = user?.role === 'coach' ? coachNav
    : (user?.role === 'super_admin' || user?.role === 'admin') ? adminNav
    : user?.role === 'accountant' ? accountantNav
    : studentNav;

  const closeMobileSidebar = () => {
    onCloseMobile?.();
  };

  const handleLogout = async () => {
    closeMobileSidebar();
    await logout();
  };

  useEffect(() => {
    if (collapsed || typeof window === 'undefined') return;

    const handlePointerDown = (event: PointerEvent) => {
      if (window.innerWidth < 768) return;
      if (!desktopSidebarRef.current?.contains(event.target as Node)) {
        setCollapsed(true);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [collapsed]);

  const getBadgeCount = (path: string) => {
    if (path === '/dashboard' && user?.role === 'student') return videoNotificationsCount;
    if (path === '/notices') return noticeNotificationsCount;
    if (path === '/students') return pendingAdmissionsCount;
    if (path === '/quizzes') return quizNotificationsCount;
    if (path === '/videos' || path === '/all-videos') return videoNotificationsCount;
    if (path === '/live-classes') return liveClassNotificationsCount;
    return 0;
  };

  return (
    <>
      <aside
        ref={desktopSidebarRef}
        className={cn(
          'hidden md:flex flex-col border-r border-border bg-card transition-all duration-300 h-screen sticky top-0',
          collapsed ? 'w-16' : 'w-60'
        )}
      >
        <div className={cn('flex items-center gap-2 p-4 border-b border-border', collapsed && 'justify-center')}>
          <div className="h-8 w-8 overflow-hidden rounded-lg border border-border/50 shrink-0">
            <img src="/logo.png" alt="FSM logo" className="h-full w-full object-cover object-center" />
          </div>
          {!collapsed && <span className="font-bold text-lg text-foreground">Lushai Tutorial</span>}
        </div>

        <nav className="flex-1 p-2 space-y-1 overflow-y-auto" style={{ height: 'calc(100% - 80px)' }}>
          {navItems.map(item => {
            const badgeCount = getBadgeCount(item.path);
            const active = pathname.startsWith(item.path)
              || (user?.role === 'student' && item.path === '/dashboard' && pathname.startsWith('/student-batches/'));
            return (
              <Link key={item.path} to={item.path}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all',
                  active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  collapsed && 'justify-center px-2'
                )}>
                <div className="relative shrink-0">
                  <item.icon className="h-5 w-5 shrink-0" />
                  {badgeCount > 0 && (
                    <span className="absolute -right-2 -top-2 min-w-[1rem] rounded-full bg-primary px-1 py-0.5 text-center text-[9px] font-bold leading-none text-primary-foreground shadow-sm">
                      {badgeCount > 99 ? '99+' : badgeCount}
                    </span>
                  )}
                </div>
                {!collapsed && (
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                    <span className="truncate">{item.label}</span>
                    {badgeCount > 0 && (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold leading-none text-primary-foreground">
                        {badgeCount > 99 ? '99+' : badgeCount}
                      </span>
                    )}
                  </div>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-2 space-y-1">
          <button
            onClick={handleLogout}
            className={cn(
              'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all text-destructive hover:bg-destructive/10',
              collapsed && 'justify-center px-2',
            )}
          >
            <LogOut className="h-5 w-5 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
          <button onClick={() => setCollapsed(!collapsed)}
            className="w-full flex items-center justify-center p-2.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-[60] md:hidden"
          onClick={closeMobileSidebar}
        >
          <div className="absolute inset-0 bg-black/60" onClick={closeMobileSidebar} />
          <div className="relative flex h-full">
            <div
              className="relative flex h-full w-64 flex-col border-r border-border bg-card shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 border-b border-border p-4">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 overflow-hidden rounded-lg border border-border/50 shrink-0">
                    <img src="/logo.png" alt="FSM logo" className="h-full w-full object-cover object-center" />
                  </div>
                  <span className="font-bold text-lg text-foreground">FSM</span>
                </div>
                <button
                  onClick={closeMobileSidebar}
                  className="rounded-full p-2 text-muted-foreground transition-colors hover:text-foreground"
                  aria-label="Close navigation"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
                {navItems.map(item => {
                  const active = pathname.startsWith(item.path)
                    || (user?.role === 'student' && item.path === '/dashboard' && pathname.startsWith('/student-batches/'));
                  const badgeCount = getBadgeCount(item.path);
                  return (
                    <Link
                      key={`mobile-${item.path}`}
                      to={item.path}
                      onClick={closeMobileSidebar}
                      className={cn(
                        'flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all',
                        active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      )}
                    >
                      <div className="relative shrink-0">
                        <item.icon className="h-5 w-5 shrink-0" />
                        {badgeCount > 0 && (
                          <span className="absolute -right-2 -top-2 min-w-[1rem] rounded-full bg-primary px-1 py-0.5 text-center text-[9px] font-bold leading-none text-primary-foreground shadow-sm">
                            {badgeCount > 99 ? '99+' : badgeCount}
                          </span>
                        )}
                      </div>
                      <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                        <span>{item.label}</span>
                        {badgeCount > 0 && (
                          <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold leading-none text-primary-foreground">
                            {badgeCount > 99 ? '99+' : badgeCount}
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </nav>
              <div className="border-t border-border p-2">
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium text-destructive hover:bg-destructive/10 transition-all"
                >
                  <LogOut className="h-5 w-5 shrink-0" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
