const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  try {
    // ── Coach: unrestricted like admin, with optional batch/course filters ──
    if (req.user.role === 'coach') {
      if (req.query.batchId) {
        const bDoc = await db.collection('batches').doc(req.query.batchId).get();
        if (!bDoc.exists) return res.json([]);
        const bData = bDoc.data();
        if (!bData.subjectId) return res.json([]);
        const s = await db.collection('subjects').doc(bData.subjectId).get();
        return res.json(s.exists ? [{ id: s.id, ...s.data() }] : []);
      }
    }

    // ── Student: automatically filter by their assigned courseId ─────────────
    if (req.user.role === 'student') {
      const userDoc = await db.collection('users').doc(req.user.uid).get();
      const courseId = req.query.courseId || userDoc.data()?.courseId;
      if (!courseId) return res.json([]);
      const courseDoc = await db.collection('courses').doc(courseId).get();
      if (!courseDoc.exists) return res.json([]);
      const subjectIds = courseDoc.data()?.subjectIds || [];
      const subjects   = await Promise.all(
        subjectIds.map(async sid => {
          const s = await db.collection('subjects').doc(sid).get();
          return s.exists ? { id: s.id, ...s.data() } : null;
        }),
      );
      return res.json(subjects.filter(Boolean));
    }

    // ── Admin / accountant filter by courseId query param ────────────────────
    if (req.query.courseId) {
      const courseDoc = await db.collection('courses').doc(req.query.courseId).get();
      if (!courseDoc.exists) return res.json([]);
      const subjectIds = courseDoc.data()?.subjectIds || [];
      const subjects   = await Promise.all(
        subjectIds.map(async sid => {
          const s = await db.collection('subjects').doc(sid).get();
          return s.exists ? { id: s.id, ...s.data() } : null;
        }),
      );
      return res.json(subjects.filter(Boolean));
    }

    // ── Admin / accountant: return all subjects ───────────────────────────
    const snap = await db.collection('subjects').get();
    res.json(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/:id', authenticate, async (req, res) => {
  try {
    const doc = await db.collection('subjects').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Subject not found' });
    res.json({ id: doc.id, ...doc.data() });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const body = z.object({ id: z.string().min(1), name: z.string().min(1) }).parse(req.body);
    await db.collection('subjects').doc(body.id).set({ name: body.name });
    res.status(201).json({ id: body.id, name: body.name });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
