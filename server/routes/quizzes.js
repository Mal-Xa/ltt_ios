const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { notifyNewQuiz } = require('../services/fcm');
const { sendQuizPublishedEmail } = require('../services/email');

const router = express.Router();
const QUIZ_EMAIL_DELAY_MS = 250;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getLatestSubmission(submissions) {
  return submissions.reduce((latest, submission) => {
    if (!latest) return submission;
    const latestAttempt = latest.attemptNumber || 1;
    const currentAttempt = submission.attemptNumber || 1;
    if (currentAttempt !== latestAttempt) {
      return currentAttempt > latestAttempt ? submission : latest;
    }
    return new Date(submission.submittedAt || 0).getTime() > new Date(latest.submittedAt || 0).getTime()
      ? submission
      : latest;
  }, null);
}

async function notifyBatchStudentsAboutQuiz(quiz) {
  const targetBatchIds = [...new Set((quiz.batchIds?.length ? quiz.batchIds : [quiz.batchId]).filter(Boolean))];
  if (!targetBatchIds.length) return;

  const batchDocs = await Promise.all(targetBatchIds.map((batchId) => db.collection('batches').doc(batchId).get()));
  const batchNames = batchDocs
    .filter((doc) => doc.exists)
    .map((doc) => doc.data()?.name || doc.id)
    .filter(Boolean);

  const studentSnaps = await Promise.all(
    targetBatchIds.map((batchId) =>
      db.collection('users')
        .where('role', '==', 'student')
        .where('batchIds', 'array-contains', batchId)
        .get(),
    ),
  );

  const studentsById = new Map();
  studentSnaps.forEach((snap) => {
    snap.docs.forEach((doc) => {
      studentsById.set(doc.id, { id: doc.id, ...doc.data() });
    });
  });
  const students = [...studentsById.values()];
  if (!students.length) return;
  const batchLabel = batchNames.length === 1 ? batchNames[0] : batchNames.length > 1 ? `${batchNames.length} batches` : '';

  const writeBatch = db.batch();
  const createdAt = new Date().toISOString();
  students.forEach((student) => {
    const ref = db.collection('notifications').doc();
    writeBatch.set(ref, {
      userId: student.id,
      title: 'New Quiz Available',
      message: `${quiz.title} has been published${batchLabel ? ` for ${batchLabel}` : ''}.`,
      type: 'quiz',
      time: createdAt,
      createdAt,
      read: false,
    });
  });
  await writeBatch.commit();

  for (const student of students) {
    if (!student.email) continue;

    await sendQuizPublishedEmail(
      student.email,
      student.name || 'Student',
      quiz.title,
      batchLabel,
      quiz.totalQuestions,
      quiz.duration,
    );

    await sleep(QUIZ_EMAIL_DELAY_MS);
  }

  await notifyNewQuiz({ batchId: quiz.batchId, batchIds: targetBatchIds, quizId: quiz.id, title: quiz.title });
}

async function resolveStudentBatchNames(studentData, quizData) {
  const studentBatchIds = studentData?.batchIds || [];
  const quizBatchIds = [...new Set((quizData?.batchIds?.length ? quizData.batchIds : [quizData?.batchId]).filter(Boolean))];
  const relevantBatchIds = studentBatchIds.filter((batchId) => quizBatchIds.includes(batchId));
  if (!relevantBatchIds.length) return [];

  const batchDocs = await Promise.all(relevantBatchIds.map((batchId) => db.collection('batches').doc(batchId).get()));
  return batchDocs
    .map((doc, index) => (doc.exists ? (doc.data()?.name || relevantBatchIds[index]) : relevantBatchIds[index]))
    .filter(Boolean);
}

const quizQuestionSchema = z.object({
  id: z.string(),
  type: z.enum(['multiple_choice', 'short_answer']).optional().default('multiple_choice'),
  question: z.string().min(1),
  imageUrl: z.string().optional(),
  options: z.array(z.string()).optional().default([]),
  correctAnswer: z.number().int().min(0).optional(),
  correctTextAnswer: z.string().optional(),
}).superRefine((question, ctx) => {
  if (question.type === 'short_answer') {
    if (!question.correctTextAnswer || !question.correctTextAnswer.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correctTextAnswer'],
        message: 'Short answer questions require a correct text answer',
      });
    }
    return;
  }
  if (!question.options || question.options.length < 2) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['options'],
      message: 'Multiple choice questions require at least 2 options',
    });
    return;
  }
  if (question.correctAnswer === undefined || question.correctAnswer < 0 || question.correctAnswer >= question.options.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['correctAnswer'],
      message: 'Correct answer index is invalid',
    });
  }
});

router.get('/', authenticate, async (req, res) => {
  try {
    if (req.user.role === 'student') {
      const uDoc     = await db.collection('users').doc(req.user.uid).get();
      const batchIds = uDoc.data()?.batchIds || [];
      if (!batchIds.length) return res.json([]);

      const [legacySnap, multiSnap] = await Promise.all([
        db.collection('quizzes').where('batchId', 'in', batchIds.slice(0, 30)).get(),
        db.collection('quizzes').where('batchIds', 'array-contains-any', batchIds.slice(0, 30)).get().catch(() => ({ docs: [] })),
      ]);

      const quizzesById = new Map();
      [...legacySnap.docs, ...multiSnap.docs].forEach((doc) => {
        quizzesById.set(doc.id, { id: doc.id, ...doc.data() });
      });
      const quizzes = [...quizzesById.values()];
      const subSnap     = await db.collection('quizSubmissions').where('studentId', '==', req.user.uid).get();
      const submissionsByQuiz = new Map();
      subSnap.docs.forEach((doc) => {
        const data = doc.data();
        const existing = submissionsByQuiz.get(data.quizId) || [];
        submissionsByQuiz.set(data.quizId, [...existing, data]);
      });
      return res.json(quizzes.map(q => ({
        ...q,
        completed: submissionsByQuiz.has(q.id),
        score: getLatestSubmission(submissionsByQuiz.get(q.id) || [])?.score,
      })));
    } else {
      let query = db.collection('quizzes');
      if (req.query.subjectId) query = query.where('subjectId', '==', req.query.subjectId);
      if (req.query.batchId) {
        const [legacySnap, multiSnap] = await Promise.all([
          query.where('batchId', '==', req.query.batchId).get(),
          db.collection('quizzes').where('batchIds', 'array-contains', req.query.batchId).get().catch(() => ({ docs: [] })),
        ]);
        const quizzesById = new Map();
        [...legacySnap.docs, ...multiSnap.docs].forEach((doc) => {
          quizzesById.set(doc.id, { id: doc.id, ...doc.data() });
        });
        return res.json([...quizzesById.values()]);
      }
      const snap   = await query.get();
      const quizzes = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      return res.json(quizzes);
    }
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireRole('coach', 'admin', 'super_admin'), async (req, res) => {
  try {
    const body = z.object({
      title: z.string().min(1),
      subject: z.string().optional().default(''),
      chapter: z.string().optional(),
      subjectId: z.string().optional().default(''),
      chapterId: z.string().optional().default(''),
      batchId: z.string().optional(),
      batchIds: z.array(z.string()).optional(),
      duration: z.string().optional(),
      durationMinutes: z.number().int().min(0).max(300).optional(),
      retakeable: z.boolean().optional(),
      description: z.string().optional(),
      questions: z.array(quizQuestionSchema).min(1),
    }).parse(req.body);
    const targetBatchIds = [...new Set((body.batchIds?.length ? body.batchIds : [body.batchId]).filter(Boolean))];
    if (!targetBatchIds.length) {
      return res.status(400).json({ error: 'At least one batch is required.' });
    }
    const parsedDuration = Number.parseInt((body.duration || '').replace(/\D/g, ''), 10);
    const hasExplicitDurationMinutes = typeof body.durationMinutes === 'number';
    const durationMinutes = hasExplicitDurationMinutes
      ? body.durationMinutes
      : (Number.isFinite(parsedDuration) && parsedDuration >= 0 ? parsedDuration : 10);
    const quizData = {
      ...body,
      durationMinutes,
      duration: durationMinutes === 0 ? 'No time limit' : `${durationMinutes} min`,
      totalQuestions: body.questions.length,
      retakeable: body.retakeable ?? true,
      batchId: targetBatchIds[0],
      batchIds: targetBatchIds,
      createdBy: req.user.uid,
      createdAt: new Date().toISOString(),
    };
    const ref      = db.collection('quizzes').doc();
    await ref.set(quizData);
    const createdQuiz = { id: ref.id, ...quizData };
    notifyBatchStudentsAboutQuiz(createdQuiz).catch((error) => {
      console.error('Quiz publish notification failed:', error.message);
    });
    res.status(201).json(createdQuiz);
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/results', authenticate, requireRole('coach', 'admin', 'super_admin'), async (req, res) => {
  try {
    const quizDoc = await db.collection('quizzes').doc(req.params.id).get();
    if (!quizDoc.exists) return res.status(404).json({ error: 'Quiz not found' });

    const quiz = { id: quizDoc.id, ...quizDoc.data() };

    const submissionSnap = await db.collection('quizSubmissions').where('quizId', '==', req.params.id).get();
    const latestByStudent = new Map();
    submissionSnap.docs.forEach((doc) => {
      const submission = { id: doc.id, ...doc.data() };
      const currentLatest = latestByStudent.get(submission.studentId);
      if (!currentLatest) {
        latestByStudent.set(submission.studentId, submission);
        return;
      }
      latestByStudent.set(submission.studentId, getLatestSubmission([currentLatest, submission]));
    });

    const studentIds = [...latestByStudent.keys()];
    const studentDocs = await Promise.all(studentIds.map((studentId) => db.collection('users').doc(studentId).get()));
    const studentNames = new Map(studentDocs
      .filter((doc) => doc.exists)
      .map((doc) => [doc.id, {
        name: doc.data()?.name || doc.data()?.displayName || doc.data()?.email || 'Unknown Student',
        studentId: doc.data()?.student_id || doc.id,
        batchNames: doc.data()?.batchIds || [],
        data: doc.data(),
      }]));

    const results = await Promise.all([...latestByStudent.values()]
      .map(async (submission) => {
        const studentMeta = studentNames.get(submission.studentId);
        const batchNames = studentMeta?.data ? await resolveStudentBatchNames(studentMeta.data, quiz) : [];
        return {
        id: submission.id,
        studentId: submission.studentId,
        studentName: studentMeta?.name || 'Unknown Student',
        studentRollId: studentMeta?.studentId || submission.studentId,
        batchNames,
        score: submission.score,
        correct: submission.correct,
        total: submission.total,
        submittedAt: submission.submittedAt,
        attemptNumber: submission.attemptNumber || 1,
      };
      }));
    const sortedResults = results
      .sort((a, b) => b.score - a.score || a.studentName.localeCompare(b.studentName));

    res.json(sortedResults);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', authenticate, requireRole('coach', 'admin', 'super_admin'), async (req, res) => {
  try {
    const quizRef = db.collection('quizzes').doc(req.params.id);
    const quizDoc = await quizRef.get();
    if (!quizDoc.exists) return res.status(404).json({ error: 'Quiz not found' });

    const quiz = { id: quizDoc.id, ...quizDoc.data() };
    const submissionsSnap = await db.collection('quizSubmissions').where('quizId', '==', req.params.id).get();
    const notificationsSnap = await db.collection('notifications').where('type', '==', 'quiz').get();

    const batch = db.batch();
    batch.delete(quizRef);
    submissionsSnap.docs.forEach((doc) => batch.delete(doc.ref));
    notificationsSnap.docs.forEach((doc) => {
      const data = doc.data();
      const message = String(data.message || '');
      if (message.includes(quiz.title)) batch.delete(doc.ref);
    });
    await batch.commit();

    res.json({ message: 'Quiz deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/submit', authenticate, requireRole('student'), async (req, res) => {
  try {
    const body = z.object({
      quizId: z.string(),
      answers: z.array(z.union([z.number(), z.string(), z.null()])),
    }).parse(req.body);

    const quizDoc = await db.collection('quizzes').doc(body.quizId).get();
    if (!quizDoc.exists) return res.status(404).json({ error: 'Quiz not found' });
    const quiz = quizDoc.data();

    const existing = await db.collection('quizSubmissions')
      .where('quizId', '==', body.quizId).where('studentId', '==', req.user.uid).get();
    const latestExisting = getLatestSubmission(existing.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
    if (latestExisting && quiz.retakeable === false) {
      return res.status(409).json({ message: 'Retakes are disabled for this quiz', id: latestExisting.id });
    }

    const questions = quiz.questions;
    let correct     = 0;
    questions.forEach((q, i) => {
      const answer = body.answers[i];
      const questionType = q.type || 'multiple_choice';
      if (questionType === 'short_answer') {
        if (typeof answer !== 'string') return;
        const expected = (q.correctTextAnswer || '').trim().toLowerCase();
        if (!expected) return;
        if (answer.trim().toLowerCase() === expected) correct++;
        return;
      }
      if (typeof answer === 'number' && answer === q.correctAnswer) correct++;
    });
    const score = Math.round((correct / questions.length) * 100);

    const submission = {
      quizId: body.quizId,
      studentId: req.user.uid,
      answers: body.answers,
      score,
      correct,
      total: questions.length,
      submittedAt: new Date().toISOString(),
      attemptNumber: (latestExisting?.attemptNumber || 0) + 1,
    };
    const ref = db.collection('quizSubmissions').doc();
    await ref.set(submission);
    res.status(201).json({ id: ref.id, ...submission });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
