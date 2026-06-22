const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/', authenticate, async (req, res) => {
  try {
    const body = z.object({
      classId: z.string(), studentId: z.string(),
      classTitle: z.string().optional(), subject: z.string().optional(),
    }).parse(req.body);

    const existing = await db.collection('attendance')
      .where('classId', '==', body.classId).where('studentId', '==', body.studentId).limit(1).get();
    if (!existing.empty) return res.status(409).json({ message: 'Attendance already recorded', id: existing.docs[0].id });

    const now    = new Date();
    const record = {
      classId: body.classId, studentId: body.studentId,
      classTitle: body.classTitle || '', subject: body.subject || '',
      date:     now.toISOString().split('T')[0],
      joinTime: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      status:   'present',
    };
    const ref = db.collection('attendance').doc();
    await ref.set(record);
    res.status(201).json({ id: ref.id, ...record });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

router.get('/me', authenticate, async (req, res) => {
  try {
    const snap    = await db.collection('attendance').where('studentId', '==', req.user.uid).get();
    const records = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    records.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    res.json(records);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/class/:classId', authenticate, async (req, res) => {
  try {
    const snap = await db.collection('attendance').where('classId', '==', req.params.classId).get();
    res.json(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/student/:studentId', authenticate, async (req, res) => {
  try {
    const snap    = await db.collection('attendance').where('studentId', '==', req.params.studentId).get();
    const records = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    records.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    res.json(records);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Legacy: GET /api/attendance/:classId
router.get('/:classId', authenticate, async (req, res) => {
  try {
    const snap = await db.collection('attendance').where('classId', '==', req.params.classId).get();
    res.json(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
