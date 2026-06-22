const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  try {
    // ── Coach: only return subjects that belong to their assigned courses ──
    if (req.user.role === 'coach') {
      const userDoc = await db.collection('users').doc(req.user.uid).get();
      const courseIds = userDoc.data()?.courseIds || [];
      if (!courseIds.length) return res.json([]);

      // Fetch all courses and collect the union of their subjectIds
      const courseSnaps = await Promise.all(
        courseIds.map(cid => db.collection('courses').doc(cid).get()),
      );
      const subjectIdSet = new Set();
      courseSnaps.forEach(snap => {
        if (snap.exists) {
          (snap.data()?.subjectIds || []).forEach(sid => subjectIdSet.add(sid));
        }
      });
      if (!subjectIdSet.size) return res.json([]);

      const subjects = await Promise.all(
        [...subjectIdSet].map(async sid => {
          const s = await db.collection('subjects').doc(sid).get();
          return s.exists ? { id: s.id, ...s.data() } : null;
        }),
      );
      return res.json(subjects.filter(Boolean));
    }

    // ── Student: filter by courseId query param (already used by client) ──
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