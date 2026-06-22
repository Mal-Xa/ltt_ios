const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { isCoachHiddenBatch } = require('../utils/coachVisibility');

const router = express.Router();

function normalizeBatchName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function isMasterBatchName(name) {
  const normalizedName = normalizeBatchName(name);
  if (!normalizedName) return false;

  return [
    'masterbatch',
    'master batch',
    "lushai tutorial",
    'lushai tutorial',
  ].includes(normalizedName) || normalizedName.includes('master');
}

async function findDuplicateBatchByName(name, excludeId = null) {
  const normalizedName = normalizeBatchName(name);
  if (!normalizedName) return null;

  const snap = await db.collection('batches').get();
  const duplicate = snap.docs.find((doc) => {
    if (excludeId && doc.id === excludeId) return false;
    return normalizeBatchName(doc.data()?.name) === normalizedName;
  });

  return duplicate || null;
}

router.get('/', authenticate, async (req, res) => {
  try {
    if (req.user.role === 'student') {
      let query = db.collection('batches');
      const uDoc     = await db.collection('users').doc(req.user.uid).get();
      const batchIds = uDoc.data()?.batchIds || [];
      if (!batchIds.length) return res.json([]);
      query = query.where('__name__', 'in', batchIds);
      const snap = await query.get();
      return res.json(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }

    let query = db.collection('batches');
    if (req.query.courseId)  query = query.where('courseId',  '==', req.query.courseId);
    if (req.query.subjectId) query = query.where('subjectId', '==', req.query.subjectId);
    if (req.query.coachId)   query = query.where('coachId',   '==', req.query.coachId);
    const snap = await query.get();
    let batches = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (req.user.role === 'coach') {
      batches = batches.filter((batch) => !isCoachHiddenBatch(batch));
    }
    res.json(batches);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/:id', authenticate, async (req, res) => {
  try {
    const doc = await db.collection('batches').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Batch not found' });
    if (req.user.role === 'coach' && isCoachHiddenBatch(doc.data())) {
      return res.status(404).json({ error: 'Batch not found' });
    }
    res.json({ id: doc.id, ...doc.data() });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const isCoach = req.user.role === 'coach';
    const body = z.object({
      courseId:  z.string().optional(), name: z.string().min(1),
      subjectId: z.string().optional(), coachId: z.string().optional(),
      year:      z.number().int().min(2020).optional(),
    }).parse(req.body);
    const trimmedName = body.name.trim();
    const duplicate = await findDuplicateBatchByName(trimmedName);
    if (duplicate) {
      return res.status(400).json({ error: 'A batch with this name already exists.' });
    }
    const ref  = db.collection('batches').doc();
    const data = { courseId: body.courseId || null, name: trimmedName, year: body.year || new Date().getFullYear(),
      subjectId: body.subjectId || null, coachId: isCoach ? req.user.uid : (body.coachId || null), createdAt: new Date() };
    await ref.set(data);
    res.status(201).json({ id: ref.id, ...data });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', authenticate, requireRole('super_admin', 'accountant', 'coach'), async (req, res) => {
  try {
    const updates = z.object({
      coachId: z.string().nullable().optional(), name: z.string().optional(),
      year: z.number().int().optional(), subjectId: z.string().optional(),
      whatsappGroupLink: z.string().url().nullable().optional(),
    }).strict().parse(req.body);
    if (!Object.keys(updates).length) return res.status(400).json({ error: 'No valid fields provided' });
    const doc = await db.collection('batches').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Batch not found' });
    if (req.user.role === 'coach') {
      const batchCoachId = doc.data()?.coachId || null;
      if (batchCoachId !== req.user.uid || isCoachHiddenBatch(doc.data())) {
        return res.status(403).json({ error: 'Forbidden: you can only update your own batches' });
      }
      delete updates.coachId;
      delete updates.subjectId;
    }
    if (typeof updates.name === 'string') {
      if (isMasterBatchName(doc.data()?.name)) {
        return res.status(400).json({ error: 'Master batch name cannot be changed.' });
      }
      updates.name = updates.name.trim();
      if (!updates.name) return res.status(400).json({ error: 'Batch name is required' });
      const duplicate = await findDuplicateBatchByName(updates.name, req.params.id);
      if (duplicate) {
        return res.status(400).json({ error: 'A batch with this name already exists.' });
      }
    }
    await db.collection('batches').doc(req.params.id).update(updates);
    res.json({ message: 'Batch updated' });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const batchRef = db.collection('batches').doc(req.params.id);
    const batchDoc = await batchRef.get();
    if (!batchDoc.exists) return res.status(404).json({ error: 'Batch not found' });

    if (req.user.role === 'coach') {
      const batchCoachId = batchDoc.data()?.coachId || null;
      if (batchCoachId !== req.user.uid || isCoachHiddenBatch(batchDoc.data())) {
        return res.status(403).json({ error: 'Forbidden: you can only delete your own batches' });
      }
    }

    const studentSnap = await db.collection('users')
      .where('role', '==', 'student')
      .where('batchIds', 'array-contains', req.params.id)
      .get();

    const batch = db.batch();
    studentSnap.docs.forEach((doc) => batch.delete(doc.ref));
    batch.delete(batchRef);
    await batch.commit();

    await Promise.all(studentSnap.docs.map((doc) => auth.deleteUser(doc.id).catch(() => null)));

    res.json({ message: 'Batch and enrolled students deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
