const express  = require('express');
const { z }    = require('zod');
const { db, auth } = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  sendStudentApprovalEmail,
  sendStudentRejectionEmail,
  sendBatchAssignedEmail,
} = require('../services/email');
const { getHiddenBatchIds } = require('../utils/coachVisibility');

const router = express.Router();
async function normalizeStudentBatchIds(batchIds = [], options = {}) {
  const {
    fallbackCourseId = null,
  } = options;

  const uniqueBatchIds = [...new Set((batchIds || []).filter(Boolean))];

  if (!uniqueBatchIds.length) {
    return {
      batchIds: [],
      courseId: fallbackCourseId,
      courseName: null,
    };
  }

  const batchDocs = await Promise.all(
    uniqueBatchIds.map(async (batchId) => {
      const doc = await db.collection('batches').doc(batchId).get();

      if (!doc.exists) {
        const err = new Error('Selected batch not found.');
        err.statusCode = 400;
        throw err;
      }

      return { id: doc.id, data: doc.data() };
    })
  );

  // Ensure all selected batches belong to the same course
  const courseIds = [
    ...new Set(
      batchDocs
        .map(({ data }) => data.courseId)
        .filter(Boolean)
    ),
  ];

  if (courseIds.length > 1) {
    const err = new Error(
      'All selected batches must belong to the same course.'
    );
    err.statusCode = 400;
    throw err;
  }

  const courseId = courseIds[0] || fallbackCourseId || null;

  let courseName = null;

  if (courseId) {
    const courseDoc = await db.collection('courses').doc(courseId).get();

    if (courseDoc.exists) {
      courseName = courseDoc.data()?.name || courseId;
    } else {
      courseName = courseId;
    }
  }

  return {
    batchIds: uniqueBatchIds,
    courseId,
    courseName,
  };
}
async function resolveSubjects(courseId) {
  if (!courseId) return [];
  const courseDoc = await db.collection('courses').doc(courseId).get();
  if (!courseDoc.exists) return [];
  const subjectIds = courseDoc.data()?.subjectIds || [];
  return Promise.all(subjectIds.map(async sid => {
    const s = await db.collection('subjects').doc(sid).get();
    return s.exists ? { id: s.id, ...s.data() } : { id: sid, name: sid };
  }));
}

async function resolveCourse(courseId) {
  if (!courseId) return null;
  const doc = await db.collection('courses').doc(courseId).get();
  return doc.exists ? { id: doc.id, name: doc.data()?.name || courseId } : null;
}

async function resolveDefaultCourse() {
  const snap = await db.collection('courses').limit(1).get();
  if (snap.empty) return null;
  const doc = snap.docs[0];
  return { id: doc.id, name: doc.data()?.name || doc.id };
}

async function resolveCourseFromBatchIds(batchIds = []) {
  if (!batchIds.length) return null;
  const normalized = await normalizeStudentBatchIds(batchIds, );
  const courseId = normalized.courseId || null;
  if (!courseId) return null;
  const course = await resolveCourse(courseId);
  return course ? { courseId: course.id, courseName: course.name } : { courseId, courseName: courseId };
}

async function resolveBatchDetails(batchIds) {
  if (!batchIds || !batchIds.length) return [];
  return Promise.all(batchIds.map(async bid => {
    try {
      const b = await db.collection('batches').doc(bid).get();
      if (!b.exists) return { id: bid, name: bid };
      const bData = b.data();
      const subjectName = bData.subjectId
        ? await db.collection('subjects').doc(bData.subjectId).get().then(s => s.data()?.name || bData.subjectId).catch(() => bData.subjectId)
        : null;
      const courseName = bData.courseId
        ? await db.collection('courses').doc(bData.courseId).get().then(c => c.data()?.name || bData.courseId).catch(() => bData.courseId)
        : null;
      return { id: b.id, name: bData.name, subjectId: bData.subjectId || null, subjectName, courseId: bData.courseId || null, courseName, year: bData.year, coachId: bData.coachId || null };
    } catch { return { id: bid, name: bid }; }
  }));
}

async function getHiddenCoachBatchIdsForStudent(batchIds) {
  const hiddenBatchIds = await getHiddenBatchIds(db, batchIds || []);
  return new Set(hiddenBatchIds);
}

// ── GET /api/students ─────────────────────────────────────────────────────────
router.get('/', authenticate, requireRole('super_admin', 'admin', 'coach', 'accountant'), async (req, res) => {
  try {
    let query = db.collection('users').where('role', '==', 'student');
    if (req.user.role !== 'coach') {
      if (req.query.courseId) query = query.where('courseId', '==', req.query.courseId);
      if (req.query.batchId)  query = query.where('batchIds', 'array-contains', req.query.batchId);
    }
    const snap     = await query.get();
    const students = await Promise.all(snap.docs.map(async d => {
      const data     = d.data();
      const batchIds = data.batchIds || [];
      if (req.user.role === 'coach') {
        const hiddenBatchIds = await getHiddenCoachBatchIdsForStudent(batchIds);
        if (batchIds.some((batchId) => hiddenBatchIds.has(batchId))) return null;
      }
      const subjects = await resolveSubjects(data.courseId);
      const course   = await resolveCourse(data.courseId);
      const batches  = await resolveBatchDetails(batchIds);
      return { id: d.id, name: data.name, email: data.email || '', phone: data.phone || data.phoneNumber || '',
        avatar: data.avatar || '',
        courseId: data.courseId || null, subjectId: data.subjectId || null,
        batchIds, student_id: data.student_id || '',
        role: data.role, createdAt: data.createdAt, subjects, course, batches };
    }));
    res.json(students.filter(Boolean));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/students/pending ─────────────────────────────────────────────────
// IMPORTANT: must be before /:id to avoid param capture
router.get('/pending', authenticate, requireRole('super_admin', 'admin', 'accountant', 'coach'), async (req, res) => {
  try {
    const snap = await db.collection('pendingStudents')
      .where('status', '==', 'pending_approval')
      .get();
    const students = snap.docs
      .map(d => {
        const data = d.data();
        // Never expose stored password or token to client
        const { password, verificationToken, ...safe } = data;
        return { id: d.id, ...safe };
      })
      // Sort newest-first in JS to avoid needing a Firestore composite index
      .sort((a, b) => {
        const aTs = a.createdAt?._seconds ?? (a.createdAt ? new Date(a.createdAt).getTime() / 1000 : 0);
        const bTs = b.createdAt?._seconds ?? (b.createdAt ? new Date(b.createdAt).getTime() / 1000 : 0);
        return bTs - aTs;
      });
    res.json(students);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── GET /api/students/:id ─────────────────────────────────────────────────────
router.get('/:id', authenticate, async (req, res) => {
  try {
    const doc = await db.collection('users').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Student not found' });
    const data     = doc.data();
    if (req.user.role === 'coach') {
      const studentBatchIds = data.batchIds || [];
      const hiddenBatchIds = await getHiddenCoachBatchIdsForStudent(studentBatchIds);
      if (studentBatchIds.some((batchId) => hiddenBatchIds.has(batchId))) {
        return res.status(404).json({ error: 'Student not found' });
      }
    }
    const subjects = await resolveSubjects(data.courseId);
    const course   = await resolveCourse(data.courseId);
    const batches  = await resolveBatchDetails(data.batchIds);
    res.json({ id: doc.id, ...data, subjects, course, batches });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── POST /api/students ────────────────────────────────────────────────────────
router.post('/', authenticate, requireRole('super_admin', 'admin', 'accountant', 'coach'), async (req, res) => {
  try {
    const body = z.object({
      name:      z.string().min(2),
      email:     z.string().email().optional(),
      phone:     z.string().optional(),
      password:  z.string().min(6),
      subjectId: z.string().optional(),
      batchIds:  z.array(z.string()).optional(),
    }).refine(d => d.email || d.phone, { message: 'Either email or phone is required' })
      .parse(req.body);

    const normalizedBatchSelection = await normalizeStudentBatchIds(body.batchIds || [], );
    const batchIds = normalizedBatchSelection.batchIds;
    if (req.user.role === 'coach') {
      const hiddenBatchIds = await getHiddenCoachBatchIdsForStudent(batchIds);
      if (batchIds.some((batchId) => hiddenBatchIds.has(batchId))) {
        return res.status(403).json({ error: 'Forbidden: you cannot assign students to Sisepsolutions' });
      }
    }
    const email      = body.email || `${body.phone}@student.local`;
    const userRecord = await auth.createUser({ email, password: body.password, displayName: body.name });

    const snap       = await db.collection('users').where('role', '==', 'student').count().get();
    const seq        = String((snap.data().count ?? 0) + 1).padStart(4, '0');
    const student_id = `STU${new Date().getFullYear().toString().slice(-2)}${seq}`;

    const derivedCourse = normalizedBatchSelection.courseId
      ? { courseId: normalizedBatchSelection.courseId, courseName: normalizedBatchSelection.courseName || normalizedBatchSelection.courseId }
      : null;
    const fallbackCourse = derivedCourse || await resolveDefaultCourse();
    const fallbackCourseId = derivedCourse?.courseId || fallbackCourse?.id || null;

    const userData = {
      id: userRecord.uid, name: body.name, email, role: 'student', avatar: '',
      phone: body.phone || '', courseId: fallbackCourseId,
      subjectId: body.subjectId || null, batchIds,
      student_id, createdAt: new Date(),
    };
    await db.collection('users').doc(userRecord.uid).set(userData);

    const subjects = await resolveSubjects(userData.courseId);
    const course   = await resolveCourse(userData.courseId);
    const batches  = await resolveBatchDetails(batchIds);
    res.status(201).json({ ...userData, subjects, course, batches });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// ── POST /api/students/pending/:id/approve ────────────────────────────────────
router.post('/pending/:id/approve', authenticate, requireRole('super_admin', 'admin', 'accountant', 'coach'), async (req, res) => {
  try {
    const parsed = z.object({
      batchIds: z.array(z.string()).optional().default([]),
    }).parse(req.body);

    const doc = await db.collection('pendingStudents').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Pending student not found.' });
    const data = doc.data();
    if (data.status === 'approved') return res.status(400).json({ error: 'Already approved.' });

    const normalizedBatchSelection = await normalizeStudentBatchIds(
      parsed.batchIds.length ? parsed.batchIds : (data.batchIds || [])
    );
    const batchIds = normalizedBatchSelection.batchIds;
    if (req.user.role === 'coach') {
      const hiddenBatchIds = await getHiddenCoachBatchIdsForStudent(batchIds);
      if (batchIds.some((batchId) => hiddenBatchIds.has(batchId))) {
        return res.status(403).json({ error: 'Forbidden: you cannot assign students to Sisepsolutions' });
      }
    }

    const derivedCourse = normalizedBatchSelection.courseId
      ? { courseId: normalizedBatchSelection.courseId, courseName: normalizedBatchSelection.courseName || normalizedBatchSelection.courseId }
      : null;
    const fallbackCourse = derivedCourse || (data.courseId ? await resolveCourse(data.courseId) : null) || await resolveDefaultCourse();
    const fallbackCourseId = derivedCourse?.courseId || fallbackCourse?.id || null;
    const fallbackCourseName = derivedCourse?.courseName || fallbackCourse?.name || null;

    // Create Firebase Auth user
    const userRecord = await auth.createUser({
      email: data.email,
      password: data.password,
      displayName: data.name,
    });

    // Generate student ID
    const snap = await db.collection('users').where('role', '==', 'student').count().get();
    const seq  = String((snap.data().count ?? 0) + 1).padStart(4, '0');
    const student_id = `STU${new Date().getFullYear().toString().slice(-2)}${seq}`;

    const userData = {
      id:              userRecord.uid,
      name:            data.name,
      email:           data.email,
      role:            'student',
      avatar:          '',
      phone:           data.phone || '',
      fatherName:      data.fatherName,
      dob:             data.dob,
      gender:          data.gender,
      courseId:        fallbackCourseId,
      batchIds,
      student_id,
      admissionStatus: 'approved',
      createdAt:       new Date(),
    };
    await db.collection('users').doc(userRecord.uid).set(userData);

    // Resolve batch name for email
    let batchName = null;
    if (batchIds.length > 0) {
      const bDoc = await db.collection('batches').doc(batchIds[0]).get();
      if (bDoc.exists) batchName = bDoc.data()?.name;
    }

    sendStudentApprovalEmail(data.email, data.name, data.password, fallbackCourseName, batchName).catch(() => null);

    // Clear sensitive data from pending record
    await doc.ref.update({
      status:     'approved',
      approvedAt: new Date(),
      approvedBy: req.user.uid,
      password:   null,
    });

    res.json({ message: 'Student approved and account created.', uid: userRecord.uid, student_id });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// ── POST /api/students/pending/:id/reject ─────────────────────────────────────
router.post('/pending/:id/reject', authenticate, requireRole('super_admin', 'admin', 'accountant', 'coach'), async (req, res) => {
  try {
    const { reason } = z.object({ reason: z.string().optional().default('') }).parse(req.body);

    const doc = await db.collection('pendingStudents').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Pending student not found.' });
    const data = doc.data();

    sendStudentRejectionEmail(data.email, data.name, reason).catch(() => null);
    await doc.ref.update({
      status:          'rejected',
      rejectedAt:      new Date(),
      rejectedBy:      req.user.uid,
      rejectionReason: reason,
      password:        null,
    });

    res.json({ message: 'Student request rejected.' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── PUT /api/students/:id ─────────────────────────────────────────────────────
router.put('/:id', authenticate, requireRole('super_admin', 'admin', 'accountant', 'coach'), async (req, res) => {
  try {
    const updates = z.object({
      name: z.string().min(2).optional(), phone: z.string().optional(),
      courseId: z.string().optional(), subjectId: z.string().optional(),
      batchIds: z.array(z.string()).optional(), avatar: z.string().optional(),
    }).strict().parse(req.body);

    if (!Object.keys(updates).length) return res.status(400).json({ error: 'No valid fields' });
    const existingDoc = await db.collection('users').doc(req.params.id).get();
    if (!existingDoc.exists) return res.status(404).json({ error: 'Student not found' });

    if (req.user.role === 'coach') {
      const currentBatchIds = existingDoc.data()?.batchIds || [];
      const currentHiddenBatchIds = await getHiddenCoachBatchIdsForStudent(currentBatchIds);
      if (currentBatchIds.some((batchId) => currentHiddenBatchIds.has(batchId))) {
        return res.status(403).json({ error: 'Forbidden: you cannot update students in Sisepsolutions' });
      }

      if (updates.batchIds) {
        const nextHiddenBatchIds = await getHiddenCoachBatchIdsForStudent(updates.batchIds);
        if (updates.batchIds.some((batchId) => nextHiddenBatchIds.has(batchId))) {
          return res.status(403).json({ error: 'Forbidden: you cannot assign students to Sisepsolutions' });
        }
      }
    }

    if (updates.batchIds) {
      const normalizedBatchSelection = await normalizeStudentBatchIds(updates.batchIds, {
      
        fallbackCourseId: existingDoc.data()?.courseId || null,
      });
      updates.batchIds = normalizedBatchSelection.batchIds;
      updates.courseId = normalizedBatchSelection.courseId || null;
    }
    await db.collection('users').doc(req.params.id).update(updates);

    const doc  = await db.collection('users').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Student not found after update' });
    const data     = doc.data();
    const subjects = await resolveSubjects(data.courseId);
    const course   = await resolveCourse(data.courseId);
    const batches  = await resolveBatchDetails(data.batchIds);
    res.json({ id: doc.id, ...data, subjects, course, batches, message: 'Student updated' });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// ── POST /api/students/:id/assign-batch ───────────────────────────────────────
router.post('/:id/assign-batch', authenticate, requireRole('super_admin', 'admin', 'accountant', 'coach'), async (req, res) => {
  try {
    const { batchIds: requestedBatchIds } = z.object({ batchIds: z.array(z.string()).min(1) }).parse(req.body);

    const doc = await db.collection('users').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: 'Student not found.' });
    const data = doc.data();
    const normalizedBatchSelection = await normalizeStudentBatchIds(requestedBatchIds, {
      fallbackCourseId: data.courseId || null,
    });
    const batchIds = normalizedBatchSelection.batchIds;

    if (req.user.role === 'coach') {
      const currentBatchIds = data.batchIds || [];
      const currentHiddenBatchIds = await getHiddenCoachBatchIdsForStudent(currentBatchIds);
      const nextHiddenBatchIds = await getHiddenCoachBatchIdsForStudent(batchIds);
      if (
        currentBatchIds.some((batchId) => currentHiddenBatchIds.has(batchId)) ||
        batchIds.some((batchId) => nextHiddenBatchIds.has(batchId))
      ) {
        return res.status(403).json({ error: 'Forbidden: you cannot assign students to Sisepsolutions' });
      }
    }

    await doc.ref.update({ batchIds, courseId: normalizedBatchSelection.courseId || data.courseId || null });

    if (batchIds.length > 0) {
      const bDoc = await db.collection('batches').doc(batchIds[0]).get();
      const batchName  = bDoc.exists ? bDoc.data()?.name : '';
      const courseName = normalizedBatchSelection.courseName || '';
      sendBatchAssignedEmail(data.email, data.name, batchName, courseName).catch(() => null);
    }

    res.json({ message: 'Batch assigned successfully.' });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors[0]?.message });
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// ── DELETE /api/students/:id ──────────────────────────────────────────────────
router.delete('/:id', authenticate, requireRole('super_admin', 'admin', 'accountant', 'coach'), async (req, res) => {
  try {
    const studentDoc = await db.collection('users').doc(req.params.id).get();
    if (!studentDoc.exists) return res.status(404).json({ error: 'Student not found' });

    if (req.user.role === 'coach') {
      const studentBatchIds = studentDoc.data()?.batchIds || [];
      const hiddenBatchIds = await getHiddenCoachBatchIdsForStudent(studentBatchIds);
      if (studentBatchIds.some((batchId) => hiddenBatchIds.has(batchId))) {
        return res.status(403).json({ error: 'Forbidden: you cannot delete students from Sisepsolutions' });
      }
    }

    await auth.deleteUser(req.params.id);
    await db.collection('users').doc(req.params.id).delete();
    res.json({ message: 'Student deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;