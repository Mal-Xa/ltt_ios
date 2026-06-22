const express  = require('express');
const { z }    = require('zod');
const crypto = require('crypto');
const { db, auth } = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { 
  sendWelcomeEmail, 
  sendAdminAdmissionNotification,
  sendPasswordResetEmail,
  sendStudentWebOtpEmail,
} = require('../services/email');
const { notifyNewStudentRegistration } = require('../services/fcm');

const router = express.Router();
const STUDENT_WEB_OTP_TTL_MINUTES = 10;
const STUDENT_WEB_OTP_RESEND_COOLDOWN_SECONDS = 30;
const STUDENT_WEB_OTP_MAX_ATTEMPTS = 5;

router.get('/app-config', (_req, res) => {
  const minBuild = Number.parseInt(process.env.ANDROID_MIN_BUILD || '0', 10);

  res.json({
    android: {
      minBuild: Number.isFinite(minBuild) ? minBuild : 0,
      latestVersion: process.env.ANDROID_LATEST_VERSION || '',
      updateUrl: process.env.ANDROID_UPDATE_URL || 'https://play.google.com/apps/test/com.soratechtip.lushaitutorial/4',
      updateMessage: process.env.ANDROID_UPDATE_MESSAGE || 'A new version of the app is available. Please update to continue.',
    },
  });
});

async function resolveDefaultCourse() {
  const snap = await db.collection('courses').limit(1).get();
  if (snap.empty) return null;
  const doc = snap.docs[0];
  return { id: doc.id, name: doc.data()?.name || doc.id };
}

function resolveClientUrl(req) {
  if (process.env.CLIENT_URL) return process.env.CLIENT_URL.replace(/\/$/, '');

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim()) {
    return origin.replace(/\/$/, '');
  }

  const referer = req.headers.referer;
  if (typeof referer === 'string' && referer.trim()) {
    try {
      return new URL(referer).origin.replace(/\/$/, '');
    } catch {}
  }

  const forwardedProto = req.headers['x-forwarded-proto'];
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = forwardedHost || req.get('host');
  const proto = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto) || req.protocol || 'https';

  if (host) return `${proto}://${host}`.replace(/\/$/, '');
  return 'http://localhost:5173';
}

function generateStudentWebOtpCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function hashStudentWebOtpCode(code) {
  return crypto.createHash('sha256').update(String(code)).digest('hex');
}

const optionalTrimmedString = () =>
  z.preprocess(
    value => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().optional(),
  );

async function deleteDocs(docs) {
  for (let i = 0; i < docs.length; i += 450) {
    const batch = db.batch();
    docs.slice(i, i + 450).forEach(doc => batch.delete(doc.ref));
    await batch.commit();
  }
}

async function deleteMatchingDocs(collectionName, field, value) {
  if (value === undefined || value === null || value === '') return 0;
  const snap = await db.collection(collectionName).where(field, '==', value).get();
  await deleteDocs(snap.docs);
  return snap.size;
}

async function anonymizeRetainedPaymentsForDeletedUser(uid) {
  const snap = await db.collection('payments').where('studentId', '==', uid).get();
  if (snap.empty) return 0;

  for (let i = 0; i < snap.docs.length; i += 450) {
    const batch = db.batch();
    snap.docs.slice(i, i + 450).forEach(doc => {
      batch.update(doc.ref, {
        studentId: null,
        studentName: 'Deleted account',
        userDeletedAt: new Date(),
      });
    });
    await batch.commit();
  }

  return snap.size;
}

async function deleteCurrentUserAccount(uid, userData) {
  await Promise.all([
    deleteMatchingDocs('attendance', 'studentId', uid),
    deleteMatchingDocs('notifications', 'userId', uid),
    deleteMatchingDocs('quizSubmissions', 'studentId', uid),
    deleteMatchingDocs('video_assignment_views', 'studentId', uid),
    deleteMatchingDocs('pendingStudents', 'email', userData.email),
    deleteMatchingDocs('pendingStudents', 'phone', userData.phone),
    db.collection('studentWebLoginOtps').doc(uid).delete().catch(() => null),
    anonymizeRetainedPaymentsForDeletedUser(uid),
  ]);

  await db.collection('users').doc(uid).delete();

  try {
    await auth.deleteUser(uid);
  } catch (err) {
    const code = err?.errorInfo?.code || err?.code || '';
    if (!String(code).includes('user-not-found')) throw err;
  }
}

// ── POST /api/auth/signup-request ─────────────────────────────────────────────
// Public: student self-signup. Stores in pendingStudents and sends it directly for admin review.
router.post('/signup-request', async (req, res) => {
  try {
    const body = z.object({
      name:        z.string().min(2),
      email:       z.string().email(),
      phone:       z.preprocess(
                     value => (typeof value === 'string' && value.trim() === '' ? undefined : value),
                     z.string()
                       .trim()
                       .regex(/^\+?[1-9]\d{7,14}$/, 'Invalid phone number. Use international format (e.g. +91XXXXXXXXXX).')
                       .optional(),
                   ),
      password:    z.string().min(6),
      fatherName:  optionalTrimmedString(),
      dob:         optionalTrimmedString(),
      gender:      z.enum(['male', 'female']),
      courseId:    z.string().optional(),
      batchIds:    z.array(z.string()).min(1, 'Please select a batch.').max(1, 'Please select only one batch.'),
    }).parse(req.body);

    const phone = body.phone?.trim() || '';

    // Check if email already in use (pending or active user)
    const existing = await db.collection('users').where('email', '==', body.email).get();
    if (!existing.empty) return res.status(400).json({ error: 'This email is already registered.' });

    const pendingExisting = await db.collection('pendingStudents')
      .where('email', '==', body.email)
      .where('status', '==', 'pending_approval')
      .get();
    if (!pendingExisting.empty) return res.status(400).json({ error: 'A signup request with this email is already pending.' });

    if (phone) {
      const phoneExisting = await db.collection('users').where('phone', '==', phone).get();
      if (!phoneExisting.empty) return res.status(400).json({ error: 'This phone number is already registered.' });
    }

    const selectedBatchIds = Array.from(new Set((body.batchIds || []).filter(Boolean)));

    let courseId = body.courseId?.trim() || null;
    let courseName = null;

    if (selectedBatchIds.length) {
      const firstBatchDoc = await db.collection('batches').doc(selectedBatchIds[0]).get();
      if (!firstBatchDoc.exists) return res.status(400).json({ error: 'Selected batch not found.' });
      const batchData = firstBatchDoc.data();
      courseId = batchData?.courseId || courseId;
    }

    if (courseId) {
      const courseDoc = await db.collection('courses').doc(courseId).get();
      if (!courseDoc.exists) return res.status(400).json({ error: 'Selected course not found.' });
      courseName = courseDoc.data()?.name || courseId;
    } else {
      const defaultCourse = await resolveDefaultCourse();
      if (defaultCourse) {
        courseId = defaultCourse.id;
        courseName = defaultCourse.name;
      }
    }

    const pendingData = {
      name:               body.name,
      email:              body.email,
      password:           body.password,   // stored temporarily, deleted after user creation
      fatherName:         body.fatherName || null,
      dob:                body.dob || null,
      gender:             body.gender,
      courseId,
      courseName,
      batchIds:           selectedBatchIds,
      status:             'pending_approval',
      createdAt:          new Date(),
    };

    pendingData.phone = phone || null;

    const pendingRef = await db.collection('pendingStudents').add(pendingData);

    const adminSnap = await db.collection('users').where('role', 'in', ['super_admin', 'accountant']).get();
    const adminEmails = adminSnap.docs.map(d => d.data().email).filter(Boolean);
    if (adminEmails.length) {
      sendAdminAdmissionNotification(adminEmails, body.name, body.email, courseName).catch(() => null);
    }

    notifyNewStudentRegistration({
      studentName: body.name,
      studentId: pendingRef.id,
      courseName: courseName || '',
    }).catch(e => console.error('[FCM] notifyNewStudentRegistration error:', e.message));

    res.status(201).json({ message: 'Signup request submitted successfully. Please wait for coach approval.' });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors[0]?.message || 'Validation error' });
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/auth/public-batches ─────────────────────────────────────────────
router.get('/public-batches', async (_req, res) => {
  try {
    const [batchSnap, courseSnap] = await Promise.all([
      db.collection('batches').get(),
      db.collection('courses').get(),
    ]);

    const courseMap = new Map(courseSnap.docs.map(doc => [doc.id, doc.data()?.name || doc.id]));
    const batches = batchSnap.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        name: data.name || doc.id,
        year: data.year || null,
        courseId: data.courseId || null,
        courseName: data.courseId ? (courseMap.get(data.courseId) || data.courseId) : null,
      };
    });

    res.json(batches);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/auth/verify-email ────────────────────────────────────────────────
// Public: called when student clicks the email verification link
router.get('/verify-email', async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) return res.status(400).json({ error: 'Missing verification token.' });

    const snap = await db.collection('pendingStudents')
      .where('verificationToken', '==', token)
      .where('status', '==', 'email_pending')
      .get();

    if (snap.empty) return res.status(400).json({ error: 'Invalid or expired verification link.' });

    const doc  = snap.docs[0];
    const data = doc.data();

    if (data.tokenExpiry?.toDate && data.tokenExpiry.toDate() < new Date()) {
      return res.status(400).json({ error: 'Verification link has expired. Please sign up again.' });
    }

    // Mark email as verified
    await doc.ref.update({ status: 'pending_approval', verifiedAt: new Date(), verificationToken: null });

    // Notify all admins and accountants
    const adminSnap = await db.collection('users').where('role', 'in', ['super_admin', 'accountant']).get();
    const adminEmails = adminSnap.docs.map(d => d.data().email).filter(Boolean);
    if (adminEmails.length) {
      sendAdminAdmissionNotification(adminEmails, data.name, data.email, data.courseName).catch(() => null);
    }

    // Push notification to all admins & coaches about new pending student
    notifyNewStudentRegistration({
      studentName: data.name,
      studentId:   doc.id,
      courseName:  data.courseName || '',
    }).catch(e => console.error('[FCM] notifyNewStudentRegistration error:', e.message));

    res.json({ message: 'Email verified successfully. Your admission request has been sent for review.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/auth/register ───────────────────────────────────────────────────
router.post('/register', async (req, res) => {
  try {
    const body = z.object({
      name:      z.string().min(2),
      email:     z.string().email(),
      password:  z.string().min(6),
      role:      z.enum(['super_admin', 'coach', 'student', 'accountant']),
      phone:     z.string().optional(),
      courseId:  z.string().optional(),
      batchIds:  z.array(z.string()).optional(),
      subjectId: z.string().optional(),
    }).parse(req.body);

    const userRecord = await auth.createUser({
      email: body.email, password: body.password, displayName: body.name,
      ...(body.phone ? { phoneNumber: body.phone } : {}),
    });

    let student_id;
    if (body.role === 'student') {
      const snap = await db.collection('users').where('role', '==', 'student').count().get();
      const seq  = String((snap.data().count ?? 0) + 1).padStart(4, '0');
      student_id = `STU${new Date().getFullYear().toString().slice(-2)}${seq}`;
    }

    const userData = {
      id: userRecord.uid, name: body.name, email: body.email,
      role: body.role, avatar: '', phone: body.phone || '', createdAt: new Date(),
    };
    if (body.role === 'student') {
      userData.courseId   = body.courseId || null;
      userData.batchIds   = body.batchIds  || [];
      userData.student_id = student_id;
    }
    if (body.role === 'coach') {
      userData.subjectId = body.subjectId || null;
    }

    await db.collection('users').doc(userRecord.uid).set(userData);
    sendWelcomeEmail(body.email, body.name, body.role).catch(() => null);
    res.status(201).json({ message: 'User registered successfully', uid: userRecord.uid });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

router.post('/student-web-otp/request', authenticate, async (req, res) => {
  try {
    const userDoc = await db.collection('users').doc(req.user.uid).get();
    if (!userDoc.exists) return res.status(404).json({ error: 'User not found' });

    const user = userDoc.data();
    if (user.role !== 'student') {
      return res.status(403).json({ error: 'OTP verification is only required for students.' });
    }
    if (!user.email) {
      return res.status(400).json({ error: 'No email address found for this student account.' });
    }

    const otpRef = db.collection('studentWebLoginOtps').doc(req.user.uid);
    const existingOtpDoc = await otpRef.get();
    const now = new Date();

    if (existingOtpDoc.exists) {
      const existingData = existingOtpDoc.data();
      const lastSentAt = existingData?.lastSentAt?.toDate?.() || (existingData?.lastSentAt ? new Date(existingData.lastSentAt) : null);
      if (lastSentAt) {
        const remainingMs = STUDENT_WEB_OTP_RESEND_COOLDOWN_SECONDS * 1000 - (now.getTime() - lastSentAt.getTime());
        if (remainingMs > 0) {
          return res.status(429).json({
            error: `Please wait ${Math.ceil(remainingMs / 1000)} seconds before requesting another OTP.`,
          });
        }
      }
    }

    const otpCode = generateStudentWebOtpCode();
    const emailResult = await sendStudentWebOtpEmail(user.email, user.name || 'Student', otpCode);
    if (!emailResult) {
      return res.status(500).json({ error: 'Failed to send OTP email.' });
    }

    await otpRef.set({
      uid: req.user.uid,
      email: user.email,
      otpHash: hashStudentWebOtpCode(otpCode),
      attempts: 0,
      createdAt: now,
      lastSentAt: now,
      expiresAt: new Date(now.getTime() + STUDENT_WEB_OTP_TTL_MINUTES * 60 * 1000),
    });

    res.json({
      message: 'OTP sent to your email address.',
      expiresInSeconds: STUDENT_WEB_OTP_TTL_MINUTES * 60,
      resendAfterSeconds: STUDENT_WEB_OTP_RESEND_COOLDOWN_SECONDS,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/student-web-otp/verify', authenticate, async (req, res) => {
  try {
    const body = z.object({
      otp: z.string().regex(/^\d{6}$/, 'Enter the 6-digit OTP.'),
    }).parse(req.body);

    const userDoc = await db.collection('users').doc(req.user.uid).get();
    if (!userDoc.exists) return res.status(404).json({ error: 'User not found' });

    const user = userDoc.data();
    if (user.role !== 'student') {
      return res.status(403).json({ error: 'OTP verification is only required for students.' });
    }

    const otpRef = db.collection('studentWebLoginOtps').doc(req.user.uid);
    const otpDoc = await otpRef.get();
    if (!otpDoc.exists) {
      return res.status(400).json({ error: 'No OTP request found. Please request a new OTP.' });
    }

    const otpData = otpDoc.data();
    const expiresAt = otpData?.expiresAt?.toDate?.() || (otpData?.expiresAt ? new Date(otpData.expiresAt) : null);
    if (!expiresAt || expiresAt.getTime() < Date.now()) {
      await otpRef.delete().catch(() => null);
      return res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
    }

    const attempts = Number(otpData?.attempts || 0);
    if (attempts >= STUDENT_WEB_OTP_MAX_ATTEMPTS) {
      await otpRef.delete().catch(() => null);
      return res.status(400).json({ error: 'Too many incorrect attempts. Please request a new OTP.' });
    }

    if (otpData.otpHash !== hashStudentWebOtpCode(body.otp)) {
      await otpRef.update({ attempts: attempts + 1 });
      return res.status(400).json({ error: 'Incorrect OTP.' });
    }

    await otpRef.delete().catch(() => null);
    res.json({ message: 'OTP verified successfully.' });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors[0]?.message || 'Validation error' });
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/auth/me ──────────────────────────────────────────────────────────
router.get('/me', authenticate, async (req, res) => {
  try {
    const doc = await db.collection('users').doc(req.user.uid).get();
    if (!doc.exists) return res.status(404).json({ error: 'User not found' });

    const data = doc.data();
    if (data.role === 'student') {
      // Expose batchId (singular) as the first entry of batchIds so the
      // client can use either field without breaking.
      const batchIds = data.batchIds || [];
      const batchId  = batchIds[0] || null;

      if (data.courseId) {
        const courseDoc = await db.collection('courses').doc(data.courseId).get();
        if (courseDoc.exists) {
          const subjectIds = courseDoc.data()?.subjectIds || [];
          const subjects   = await Promise.all(
            subjectIds.map(async sid => {
              const s = await db.collection('subjects').doc(sid).get();
              return s.exists ? { id: s.id, ...s.data() } : { id: sid, name: sid };
            }),
          );
          return res.json({ id: doc.id, ...data, batchIds, batchId, subjects });
        }
      }
      return res.json({ id: doc.id, ...data, batchIds, batchId });
    }
    res.json({ id: doc.id, ...data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /api/auth/me  (delete own account) ────────────────────────────────
router.delete('/me', authenticate, async (req, res) => {
  try {
    const doc = await db.collection('users').doc(req.user.uid).get();
    if (!doc.exists) return res.status(404).json({ error: 'User not found' });

    await deleteCurrentUserAccount(req.user.uid, doc.data());
    res.json({ message: 'Your account has been deleted successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to delete account.' });
  }
});

// ── PUT /api/auth/me  (update own profile) ────────────────────────────────────
router.put('/me', authenticate, async (req, res) => {
  try {
    const { name, email, phone, avatar } = req.body;
    const updates = {};
    if (name  && typeof name  === 'string' && name.trim())  updates.name  = name.trim();
    if (email && typeof email === 'string' && email.trim()) updates.email = email.trim().toLowerCase();
    if (typeof phone === 'string') updates.phone = phone.trim();
    if (typeof avatar === 'string') updates.avatar = avatar.trim();
    if (!Object.keys(updates).length) return res.status(400).json({ error: 'No fields to update' });

    await db.collection('users').doc(req.user.uid).update(updates);

    // Also update Firebase Auth email if provided
    if (updates.email) {
      const { auth: firebaseAuth } = require('../db');
      await firebaseAuth.updateUser(req.user.uid, { email: updates.email }).catch(() => {});
    }

    const doc  = await db.collection('users').doc(req.user.uid).get();
    res.json({ id: doc.id, ...doc.data(), message: 'Profile updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/auth/create-accountant  (super_admin only) ─────────────────────
router.post('/create-accountant', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const body = z.object({
      name: z.string().min(2), email: z.string().email(),
      password: z.string().min(6), phone: z.string().optional(),
    }).parse(req.body);

    const userRecord = await auth.createUser({
      email: body.email, password: body.password, displayName: body.name,
      ...(body.phone ? { phoneNumber: body.phone } : {}),
    });
    const userData = {
      id: userRecord.uid, name: body.name, email: body.email,
      role: 'accountant', avatar: '', phone: body.phone || '', createdAt: new Date(),
    };
    await db.collection('users').doc(userRecord.uid).set(userData);
    sendWelcomeEmail(body.email, body.name, 'accountant').catch(() => null);
    res.status(201).json({ message: 'Accountant created successfully', uid: userRecord.uid, ...userData });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/auth/accountants  (super_admin only) ─────────────────────────────
router.get('/accountants', authenticate, requireRole('super_admin'), async (_req, res) => {
  try {
    const snap = await db.collection('users').where('role', '==', 'accountant').get();
    res.json(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /api/auth/accountants/:id  (super_admin only) ─────────────────────
router.delete('/accountants/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    await auth.deleteUser(req.params.id);
    await db.collection('users').doc(req.params.id).delete();
    res.json({ message: 'Accountant deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
// ── PATCH /api/auth/fcm-token ─────────────────────────────────────────────────
// Called by the Android app after it receives an FCM registration token.
// Stores/updates the token on the authenticated user's Firestore document so
// the server can send targeted push notifications.
router.patch('/fcm-token', authenticate, async (req, res) => {
  try {
    const { token } = z.object({ token: z.string().min(1) }).parse(req.body);
    await db.collection('users').doc(req.user.uid).update({ fcmToken: token });
    res.json({ message: 'FCM token saved' });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /api/auth/fcm-token ────────────────────────────────────────────────
router.delete('/fcm-token', authenticate, async (req, res) => {
  try {
    await db.collection('users').doc(req.user.uid).update({ fcmToken: null });
    res.json({ message: 'FCM token removed' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/auth/admin/password-reset ──────────────────────────────────────
router.post('/admin/password-reset', authenticate, requireRole('super_admin', 'admin', 'accountant', 'coach'), async (req, res) => {
  try {
    const { userId, newPassword } = z.object({
      userId: z.string().min(1),
      newPassword: z.string().min(6),
    }).parse(req.body);

    const userDoc = await db.collection('users').doc(userId).get();
    if (!userDoc.exists) return res.status(404).json({ error: 'User not found.' });

    await auth.updateUser(userId, { password: newPassword });
    await db.collection('users').doc(userId).update({
      passwordChangedAt: new Date(),
      passwordChangedBy: req.user.uid,
    });

    res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors[0]?.message || 'Validation error' });
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/auth/forgot-password ───────────────────────────────────────────
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const clientUrl = resolveClientUrl(req);
    let authUser = null;
    let name = '';

    try {
      authUser = await auth.getUserByEmail(email);
      name = authUser.displayName || '';
    } catch {
      return res.json({ message: 'If an account exists for that email, a recovery email has been sent.' });
    }

    if (!name) {
      const snap = await db.collection('users').where('email', '==', email).limit(1).get();
      if (!snap.empty) name = snap.docs[0].data()?.name || '';
    }

    const actionCodeSettings = {
      url: `${clientUrl}/login`,
      handleCodeInApp: false,
    };

    let resetUrl = '';
    try {
      resetUrl = await auth.generatePasswordResetLink(email, actionCodeSettings);
    } catch (linkErr) {
      const linkCode = linkErr?.errorInfo?.code || linkErr?.code || '';
      // Fall back when continue URL is not authorized in Firebase Auth.
      if (String(linkCode).includes('unauthorized-continue-uri') || String(linkCode).includes('invalid-continue-uri')) {
        resetUrl = await auth.generatePasswordResetLink(email);
      } else {
        throw linkErr;
      }
    }

    await sendPasswordResetEmail(email, name, resetUrl);

    res.json({ message: 'If an account exists for that email, a recovery email has been sent.' });
  } catch (err) {
    const message = err?.message || 'Failed to generate password reset email.';
    const authCode = err?.errorInfo?.code || err?.code || '';
    if (String(authCode).includes('unauthorized-continue-uri') || String(authCode).includes('invalid-continue-uri')) {
      return res.status(500).json({
        error: 'Password reset link generation failed. Add your frontend domain to Firebase Auth Authorized Domains or set CLIENT_URL correctly.',
      });
    }
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors[0]?.message || 'Validation error' });
    res.status(500).json({ error: message });
  }
});

module.exports = router;
