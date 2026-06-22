import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type { Notification } from '@/types';

type NotificationContextValue = {
  notifications: Notification[];
  unreadCount: number;
  unreadNotificationsCount: number;
  pendingAdmissionsCount: number;
  quizNotificationsCount: number;
  videoNotificationsCount: number;
  liveClassNotificationsCount: number;
  noticeNotificationsCount: number;
  loading: boolean;
  refreshNotifications: () => Promise<void>;
  markAllRead: () => Promise<void>;
  clearAll: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  acknowledgeRoute: (path: string) => Promise<void>;
};

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const user = useAuthStore(s => s.user);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [pendingAdmissionsRawCount, setPendingAdmissionsRawCount] = useState(0);
  const [acknowledgedPendingAdmissionsCount, setAcknowledgedPendingAdmissionsCount] = useState(0);
  const [pendingAdmissionsCount, setPendingAdmissionsCount] = useState(0);
  const [quizNotificationsCount, setQuizNotificationsCount] = useState(0);
  const [videoNotificationsCount, setVideoNotificationsCount] = useState(0);
  const [liveClassNotificationsCount, setLiveClassNotificationsCount] = useState(0);
  const [noticeNotificationsCount, setNoticeNotificationsCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const refreshNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setUnreadNotificationsCount(0);
      setPendingAdmissionsRawCount(0);
      setAcknowledgedPendingAdmissionsCount(0);
      setPendingAdmissionsCount(0);
      setQuizNotificationsCount(0);
      setVideoNotificationsCount(0);
      setLiveClassNotificationsCount(0);
      setNoticeNotificationsCount(0);
      return;
    }

    setLoading(true);
    try {
      const canSeePendingAdmissions =
        user.role === 'super_admin' ||
        user.role === 'coach' ||
        user.role === 'accountant';

      const [notifications, pendingStudents] = await Promise.all([
        api.getNotifications().catch(() => []) as Promise<Notification[]>,
        canSeePendingAdmissions
          ? api.getPendingStudents().catch(() => []) as Promise<Array<{ status?: string }>>
          : Promise.resolve([] as Array<{ status?: string }>),
      ]);

      const unreadItems = (notifications ?? []).filter(notification => !notification.read);
      const unreadNotifications = unreadItems.length;
      const pendingAdmissionsRaw = (pendingStudents ?? []).filter(student => student.status === 'pending_approval').length;
      const normalizedAcknowledgedPendingAdmissions = Math.min(acknowledgedPendingAdmissionsCount, pendingAdmissionsRaw);
      const pendingAdmissions = Math.max(pendingAdmissionsRaw - normalizedAcknowledgedPendingAdmissions, 0);
      const quizNotifications = unreadItems.filter(notification => notification.type === 'quiz').length;
      const videoNotifications = unreadItems.filter(notification => notification.type === 'material').length;
      const liveClassNotifications = unreadItems.filter(notification => notification.type === 'class').length;
      const noticeNotifications = unreadItems.filter(notification => notification.type === 'notice').length;

      setNotifications(notifications ?? []);
      setUnreadNotificationsCount(unreadNotifications);
      setPendingAdmissionsRawCount(pendingAdmissionsRaw);
      if (normalizedAcknowledgedPendingAdmissions !== acknowledgedPendingAdmissionsCount) {
        setAcknowledgedPendingAdmissionsCount(normalizedAcknowledgedPendingAdmissions);
      }
      setPendingAdmissionsCount(pendingAdmissions);
      setQuizNotificationsCount(quizNotifications);
      setVideoNotificationsCount(videoNotifications);
      setLiveClassNotificationsCount(liveClassNotifications);
      setNoticeNotificationsCount(noticeNotifications);
      setUnreadCount(unreadNotifications + pendingAdmissions);
    } catch {
      setNotifications([]);
      setUnreadCount(0);
      setUnreadNotificationsCount(0);
      setPendingAdmissionsRawCount(0);
      setPendingAdmissionsCount(0);
      setQuizNotificationsCount(0);
      setVideoNotificationsCount(0);
      setLiveClassNotificationsCount(0);
      setNoticeNotificationsCount(0);
    } finally {
      setLoading(false);
    }
  }, [acknowledgedPendingAdmissionsCount, user]);

  const markAllRead = useCallback(async () => {
    if (!user) return;
    try {
      await api.markAllNotificationsRead();
      await refreshNotifications();
    } catch {
      await refreshNotifications();
    }
  }, [refreshNotifications, user]);

  const clearAll = useCallback(async () => {
    if (!user) return;
    try {
      await api.clearAllNotifications();
      await refreshNotifications();
    } catch {
      await refreshNotifications();
    }
  }, [refreshNotifications, user]);

  const markRead = useCallback(async (id: string) => {
    if (!user) return;
    try {
      await api.markNotificationRead(id);
      await refreshNotifications();
    } catch {
      await refreshNotifications();
    }
  }, [refreshNotifications, user]);

  const acknowledgeRoute = useCallback(async (path: string) => {
    if (!user) return;

    if (path.startsWith('/students')) {
      setAcknowledgedPendingAdmissionsCount(pendingAdmissionsRawCount);
      setPendingAdmissionsCount(0);
      setUnreadCount(unreadNotificationsCount);
      return;
    }

    let targetTypes: Notification['type'][] = [];

    if (path.startsWith('/quizzes')) targetTypes = ['quiz'];
    else if (
      path.startsWith('/all-videos')
      || (user.role === 'student' && (path.startsWith('/dashboard') || path.startsWith('/student-batches/')))
      || path.startsWith('/videos')
    ) targetTypes = ['material'];
    else if (path.startsWith('/live-classes')) targetTypes = ['class'];
    else if (path.startsWith('/notices')) targetTypes = ['notice'];

    if (targetTypes.length === 0) return;

    try {
      const notifications = await api.getNotifications().catch(() => []) as Notification[];
      const unreadMatchingNotifications = notifications.filter(
        (notification) => !notification.read && targetTypes.includes(notification.type),
      );

      if (unreadMatchingNotifications.length === 0) return;

      await Promise.all(unreadMatchingNotifications.map(notification => api.markNotificationRead(notification.id)));
    } finally {
      await refreshNotifications();
    }
  }, [pendingAdmissionsRawCount, refreshNotifications, unreadNotificationsCount, user]);

  useEffect(() => {
    void refreshNotifications();
  }, [refreshNotifications]);

  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => {
      void refreshNotifications();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [refreshNotifications, user]);

  const value = useMemo<NotificationContextValue>(() => ({
    notifications,
    unreadCount,
    unreadNotificationsCount,
    pendingAdmissionsCount,
    quizNotificationsCount,
    videoNotificationsCount,
    liveClassNotificationsCount,
    noticeNotificationsCount,
    loading,
    refreshNotifications,
    markAllRead,
    clearAll,
    markRead,
    acknowledgeRoute,
  }), [acknowledgeRoute, clearAll, liveClassNotificationsCount, loading, markAllRead, markRead, noticeNotificationsCount, notifications, pendingAdmissionsCount, quizNotificationsCount, refreshNotifications, unreadCount, unreadNotificationsCount, videoNotificationsCount]);

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return context;
}
