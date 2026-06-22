const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { videoUpload } = require('../services/multer');
const { createBunnyVideo, uploadVideoBuffer, getBunnyPlaybackUrl, getBunnyThumbnailUrl } = require('../services/bunny');

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  try {
    let query = db.collection('lectures');
    if (req.user.role === 'student') {
      const uDoc     = await db.collection('users').doc(req.user.uid).get();
      const batchIds = uDoc.data()?.batchIds || [];
      if (!batchIds.length) return res.json([]);
      query = query.where('batchId', 'in', batchIds.slice(0, 30));
    } else {
      if (req.query.subjectId) query = query.where('subjectId', '==', req.query.subjectId);
      if (req.query.batchId)   query = query.where('batchId',   '==', req.query.batchId);
    }
    const snap     = await query.get();
    const lectures = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    lectures.sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
    res.json(lectures);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireRole('coach', 'super_admin'), videoUpload.single('video'), async (req, res) => {
  try {
    const body = z.object({
      title: z.string().min(1), subject: z.string(), chapter: z.string().optional(),
      subjectId: z.string(), chapterId: z.string(), batchId: z.string(),
      coachName: z.string(), duration: z.string().optional(), videoUrl: z.string().optional(),
    }).parse(req.body);

    let videoUrl = body.videoUrl || '';
    let thumbnailUrl = '';
    let bunnyId = '';

    if (req.file) {
      const { videoId } = await createBunnyVideo(body.title);
      await uploadVideoBuffer(videoId, req.file.buffer);
      videoUrl     = getBunnyPlaybackUrl(videoId);
      thumbnailUrl = getBunnyThumbnailUrl(videoId);
      bunnyId      = videoId;
    }

    const lectureData = {
      title: body.title, subject: body.subject, chapter: body.chapter || '',
      subjectId: body.subjectId, chapterId: body.chapterId, batchId: body.batchId,
      duration: body.duration || '0:00', videoUrl, thumbnailUrl, bunnyId,
      coachId: req.user.uid, coachName: body.coachName,
      uploadedAt: new Date().toISOString().split('T')[0],
    };
    const ref = db.collection('lectures').doc();
    await ref.set(lectureData);
    res.status(201).json({ id: ref.id, ...lectureData });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
