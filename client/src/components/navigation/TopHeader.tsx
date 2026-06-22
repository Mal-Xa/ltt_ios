import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Bell, BookOpen, FileText, GraduationCap, Menu, Sparkles, Users, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useNotifications } from '@/components/notifications/NotificationContext';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Notification, UserRole } from '@/types';

type TopHeaderProps = {
  onOpenMobileSidebar?: () => void;
};

const notificationTypeConfig: Record<Notification['type'], {
  label: string;
  icon: typeof Bell;
  iconClassName: string;
  badgeClassName: string;
}> = {
  class: {
    label: 'Class',
    icon: GraduationCap,
    iconClassName: 'bg-sky-100 text-sky-600',
    badgeClassName: 'bg-sky-100 text-sky-700 border-sky-200',
  },
  material: {
    label: 'Material',
    icon: BookOpen,
    iconClassName: 'bg-emerald-100 text-emerald-600',
    badgeClassName: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  },
  quiz: {
    label: 'Quiz',
    icon: FileText,
    iconClassName: 'bg-amber-100 text-amber-700',
    badgeClassName: 'bg-amber-100 text-amber-700 border-amber-200',
  },
  notice: {
    label: 'Notice',
    icon: Sparkles,
    iconClassName: 'bg-violet-100 text-violet-700',
    badgeClassName: 'bg-violet-100 text-violet-700 border-violet-200',
  },
};

type NotificationListItem =
  | {
      kind: 'notification';
      id: string;
      title: string;
      message: string;
      time: string;
      read: boolean;
      label: string;
      icon: typeof Bell;
      iconClassName: string;
      badgeClassName: string;
      onClick: () => Promise<void>;
    }
  | {
      kind: 'pending-admissions';
      id: 'pending-admissions';
      title: string;
      message: string;
      time: string;
      read: false;
      label: string;
      icon: typeof Bell;
      iconClassName: string;
      badgeClassName: string;
      onClick: () => Promise<void>;
    };

function getNotificationRoute(type: Notification['type'], role?: UserRole) {
  if (type === 'material') {
    return role === 'student' ? '/dashboard' : '/all-videos';
  }
  if (type === 'quiz') return '/quizzes';
  if (type === 'class') return '/live-classes';
  return '/notices';
}

function formatNotificationTime(value: string) {
  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) return value;
  return format(parsedDate, 'M/d/yyyy, h:mm:ss a');
}

export function TopHeader({ onOpenMobileSidebar }: TopHeaderProps) {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [notificationOpen, setNotificationOpen] = useState(false);
  const { unreadCount, notifications, pendingAdmissionsCount, markRead, clearAll, loading } = useNotifications();

  const notificationItems = useMemo<NotificationListItem[]>(() => {
    const items: NotificationListItem[] = [];

    if (pendingAdmissionsCount > 0) {
      items.push({
        kind: 'pending-admissions',
        id: 'pending-admissions',
        title: pendingAdmissionsCount === 1 ? 'New Student Registration' : 'New Student Registrations',
        message: pendingAdmissionsCount === 1
          ? '1 student registration is awaiting approval.'
          : `${pendingAdmissionsCount} student registrations are awaiting approval.`,
        time: 'Pending approval',
        read: false,
        label: 'Students',
        icon: Users,
        iconClassName: 'bg-rose-100 text-rose-600',
        badgeClassName: 'bg-rose-100 text-rose-700 border-rose-200',
        onClick: async () => {
          setNotificationOpen(false);
          navigate('/students?tab=pending');
        },
      });
    }

    const sortedNotifications = [...notifications]
      .sort((a, b) => String(b.time).localeCompare(String(a.time)));

    sortedNotifications.forEach((notification) => {
      const config = notificationTypeConfig[notification.type];
      items.push({
        kind: 'notification',
        id: notification.id,
        title: notification.title,
        message: notification.message,
        time: formatNotificationTime(notification.time),
        read: notification.read,
        label: config.label,
        icon: config.icon,
        iconClassName: config.iconClassName,
        badgeClassName: config.badgeClassName,
        onClick: async () => {
          if (!notification.read) {
            await markRead(notification.id);
          }

          setNotificationOpen(false);
          navigate(getNotificationRoute(notification.type, user?.role));
        },
      });
    });

    return items;
  }, [markRead, navigate, notifications, pendingAdmissionsCount, user?.role]);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/80 backdrop-blur-md">
      <div className="flex items-center justify-between px-4 md:px-6 h-14">
        <div className="md:hidden flex items-center gap-2">
          {user?.role !== 'student' && (
            <button
              type="button"
              onClick={() => onOpenMobileSidebar?.()}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:text-foreground md:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}
          <img src="/logo.png" alt="LTT logo" className="h-7 w-7 rounded-lg object-cover border border-border/50" />
          <span className="font-bold text-foreground">LTT</span>
        </div>

        <div className="hidden md:block">
          <h2 className="text-sm font-medium text-muted-foreground">
            Welcome back, <span className="text-foreground font-semibold">{user?.name}</span>
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <Popover open={notificationOpen} onOpenChange={setNotificationOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Open notifications"
                title="Notifications"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 min-w-[1.25rem] rounded-full bg-primary px-1.5 py-0.5 text-center text-[10px] font-bold leading-none text-primary-foreground shadow-md">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
            </PopoverTrigger>

            <PopoverContent align="end" sideOffset={10} className="w-[min(92vw,24rem)] overflow-hidden rounded-[22px] border border-slate-200 bg-white p-0 shadow-[0_28px_70px_-30px_rgba(15,23,42,0.45)]">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <div className="flex items-center gap-2 text-slate-900">
                  <Bell className="h-4 w-4 text-slate-500" />
                  <span className="text-base font-semibold">Notifications</span>
                </div>

                <div className="flex items-center gap-2">
                  {notifications.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 rounded-full px-3 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      onClick={() => void clearAll()}
                    >
                      Clear
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotificationOpen(false)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    aria-label="Close notifications"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <ScrollArea className="max-h-[26rem]">
                <div className="divide-y divide-slate-100">
                  {notificationItems.length === 0 ? (
                    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                        <Bell className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-semibold text-slate-800">
                        {loading ? 'Loading notifications...' : 'No notifications yet'}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {loading ? 'Please wait a moment.' : 'You are all caught up for now.'}
                      </p>
                    </div>
                  ) : (
                    notificationItems.map((item) => {
                      const Icon = item.icon;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void item.onClick()}
                          className={cn(
                            'flex w-full items-start gap-3 px-4 py-4 text-left transition-colors hover:bg-slate-50',
                            !item.read && 'bg-blue-50/40',
                          )}
                        >
                          <div className={cn('mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full', item.iconClassName)}>
                            <Icon className="h-4 w-4" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <p className="line-clamp-1 text-sm font-semibold text-slate-900">
                                {item.title}
                              </p>
                              <Badge variant="outline" className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold', item.badgeClassName)}>
                                {item.label}
                              </Badge>
                            </div>

                            <p className="mt-1 line-clamp-2 text-sm leading-5 text-slate-600">
                              {item.message}
                            </p>
                            <p className="mt-2 text-xs text-slate-400">
                              {item.time}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            </PopoverContent>
          </Popover>

          <ThemeToggle className="text-muted-foreground hover:text-foreground" />

          <Link to="/profile" className="flex items-center gap-2 ml-1 rounded-full focus:outline-none focus:ring-2 focus:ring-primary/30">
            <ProfileAvatar
              src={user?.avatar}
              name={user?.name}
              className="h-8 w-8 border border-border/60"
              fallbackClassName="text-sm"
            />
          </Link>
        </div>
      </div>
    </header>
  );
}
