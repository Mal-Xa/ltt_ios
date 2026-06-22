/**
 * Firebase Cloud Messaging (FCM) service
 * Uses firebase-admin (already initialised in index.js) to send push
 * notifications to Android devices.
 */

const { getMessaging } = require('firebase-admin/messaging');
const { db }           = require('../db');

const ANDROID_CLICK_ACTION = 'com.soratechtip.lushaitutorial.OPEN_NOTIFICATION';

// ── Helper: fetch all FCM tokens for a list of user UIDs ─────────────────────
async function getTokensForUsers(uids) {
  if (!uids || !uids.length) return [];
  // Firestore `in` queries are limited to 30 items per call
  const chunks = [];
  for (let i = 0; i < uids.length; i += 30) chunks.push(uids.slice(i, i + 30));

  const tokens = [];
  for (const chunk of chunks) {
    const snap = await db.collection('users')
      .where('__name__', 'in', chunk)
      .get();
    snap.docs.forEach(d => {
      const t = d.data().fcmToken;
      if (t) tokens.push(t);
    });
  }
  return tokens;
}

// ── Helper: fetch all tokens for users that have a given role ─────────────────
async function getTokensForRole(...roles) {
  const tokens = [];
  for (const role of roles) {
    const snap = await db.collection('users').where('role', '==', role).get();
    snap.docs.forEach(d => {
      const t = d.data().fcmToken;
      if (t) tokens.push(t);
    });
  }
  return tokens;
}

// ── Helper: fetch tokens for all students in a specific batch ─────────────────
async function getTokensForBatch(batchId) {
  const snap = await db.collection('users')
    .where('role', '==', 'student')
    .where('batchIds', 'array-contains', batchId)
    .get();
  const tokens = [];
  snap.docs.forEach(d => {
    const t = d.data().fcmToken;
    if (t) tokens.push(t);
  });
  return tokens;
}

async function getTokensForBatches(batchIds) {
  if (!batchIds?.length) return [];
  const tokenGroups = await Promise.all(batchIds.map((batchId) => getTokensForBatch(batchId)));
  return [...new Set(tokenGroups.flat())];
}

// ── Core send helper – handles multicast and stale-token cleanup ──────────────
async function sendToTokens(tokens, notification, data = {}) {
  if (!tokens.length) return;

  const messaging = getMessaging();
  const unique    = [...new Set(tokens)];          // deduplicate
  const CHUNK     = 500;                            // FCM multicast limit

  for (let i = 0; i < unique.length; i += CHUNK) {
    const batch = unique.slice(i, i + CHUNK);
    try {
      const response = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: {
          title: notification.title,
          body:  notification.body,
        },
        data: {
          ...data,
          click_action: ANDROID_CLICK_ACTION,
        },
        android: {
          priority: 'high',
          notification: {
            sound:       'default',
            channelId:   data.channelId || 'default',
            clickAction: ANDROID_CLICK_ACTION,
          },
        },
      });

      // Remove tokens that are no longer registered
      const stale = [];
      response.responses.forEach((r, idx) => {
        if (!r.success) {
          const code = r.error?.code;
          if (
            code === 'messaging/invalid-registration-token' ||
            code === 'messaging/registration-token-not-registered'
          ) {
            stale.push(batch[idx]);
          }
        }
      });

      if (stale.length) {
        await cleanStaleTokens(stale);
      }
    } catch (err) {
      console.error('[FCM] sendEachForMulticast error:', err.message);
    }
  }
}

// ── Remove stale tokens from Firestore ───────────────────────────────────────
async function cleanStaleTokens(staleTokens) {
  const set   = new Set(staleTokens);
  const snap  = await db.collection('users')
    .where('fcmToken', 'in', [...set].slice(0, 30))
    .get();
  const batch = db.batch();
  snap.docs.forEach(d => batch.update(d.ref, { fcmToken: null }));
  await batch.commit().catch(e => console.error('[FCM] cleanStaleTokens:', e.message));
}

// ─────────────────────────────────────────────────────────────────────────────
//  PUBLIC API
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Notify all students in a batch that a live class has been scheduled / started.
 *
 * @param {object} opts
 * @param {string} opts.batchId
 * @param {string} opts.title      – class title
 * @param {string} opts.classId    – Firestore document id
 * @param {string} opts.startTime  – ISO string
 * @param {'scheduled'|'live'} opts.status
 */
async function notifyLiveClass({ batchId, title, classId, startTime, status }) {
  const tokens = await getTokensForBatch(batchId);
  if (!tokens.length) return;

  const isLive = status === 'live';
  const notif  = {
    title: isLive ? '🔴 Live Class Started!' : '📅 Live Class Scheduled',
    body:  isLive
      ? `${title} is live now. Join now!`
      : `${title} has been scheduled. Tap to view details.`,
  };
  const data = {
    type:      'live_class',
    classId,
    startTime,
    route: '/live-classes',
    channelId: 'live_classes',
  };

  await sendToTokens(tokens, notif, data);
  console.log(`[FCM] Live-class notification sent to ${tokens.length} student(s) in batch ${batchId}`);
}

/**
 * Notify admins & coaches when a student registers (pending approval).
 *
 * @param {object} opts
 * @param {string} opts.studentName
 * @param {string} opts.studentId   – Firestore pendingStudents doc id
 * @param {string} opts.courseName
 */
async function notifyNewStudentRegistration({ studentName, studentId, courseName }) {
  const tokens = await getTokensForRole('super_admin', 'admin', 'coach', 'accountant');
  if (!tokens.length) return;

  const notif = {
    title: '🎓 New Student Registration',
    body:  courseName
      ? `${studentName} has registered for ${courseName}. Tap to review.`
      : `${studentName} has registered. Tap to review.`,
  };
  const data = {
    type:      'student_registration',
    studentId,
    route: '/students?tab=pending',
    channelId: 'admin_alerts',
  };

  await sendToTokens(tokens, notif, data);
  console.log(`[FCM] New-student notification sent to ${tokens.length} admin(s)/coach(es)`);
}

/**
 * Notify all users when a new notice is posted.
 *
 * @param {object} opts
 * @param {string} opts.noticeId
 * @param {string} opts.title
 * @param {string} opts.priority   – 'high' | 'medium' | 'low'
 * @param {string} opts.author
 */
async function notifyNewNotice({ noticeId, title, priority, author }) {
  // Fetch every user that has an FCM token
  const snap   = await db.collection('users').get();
  const tokens = snap.docs.map(d => d.data().fcmToken).filter(Boolean);
  if (!tokens.length) return;

  const emoji = priority === 'high' ? '🚨' : priority === 'low' ? 'ℹ️' : '📢';
  const notif = {
    title: `${emoji} New Notice`,
    body:  `${title} — by ${author}`,
  };
  const data = {
    type:      'notice',
    noticeId,
    priority,
    route: '/notices',
    channelId: 'notices',
  };

  await sendToTokens(tokens, notif, data);
  console.log(`[FCM] Notice notification sent to ${tokens.length} user(s)`);
}

async function notifyNewQuiz({ batchId, batchIds, quizId, title }) {
  const targetBatchIds = [...new Set((batchIds?.length ? batchIds : [batchId]).filter(Boolean))];
  const tokens = await getTokensForBatches(targetBatchIds);
  if (!tokens.length) return;

  const notif = {
    title: '📝 New Quiz Available',
    body: `${title} has been published. Tap to open quizzes.`,
  };
  const data = {
    type: 'quiz',
    quizId,
    route: '/quizzes',
    channelId: 'default',
  };

  await sendToTokens(tokens, notif, data);
  console.log(`[FCM] Quiz notification sent to ${tokens.length} student(s) in batches ${targetBatchIds.join(', ')}`);
}

async function notifyNewMaterial({ batchId, assignmentId, videoId, title }) {
  const tokens = await getTokensForBatch(batchId);
  if (!tokens.length) return;

  const notif = {
    title: '🎥 New Video Added',
    body: `${title} has been added to your batch. Tap to open videos.`,
  };
  const data = {
    type: 'material',
    assignmentId,
    videoId,
    route: '/videos',
    channelId: 'default',
  };

  await sendToTokens(tokens, notif, data);
  console.log(`[FCM] Material notification sent to ${tokens.length} student(s) in batch ${batchId}`);
}

module.exports = {
  notifyLiveClass,
  notifyNewStudentRegistration,
  notifyNewNotice,
  notifyNewQuiz,
  notifyNewMaterial,
};
