const express      = require('express');
const { z }        = require('zod');
const { db, auth } = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { sendWelcomeEmail } = require('../services/email');
const { isCoachHiddenBatch } = require('../utils/coachVisibility');

const router = express.Router();

// ── Helpers ───────────────────────────────────────────────────────────────────

async function resolveCourseNames(courseIds) {
  if (!courseIds?.length) return [];
  return Promise.all(courseIds.map(async cid => {
    try {
      const c = await db.collection('courses').doc(cid).get();
      return c.exists ? { id: c.id, name: c.data().name || cid } : { id: cid, name: cid };
    } catch { return { id: cid, name: cid }; }
  }));
}

async function resolveCourseIdsFromBatchIds(batchIds) {
  if (!batchIds?.length) return [];
  const ids = await Promise.all(batchIds.map(async bid => {
    try {
      const doc = await db.collection('batches').doc(bid).get();
      if (!doc.exists) return null;
      return doc.data()?.courseId || null;
    } catch {
      return null;
    }
  }));
  return [...new Set(ids.filter(Boolean))];
}

/**
 * Resolves batch details for a coach.
 * batchSubjects: { [batchId]: subjectId }  stored on the coach doc —
 * this is the authoritative per-batch/per-coach subject mapping.
 */
async function resolveBatchDetails(batchIds, batchSubjects) {
  if (!batchIds?.length) return [];
  const map = batchSubjects || {};
  return Promise.all(batchIds.map(async bid => {
    try {
      const b = await db.collection('batches').doc(bid).get();
      if (!b.exists) return { id: bid, name: bid };
      const bData = b.data();

      const subjectId = map[bid] || null;
      const subjectName = subjectId
        ? await db.collection('subjects').doc(subjectId).get()
            .then(s => s.exists ? (s.data().name || subjectId) : subjectId)
            .catch(() => subjectId)
        : null;

      const courseName = bData.courseId
        ? await db.collection('courses').doc(bData.courseId).get()
            .then(c => c.exists ? (c.data().name || bData.courseId) : bData.courseId)
            .catch(() => bData.courseId)
        : null;

      return {
        id:          b.id,
        name:        bData.name,
        subjectId,
        subjectName,
        courseId:    bData.courseId  || null,
        courseName,
        year:        bData.year,
      };
    } catch { return { id: bid, name: bid }; }
  }));
}

async function addCoachToBatches(coachId, batchIds) {
  if (!batchIds?.length) return;
  await Promise.all(batchIds.map(async bid => {
    try {
      const ref  = db.collection('batches').doc(bid);
      const snap = await ref.get();
      if (!snap.exists) return;
      const existing = snap.data().coachIds || [];
      if (!existing.includes(coachId)) {
        await ref.update({ coachIds: [...existing, coachId], coachId: existing[0] || coachId });
      }
    } catch {}
  }));
}

async function removeCoachFromBatches(coachId, batchIds) {
  if (!batchIds?.length) return;
  await Promise.all(batchIds.map(async bid => {
    try {
      const ref     = db.collection('batches').doc(bid);
      const snap    = await ref.get();
      if (!snap.exists) return;
      const updated = (snap.data().coachIds || []).filter(id => id !== coachId);
      await ref.update({ coachIds: updated, coachId: updated[0] || null });
    } catch {}
  }));
}

function buildCoachResponse(id, data, courses, batches) {
  const batchSubjects = data.batchSubjects || {};
  const subjectIds    = data.subjectIds?.length
    ? data.subjectIds
    : (data.subjectId ? [data.subjectId] : []);
  return {
    id,
    name:          data.name,
    email:         data.email,
    phone:         data.phone         || '',
    avatar:        data.avatar        || '',
    role:          data.role,
    subjectId:     data.subjectId     || null,
    subjectIds,
    courseIds:     data.courseIds     || [],
    batchIds:      batches.map((batch) => batch.id),
    batchSubjects,
    courses,
    batches,
    createdAt:     data.createdAt,
  };
}

function filterCoachResponseBatchesForViewer(viewerRole, viewerId, coachId, batches) {
  if (viewerRole !== 'coach' || viewerId !== coachId) return batches;
  return batches.filter((batch) => !isCoachHiddenBatch(batch));
}

// ── GET /api/coaches ──────────────────────────────────────────────────────────
router.get('/', authenticate, requireRole('super_admin', 'accountant', 'coach', 'student'), async (req, res) => {
  try {
    let query = db.collection('users').where('role', '==', 'coach');
    if (req.query.subjectId) query = query.where('subjectId', '==', req.query.subjectId);
    const snap    = await query.get();
    const coaches = await Promise.all(snap.docs.map(async d => {
      const data = d.data();
      const [courses, batches] = await Promise.all([
        resolveCourseNames(data.courseIds),
        resolveBatchDetails(data.batchIds, data.batchSubjects),
      ]);
      return buildCoachResponse(
        d.id,
        data,
        courses,
        filterCoachResponseBatchesForViewer(req.user.role, req.user.uid, d.id, batches),
      );
    }));
    res.json(coaches);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/coaches/:id ──────────────────────────────────────────────────────
router.get('/:id', authenticate, async (req, res) => {
  try {
    const doc = await db.collection('users').doc(req.params.id).get();
    if (!doc.exists || doc.data()?.role !== 'coach')
      return res.status(404).json({ error: 'Coach not found' });
    const data = doc.data();
    const [courses, batches] = await Promise.all([
      resolveCourseNames(data.courseIds),
      resolveBatchDetails(data.batchIds, data.batchSubjects),
    ]);
    res.json(
      buildCoachResponse(
        doc.id,
        data,
        courses,
        filterCoachResponseBatchesForViewer(req.user.role, req.user.uid, doc.id, batches),
      )
    );
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/coaches ─────────────────────────────────────────────────────────
router.post('/', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const body = z.object({
      name:        z.string().min(2),
      email:       z.string().email(),
      password:    z.string().min(6),
      phone:       z.string().optional(),
      assignments: z.array(z.object({
        batchId:   z.string().min(1),
        courseId:  z.string().optional(),
        subjectId: z.string().optional(),
      })).optional().default([]),
    }).parse(req.body);

    const assignments   = body.assignments || [];
    const batchIds      = [...new Set(assignments.map(a => a.batchId).filter(Boolean))];
    const courseIds     = await resolveCourseIdsFromBatchIds(batchIds);
    const subjectIds    = [...new Set(assignments.map(a => a.subjectId).filter(Boolean))];
    const batchSubjects = Object.fromEntries(
      assignments.filter(a => a.batchId && a.subjectId).map(a => [a.batchId, a.subjectId])
    );

    const userRecord = await auth.createUser({
      email: body.email, password: body.password, displayName: body.name,
    });
    const userData = {
      id: userRecord.uid, name: body.name, email: body.email,
      role: 'coach', avatar: '', phone: body.phone || '',
      subjectId: subjectIds[0] || null, subjectIds,
      batchIds, courseIds, batchSubjects,
      createdAt: new Date(),
    };
    await db.collection('users').doc(userRecord.uid).set(userData);
    sendWelcomeEmail(body.email, body.name, 'coach').catch(() => null);
    await addCoachToBatches(userRecord.uid, batchIds);

    const [courses, batches] = await Promise.all([
      resolveCourseNames(courseIds),
      resolveBatchDetails(batchIds, batchSubjects),
    ]);
    res.status(201).json(buildCoachResponse(userRecord.uid, userData, courses, batches));
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

// ── PUT /api/coaches/:id ──────────────────────────────────────────────────────
router.put('/:id', authenticate, requireRole('super_admin', 'accountant'), async (req, res) => {
  try {
    const body = z.object({
      name:        z.string().min(2).optional(),
      phone:       z.string().optional(),
      assignments: z.array(z.object({
        batchId:   z.string().min(1),
        courseId:  z.string().optional(),
        subjectId: z.string().optional(),
      })).optional(),
    }).strict().parse(req.body);

    if (!Object.keys(body).length) return res.status(400).json({ error: 'No fields to update' });

    const updates = {};
    if (body.name  !== undefined) updates.name  = body.name;
    if (body.phone !== undefined) updates.phone = body.phone;

    if (body.assignments !== undefined) {
      const assignments   = body.assignments;
      const newBatchIds   = [...new Set(assignments.map(a => a.batchId).filter(Boolean))];
      const newCourseIds  = await resolveCourseIdsFromBatchIds(newBatchIds);
      const newSubjectIds = [...new Set(assignments.map(a => a.subjectId).filter(Boolean))];
      const batchSubjects = Object.fromEntries(
        assignments.filter(a => a.batchId && a.subjectId).map(a => [a.batchId, a.subjectId])
      );

      const oldDoc      = await db.collection('users').doc(req.params.id).get();
      const oldBatchIds = oldDoc.data()?.batchIds || [];
      await removeCoachFromBatches(req.params.id, oldBatchIds.filter(id => !newBatchIds.includes(id)));
      await addCoachToBatches(req.params.id, newBatchIds.filter(id => !oldBatchIds.includes(id)));

      updates.batchIds      = newBatchIds;
      updates.courseIds     = newCourseIds;
      updates.subjectIds    = newSubjectIds;
      updates.subjectId     = newSubjectIds[0] || null;
      updates.batchSubjects = batchSubjects;
    }

    await db.collection('users').doc(req.params.id).update(updates);

    const doc  = await db.collection('users').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Coach not found' });
    const data = doc.data();
    const [courses, batches] = await Promise.all([
      resolveCourseNames(data.courseIds),
      resolveBatchDetails(data.batchIds, data.batchSubjects),
    ]);
    res.json({ ...buildCoachResponse(doc.id, data, courses, batches), message: 'Coach updated' });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

// ── DELETE /api/coaches/:id ───────────────────────────────────────────────────
router.delete('/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const doc      = await db.collection('users').doc(req.params.id).get();
    const batchIds = doc.data()?.batchIds || [];
    await removeCoachFromBatches(req.params.id, batchIds);
    await auth.deleteUser(req.params.id);
    await db.collection('users').doc(req.params.id).delete();
    res.json({ message: 'Coach deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
