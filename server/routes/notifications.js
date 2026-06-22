const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  try {
    const snap   = await db.collection('notifications').where('userId', '==', req.user.uid).get();
    const notifs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    notifs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json(notifs);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const body  = z.object({
      userId: z.string(), title: z.string().min(1), message: z.string().min(1),
      type: z.enum(['class', 'material', 'quiz', 'notice']),
    }).parse(req.body);
    const notif = { ...body, time: new Date().toISOString(), createdAt: new Date().toISOString(), read: false };
    const ref   = db.collection('notifications').doc();
    await ref.set(notif);
    res.status(201).json({ id: ref.id, ...notif });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

router.patch('/read-all', authenticate, async (req, res) => {
  try {
    const snap  = await db.collection('notifications').where('userId', '==', req.user.uid).where('read', '==', false).get();
    const batch = db.batch();
    snap.docs.forEach(d => batch.update(d.ref, { read: true }));
    await batch.commit();
    res.json({ message: 'All notifications marked as read' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/:id', authenticate, async (req, res) => {
  try {
    await db.collection('notifications').doc(req.params.id).update({ read: true });
    res.json({ message: 'Marked as read' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/clear-all', authenticate, async (req, res) => {
  try {
    const snap = await db.collection('notifications').where('userId', '==', req.user.uid).get();
    const batch = db.batch();
    snap.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
    res.json({ message: 'All notifications cleared' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
