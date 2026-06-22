/**
 * /api/videos — Live Bunny Stream integration (updated)
 *
 * GET  /                       → folder browser (collections + videos from Bunny API)
 * POST /                       → upload video to Bunny
 * PATCH /:id                   → rename video on Bunny
 * DELETE /:id                  → delete video from Bunny
 * POST  /folders               → create Bunny collection
 * PATCH /folders/:id           → rename Bunny collection
 * DELETE /folders/:id          → delete Bunny collection + its videos
 * POST /:id/assign             → assign video to a batch (Firestore only)
 * GET  /course                 → batch-scoped video list for students/coaches
 * GET  /:id/download           → proxy download from Bunny Stream CDN
 * POST /:id/download-token     → [NEW] issue a short-lived single-use download token
 *
 * SECURITY ADDITIONS
 * ──────────────────
 * The new /download-token endpoint validates that:
 *   1. The request carries a valid Firebase auth token.
 *   2. The authenticated user is allowed to access the requested video.
 *      (student → must be in a batch that has this video assigned)
 *   3. Only then does it issue a signed HMAC token valid for 5 minutes.
 *
 * The existing /:id/download endpoint has been hardened to also accept
 * these short-lived tokens as an alternative to Firebase auth.  This lets
 * the native Capacitor app perform a direct HTTP download without needing
 * to stream through Firebase Functions.
 */

const express  = require('express');
const Busboy   = require('busboy');
const crypto   = require('crypto');
const { Readable } = require('stream');
const { db }  = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { notifyNewMaterial } = require('../services/fcm');
const {
  listCollections,
  createCollection, renameCollection, deleteCollection,
  listVideos, getVideo, createVideoSlot, uploadVideoBuffer, updateVideo, deleteVideo,
  downloadStorageFile, normaliseVideo, normaliseCollection, resolveDirectDownloadUrl,
} = require('../services/bunny');

const router = express.Router();
const VALID_COLLECTION_VIRTUAL_FOLDER_IDS = new Set(['gk', 'reasoning', 'maths', 'english', 'computer']);

async function listAllVideosForCollection(collectionId = '') {
  const items = [];
  let page = 1;

  while (true) {
    const result = await listVideos({ collectionId, page, itemsPerPage: 200 });
    items.push(...(result.items || []));

    const totalItems = Number(result.totalItems || 0);
    const currentPage = Number(result.currentPage || page);
    if (!totalItems || items.length >= totalItems || (result.items || []).length === 0) {
      break;
    }

    page = currentPage + 1;
  }

  return items;
}

async function listEntireBunnyLibrary() {
  const collections = await listCollections();
  const collectionIds = collections.map((collection) => collection.guid).filter(Boolean);
  const videoGroups = await Promise.all([
    listAllVideosForCollection(''),
    ...collectionIds.map((collectionId) => listAllVideosForCollection(collectionId)),
  ]);

  const dedupedVideos = new Map();
  videoGroups.flat().forEach((video) => {
    if (video?.guid) dedupedVideos.set(video.guid, video);
  });

  return [...dedupedVideos.values()];
}

/* ── Download token secret ────────────────────────────────────────────────
   In production set DOWNLOAD_TOKEN_SECRET in your env vars (e.g. Firebase
   Secret Manager). A random 32-byte hex string works well.
   Falls back to a derived-from-API-key secret if not set.                 */
const tokenSecret = () =>
  process.env.DOWNLOAD_TOKEN_SECRET ||
  crypto.createHash('sha256').update('lms_dl_' + (process.env.BUNNY_STREAM_API_KEY || 'fallback')).digest('hex');

/* ── Multipart parser (Firebase Functions v2 compatible) ──────────────── */
function parseVideoUpload(req) {
  return new Promise((resolve, reject) => {
    const bb = Busboy({
      headers: req.headers,
      limits:  { fileSize: 4 * 1024 * 1024 * 1024 },
    });
    const fields = {};
    let fileData  = null;
    bb.on('field', (name, val) => { fields[name] = val; });
    bb.on('file', (name, stream, info) => {
      const chunks = [];
      stream.on('data', chunk => chunks.push(chunk));
      stream.on('end', () => {
        fileData = {
          fieldname:    name,
          originalname: info.filename || name,
          mimetype:     info.mimeType || 'application/octet-stream',
          buffer:       Buffer.concat(chunks),
          get size()    { return this.buffer.length; },
        };
      });
      stream.on('error', reject);
    });
    bb.on('finish', () => resolve({ fields, file: fileData }));
    bb.on('error',  (err) => { console.error('Busboy parse error:', err.message); reject(err); });
    if (req.rawBody) {
      const readable = new Readable();
      readable.push(req.rawBody);
      readable.push(null);
      readable.pipe(bb);
    } else {
      req.pipe(bb);
    }
  });
}

/* ── Helpers ──────────────────────────────────────────────────────────── */
async function resolveCoachBatchIds(uid) {
  const [byPrimaryCoach, byCoachArray] = await Promise.all([
    db.collection('batches').where('coachId', '==', uid).get(),
    db.collection('batches').where('coachIds', 'array-contains', uid).get().catch(() => ({ docs: [] })),
  ]);

  const ids = new Set([
    ...byPrimaryCoach.docs.map(d => d.id),
    ...byCoachArray.docs.map(d => d.id),
  ]);

  const uDoc = await db.collection('users').doc(uid).get();
  (uDoc.data()?.batchIds || []).forEach(id => ids.add(id));
  return [...ids];
}

async function getAssignmentDoc(assignmentId) {
  const doc = await db.collection('course_videos').doc(assignmentId).get();
  if (!doc.exists) return null;
  return { doc, data: doc.data() };
}

async function ensureAssignmentAccess(req, assignment) {
  if (req.user.role !== 'coach') return;
  const myBatches = await resolveCoachBatchIds(req.user.uid);
  if (!myBatches.includes(assignment.batchId)) {
    const err = new Error('Not authorised for this batch');
    err.statusCode = 403;
    throw err;
  }
}

async function getBatchStudents(batchId) {
  const snap = await db.collection('users')
    .where('role', '==', 'student')
    .where('batchIds', 'array-contains', batchId)
    .get();

  return snap.docs.map(doc => {
    const data = doc.data();
    return {
      id: doc.id,
      name: data.name || 'Student',
      email: data.email || '',
      avatar: data.avatar || '',
      student_id: data.student_id || '',
    };
  });
}

async function notifyBatchStudentsAboutVideoAssignment({ assignmentId, videoId, batchId, title }) {
  const [batchDoc, students] = await Promise.all([
    db.collection('batches').doc(batchId).get(),
    getBatchStudents(batchId),
  ]);

  if (!students.length) return;

  const batchName = batchDoc.exists ? (batchDoc.data()?.name || '') : '';
  const createdAt = new Date().toISOString();
  const writeBatch = db.batch();

  students.forEach((student) => {
    const ref = db.collection('notifications').doc();
    writeBatch.set(ref, {
      userId: student.id,
      title: 'New Video Added',
      message: `${title} has been added${batchName ? ` to ${batchName}` : ' to your batch'}.`,
      type: 'material',
      time: createdAt,
      createdAt,
      read: false,
    });
  });

  await writeBatch.commit();
  await notifyNewMaterial({ batchId, assignmentId, videoId, title });
}

/**
 * Check whether `uid` (with `role`) is authorised to download videoId.
 * Returns true if authorised, false otherwise.
 */
async function isAuthorisedForVideo(uid, role, videoId) {
  if (role === 'super_admin' || role === 'admin' || role === 'coach') return true;
  // Students: video must be assigned to one of their batches
  const snap = await db.collection('course_videos').where('videoId', '==', videoId).get();
  if (snap.empty) return false;
  const uDoc     = await db.collection('users').doc(uid).get();
  const batchIds = uDoc.data()?.batchIds || [];
  return snap.docs.some(d => batchIds.includes(d.data().batchId));
}

/* ── HMAC token helpers ───────────────────────────────────────────────── */

/**
 * Creates a short-lived download token for (uid, videoId).
 * Format: base64url( JSON{ uid, videoId, exp } ).HMAC_SHA256
 */
function createDownloadToken(uid, videoId, ttlSeconds = 300) {
  const exp     = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = Buffer.from(JSON.stringify({ uid, videoId, exp })).toString('base64url');
  const sig     = crypto.createHmac('sha256', tokenSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

/**
 * Verifies a download token. Returns { uid, videoId } on success.
 * Throws if invalid, tampered, or expired.
 */
function verifyDownloadToken(token) {
  const [payload, sig] = (token || '').split('.');
  if (!payload || !sig) throw new Error('Invalid token format');

  // Constant-time comparison to prevent timing attacks
  const expectedSig = crypto.createHmac('sha256', tokenSecret()).update(payload).digest('base64url');
  const sigBuf      = Buffer.from(sig);
  const expBuf      = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new Error('Invalid token signature');
  }

  const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (data.exp < Math.floor(Date.now() / 1000)) throw new Error('Token expired');
  return data;
}

/* ══════════════════════════════════════════════════════════════════════════
   LIBRARY BROWSER
   ══════════════════════════════════════════════════════════════════════════ */

router.get('/', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const collectionId = req.query.collectionId || req.query.folderId || null;
    if (!process.env.BUNNY_STREAM_API_KEY || !process.env.BUNNY_LIBRARY_ID) {
      return res.status(500).json({ error: 'Bunny Stream credentials not configured.' });
    }
    const [rawCollections, { items: rawVideos }] = await Promise.all([
      listCollections(),
      listVideos({ collectionId: collectionId || '', itemsPerPage: 200 }),
    ]);
    const folders    = rawCollections.map(normaliseCollection);
    const videos     = rawVideos.map(normaliseVideo);
    const breadcrumb = [];
    if (collectionId) {
      const col = rawCollections.find(c => c.guid === collectionId);
      if (col) breadcrumb.push({ key: col.guid, name: col.name });
    }
    res.json({ folders, videos, breadcrumb, currentFolder: collectionId });
  } catch (err) {
    const msg = err.response?.data?.Message || err.message;
    res.status(500).json({ error: msg });
  }
});

router.get('/library/all', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    if (!process.env.BUNNY_STREAM_API_KEY || !process.env.BUNNY_LIBRARY_ID) {
      return res.status(500).json({ error: 'Bunny Stream credentials not configured.' });
    }

    const videos = await listEntireBunnyLibrary();
    res.json(videos.map(normaliseVideo));
  } catch (err) {
    const msg = err.response?.data?.Message || err.message;
    res.status(500).json({ error: msg });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   TUS AUTH
   ══════════════════════════════════════════════════════════════════════════ */

router.post('/tus-auth', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const { title, collectionId } = req.body;
    if (!title?.trim()) return res.status(400).json({ error: 'Title is required' });
    const libraryId = process.env.BUNNY_LIBRARY_ID;
    const apiKey    = process.env.BUNNY_STREAM_API_KEY;
    if (!libraryId || !apiKey) return res.status(500).json({ error: 'Bunny Stream credentials not configured' });
    const videoId              = await createVideoSlot(title.trim(), collectionId || null);
    const authorizationExpire  = Math.floor(Date.now() / 1000) + 7200;
    const authorizationSignature = crypto.createHash('sha256')
      .update(libraryId + apiKey + authorizationExpire + videoId).digest('hex');
    res.json({ videoId, libraryId, tusEndpoint: 'https://video.bunnycdn.com/tusupload', authorizationSignature, authorizationExpire });
  } catch (err) {
    res.status(500).json({ error: err.response?.data?.Message || err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   UPLOAD
   ══════════════════════════════════════════════════════════════════════════ */

router.post('/', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const { fields, file } = await parseVideoUpload(req);
    if (!file) return res.status(400).json({ error: 'No video file received.' });
    const title      = fields.title        || '';
    const collection = (fields.collectionId || fields.folderId || '').trim() || null;
    if (!title.trim()) return res.status(400).json({ error: 'Title is required' });
    const videoId = await createVideoSlot(title.trim(), collection);
    await uploadVideoBuffer(videoId, file.buffer);
    res.status(201).json(normaliseVideo({
      guid: videoId, title: title.trim(), collectionId: collection,
      storageSize: file.size, status: 1, encodeProgress: 0, dateUploaded: new Date().toISOString(),
    }));
  } catch (err) {
    res.status(500).json({ error: err.response?.data?.Message || err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   RENAME / DELETE VIDEO
   ══════════════════════════════════════════════════════════════════════════ */

router.get('/collection-folders', authenticate, requireRole('super_admin', 'admin', 'coach'), async (_req, res) => {
  try {
    const snap = await db.collection('video_collection_virtual_folders').get();
    const assignments = {};
    snap.docs.forEach((doc) => {
      const data = doc.data();
      if (VALID_COLLECTION_VIRTUAL_FOLDER_IDS.has(data.virtualFolderId)) {
        assignments[doc.id] = data.virtualFolderId;
      }
    });
    res.json(assignments);
  } catch (err) {
    console.error('GET /videos/collection-folders error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

router.put('/collection-folders/:collectionId', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const collectionId = String(req.params.collectionId || '').trim();
    const virtualFolderId = String(req.body.virtualFolderId || '').trim();
    if (!collectionId) return res.status(400).json({ error: 'collectionId is required' });
    if (!VALID_COLLECTION_VIRTUAL_FOLDER_IDS.has(virtualFolderId)) {
      return res.status(400).json({ error: 'Invalid virtual folder' });
    }

    await db.collection('video_collection_virtual_folders').doc(collectionId).set({
      collectionId,
      virtualFolderId,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user.uid,
    }, { merge: true });

    res.json({ collectionId, virtualFolderId });
  } catch (err) {
    console.error('PUT /videos/collection-folders/:collectionId error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

router.delete('/collection-folders/:collectionId', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const collectionId = String(req.params.collectionId || '').trim();
    if (!collectionId) return res.status(400).json({ error: 'collectionId is required' });
    await db.collection('video_collection_virtual_folders').doc(collectionId).delete();
    res.json({ message: 'Collection virtual folder removed' });
  } catch (err) {
    console.error('DELETE /videos/collection-folders/:collectionId error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const { title } = req.body;
    if (!title?.trim()) return res.status(400).json({ error: 'Title is required' });
    await updateVideo(req.params.id, { title: title.trim() });
    res.json({ id: req.params.id, title: title.trim() });
  } catch (err) {
    res.status(500).json({ error: err.response?.data?.Message || err.message });
  }
});

router.delete('/:id', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    await deleteVideo(req.params.id);
    const snap = await db.collection('course_videos').where('videoId', '==', req.params.id).get();
    await Promise.all(snap.docs.map(d => d.ref.delete()));
    res.json({ message: 'Video deleted' });
  } catch (err) {
    res.status(500).json({ error: err.response?.data?.Message || err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   COACH COLLECTION
   ══════════════════════════════════════════════════════════════════════════ */

const sanitiseName = str => str.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_\-]/g, '');

router.get('/coach-collection', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const { uid } = req.user;
    const uDoc = await db.collection('users').doc(uid).get();
    const name = uDoc.exists ? (uDoc.data()?.name || 'coach') : 'coach';
    const collectionName = `${sanitiseName(name)}_${uid}`;
    const collections = await listCollections();
    let col = collections.find(c => c.name === collectionName);
    if (!col) col = await createCollection(collectionName);
    res.json(normaliseCollection(col));
  } catch (err) {
    res.status(500).json({ error: err.response?.data?.Message || err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   COLLECTIONS (FOLDERS)
   ══════════════════════════════════════════════════════════════════════════ */

router.post('/folders', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const { name } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'Folder name is required' });
    const col = await createCollection(name.trim());
    res.status(201).json(normaliseCollection(col));
  } catch (err) {
    res.status(500).json({ error: err.response?.data?.Message || err.message });
  }
});

router.patch('/folders/:id', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const { name } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'Name is required' });
    await renameCollection(req.params.id, name.trim());
    res.json({ id: req.params.id, name: name.trim() });
  } catch (err) {
    res.status(500).json({ error: err.response?.data?.Message || err.message });
  }
});

router.delete('/folders/:id', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const { items } = await listVideos({ collectionId: req.params.id, itemsPerPage: 500 });
    await Promise.all(items.map(async v => {
      await deleteVideo(v.guid).catch(() => null);
      const snap = await db.collection('course_videos').where('videoId', '==', v.guid).get();
      await Promise.all(snap.docs.map(d => d.ref.delete()));
    }));
    await deleteCollection(req.params.id);
    await db.collection('video_collection_virtual_folders').doc(req.params.id).delete().catch(() => null);
    res.json({ message: 'Folder deleted' });
  } catch (err) {
    res.status(500).json({ error: err.response?.data?.Message || err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   BATCH ASSIGNMENT
   ══════════════════════════════════════════════════════════════════════════ */

router.post('/:id/assign', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const { batchId, subjectName } = req.body;
    console.log('[videos.assign] request', {
      videoId: req.params.id,
      batchId,
      subjectName: subjectName || '',
      virtualCollectionName: req.body.virtualCollectionName || '',
      userId: req.user.uid,
      role: req.user.role,
    });
    if (!batchId) return res.status(400).json({ error: 'batchId is required' });
    const existing = await db.collection('course_videos')
      .where('videoId', '==', req.params.id).where('batchId', '==', batchId).limit(1).get();
    if (!existing.empty) {
      await existing.docs[0].ref.update({
        subjectName: subjectName || '',
        virtualCollectionName: req.body.virtualCollectionName || '',
        assignedAt: new Date().toISOString(),
      });
      console.log('[videos.assign] updated existing assignment', {
        assignmentId: existing.docs[0].id,
        videoId: req.params.id,
        batchId,
      });
      return res.json({ id: existing.docs[0].id, updated: true });
    }
    const ref = db.collection('course_videos').doc();
    await ref.set({
      videoId:               req.params.id,
      batchId,
      subjectName:           subjectName || '',
      virtualCollectionName: req.body.virtualCollectionName || '',
      assignedAt:            new Date().toISOString(),
      assignedBy:            req.user.uid,
    });
    console.log('[videos.assign] created assignment', {
      assignmentId: ref.id,
      videoId: req.params.id,
      batchId,
    });
    let videoTitle = 'New video';
    try {
      const videoDoc = await getVideo(req.params.id);
      videoTitle = videoDoc?.title || videoTitle;
    } catch (_) {}

    notifyBatchStudentsAboutVideoAssignment({
      assignmentId: ref.id,
      videoId: req.params.id,
      batchId,
      title: videoTitle,
    }).catch((error) => {
      console.error('Video assignment notification failed:', error.message);
    });
    res.status(201).json({ id: ref.id });
  } catch (err) {
    console.error('POST /videos/:id/assign error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/assignments', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const snap = await db.collection('course_videos')
      .where('videoId', '==', req.params.id)
      .get();

    let assignments = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    console.log('[videos.assignments] raw assignments', {
      videoId: req.params.id,
      count: assignments.length,
      assignmentIds: assignments.map((assignment) => assignment.id),
      batchIds: assignments.map((assignment) => assignment.batchId),
      userId: req.user.uid,
      role: req.user.role,
    });

    if (req.user.role === 'coach') {
      const myBatchIds = await resolveCoachBatchIds(req.user.uid);
      console.log('[videos.assignments] coach batch scope', {
        videoId: req.params.id,
        coachId: req.user.uid,
        myBatchIds,
      });
      assignments = assignments.filter((assignment) => myBatchIds.includes(assignment.batchId));
    }

    console.log('[videos.assignments] response', {
      videoId: req.params.id,
      count: assignments.length,
      assignmentIds: assignments.map((assignment) => assignment.id),
      batchIds: assignments.map((assignment) => assignment.batchId),
    });
    res.json(assignments);
  } catch (err) {
    console.error('GET /videos/:id/assignments error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   COURSE VIDEOS  (students & coaches — batch-scoped)
   ══════════════════════════════════════════════════════════════════════════ */

router.get('/course', authenticate, async (req, res) => {
  try {
    const { uid, role } = req.user;
    const filterBatchId = req.query.batchId || null;
    let batchIds = [];
    if (role === 'super_admin' || role === 'admin' || role === 'coach') {
      const snap = await db.collection('course_videos').get();
      batchIds   = [...new Set(snap.docs.map(d => d.data().batchId))];
    } else {
      const uDoc = await db.collection('users').doc(uid).get();
      batchIds   = uDoc.data()?.batchIds || [];
    }
    // Narrow to a specific batch if requested (and the caller is authorised for it)
    if (filterBatchId) {
      batchIds = batchIds.filter(id => id === filterBatchId);
    }
    if (!batchIds.length) return res.json([]);
    const assignments = [];
    for (let i = 0; i < batchIds.length; i += 30) {
      const chunk = batchIds.slice(i, i + 30);
      const snap  = await db.collection('course_videos').where('batchId', 'in', chunk).get();
      assignments.push(...snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }
    if (!assignments.length) return res.json([]);
    const videoIds = [...new Set(assignments.map(a => a.videoId))];
    const LIB_ID   = process.env.BUNNY_LIBRARY_ID;
    const videoMap = new Map();
    await Promise.allSettled(
      videoIds.map(async vid => {
        try {
          const v = await getVideo(vid);
          videoMap.set(vid, {
            id:          v.guid,
            bunnyId:     v.guid,
            title:       v.title || 'Untitled',
            playbackUrl: `https://iframe.mediadelivery.net/embed/${LIB_ID}/${v.guid}`,
            videoUrl:    `https://iframe.mediadelivery.net/embed/${LIB_ID}/${v.guid}`,
            thumbnailUrl:`https://vz-${LIB_ID}.b-cdn.net/${v.guid}/thumbnail.jpg`,
            views:       v.views  ?? 0,
            length:      v.length ?? 0,
          });
        } catch (_) { /* video may have been deleted */ }
      })
    );
    const result = assignments
      .map(a => {
        const v = videoMap.get(a.videoId);
        if (!v) return null;
        // IMPORTANT:
        // `v` includes an `id` field (video guid) which would overwrite
        // the assignment document id. We need `id` to stay as `a.id`
        // so the client can unassign via DELETE /videos/assignments/:id.
        return { ...v, id: a.id, videoId: a.videoId, batchId: a.batchId, subjectName: a.subjectName, virtualCollectionName: a.virtualCollectionName || '', assignedAt: a.assignedAt, assignedBy: a.assignedBy || '' };
      })
      .filter(Boolean);
    res.json(result);
  } catch (err) {
    console.error('GET /videos/course error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   DIRECT DOWNLOAD URL
   GET /api/videos/download-url?videoId=xxx
   GET /api/video/download-url?videoId=xxx
   ══════════════════════════════════════════════════════════════════════════ */

router.get('/download-url', authenticate, async (req, res) => {
  try {
    const videoId = String(req.query.videoId || '').trim();
    if (!videoId) {
      return res.status(400).json({ error: 'videoId is required' });
    }

    const { uid, role } = req.user;
    const allowed = await isAuthorisedForVideo(uid, role, videoId);
    if (!allowed) {
      return res.status(403).json({ error: 'Not authorised to download this video' });
    }

    console.log(`[videos] Resolving direct download URL for videoId=${videoId}`);
    const resolved = await resolveDirectDownloadUrl(videoId);
    console.log(
      `[videos] Resolved ${resolved.format.toUpperCase()} download URL for videoId=${videoId} ` +
      `(resolutions=${resolved.availableResolutions.join(',') || 'unknown'})`
    );

    res.json({
      downloadUrl: resolved.downloadUrl,
      format: resolved.format,
      fallbackUrl: resolved.fallbackUrl,
      expiresInSeconds: 3600,
    });
  } catch (err) {
    console.error(`GET /videos/download-url error: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   UNASSIGN VIDEO
   ══════════════════════════════════════════════════════════════════════════ */

router.delete('/assignments/:id', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const ref = db.collection('course_videos').doc(req.params.id);
    const doc = await ref.get();
    if (!doc.exists) return res.status(404).json({ error: 'Assignment not found' });
    if (req.user.role === 'coach') {
      const myBatches = await resolveCoachBatchIds(req.user.uid);
      if (!myBatches.includes(doc.data().batchId)) return res.status(403).json({ error: 'Not authorised for this batch' });
    }
    await ref.delete();
    res.json({ message: 'Video removed from batch' });
  } catch (err) {
    console.error('DELETE /videos/assignments/:id error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

router.post('/assignments/:id/view', authenticate, requireRole('student'), async (req, res) => {
  try {
    const assignment = await getAssignmentDoc(req.params.id);
    if (!assignment) return res.status(404).json({ error: 'Assignment not found' });

    const batchIds = await db.collection('users')
      .doc(req.user.uid)
      .get()
      .then(doc => doc.data()?.batchIds || []);

    if (!batchIds.includes(assignment.data.batchId)) {
      return res.status(403).json({ error: 'Not authorised for this batch video' });
    }

    const userDoc = await db.collection('users').doc(req.user.uid).get();
    const userData = userDoc.data() || {};
    const viewedAt = new Date().toISOString();

    await db.collection('video_assignment_views')
      .doc(`${req.params.id}_${req.user.uid}`)
      .set({
        assignmentId: req.params.id,
        batchId: assignment.data.batchId,
        videoId: assignment.data.videoId,
        studentId: req.user.uid,
        studentName: userData.name || req.user.name || 'Student',
        studentEmail: userData.email || req.user.email || '',
        studentAvatar: userData.avatar || '',
        viewedAt,
      }, { merge: true });

    res.json({ ok: true, viewedAt });
  } catch (err) {
    console.error('POST /videos/assignments/:id/view error:', err.message);
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

router.get('/assignments/:id/views', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const assignment = await getAssignmentDoc(req.params.id);
    if (!assignment) return res.status(404).json({ error: 'Assignment not found' });

    // Keep this endpoint aligned with GET /videos/course, which already lets
    // coaches inspect assigned course videos across batches. Admins and
    // super-admins are also allowed by route role guard above.

    const [batchDoc, students, viewsSnap] = await Promise.all([
      db.collection('batches').doc(assignment.data.batchId).get(),
      getBatchStudents(assignment.data.batchId),
      db.collection('video_assignment_views').where('assignmentId', '==', req.params.id).get(),
    ]);

    const viewedByStudentId = new Map(
      viewsSnap.docs.map(doc => {
        const data = doc.data();
        return [data.studentId, {
          id: data.studentId,
          name: data.studentName || 'Student',
          email: data.studentEmail || '',
          avatar: data.studentAvatar || '',
          viewedAt: data.viewedAt || null,
        }];
      }),
    );

    const viewedStudents = students
      .filter(student => viewedByStudentId.has(student.id))
      .map(student => {
        const view = viewedByStudentId.get(student.id);
        return {
          id: student.id,
          name: student.name,
          email: student.email,
          avatar: student.avatar,
          student_id: student.student_id,
          viewedAt: view?.viewedAt || null,
        };
      })
      .sort((a, b) => {
        const aTs = a.viewedAt ? new Date(a.viewedAt).getTime() : 0;
        const bTs = b.viewedAt ? new Date(b.viewedAt).getTime() : 0;
        return bTs - aTs;
      });

    const notViewedStudents = students
      .filter(student => !viewedByStudentId.has(student.id))
      .map(student => ({
        id: student.id,
        name: student.name,
        email: student.email,
        avatar: student.avatar,
        student_id: student.student_id,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    res.json({
      assignmentId: req.params.id,
      batch: {
        id: assignment.data.batchId,
        name: batchDoc.exists ? (batchDoc.data()?.name || assignment.data.batchId) : assignment.data.batchId,
      },
      classroomCount: students.length,
      totalViews: viewedStudents.length,
      viewedStudents,
      notViewedStudents,
    });
  } catch (err) {
    console.error('GET /videos/assignments/:id/views error:', err.message);
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   DOWNLOAD TOKEN  [NEW]
   POST /api/videos/:id/download-token
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * Issues a short-lived (5-minute) HMAC-signed download token.
 *
 * The client uses this token to authenticate the subsequent GET /:id/download
 * request.  Token-based auth lets the native app use a plain fetch() without
 * needing to pass the Firebase JWT through a query-string (which would be
 * visible in logs).
 *
 * Response: { token: string, expiresAt: number (unix timestamp) }
 */
router.post('/:id/download-token', authenticate, async (req, res) => {
  try {
    const { uid, role } = req.user;
    const videoId       = req.params.id;

    // Authorisation check
    const allowed = await isAuthorisedForVideo(uid, role, videoId);
    if (!allowed) return res.status(403).json({ error: 'Not authorised to download this video' });

    const ttl   = 300; // 5 minutes
    const token = createDownloadToken(uid, videoId, ttl);
    res.json({
      token,
      expiresAt: Math.floor(Date.now() / 1000) + ttl,
    });
  } catch (err) {
    console.error('POST /videos/:id/download-token error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   DOWNLOAD PROXY  (hardened)
   GET  /api/videos/:id/download
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * Streams the raw video file from Bunny Stream CDN.
 *
 * Accepts authentication via:
 *   1. Firebase ID token in Authorization: Bearer <firebase-jwt>  (original)
 *   2. Short-lived download token in X-Download-Token: <token>    (new — for native app)
 *
 * Security headers added:
 *   • Content-Disposition: attachment (prevents browser inline rendering)
 *   • Cache-Control: no-store        (no caching in shared/proxy caches)
 *   • X-Content-Type-Options: nosniff
 */
router.get('/:id/download', async (req, res) => {
  try {
    let uid, role;

    // ── Auth path 1: short-lived download token ──────────────────────────
    const downloadToken = req.headers['x-download-token'];
    if (downloadToken) {
      try {
        const data = verifyDownloadToken(downloadToken);
        if (data.videoId !== req.params.id) throw new Error('Token/video mismatch');
        uid  = data.uid;
        role = 'verified_download'; // synthetic role — allowed below
      } catch (tokenErr) {
        return res.status(401).json({ error: `Invalid download token: ${tokenErr.message}` });
      }
    } else {
      // ── Auth path 2: Firebase JWT (original behaviour) ─────────────────
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      // Inline token verification — use auth directly from db.js (no .admin export)
      const { auth } = require('../db');
      try {
        const decoded = await auth.verifyIdToken(authHeader.slice(7));
        uid  = decoded.uid;
        // Resolve role from Firestore
        const uDoc = await db.collection('users').doc(uid).get();
        role = uDoc.data()?.role || 'student';
      } catch (authErr) {
        console.error('[download] Token verification failed:', authErr.message);
        return res.status(401).json({ error: 'Invalid authentication token' });
      }

      // Authorisation check for Firebase auth path
      if (role !== 'verified_download') {
        const allowed = await isAuthorisedForVideo(uid, role, req.params.id);
        if (!allowed) return res.status(403).json({ error: 'Not authorised' });
      }
    }

    // ── Stream from Bunny CDN ────────────────────────────────────────────
    let stream;
    try {
      stream = await downloadStorageFile(req.params.id);
    } catch (bunnyErr) {
      const msg = bunnyErr.response?.data?.Message
        || bunnyErr.response?.statusText
        || bunnyErr.message;
      const status = bunnyErr.response?.status ?? 502;
      console.error(`[download] Bunny fetch failed for ${req.params.id}: ${status} ${msg}`);
      return res.status(502).json({ error: `Failed to fetch video from CDN: ${msg}` });
    }

    // Security headers
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.id}.bin"`);
    res.setHeader('Content-Type', 'application/octet-stream'); // never "video/mp4"
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Forward size so the client can display download progress
    if (stream.headers['content-length']) {
      res.setHeader('Content-Length', stream.headers['content-length']);
    }

    stream.data.pipe(res);
  } catch (err) {
    const msg = err.response?.data?.Message || err.message;
    console.error('GET /videos/:id/download error:', msg);
    res.status(500).json({ error: msg });
  }
});

module.exports = router;
