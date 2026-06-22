const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticate, requireRole('super_admin', 'accountant'), async (req, res) => {
  try {
    let query = db.collection('payments');
    if (req.query.studentId) query = query.where('studentId', '==', req.query.studentId);
    if (req.query.batchId)   query = query.where('batchId',   '==', req.query.batchId);
    const snap     = await query.get();
    const payments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    payments.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    res.json(payments);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireRole('super_admin', 'accountant'), async (req, res) => {
  try {
    const body    = z.object({
      studentId: z.string(), studentName: z.string(), amount: z.number().positive(),
      status: z.enum(['paid', 'pending', 'overdue', 'refunded']).default('pending'),
      batchId: z.string(), batchName: z.string(), date: z.string().optional(),
    }).parse(req.body);
    const payment = { ...body, date: body.date || new Date().toISOString().split('T')[0], createdBy: req.user.uid };
    const ref     = db.collection('payments').doc();
    await ref.set(payment);
    res.status(201).json({ id: ref.id, ...payment });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', authenticate, requireRole('super_admin', 'accountant'), async (req, res) => {
  try {
    const { status } = z.object({ status: z.enum(['paid', 'pending', 'overdue', 'refunded']) }).parse(req.body);
    await db.collection('payments').doc(req.params.id).update({ status });
    res.json({ message: 'Payment status updated' });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
