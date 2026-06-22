const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { notifyLiveClass } = require('../services/fcm');

const router = express.Router();

// ── GET single live class ─────────────────────────────────────────────────────
router.get('/:id([a-zA-Z0-9]{20})', authenticate, async (req, res) => {
  try {
    const doc = await db.collection('liveClasses').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Class not found' });
    const data  = doc.data();
    const now   = Date.now();
    const start = new Date(data.startTime).getTime();
    const end   = new Date(data.endTime).getTime();
    res.json({ id: doc.id, ...data, isLive: now >= start && now <= end });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── PUT full update live class ────────────────────────────────────────────────
router.put('/:id', authenticate, requireRole('coach', 'super_admin'), async (req, res) => {
  try {
    const doc = await db.collection('liveClasses').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Class not found' });
    if (req.user.role === 'coach' && doc.data().coachId !== req.user.uid)
      return res.status(403).json({ error: 'Forbidden: not your class' });

    const body = z.object({
      title: z.string().min(1), subject: z.string(), chapter: z.string().optional(),
      subjectId: z.string(), chapterId: z.string().optional().default(''),
      batchId: z.string(), coachName: z.string(),
      meetLink: z.string().url('Invalid Google Meet link'),
      startTime: z.string(), endTime: z.string(),
    }).parse(req.body);

    const now = Date.now();
    const isLive = now >= new Date(body.startTime).getTime() && now <= new Date(body.endTime).getTime();
    await db.collection('liveClasses').doc(req.params.id).update({ ...body, isLive, updatedAt: new Date().toISOString() });
    res.json({ id: req.params.id, ...doc.data(), ...body, isLive });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE live class ─────────────────────────────────────────────────────────
router.delete('/:id', authenticate, requireRole('coach', 'super_admin'), async (req, res) => {
  try {
    const doc = await db.collection('liveClasses').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Class not found' });
    if (req.user.role === 'coach' && doc.data().coachId !== req.user.uid)
      return res.status(403).json({ error: 'Forbidden: not your class' });
    await db.collection('liveClasses').doc(req.params.id).delete();
    res.json({ message: 'Class deleted successfully' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/', authenticate, async (req, res) => {
  try {
    let query = db.collection('liveClasses');
    if (req.user.role === 'student') {
      const uDoc     = await db.collection('users').doc(req.user.uid).get();
      const batchIds = uDoc.data()?.batchIds || [];
      if (!batchIds.length) return res.json([]);
      query = query.where('batchId', 'in', batchIds.slice(0, 30));
    } else {
      if (req.query.batchId) query = query.where('batchId', '==', req.query.batchId);
    }
    const snap = await query.get();
    const now  = Date.now();
    const classes = snap.docs.map(d => {
      const data  = d.data();
      const start = new Date(data.startTime).getTime();
      const end   = new Date(data.endTime).getTime();
      return { id: d.id, ...data, isLive: now >= start && now <= end };
    });
    classes.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
    res.json(classes);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/:batchId', authenticate, async (req, res) => {
  try {
    const snap = await db.collection('liveClasses').where('batchId', '==', req.params.batchId).get();
    const now  = Date.now();
    const classes = snap.docs.map(d => {
      const data  = d.data();
      const start = new Date(data.startTime).getTime();
      const end   = new Date(data.endTime).getTime();
      return { id: d.id, ...data, isLive: now >= start && now <= end };
    });
    classes.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
    res.json(classes);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/classes – create live class + notify students ──────────────────
router.post('/', authenticate, requireRole('coach', 'super_admin'), async (req, res) => {
  try {
    const body = z.object({
      title: z.string().min(1), subject: z.string(), chapter: z.string().optional(),
      subjectId: z.string(), chapterId: z.string(), batchId: z.string(),
      coachName: z.string(), meetLink: z.string().url('Invalid Google Meet link'),
      startTime: z.string(), endTime: z.string(),
    }).parse(req.body);

    const classData = {
      ...body,
      coachId:   req.user.uid,
      isLive:    false,
      status:    'scheduled',
      createdAt: new Date().toISOString(),
    };
    const ref = db.collection('liveClasses').doc();
    await ref.set(classData);

    // Fire-and-forget push notification to all students in the batch
    notifyLiveClass({
      batchId:   body.batchId,
      title:     body.title,
      classId:   ref.id,
      startTime: body.startTime,
      status:    'scheduled',
    }).catch(e => console.error('[FCM] notifyLiveClass error:', e.message));

    res.status(201).json({ id: ref.id, ...classData });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

// ── PATCH /api/classes/:id/status – notify students when class goes live ──────
router.patch('/:id/status', authenticate, requireRole('coach', 'super_admin'), async (req, res) => {
  try {
    const { status } = req.body;
    if (!['scheduled', 'live', 'completed'].includes(status))
      return res.status(400).json({ error: 'Invalid status value' });

    await db.collection('liveClasses').doc(req.params.id).update({
      status,
      isLive: status === 'live',
    });

    // Notify students when coach marks a class as live
    if (status === 'live') {
      const doc = await db.collection('liveClasses').doc(req.params.id).get();
      if (doc.exists) {
        const data = doc.data();
        notifyLiveClass({
          batchId:   data.batchId,
          title:     data.title,
          classId:   req.params.id,
          startTime: data.startTime,
          status:    'live',
        }).catch(e => console.error('[FCM] notifyLiveClass (status) error:', e.message));
      }
    }

    res.json({ message: 'Status updated' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
