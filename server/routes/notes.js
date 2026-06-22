const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { upload } = require('../services/multer');
const { uploadFileToR2, getSignedDownloadUrl, formatFileSize } = require('../services/r2');

const router = express.Router();

const MIME_TO_TYPE = {
  'application/pdf': 'pdf',
  'application/vnd.ms-powerpoint': 'slides',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'slides',
  'application/msword': 'notes',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'notes',
  'text/plain': 'notes',
};

router.get('/', authenticate, async (req, res) => {
  try {
    let query = db.collection('notes');
    if (req.user.role === 'student') {
      const uDoc     = await db.collection('users').doc(req.user.uid).get();
      const batchIds = uDoc.data()?.batchIds || [];
      if (!batchIds.length) return res.json([]);
      query = query.where('batchId', 'in', batchIds.slice(0, 30));
    } else {
      if (req.query.batchId)   query = query.where('batchId',   '==', req.query.batchId);
      if (req.query.subjectId) query = query.where('subjectId', '==', req.query.subjectId);
    }
    const snap  = await query.get();
    const notes = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    notes.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    const withUrls = await Promise.all(notes.map(async n => {
      const signedUrl = n.fileUrl ? await getSignedDownloadUrl(n.fileUrl).catch(() => n.fileUrl) : null;
      return { ...n, signedUrl };
    }));
    res.json(withUrls);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/upload', authenticate, requireRole('coach', 'super_admin'), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file attached' });
    let batchId = req.body.batchId;
    if (req.user.role === 'coach') {
      batchId = batchId || '';
    }
    const body     = z.object({ title: z.string().min(1), subjectId: z.string().min(1), batchId: z.string().min(1) }).parse({ ...req.body, batchId });
    const fileType = MIME_TO_TYPE[req.file.mimetype] || 'notes';
    const fileUrl  = await uploadFileToR2(req.file.buffer, req.file.originalname, req.file.mimetype, 'notes');
    const note     = {
      title: body.title, subjectId: body.subjectId, batchId,
      fileType, fileUrl, fileSize: formatFileSize(req.file.size),
      uploadedBy: req.user.uid, createdAt: new Date().toISOString(),
    };
    const ref = db.collection('notes').doc();
    await ref.set(note);
    res.status(201).json({ id: ref.id, ...note });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
