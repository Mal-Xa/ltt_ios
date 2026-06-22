/**
 * Push Notification Service (Android / Capacitor)
 * ─────────────────────────────────────────────────
 * Uses @capacitor/push-notifications to:
 *  1. Request permission from the user
 *  2. Obtain the FCM registration token and save it to the server
 *  3. Handle foreground notifications (show a toast)
 *  4. Handle notification taps (navigate to the relevant screen)
 *
 * Only runs on native Android – safely no-ops on web.
 */

import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import type { Token, PushNotificationSchema, ActionPerformed } from '@capacitor/push-notifications';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';

// ── Navigation callback set by the router once it's ready ────────────────────
let _navigate: ((path: string) => void) | null = null;
let _pendingPath: string | null = null;

export function setNavigateCallback(fn: (path: string) => void) {
  _navigate = fn;
  if (_pendingPath) {
    const path = _pendingPath;
    _pendingPath = null;
    fn(path);
  }
}

function navigate(path: string) {
  if (_navigate) {
    _navigate(path);
    return;
  }
  _pendingPath = path;
}

// ── Map notification type → app route ────────────────────────────────────────
function routeForNotification(data: Record<string, string>): string | null {
  if (data?.route) return data.route;
  const type = (data?.type || data?.notificationType || data?.category || '').toLowerCase();
  const role = useAuthStore.getState().user?.role;
  switch (type) {
    case 'live_class':
    case 'class':
    case 'live':
      return '/live-classes';
    case 'student_registration':
    case 'student':
    case 'student_apply':
    case 'new_student':
    case 'pending_student':
      return '/students?tab=pending';
    case 'notice':
    case 'announcement':
      return '/notices';
    case 'quiz':
    case 'test':
      return '/quizzes';
    case 'material':
    case 'video':
    case 'lecture':
      return role === 'student' ? '/dashboard' : '/all-videos';
    default:
      return null;
  }
}

// ── Main initialiser — call once after the user has logged in ─────────────────
export async function initPushNotifications(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;   // no-op on web

  try {
    // 1. Request permission -------------------------------------------------
    let permStatus = await PushNotifications.checkPermissions();

    if (permStatus.receive === 'prompt') {
      permStatus = await PushNotifications.requestPermissions();
    }

    if (permStatus.receive !== 'granted') {
      console.warn('[Push] Permission not granted – notifications disabled.');
      return;
    }

    // 2. Register with FCM --------------------------------------------------
    await PushNotifications.register();

    // 3. Receive FCM token and save to server ------------------------------
    PushNotifications.addListener('registration', async (token: Token) => {
      console.log('[Push] FCM token received');
      try {
        await api.saveFcmToken(token.value);
      } catch (err) {
        console.error('[Push] Failed to save FCM token:', err);
      }
    });

    // 4. Registration error ------------------------------------------------
    PushNotifications.addListener('registrationError', (err) => {
      console.error('[Push] Registration error:', err);
    });

    // 5. Foreground notification received -----------------------------------
    PushNotifications.addListener('pushNotificationReceived', (notification: PushNotificationSchema) => {
      // Show an in-app toast so the user sees it even while using the app
      const title = notification.title ?? 'New Notification';
      const body  = notification.body  ?? '';
      const data  = (notification.data ?? {}) as Record<string, string>;
      const route = routeForNotification(data);

      toast(title, {
        description: body,
        duration:    5000,
        action: route
          ? {
              label: 'View',
              onClick: () => navigate(route),
            }
          : undefined,
      });
    });

    // 6. User tapped a notification (app in background / killed) ------------
    PushNotifications.addListener('pushNotificationActionPerformed', (action: ActionPerformed) => {
      const data  = (action.notification.data ?? {}) as Record<string, string>;
      const route = routeForNotification(data);
      if (route) navigate(route);
    });

    console.log('[Push] Push notification listeners registered ✅');
  } catch (err) {
    console.error('[Push] initPushNotifications failed:', err);
  }
}

// ── Call on logout to stop notifications reaching this device ────────────────
export async function removePushNotifications(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await PushNotifications.removeAllListeners();
    await api.removeFcmToken();
  } catch (err) {
    console.error('[Push] removePushNotifications failed:', err);
  }
}
