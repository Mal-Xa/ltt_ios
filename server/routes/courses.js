const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

const slugify = str => str.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

// ── GET /api/courses/public ───────────────────────────────────────────────────
// No auth required — used by the student self-signup form to list available courses
router.get('/public', async (_req, res) => {
  try {
    const snap = await db.collection('courses').get();
    // Only return id + name — no sensitive data
    res.json(snap.docs.map(d => ({ id: d.id, name: d.data().name })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/courses ──────────────────────────────────────────────────────────
router.get('/', authenticate, async (_req, res) => {
  try {
    const snap = await db.collection('courses').get();
    res.json(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/:id', authenticate, async (req, res) => {
  try {
    const doc = await db.collection('courses').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Course not found' });
    const data       = doc.data();
    const subjectIds = data.subjectIds || [];
    const subjects   = await Promise.all(subjectIds.map(async sid => {
      const s = await db.collection('subjects').doc(sid).get();
      return s.exists ? { id: s.id, ...s.data() } : { id: sid, name: sid };
    }));
    res.json({ id: doc.id, ...data, subjects });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const body     = z.object({ name: z.string().min(1), subjects: z.array(z.string().min(1)).min(1) }).parse(req.body);
    const courseId = slugify(body.name);
    const existing = await db.collection('courses').doc(courseId).get();
    if (existing.exists) return res.status(400).json({ error: `Course "${body.name}" already exists` });

    const subjectIds = [];
    for (const sName of body.subjects) {
      const sid = slugify(sName);
      await db.collection('subjects').doc(sid).set({ name: sName }, { merge: true });
      subjectIds.push(sid);
    }
    await db.collection('courses').doc(courseId).set({ name: body.name, subjectIds, createdAt: new Date() });
    res.status(201).json({ id: courseId, name: body.name, subjectIds });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    await db.collection('courses').doc(req.params.id).delete();
    res.json({ message: 'Course deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── PATCH /api/courses/:id — update name and/or subjects ─────────────────────
router.patch('/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const body = z.object({
      name:     z.string().min(1).optional(),
      subjects: z.array(z.string().min(1)).min(1).optional(),
    }).parse(req.body);

    const ref = db.collection('courses').doc(req.params.id);
    const doc = await ref.get();
    if (!doc.exists) return res.status(404).json({ error: 'Course not found' });

    const updates = {};
    if (body.name) updates.name = body.name;

    if (body.subjects) {
      const subjectIds = [];
      for (const sName of body.subjects) {
        const sid = slugify(sName);
        await db.collection('subjects').doc(sid).set({ name: sName }, { merge: true });
        subjectIds.push(sid);
      }
      updates.subjectIds = subjectIds;
    }

    await ref.update(updates);
    const updated = await ref.get();
    res.json({ id: updated.id, ...updated.data() });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;