const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { upload, videoUpload } = require('../services/multer');
const { uploadFileToR2, createR2Directory, getSignedDownloadUrl, deleteFileFromR2, deleteR2Directory, formatFileSize } = require('../services/r2');
const { createBunnyVideo, uploadVideoBuffer, getBunnyPlaybackUrl, getBunnyThumbnailUrl, deleteBunnyVideo } = require('../services/bunny');

const router = express.Router();

const MIME_TO_TYPE = {
  'application/pdf': 'pdf',
  'application/vnd.ms-powerpoint': 'slides',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'slides',
  'application/msword': 'notes',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'notes',
  'text/plain': 'notes',
};

// Sanitise a string for use as an R2 folder name
const sanitiseName = (str) =>
  str.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_\-]/g, '');

async function resolveBatchIds(req) {
  if (req.user.role === 'student') {
    const uDoc = await db.collection('users').doc(req.user.uid).get();
    return uDoc.data()?.batchIds || [];
  }
  return null; // admin — no filter
}

async function resolveCoachBatches(uid) {
  const byCoach  = await db.collection('batches').where('coachId', '==', uid).get();
  const batchMap = new Map(byCoach.docs.map(d => [d.id, d]));
  const uDoc     = await db.collection('users').doc(uid).get();
  const missing  = (uDoc.data()?.batchIds || []).filter(id => !batchMap.has(id));
  if (missing.length) {
    const extra = await db.collection('batches').where('__name__', 'in', missing.slice(0, 30)).get();
    extra.docs.forEach(d => batchMap.set(d.id, d));
  }
  return batchMap;
}

// Build the R2 folder prefix for a coach: coachname_coachid
async function coachR2Prefix(uid) {
  const uDoc = await db.collection('users').doc(uid).get();
  const name = uDoc.exists ? (uDoc.data()?.name || 'coach') : 'coach';
  return `${sanitiseName(name)}_${uid}`;
}

const Busboy = require('busboy');

function notesUploadMiddleware(req, res, next) {
  const rawBody = req.rawBody;
  if (rawBody && Buffer.isBuffer(rawBody)) {
    // Firebase / Cloud Run path — body already buffered
    let bb;
    try { bb = Busboy({ headers: req.headers, limits: { fileSize: 500 * 1024 * 1024 } }); }
    catch (err) { return res.status(400).json({ error: 'Invalid multipart request: ' + err.message }); }
    const fields = {};
    let fileInfo = null;
    bb.on('field', (name, value) => { fields[name] = value; });
    bb.on('file', (fieldname, stream, info) => {
      const chunks = [];
      stream.on('data', c => chunks.push(c));
      stream.on('end', () => {
        const buffer = Buffer.concat(chunks);
        fileInfo = { fieldname, originalname: info.filename, mimetype: info.mimeType, size: buffer.length, buffer };
      });
      stream.resume();
    });
    bb.on('finish', () => { req.file = fileInfo || undefined; req.body = { ...req.body, ...fields }; next(); });
    bb.on('error', err => res.status(400).json({ error: err.message || 'File upload error' }));
    bb.end(rawBody);
  } else {
    upload.single('file')(req, res, err => {
      if (err) return res.status(400).json({ error: err.message || 'File upload error' });
      next();
    });
  }
}

function videoUploadMiddleware(req, res, next) {
  const rawBody = req.rawBody;
  if (rawBody && Buffer.isBuffer(rawBody)) {
    let bb;
    try { bb = Busboy({ headers: req.headers, limits: { fileSize: 500 * 1024 * 1024 } }); }
    catch (err) { return res.status(400).json({ error: 'Invalid multipart request: ' + err.message }); }
    const fields = {};
    let fileInfo = null;
    bb.on('field', (name, value) => { fields[name] = value; });
    bb.on('file', (fieldname, stream, info) => {
      const chunks = [];
      stream.on('data', c => chunks.push(c));
      stream.on('end', () => {
        const buffer = Buffer.concat(chunks);
        fileInfo = { fieldname, originalname: info.filename, mimetype: info.mimeType, size: buffer.length, buffer };
      });
      stream.resume();
    });
    bb.on('finish', () => { req.file = fileInfo || undefined; req.body = { ...req.body, ...fields }; next(); });
    bb.on('error', err => res.status(400).json({ error: err.message || 'File upload error' }));
    bb.end(rawBody);
  } else {
    videoUpload.single('file')(req, res, err => {
      if (err) return res.status(400).json({ error: err.message || 'Video upload error' });
      next();
    });
  }
}

// ── GET /api/materials/all ────────────────────────────────────────────────────
// Returns every material from Firestore (mirrors root of storage).
// Admin can also upload here. Coach gets read-only view for copy-link.
router.get('/all', authenticate, requireRole('super_admin', 'admin', 'coach'), async (req, res) => {
  try {
    const snap      = await db.collection('materials').get();
    const materials = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    materials.sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
    const withUrls = await Promise.all(materials.map(async m => {
      if (m.mediaType === 'video') return { ...m, signedUrl: null };
      const signedUrl = m.fileUrl ? await getSignedDownloadUrl(m.fileUrl).catch(() => m.fileUrl) : null;
      return { ...m, signedUrl };
    }));
    res.json(withUrls);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/materials/folders ────────────────────────────────────────────────
router.get('/folders', authenticate, async (req, res) => {
  try {
    let query      = db.collection('material_folders');
    const batchIds = await resolveBatchIds(req);
    if (batchIds !== null) {
      if (!batchIds.length) return res.json([]);
      query = query.where('batchId', 'in', batchIds.slice(0, 30));
    } else {
      if (req.query.batchId)   query = query.where('batchId',   '==', req.query.batchId);
      if (req.query.subjectId) query = query.where('subjectId', '==', req.query.subjectId);
    }
    const snap = await query.get();
    res.json(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/materials/folders ───────────────────────────────────────────────
router.post('/folders', authenticate, requireRole('coach', 'super_admin', 'admin'), async (req, res) => {
  try {
    let batchId = req.body.batchId || '';
    let folderSubjectId = req.body.subjectId || '';
    if (!folderSubjectId && batchId) {
      const bDoc = await db.collection('batches').doc(batchId).get();
      folderSubjectId = bDoc.exists ? (bDoc.data()?.subjectId || '') : '';
    }
    const safeBatchId   = batchId        || 'admin';
    const safeSubjectId = folderSubjectId|| 'admin';

    const body     = z.object({ name: z.string().min(1), subjectId: z.string().min(1), batchId: z.string().min(1), parentFolderId: z.string().optional() }).parse({ ...req.body, batchId: safeBatchId, subjectId: safeSubjectId });
    const ref      = db.collection('material_folders').doc();
    const safeFolderName = sanitiseName(body.name) || ref.id;

    // Determine base path in R2:
    // 1. Subfolder → nest inside parent folder's r2DirKey
    // 2. Coach root folder → materials/<coachname_uid>/<folderName>
    // 3. Admin root folder → materials/<batchId>/<folderName>
    let basePath;
    if (body.parentFolderId) {
      const parentDoc = await db.collection('material_folders').doc(body.parentFolderId).get();
      if (!parentDoc.exists) return res.status(404).json({ error: 'Parent folder not found' });
      basePath = parentDoc.data().r2DirKey.replace(/\/$/, '');
    } else if (req.user.role === 'coach') {
      const coachPrefix = await coachR2Prefix(req.user.uid);
      basePath = `materials/${coachPrefix}`;
    } else {
      basePath = `materials/${safeBatchId}`;
    }

    const r2DirKey = await createR2Directory(`${basePath}/${safeFolderName}`);
    const folder   = { name: body.name, subjectId: body.subjectId, batchId: safeBatchId, r2DirKey, parentFolderId: body.parentFolderId || null, createdBy: req.user.uid, createdAt: new Date().toISOString() };
    await ref.set(folder);
    res.status(201).json({ id: ref.id, ...folder });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /api/materials/folders/:id ────────────────────────────────────────
router.delete('/folders/:id', authenticate, requireRole('coach', 'super_admin', 'admin', 'accountant'), async (req, res) => {
  try {
    const folderRef  = db.collection('material_folders').doc(req.params.id);
    const folderDoc  = await folderRef.get();
    if (!folderDoc.exists) return res.status(404).json({ error: 'Folder not found' });
    const folderData = folderDoc.data();
    if (req.user.role === 'coach') {
      const batchMap = await resolveCoachBatches(req.user.uid);
      if (!batchMap.has(folderData.batchId) && folderData.createdBy !== req.user.uid)
        return res.status(403).json({ error: 'Not authorised to delete this folder' });
    }
    const materialsSnap = await db.collection('materials').where('folderId', '==', req.params.id).get();
    await Promise.all(materialsSnap.docs.map(d => d.ref.delete()));
    if (folderData.r2DirKey) await deleteR2Directory(folderData.r2DirKey).catch(() => null);
    await folderRef.delete();
    res.json({ message: 'Folder deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/materials  — batch-scoped for coach/student ─────────────────────
router.get('/', authenticate, async (req, res) => {
  try {
    let query      = db.collection('materials');
    const batchIds = await resolveBatchIds(req);
    if (batchIds !== null) {
      if (!batchIds.length) return res.json([]);
      // Allow narrowing to a specific batch the caller is authorised for
      if (req.query.batchId && batchIds.includes(req.query.batchId)) {
        query = query.where('batchId', '==', req.query.batchId);
      } else {
        query = query.where('batchId', 'in', batchIds.slice(0, 30));
      }
    } else {
      if (req.query.batchId)   query = query.where('batchId',   '==', req.query.batchId);
      if (req.query.subjectId) query = query.where('subjectId', '==', req.query.subjectId);
    }
    if (req.query.folderId) query = query.where('folderId', '==', req.query.folderId);
    const snap      = await query.get();
    const materials = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    materials.sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
    const withUrls = await Promise.all(materials.map(async m => {
      if (m.mediaType === 'video') return { ...m, signedUrl: null };
      const signedUrl = m.fileUrl ? await getSignedDownloadUrl(m.fileUrl).catch(() => m.fileUrl) : null;
      return { ...m, signedUrl };
    }));
    res.json(withUrls);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/materials  — notes/pdf/slides → Cloudflare R2 ──────────────────
// Admin: stored at /materials/<docId>.<ext>  (root level)
// Coach: stored at /<coachname_coachid>/<docId>.<ext>
router.post('/', authenticate, requireRole('coach', 'super_admin', 'admin'), notesUploadMiddleware, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file attached' });

    let batchId   = req.body.batchId   || '';
    let subjectId = req.body.subjectId || '';

    if (req.user.role === 'coach') {
      if (!subjectId) {
        const bDoc = await db.collection('batches').doc(batchId).get();
        subjectId  = bDoc.exists ? (bDoc.data()?.subjectId || '') : '';
      }
      if (!subjectId) {
        const uDoc = await db.collection('users').doc(req.user.uid).get();
        const bSub = uDoc.data()?.batchSubjects || {};
        subjectId  = bSub[batchId] || Object.values(bSub)[0] || '';
      }
    }

    // Admin: batchId / subjectId are optional
    const safeBatchId   = batchId   || 'admin';
    const safeSubjectId = subjectId || 'admin';

    const body = z.object({
      title:     z.string().min(1),
      subjectId: z.string().min(1),
      batchId:   z.string().min(1),
      folderId:  z.string().optional(),
    }).parse({ ...req.body, batchId: safeBatchId, subjectId: safeSubjectId });

    const inferredType = MIME_TO_TYPE[req.file.mimetype] || 'notes';
    const ref          = db.collection('materials').doc();

    // Determine R2 storage path
    // r2DirKey is stored with trailing slash (e.g. "materials/coachname_uid/folder/")
    // uploadFileToR2 uses r2Prefix as the folder, so strip trailing slash.
    let r2Prefix;
    if (body.folderId) {
      // Both coach and admin: look up the folder's real r2DirKey from Firestore
      const folderDoc = await db.collection('material_folders').doc(body.folderId).get();
      const dirKey    = folderDoc.exists ? folderDoc.data()?.r2DirKey : null;
      if (dirKey) {
        r2Prefix = dirKey.replace(/\/$/, '');
      } else if (req.user.role === 'coach') {
        const prefix = await coachR2Prefix(req.user.uid);
        r2Prefix = `materials/${prefix}`;
      } else {
        r2Prefix = `materials/${body.batchId}`;
      }
    } else if (req.user.role === 'coach') {
      const prefix = await coachR2Prefix(req.user.uid);
      r2Prefix = `materials/${prefix}`;  // root of coach's area
    } else {
      r2Prefix = 'materials'; // admin → root level in storage
    }

    const fileUrl  = await uploadFileToR2(req.file.buffer, req.file.originalname, req.file.mimetype, r2Prefix, ref.id);
    const material = {
      title: body.title, subjectId: body.subjectId, batchId: body.batchId,
      folderId: body.folderId || null, fileType: inferredType,
      mediaType: 'notes',
      fileUrl, fileSize: formatFileSize(req.file.size),
      uploadedBy: req.user.uid, uploadedAt: new Date().toISOString(),
      isLink: false,
      ...(req.user.role === 'coach' ? { coachId: req.user.uid } : {}),
    };
    await ref.set(material);
    res.status(201).json({ id: ref.id, ...material });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/materials/video  — video → Bunny Stream ────────────────────────
router.post('/video', authenticate, requireRole('coach', 'super_admin', 'admin'), videoUploadMiddleware, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No video file attached' });

    let batchId   = req.body.batchId   || '';
    let subjectId = req.body.subjectId || '';

    if (req.user.role === 'coach') {
      if (!subjectId) {
        const bDoc = await db.collection('batches').doc(batchId).get();
        subjectId  = bDoc.exists ? (bDoc.data()?.subjectId || '') : '';
      }
      if (!subjectId) {
        const uDoc = await db.collection('users').doc(req.user.uid).get();
        const bSub = uDoc.data()?.batchSubjects || {};
        subjectId  = bSub[batchId] || Object.values(bSub)[0] || '';
      }
    }

    const safeBatchId   = batchId   || 'admin';
    const safeSubjectId = subjectId || 'admin';

    const body = z.object({
      title:     z.string().min(1),
      subjectId: z.string().min(1),
      batchId:   z.string().min(1),
      folderId:  z.string().optional(),
    }).parse({ ...req.body, batchId: safeBatchId, subjectId: safeSubjectId });

    const { videoId } = await createBunnyVideo(body.title);
    await uploadVideoBuffer(videoId, req.file.buffer);
    const videoUrl     = getBunnyPlaybackUrl(videoId);
    const thumbnailUrl = getBunnyThumbnailUrl(videoId);

    const material = {
      title: body.title, subjectId: body.subjectId, batchId: body.batchId,
      folderId: body.folderId || null,
      mediaType: 'video', fileType: 'video',
      videoUrl, thumbnailUrl, bunnyId: videoId,
      fileUrl: null, isLink: false,
      fileSize: formatFileSize(req.file.size),
      uploadedBy: req.user.uid, uploadedAt: new Date().toISOString(),
      ...(req.user.role === 'coach' ? { coachId: req.user.uid } : {}),
    };
    const ref = db.collection('materials').doc();
    await ref.set(material);
    res.status(201).json({ id: ref.id, ...material });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/materials/link  — copy a link (no file duplication) ─────────────
// Coach picks a material from AllMaterials and adds it to their own library.
// Only a new Firestore record is created; the underlying R2 / Bunny file is shared.
router.post('/link', authenticate, requireRole('coach', 'super_admin', 'admin'), async (req, res) => {
  try {
    const body = z.object({
      sourceMaterialId: z.string().min(1),
      title:            z.string().optional(),
      folderId:         z.string().optional(),
    }).parse(req.body);

    const sourceDoc = await db.collection('materials').doc(body.sourceMaterialId).get();
    if (!sourceDoc.exists) return res.status(404).json({ error: 'Source material not found' });
    const source = sourceDoc.data();

    let batchId   = '';
    let subjectId = '';

    if (req.user.role === 'coach') {
      batchId = source.batchId || '';
      const bDoc = await db.collection('batches').doc(batchId).get();
      subjectId  = bDoc.exists ? (bDoc.data()?.subjectId || '') : '';
      if (!subjectId) {
        const uDoc = await db.collection('users').doc(req.user.uid).get();
        const bSub = uDoc.data()?.batchSubjects || {};
        subjectId  = bSub[batchId] || Object.values(bSub)[0] || source.subjectId || 'admin';
      }
    } else {
      batchId   = source.batchId   || 'admin';
      subjectId = source.subjectId || 'admin';
    }

    const ref = db.collection('materials').doc();
    const linked = {
      title:            body.title || source.title,
      subjectId,
      batchId,
      folderId:         body.folderId || null,
      fileType:         source.fileType,
      mediaType:        source.mediaType,
      fileUrl:          source.fileUrl    || null,
      videoUrl:         source.videoUrl   || null,
      thumbnailUrl:     source.thumbnailUrl || null,
      bunnyId:          source.bunnyId    || null,
      fileSize:         source.fileSize,
      isLink:           true,
      sourceMaterialId: body.sourceMaterialId,
      uploadedBy:       req.user.uid,
      uploadedAt:       new Date().toISOString(),
      ...(req.user.role === 'coach' ? { coachId: req.user.uid } : {}),
    };
    await ref.set(linked);

    let signedUrl = null;
    if (linked.mediaType !== 'video' && linked.fileUrl) {
      signedUrl = await getSignedDownloadUrl(linked.fileUrl).catch(() => linked.fileUrl);
    }
    res.status(201).json({ id: ref.id, ...linked, signedUrl });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /api/materials/:id ─────────────────────────────────────────────────
router.delete('/:id', authenticate, requireRole('coach', 'super_admin', 'admin'), async (req, res) => {
  try {
    const docRef = db.collection('materials').doc(req.params.id);
    const doc    = await docRef.get();
    if (!doc.exists) return res.status(404).json({ error: 'Material not found' });
    const data = doc.data();
    if (req.user.role === 'coach') {
      const batchMap = await resolveCoachBatches(req.user.uid);
      if (!batchMap.has(data.batchId) && data.uploadedBy !== req.user.uid)
        return res.status(403).json({ error: 'Not authorised to delete this file' });
    }
    // Links share the underlying file — never delete the actual storage object
    if (!data.isLink) {
      if (data.mediaType === 'video' && data.bunnyId) {
        await deleteBunnyVideo(data.bunnyId).catch(() => null);
      } else if (data.fileUrl) {
        await deleteFileFromR2(data.fileUrl).catch(() => null);
      }
    }
    await docRef.delete();
    res.json({ message: 'Material deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
