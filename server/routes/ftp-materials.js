/**
 * FTP-style virtual filesystem over Cloudflare R2
 *
 * Root:  materials/
 * Coach: materials/coach_<name>_<uid>/
 * Admin: anywhere under materials/
 *
 * All routes require authentication.
 * Coaches may only write inside their own folder.
 * Everyone (admin + coaches) may browse the full tree.
 */

const express = require('express');
const multer  = require('multer');
const Busboy  = require('busboy');
const path    = require('path');
const {
  PutObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
  ListObjectsV2Command,
} = require('@aws-sdk/client-s3');
const { getSignedUrl }         = require('@aws-sdk/s3-request-presigner');
const { GetObjectCommand }     = require('@aws-sdk/client-s3');
const { db }                   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

// ─── Helpers ─────────────────────────────────────────────────────────────────

const ROOT = 'materials';

/** Normalise a path so it never has leading/trailing slashes and never escapes ROOT */
function normPath(raw = '') {
  const joined = `${ROOT}/${raw}`.replace(/\/+/g, '/').replace(/\.\./g, '');
  return joined.replace(/\/$/, '');
}

/** R2 directory marker key (trailing slash) */
const dirKey = (p) => `${p}/`;

/** Strip ROOT prefix for display */
const displayPath = (key) => key.replace(new RegExp(`^${ROOT}/?`), '').replace(/\/$/, '') || '';

/** Sanitise folder/file names */
const sanitise = (s) => s.trim().replace(/[^a-zA-Z0-9_\-. ]/g, '_');

/** List one level of a virtual directory */
async function listDirectory(prefix, r2Client, bucket, publicUrl) {
  const p      = prefix.endsWith('/') ? prefix : `${prefix}/`;
  const result = await r2Client.send(new ListObjectsV2Command({
    Bucket: bucket, Prefix: p, Delimiter: '/',
  }));

  const folders = (result.CommonPrefixes || []).map(cp => {
    const key   = cp.Prefix;                                // e.g. materials/folder/
    const parts = key.replace(/\/$/, '').split('/');
    const name  = parts[parts.length - 1];
    return { type: 'folder', name, key: key.replace(/\/$/, ''), path: displayPath(key) };
  });

  const files = (result.Contents || [])
    .filter(obj => obj.Key !== p && !obj.Key.endsWith('/'))  // skip the dir marker itself
    .map(obj => {
      const parts = obj.Key.split('/');
      const name  = parts[parts.length - 1];
      const ext   = path.extname(name).slice(1).toLowerCase();
      return {
        type:         'file',
        name,
        key:          obj.Key,
        path:         displayPath(obj.Key),
        size:         obj.Size,
        sizeFormatted: formatSize(obj.Size),
        lastModified: obj.LastModified,
        ext,
        mediaType:    ext === 'mp4' || ext === 'webm' || ext === 'mov' ? 'video' : 'document',
        url:          `${publicUrl}/${obj.Key}`,
      };
    });

  folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  return { folders, files };
}

function formatSize(bytes = 0) {
  if (bytes < 1024)      return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

// Multer — memory, 500 MB (used as fallback in local dev)
const upload = multer({ 
  storage: multer.memoryStorage(), 
  limits: { fileSize: 500 * 1024 * 1024 } 
});

/**
 * Hybrid multipart parser for Firebase Functions Gen2 / Cloud Run.
 *
 * Cloud Run buffers the full request body into req.rawBody before Express
 * ever sees it. Multer reads from the Node.js stream interface (req.pipe),
 * but that stream is already consumed — so req.file is always undefined
 * and the route returns 400 "No file attached".
 *
 * Fix: when req.rawBody is a Buffer, feed it directly into busboy (which
 * multer uses internally). Fall back to stream-based multer for local dev.
 */
function parseFtpUpload(req, res, next) {
  const rawBody = req.rawBody;

  if (rawBody && Buffer.isBuffer(rawBody)) {
    // ── Firebase Functions Gen2 / Cloud Run path ──────────────────────────
    let bb;
    try {
      bb = Busboy({ headers: req.headers, limits: { fileSize: 500 * 1024 * 1024 } });
    } catch (err) {
      return res.status(400).json({ error: 'Invalid multipart request: ' + err.message });
    }

    const fields = {};
    let fileInfo  = null;

    bb.on('field', (name, value) => {
      fields[name] = value;
    });

    bb.on('file', (fieldname, stream, info) => {
      const chunks = [];
      stream.on('data', chunk => chunks.push(chunk));
      stream.on('end', () => {
        const buffer = Buffer.concat(chunks);
        fileInfo = {
          fieldname,
          originalname: info.filename,
          mimetype:     info.mimeType,
          size:         buffer.length,
          buffer,
        };
      });
      // Busboy will stall if we don't drain streams we don't attach listeners to
      stream.resume();
    });

    bb.on('finish', () => {
      req.file = fileInfo || undefined;
      req.body = { ...req.body, ...fields };
      next();
    });

    bb.on('error', err => {
      console.error('Busboy parse error:', err);
      res.status(400).json({ error: err.message || 'File parse error' });
    });

    bb.end(rawBody);
  } else {
    // ── Local dev path: stream-based multer ───────────────────────────────
    upload.single('file')(req, res, err => {
      if (err) return res.status(400).json({ error: err.message || 'File upload error' });
      next();
    });
  }
}

// ─── Middleware to check R2 client ───────────────────────────────────────────
const requireR2Client = (req, res, next) => {
  if (!req.r2Client || !req.R2_BUCKET) {
    console.error('R2 client not initialized');
    return res.status(503).json({ 
      error: 'Storage service unavailable',
      details: 'R2 client not initialized. Check environment variables.'
    });
  }
  next();
};

// ─── GET /api/ftp?path= ───────────────────────────────────────────────────────
// List contents of a virtual directory.
// ?path= is relative to /materials  (omit or pass "" for root)
router.get('/', 
  authenticate, 
  requireRole('super_admin', 'admin', 'coach'),
  requireR2Client,
  async (req, res) => {
    try {
      const { r2Client, R2_BUCKET, R2_PUBLIC_URL } = req;
      const targetPath = normPath(req.query.path || '');
      
      console.log(`Listing directory: ${targetPath}`);
      
      const { folders, files } = await listDirectory(targetPath, r2Client, R2_BUCKET, R2_PUBLIC_URL);

      // Build breadcrumb from path
      const relative   = targetPath.replace(new RegExp(`^${ROOT}/?`), '');
      const parts      = relative ? relative.split('/') : [];
      const breadcrumb = [{ name: 'materials', path: '' }];
      parts.reduce((acc, part) => {
        const p = acc ? `${acc}/${part}` : part;
        breadcrumb.push({ name: part, path: p });
        return p;
      }, '');

      res.json({ path: relative, breadcrumb, folders, files });
    } catch (err) {
      console.error('FTP list error:', err);
      res.status(500).json({ 
        error: 'Failed to list directory',
        message: err.message 
      });
    }
});

// ─── POST /api/ftp/upload ─────────────────────────────────────────────────────
// Upload a file to a given path.
// Body (multipart): file, path (relative to /materials)
router.post('/upload', 
  authenticate, 
  requireRole('super_admin', 'admin', 'coach'),
  // IMPORTANT: parseFtpUpload MUST run before requireR2Client.
  // In Firebase Functions Gen2, the body stream is already consumed by
  // Cloud Run before Express sees it — parseFtpUpload handles both paths.
  parseFtpUpload,
  requireR2Client,
  async (req, res) => {
    try {
      const { r2Client, R2_BUCKET, R2_PUBLIC_URL } = req;
      
      if (!req.file) {
        return res.status(400).json({ error: 'No file attached' });
      }

      console.log('Upload request:', {
        fileName: req.file.originalname,
        fileSize: req.file.size,
        mimeType: req.file.mimetype,
        targetPath: req.body.path,
        userRole: req.user.role,
        userId: req.user.uid
      });

      let targetDir = normPath(req.body.path || '');

      const safeName = sanitise(req.file.originalname);
      const key      = `${targetDir}/${safeName}`;
      
      console.log('Uploading to R2:', { bucket: R2_BUCKET, key });

      await r2Client.send(new PutObjectCommand({
        Bucket:      R2_BUCKET,
        Key:         key,
        Body:        req.file.buffer,
        ContentType: req.file.mimetype,
      }));

      console.log('Upload successful');

      const ext = path.extname(safeName).slice(1).toLowerCase();
      res.status(201).json({
        type:          'file',
        name:          safeName,
        key,
        path:          displayPath(key),
        size:          req.file.size,
        sizeFormatted: formatSize(req.file.size),
        ext,
        mediaType:     ext === 'mp4' || ext === 'webm' || ext === 'mov' ? 'video' : 'document',
        url:           `${R2_PUBLIC_URL}/${key}`,
      });
    } catch (err) {
      console.error('FTP upload error:', {
        name: err.name,
        message: err.message,
        code: err.Code || err.code,
        stack: err.stack
      });
      res.status(500).json({ 
        error: 'Upload failed',
        message: err.message,
        code: err.Code || err.code
      });
    }
});

// ─── POST /api/ftp/create-folder ─────────────────────────────────────────────
// Create a new virtual folder (R2 directory marker).
// Body: { path: "relative/path", name: "newFolder" }
router.post('/create-folder', 
  authenticate, 
  requireRole('super_admin', 'admin', 'coach'),
  requireR2Client,
  async (req, res) => {
    try {
      const { r2Client, R2_BUCKET } = req;
      const { name, path: rawPath = '' } = req.body;
      
      if (!name || !name.trim()) {
        return res.status(400).json({ error: 'Folder name is required' });
      }

      let parentDir = normPath(rawPath);
      console.log('Creating folder:', { name, parentDir, userRole: req.user.role });

      const safeName = sanitise(name);
      const fullKey  = `${parentDir}/${safeName}`;
      const markerKey = dirKey(fullKey);

      await r2Client.send(new PutObjectCommand({
        Bucket: R2_BUCKET, 
        Key: markerKey,
        Body: Buffer.alloc(0), 
        ContentType: 'application/x-directory',
      }));

      console.log('Folder created:', markerKey);

      res.status(201).json({
        type: 'folder',
        name: safeName,
        key:  fullKey,
        path: displayPath(fullKey),
      });
    } catch (err) {
      console.error('FTP create-folder error:', err);
      res.status(500).json({ 
        error: 'Failed to create folder',
        message: err.message 
      });
    }
});

// ─── DELETE /api/ftp/delete ───────────────────────────────────────────────────
// Delete a file or folder (recursively).
// Query: ?key=materials/...  — full R2 key
router.delete('/delete', 
  authenticate, 
  requireRole('super_admin', 'admin', 'coach'),
  requireR2Client,
  async (req, res) => {
    try {
      const { r2Client, R2_BUCKET } = req;
      const key = typeof req.query.key === 'string' ? req.query.key : '';
      
      if (!key) return res.status(400).json({ error: 'key is required' });
      if (!key.startsWith(`${ROOT}/`)) {
        return res.status(400).json({ error: 'Invalid key' });
      }

      console.log('Delete request:', { key, userRole: req.user.role });

      if (req.user.role === 'coach') {
        const coachDir = `${ROOT}/${await coachFolder(req.user.uid)}`;
        if (!key.startsWith(coachDir)) {
          return res.status(403).json({ 
            error: 'You can only delete files inside your own folder' 
          });
        }
      }

      // Collect all keys under prefix (handles both files and dirs)
      const keysToDelete = [];
      const prefix = key.endsWith('/') ? key : `${key}/`;

      // Try it as a folder first
      let contToken;
      do {
        const result = await r2Client.send(new ListObjectsV2Command({
          Bucket: R2_BUCKET, 
          Prefix: prefix, 
          ContinuationToken: contToken,
        }));
        for (const obj of result.Contents || []) {
          keysToDelete.push(obj.Key);
        }
        contToken = result.IsTruncated ? result.NextContinuationToken : undefined;
      } while (contToken);

      // Also push the folder marker and the bare file key
      keysToDelete.push(prefix); // folder marker
      keysToDelete.push(key);    // bare file (no-op if not exists)

      await Promise.all([...new Set(keysToDelete)].map(k =>
        r2Client.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: k })).catch(() => null),
      ));

      console.log('Deleted items:', keysToDelete.length);
      res.json({ message: 'Deleted successfully' });
    } catch (err) {
      console.error('FTP delete error:', err);
      res.status(500).json({ 
        error: 'Failed to delete',
        message: err.message 
      });
    }
});

// ─── PATCH /api/ftp/rename ────────────────────────────────────────────────────
// Rename a file or folder by copy+delete.
// Body: { key: "materials/...", newName: "renamed.pdf" }
router.patch('/rename', 
  authenticate, 
  requireRole('super_admin', 'admin', 'coach'),
  requireR2Client,
  async (req, res) => {
    try {
      const { r2Client, R2_BUCKET, R2_PUBLIC_URL } = req;
      const { key, newName } = req.body;
      
      if (!key || !newName) {
        return res.status(400).json({ error: 'key and newName are required' });
      }
      if (!key.startsWith(`${ROOT}/`)) {
        return res.status(400).json({ error: 'Invalid key' });
      }

      console.log('Rename request:', { key, newName, userRole: req.user.role });

      if (req.user.role === 'coach') {
        const coachDir = `${ROOT}/${await coachFolder(req.user.uid)}`;
        if (!key.startsWith(coachDir)) {
          return res.status(403).json({ 
            error: 'You can only rename files inside your own folder' 
          });
        }
      }

      const isFolder  = key.endsWith('/') || !(path.extname(key));
      const parts     = key.replace(/\/$/, '').split('/');
      parts[parts.length - 1] = sanitise(newName);
      const newKey    = parts.join('/');

      if (isFolder) {
        // Rename a folder: list all objects under old prefix, copy to new prefix, delete old
        const oldPrefix = `${key}/`;
        const newPrefix = `${newKey}/`;
        const objects   = [];
        let ct;
        
        do {
          const r = await r2Client.send(new ListObjectsV2Command({ 
            Bucket: R2_BUCKET, 
            Prefix: oldPrefix, 
            ContinuationToken: ct 
          }));
          for (const o of r.Contents || []) objects.push(o.Key);
          ct = r.IsTruncated ? r.NextContinuationToken : undefined;
        } while (ct);
        
        objects.push(oldPrefix); // include the marker itself

        await Promise.all(objects.map(async (oldObjKey) => {
          const newObjKey = oldObjKey.replace(oldPrefix, newPrefix);
          await r2Client.send(new CopyObjectCommand({
            Bucket: R2_BUCKET, 
            CopySource: `${R2_BUCKET}/${oldObjKey}`, 
            Key: newObjKey,
          })).catch(() => null);
          await r2Client.send(new DeleteObjectCommand({ 
            Bucket: R2_BUCKET, 
            Key: oldObjKey 
          })).catch(() => null);
        }));

        res.json({ 
          type: 'folder', 
          key: newKey, 
          name: sanitise(newName), 
          path: displayPath(newKey) 
        });
      } else {
        // Rename a file: copy then delete
        await r2Client.send(new CopyObjectCommand({
          Bucket: R2_BUCKET, 
          CopySource: `${R2_BUCKET}/${key}`, 
          Key: newKey,
        }));
        await r2Client.send(new DeleteObjectCommand({ 
          Bucket: R2_BUCKET, 
          Key: key 
        }));

        const ext = path.extname(newKey).slice(1).toLowerCase();
        res.json({
          type:      'file',
          key:       newKey,
          name:      sanitise(newName),
          path:      displayPath(newKey),
          ext,
          mediaType: ext === 'mp4' || ext === 'webm' || ext === 'mov' ? 'video' : 'document',
          url:       `${R2_PUBLIC_URL}/${newKey}`,
        });
      }
    } catch (err) {
      console.error('FTP rename error:', err);
      res.status(500).json({ 
        error: 'Failed to rename',
        message: err.message 
      });
    }
});

// ─── GET /api/ftp/signed-url ──────────────────────────────────────────────────
// Return a short-lived signed download URL for a private R2 file.
// ?key=materials/...
router.get('/signed-url', 
  authenticate, 
  requireRole('super_admin', 'admin', 'coach'),
  requireR2Client,
  async (req, res) => {
    try {
      const { r2Client, R2_BUCKET } = req;
      const { key } = req.query;
      
      if (!key) {
        return res.status(400).json({ error: 'key is required' });
      }

      const cmd = new GetObjectCommand({ Bucket: R2_BUCKET, Key: key });
      const url = await getSignedUrl(r2Client, cmd, { expiresIn: 900 });
      
      res.json({ url });
    } catch (err) {
      console.error('Signed URL error:', err);
      res.status(500).json({ 
        error: 'Failed to generate signed URL',
        message: err.message 
      });
    }
});

// ─── Debug endpoint (optional - remove in production) ─────────────────────────
router.get('/debug-env', 
  authenticate, 
  requireRole('super_admin'),
  async (req, res) => {
    const { r2Client, R2_BUCKET, R2_PUBLIC_URL } = req;
    
    res.json({
      r2Configured: {
        client: !!r2Client,
        bucket: !!R2_BUCKET,
        publicUrl: !!R2_PUBLIC_URL
      },
      bucketName: R2_BUCKET || 'not set',
      publicUrl: R2_PUBLIC_URL || 'not set'
    });
});

// ─── POST /api/ftp/assign-to-batch ───────────────────────────────────────────
// Create a Firestore materials record linking an R2 FTP file to a batch.
// Body: { fileKey, fileUrl, title, batchId, subjectId }
router.post('/assign-to-batch',
  authenticate,
  requireRole('super_admin', 'admin', 'coach'),
  async (req, res) => {
    try {
      const { fileKey, fileUrl, title, batchId, subjectId } = req.body;
      if (!fileKey || !fileUrl) return res.status(400).json({ error: 'fileKey and fileUrl are required' });
      if (!batchId)             return res.status(400).json({ error: 'batchId is required' });

      const ext = path.extname(fileKey).slice(1).toLowerCase();
      const MIME_TO_TYPE = {
        pdf: 'pdf', ppt: 'slides', pptx: 'slides',
        doc: 'notes', docx: 'notes', txt: 'notes',
      };
      const fileType = MIME_TO_TYPE[ext] || 'notes';

      const existingSnapshot = await db
        .collection('materials')
        .where('batchId', '==', batchId)
        .where('ftpFileKey', '==', fileKey)
        .limit(1)
        .get();
      if (!existingSnapshot.empty) {
        return res.status(200).json({
          skipped: true,
          message: 'File already assigned to this batch',
          id: existingSnapshot.docs[0].id,
        });
      }

      const ref      = db.collection('materials').doc();
      const material = {
        title:      title || path.basename(fileKey),
        subjectId:  subjectId || 'admin',
        batchId,
        folderId:   null,
        fileType,
        mediaType:  'notes',
        fileUrl,
        fileSize:   '',
        isLink:     true,
        ftpFileKey: fileKey,
        uploadedBy: req.user.uid,
        uploadedAt: new Date().toISOString(),
        ...(req.user.role === 'coach' ? { coachId: req.user.uid } : {}),
      };
      await ref.set(material);
      res.status(201).json({ id: ref.id, ...material });
    } catch (err) {
      console.error('assign-to-batch error:', err);
      res.status(500).json({ error: err.message });
    }
  }
);

/* ── DELETE /batch-assignment/:id — Remove material from batch (no R2 delete) ─ */
router.delete('/batch-assignment/:id',
  authenticate,
  requireRole('super_admin', 'admin', 'accountant', 'coach'),
  async (req, res) => {
    try {
      const doc = await db.collection('materials').doc(req.params.id).get();
      if (!doc.exists) return res.status(404).json({ error: 'Material not found' });
      // Only remove the Firestore record — the R2 file stays intact
      await db.collection('materials').doc(req.params.id).delete();
      res.json({ message: 'Removed from batch' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

/* ── POST /bulk-assign-to-batch — Assign multiple FTP files to a batch ─────── */
router.post('/bulk-assign-to-batch',
  authenticate,
  requireRole('super_admin', 'admin', 'coach'),
  async (req, res) => {
    try {
      const { items, batchId, subjectId, folders: folderGroups } = req.body;
      if (!Array.isArray(items) || !batchId)
        return res.status(400).json({ error: 'items[] and batchId are required' });

      const ext2type = { pdf: 'pdf', ppt: 'slides', pptx: 'slides', doc: 'notes', docx: 'notes', txt: 'notes' };

      const existingSnapshot = await db
        .collection('materials')
        .where('batchId', '==', batchId)
        .get();
      const existingByFileKey = new Set(
        existingSnapshot.docs
          .map((doc) => doc.data()?.ftpFileKey)
          .filter((key) => typeof key === 'string' && key.length > 0)
      );

      // Step 1: Create folder records for any folder groups passed in
      // folderGroups: [{ folderName: string, folderKey: string, parentFolderKey?: string }]
      const folderKeyToId = {};
      if (Array.isArray(folderGroups) && folderGroups.length > 0) {
        const folderKeyHasNewItems = {};
        for (const item of items) {
          if (!item?.folderKey || !item?.fileKey) continue;
          if (!existingByFileKey.has(item.fileKey)) {
            folderKeyHasNewItems[item.folderKey] = true;
          }
        }
        for (const fg of folderGroups) {
          if (!fg?.folderKey || !folderKeyHasNewItems[fg.folderKey]) continue;
          let parentKey = fg.parentFolderKey || null;
          while (parentKey) {
            folderKeyHasNewItems[parentKey] = true;
            const parentGroup = folderGroups.find(group => group?.folderKey === parentKey);
            parentKey = parentGroup?.parentFolderKey || null;
          }
        }
        const sanitiseName = (str) =>
          str.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_\-]/g, '');
        const sortedFolderGroups = [...folderGroups].sort((a, b) => {
          const depth = (fg) => String(fg?.folderKey || '').split('/').filter(Boolean).length;
          return depth(a) - depth(b);
        });
        for (const fg of sortedFolderGroups) {
          if (fg?.folderKey && !folderKeyHasNewItems[fg.folderKey]) continue;
          try {
            const safeName = sanitiseName(fg.folderName || 'folder');
            const r2DirKey = `materials/${batchId}/${safeName}_${Date.now()}`;
            const folderRef = db.collection('material_folders').doc();
            const folderDoc = {
              name:          fg.folderName,
              subjectId:     subjectId || 'admin',
              batchId,
              r2DirKey,
              parentFolderId: fg.parentFolderKey ? (folderKeyToId[fg.parentFolderKey] || null) : null,
              createdBy:     req.user.uid,
              createdAt:     new Date().toISOString(),
              isFtpFolder:   true,
              ftpFolderKey:  fg.folderKey || '',
            };
            await folderRef.set(folderDoc);
            folderKeyToId[fg.folderKey || fg.folderName] = folderRef.id;
          } catch (_e) { /* skip failed folder creation */ }
        }
      }

      // Step 2: Assign each file, linking to folder if applicable
      const results = [];
      let skipped = 0;
      for (const item of items) {
        if (!item?.fileKey || existingByFileKey.has(item.fileKey)) {
          skipped += 1;
          continue;
        }
        const ext      = path.extname(item.fileKey || '').slice(1).toLowerCase();
        const fileType = ext2type[ext] || 'notes';
        // Determine folderId: item may carry folderKey to map to the created folder
        const folderId = item.folderKey ? (folderKeyToId[item.folderKey] || null) : null;
        const ref      = db.collection('materials').doc();
        const material = {
          title:      item.title || path.basename(item.fileKey || 'file'),
          subjectId:  subjectId || 'admin',
          batchId,
          folderId,
          fileType,
          mediaType:  'notes',
          fileUrl:    item.fileUrl,
          fileSize:   '',
          isLink:     true,
          ftpFileKey: item.fileKey,
          uploadedBy: req.user.uid,
          uploadedAt: new Date().toISOString(),
          ...(req.user.role === 'coach' ? { coachId: req.user.uid } : {}),
        };
        await ref.set(material);
        results.push({ id: ref.id, ...material });
        existingByFileKey.add(item.fileKey);
      }
      res.status(201).json({
        assigned: results.length,
        skipped,
        items: results,
        foldersCreated: Object.keys(folderKeyToId).length
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

module.exports = router;
