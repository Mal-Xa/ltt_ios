/**
 * Android Notification Channels
 * ──────────────────────────────
 * Android 8.0+ requires every notification to belong to a channel.
 * Channels control sound, vibration, and importance level.
 * Call createNotificationChannels() once at app startup (before push notifications fire).
 *
 * Channels defined here MUST match the channelId values set in server/services/fcm.js.
 */

import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';

export async function createNotificationChannels(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await PushNotifications.createChannel({
      id:          'default',
      name:        'General Notifications',
      description: 'General app notifications',
      importance:  3,   // IMPORTANCE_DEFAULT
      visibility:  1,   // VISIBILITY_PUBLIC
      sound:       'default',
      vibration:   true,
    });

    await PushNotifications.createChannel({
      id:          'live_classes',
      name:        'Live Classes',
      description: 'Notifications when a live class is scheduled or started',
      importance:  4,   // IMPORTANCE_HIGH — pops up as a heads-up notification
      visibility:  1,
      sound:       'default',
      vibration:   true,
    });

    await PushNotifications.createChannel({
      id:          'admin_alerts',
      name:        'Admin Alerts',
      description: 'Notifications for new student registrations and approvals',
      importance:  4,
      visibility:  1,
      sound:       'default',
      vibration:   true,
    });

    await PushNotifications.createChannel({
      id:          'notices',
      name:        'Notices',
      description: 'School/institute notices and announcements',
      importance:  3,
      visibility:  1,
      sound:       'default',
      vibration:   false,
    });

    console.log('[Push] Notification channels created ✅');
  } catch (err) {
    console.error('[Push] Failed to create notification channels:', err);
  }
}
