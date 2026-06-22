// Load .env when running locally (node index.js / nodemon).
// Firebase Functions emulator and Cloud Run set env-vars automatically,
// so this is a safe no-op in those environments.
if (!process.env.K_SERVICE && !process.env.FUNCTION_TARGET) {
  require('dotenv').config();
}

const { initializeApp, getApps } = require('firebase-admin/app');
const { credential }              = require('firebase-admin');

// ── Firebase Functions v2 (Gen2) imports ──────────────────────────────────────
const { onRequest } = require('firebase-functions/v2/https');
const { defineString } = require('firebase-functions/params');
const { onInit } = require('firebase-functions/v2/core');

// ── Define configuration parameters ──────────────────────────────────────────
const r2Endpoint  = defineString('CLOUDFLARE_R2_ENDPOINT',   { description: 'Cloudflare R2 endpoint URL' });
const r2AccessKey = defineString('CLOUDFLARE_R2_ACCESS_KEY', { description: 'Cloudflare R2 access key ID' });
const r2SecretKey = defineString('CLOUDFLARE_R2_SECRET_KEY', { description: 'Cloudflare R2 secret access key' });
const r2Bucket    = defineString('CLOUDFLARE_R2_BUCKET',     { description: 'Cloudflare R2 bucket name' });
const r2PublicUrl = defineString('CLOUDFLARE_R2_PUBLIC_URL', { description: 'Cloudflare R2 public URL (optional)', default: '' });
const corsOrigin  = defineString('CORS_ORIGIN',              { description: 'Comma-separated allowed CORS origins', default: '' });

// ── Bunny Stream params ───────────────────────────────────────────────────────
const bunnyStreamKey = defineString('BUNNY_STREAM_API_KEY', { description: 'Bunny Stream API key' });
const bunnyLibraryId = defineString('BUNNY_LIBRARY_ID',     { description: 'Bunny Stream library ID' });
const bunnyStorageKey  = defineString('BUNNY_STORAGE_API_KEY', { description: 'Bunny Storage API key for downloading MP4s', default: '' });
const bunnyStorageZone = defineString('BUNNY_STORAGE_ZONE',    { description: 'Bunny Storage zone name (e.g. vz-ddaa3a82-cdd)', default: '' });

// ── Mobile app update params ────────────────────────────────────────────────
const androidMinBuild = defineString('ANDROID_MIN_BUILD', {
  description: 'Minimum Android versionCode/build required to use the app',
  default: '0',
});
const androidLatestVersion = defineString('ANDROID_LATEST_VERSION', {
  description: 'Latest public Android version label shown in force-update prompt',
  default: '',
});
const androidUpdateUrl = defineString('ANDROID_UPDATE_URL', {
  description: 'Google Play Store URL for the Android app',
  default: 'https://play.google.com/store/search?q=com.soratechtip.lushaitutorial&c=apps',
});
const androidUpdateMessage = defineString('ANDROID_UPDATE_MESSAGE', {
  description: 'Message shown when users must update the Android app',
  default: 'A new version of the app is available. Please update to continue.',
});

// ── Email / Resend params ─────────────────────────────────────────────────────
const resendApiKey  = defineString('RESEND_API_KEY', { description: 'Resend API key for sending emails' });
const fromEmail     = defineString('FROM_EMAIL',     { description: 'Sender email address (must be verified in Resend)', default: 'noreply@skilluplms.com' });
const clientUrl     = defineString('CLIENT_URL',     { description: 'Frontend base URL (single URL, no commas)', default: 'http://localhost:5173' });

// ── Global variables (populated in onInit) ────────────────────────────────────
let r2Client;
let R2_BUCKET;
let R2_PUBLIC_URL;

// ── onInit: runs once before the first request ────────────────────────────────
onInit(() => {
  console.log('Initialising services with Firebase params…');

  if (r2Endpoint.value() && r2AccessKey.value() && r2SecretKey.value() && r2Bucket.value()) {
    try {
      const { S3Client } = require('@aws-sdk/client-s3');

      r2Client = new S3Client({
        region: 'auto',
        endpoint: r2Endpoint.value(),
        credentials: {
          accessKeyId:     r2AccessKey.value(),
          secretAccessKey: r2SecretKey.value(),
        },
      });

      R2_BUCKET   = r2Bucket.value();
      R2_PUBLIC_URL = r2PublicUrl.value() || `https://${R2_BUCKET}.r2.dev`;

      // Also write into process.env so services/r2.js lazy-getters pick them up
      process.env.CLOUDFLARE_R2_ENDPOINT   = r2Endpoint.value();
      process.env.CLOUDFLARE_R2_ACCESS_KEY = r2AccessKey.value();
      process.env.CLOUDFLARE_R2_SECRET_KEY = r2SecretKey.value();
      process.env.CLOUDFLARE_R2_BUCKET     = R2_BUCKET;
      process.env.CLOUDFLARE_R2_PUBLIC_URL = R2_PUBLIC_URL;

      console.log('✅ R2 client initialised successfully');
    } catch (error) {
      console.error('❌ Failed to initialise R2 client:', error);
    }
  } else {
    console.warn('⚠️  R2 credentials not fully configured');
  }

  // ── Inject Bunny Stream credentials into process.env ──────────────────────
  if (bunnyStreamKey.value()) {
    process.env.BUNNY_STREAM_API_KEY  = bunnyStreamKey.value();
    process.env.BUNNY_LIBRARY_ID      = bunnyLibraryId.value();
    process.env.BUNNY_STORAGE_API_KEY = bunnyStorageKey.value();
    process.env.BUNNY_STORAGE_ZONE    = bunnyStorageZone.value();
    console.log('✅ Bunny Stream credentials injected');
  } else {
    console.warn('⚠️  BUNNY_STREAM_API_KEY not configured — video routes will fail');
  }

  process.env.ANDROID_MIN_BUILD = androidMinBuild.value();
  process.env.ANDROID_LATEST_VERSION = androidLatestVersion.value();
  process.env.ANDROID_UPDATE_URL = androidUpdateUrl.value();
  process.env.ANDROID_UPDATE_MESSAGE = androidUpdateMessage.value();
  console.log('✅ Android app update config injected');

  // ── Inject Resend / email credentials into process.env ────────────────────
  // These MUST be injected here — dotenv is skipped on Cloud Functions,
  // so email.js would otherwise see empty strings and silently fail.
  if (resendApiKey.value()) {
    process.env.RESEND_API_KEY = resendApiKey.value();
    process.env.FROM_EMAIL     = fromEmail.value();
    // CLIENT_URL must be a single URL (no commas) — used to build verification links.
    process.env.CLIENT_URL     = clientUrl.value();
    console.log('✅ Resend email credentials injected');
  } else {
    console.warn('⚠️  RESEND_API_KEY not configured — emails will not be sent');
  }
});

// ── Firebase Admin init ───────────────────────────────────────────────────────
if (!getApps().length) {
  const isCloud = !!process.env.FUNCTION_TARGET || !!process.env.K_SERVICE;
  if (isCloud) {
    initializeApp();
  } else {
    const svc = require('./serviceAccountKey.json');
    initializeApp({ credential: credential.cert(svc) });
  }
  console.log('✅ Firebase Admin initialised');
}

const express      = require('express');
const cookieParser = require('cookie-parser');

// ── Route imports ─────────────────────────────────────────────────────────────
const authRoutes          = require('./routes/auth');
const studentRoutes       = require('./routes/students');
const subjectRoutes       = require('./routes/subjects');
const courseRoutes        = require('./routes/courses');
const chapterRoutes       = require('./routes/chapters');
const contentRoutes       = require('./routes/content');
const classRoutes         = require('./routes/classes');
const attendanceRoutes    = require('./routes/attendance');
const materialRoutes      = require('./routes/materials');
const notesRoutes         = require('./routes/notes');
const batchRoutes         = require('./routes/batches');
const noticeRoutes        = require('./routes/notices');
const paymentRoutes       = require('./routes/payments');
const quizRoutes          = require('./routes/quizzes');
const notificationRoutes  = require('./routes/notifications');
const coachRoutes         = require('./routes/coaches');
const ftpMaterialsRoutes  = require('./routes/ftp-materials');
const videoRoutes         = require('./routes/videos');
const videoUrlRoutes      = require('./routes/video-url');
const presetRoutes        = require('./routes/presets');

const app = express();

// ── Allowed CORS origins ──────────────────────────────────────────────────────
// Static origins known at build time. The CORS_ORIGIN param is read lazily
// inside the origin callback (at request time) so Firebase never warns about
// calling .value() during deployment analysis.
const STATIC_ORIGINS = new Set([
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:8080',
  'https://localhost',
  'capacitor://localhost',
  'capacitor://app',
  'http://app',
  'https://app',
  'lushai://app',
  'https://lushai-tutorial.joelvanlalmalsawma.workers.dev',
  'https://fsm.soratechtip.online',
  'https://lushaitutorial.in'
]);

function normalizeOriginValue(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  const normalizedOrigin = normalizeOriginValue(origin);
  if (STATIC_ORIGINS.has(normalizedOrigin)) return true;
  // Read the param at runtime (request time), never at module-load time.
  const extra = corsOrigin.value();
  if (extra) {
    for (const o of extra.split(',')) {
      if (normalizeOriginValue(o) === normalizedOrigin) return true;
    }
  }
  return false;
}

// ── CORS — raw header middleware ──────────────────────────────────────────────
// The `cors` npm package is unreliable in Firebase Functions Gen2 / Cloud Run
// because the load balancer can intercept OPTIONS before Express sees it.
// Setting headers manually and returning 204 immediately for OPTIONS is the
// only approach that works consistently.
app.use((req, res, next) => {
  const origin = req.headers.origin;

  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin',      origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods',     'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers',     'Content-Type,Authorization,X-Download-Token');
    res.setHeader('Access-Control-Max-Age',           '86400'); // cache preflight 24 h
  }

  // Short-circuit all preflight requests immediately — no body, no auth needed.
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
});

// ── Body parsers — NOT for multipart/form-data (multer handles that) ──────────
app.use((req, res, next) => {
  if (req.headers['content-type']?.startsWith('multipart/form-data')) {
    return next(); // let multer handle it raw
  }
  express.json({ limit: '10mb' })(req, res, (err) => {
    if (err) return next(err);
    express.urlencoded({ extended: true, limit: '10mb' })(req, res, next);
  });
});
app.use(cookieParser());

// ── Attach R2 credentials to every request (used by ftp-materials routes) ─────
app.use((req, _res, next) => {
  req.r2Client    = r2Client;
  req.R2_BUCKET   = R2_BUCKET;
  req.R2_PUBLIC_URL = R2_PUBLIC_URL;
  next();
});

// ── Health endpoints ──────────────────────────────────────────────────────────
app.get('/',       (_req, res) => res.send('SkillUp LMS API running…'));
app.get('/health', (_req, res) => res.json({
  status:       'ok',
  time:         new Date().toISOString(),
  r2Configured: !!r2Client,
}));

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/auth',          authRoutes);
app.use('/students',      studentRoutes);
app.use('/subjects',      subjectRoutes);
app.use('/courses',       courseRoutes);
app.use('/chapters',      chapterRoutes);
app.use('/content',       contentRoutes);
app.use('/classes',       classRoutes);
app.use('/attendance',    attendanceRoutes);
app.use('/materials',     materialRoutes);
app.use('/notes',         notesRoutes);
app.use('/batches',       batchRoutes);
app.use('/notices',       noticeRoutes);
app.use('/payments',      paymentRoutes);
app.use('/quizzes',       quizRoutes);
app.use('/notifications', notificationRoutes);
app.use('/coaches',       coachRoutes);
app.use('/ftp',           ftpMaterialsRoutes);
app.use('/videos',        videoRoutes);
app.use('/video',         videoRoutes);
app.use('/',              videoUrlRoutes);
app.use('/presets',       presetRoutes);

// ── 404 & global error handler ────────────────────────────────────────────────
app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, _req, res, _next) => {
  console.error('Global error:', err);
  res.status(500).json({
    error: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error',
  });
});

// ── Firebase Functions Gen2 export ────────────────────────────────────────────
exports.api = onRequest(
  {
    region:         'asia-south1',
        invoker:        'public',      // ← ADD THIS LINE

    timeoutSeconds: 540,   // 9 min — allows large file uploads
    memory:         '1GiB', // upgraded from 512 MiB for file buffering
    minInstances:   0,
    maxInstances:   10,
  },
  app,
);

// ── Local dev server ──────────────────────────────────────────────────────────
if (require.main === module) {
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`✅ LMS server running → http://localhost:${port}`));
}
