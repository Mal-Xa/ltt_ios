import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type { Quiz, QuizQuestion } from '@/types';
import {
  CheckCircle2,
  Circle,
  ArrowRight,
  RotateCcw,
  Trophy,
  Plus,
  Trash2,
  Save,
  Sparkles,
  GripVertical,
  ListChecks,
  Type,
  Loader2,
  BookOpen,
  Image,
  Clock3,
  Timer,
  XCircle,
  Eye,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useBackNavigationHandler } from '@/hooks/backNavigation';

type QuestionType = 'multiple_choice' | 'short_answer';

type BuilderQuestion = {
  id: string;
  question: string;
  type: QuestionType;
  options: string[];
  correctAnswer: number;
  correctTextAnswer: string;
  imageUrl: string;
};

type BuilderBatch = { id: string; name: string };
const ALL_BATCHES_VALUE = '__all_batches__';

type QuizReviewItem = {
  question: string;
  type: QuestionType;
  imageUrl: string;
  options: string[];
  userAnswer: number | string | null;
  correctAnswerIndex: number | null;
  correctTextAnswer: string;
  isCorrect: boolean;
};

type QuizSubmissionResult = {
  score: number;
  correctCount: number;
  totalQuestions: number;
  review: QuizReviewItem[];
};

const newQuestion = (): BuilderQuestion => ({
  id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  question: '',
  type: 'multiple_choice',
  options: ['', ''],
  correctAnswer: 0,
  correctTextAnswer: '',
  imageUrl: '',
});

function normalizeQuizQuestion(question: QuizQuestion): Required<Pick<QuizQuestion, 'question'>> & {
  type: QuestionType;
  options: string[];
  correctAnswer: number;
  correctTextAnswer: string;
  imageUrl: string;
} {
  const type = question.type === 'short_answer' ? 'short_answer' : 'multiple_choice';
  return {
    question: question.question,
    type,
    options: question.options ?? [],
    correctAnswer: typeof question.correctAnswer === 'number' ? question.correctAnswer : 0,
    correctTextAnswer: question.correctTextAnswer ?? '',
    imageUrl: question.imageUrl ?? '',
  };
}

function getQuizDurationMinutes(quiz: Quiz): number {
  const quizWithDuration = quiz as Quiz & { durationMinutes?: number };
  if (typeof quizWithDuration.durationMinutes === 'number' && quizWithDuration.durationMinutes >= 0) {
    return quizWithDuration.durationMinutes;
  }
  const parsed = Number.parseInt((quiz.duration ?? '').replace(/\D/g, ''), 10);
  if ((quiz.duration ?? '').trim().toLowerCase().includes('no time limit')) return 0;
  if ((quiz.duration ?? '').trim() === '0') return 0;
  if (Number.isFinite(parsed) && parsed === 0) return 0;
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return 10;
}

function formatSeconds(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getQuizSortTime(quiz: Quiz): number {
  const quizWithDates = quiz as Quiz & {
    createdAt?: string;
    updatedAt?: string;
    uploadedAt?: string;
  };
  const time = new Date(
    quizWithDates.createdAt ||
    quizWithDates.updatedAt ||
    quizWithDates.uploadedAt ||
    0,
  ).getTime();
  return Number.isFinite(time) ? time : 0;
}

function QuizBuilder({
  onCreated,
}: {
  onCreated: (quiz: Quiz) => void;
}) {
  const [batches, setBatches] = useState<BuilderBatch[]>([]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationMinutes, setDurationMinutes] = useState<number>(10);
  const [retakeable, setRetakeable] = useState(true);
  const [batchId, setBatchId] = useState('');
  const [questions, setQuestions] = useState<BuilderQuestion[]>([newQuestion()]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getBatches()
      .then((data) => setBatches((data as BuilderBatch[]) ?? []))
      .catch(() => {});
  }, []);

  const addQuestion = () => setQuestions((prev) => [...prev, newQuestion()]);
  const removeQuestion = (id: string) => setQuestions((prev) => prev.filter((q) => q.id !== id));

  const updateQuestion = (id: string, patch: Partial<BuilderQuestion>) => {
    setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  const addOption = (id: string) => {
    setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, options: [...q.options, ''] } : q)));
  };

  const removeOption = (id: string, optionIndex: number) => {
    setQuestions((prev) => prev.map((q) => {
      if (q.id !== id) return q;
      if (q.options.length <= 2) return q;
      const nextOptions = q.options.filter((_, i) => i !== optionIndex);
      const nextCorrect = q.correctAnswer >= nextOptions.length ? nextOptions.length - 1 : q.correctAnswer;
      return { ...q, options: nextOptions, correctAnswer: Math.max(nextCorrect, 0) };
    }));
  };

  const handleQuestionImageUpload = (questionId: string, file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      updateQuestion(questionId, { imageUrl: result });
    };
    reader.readAsDataURL(file);
  };

  const isValid = () => {
    if (!title.trim()) return 'Quiz title is required';
    if (!batchId) return 'Please choose a batch';
    if (batchId === ALL_BATCHES_VALUE && batches.length === 0) return 'No batches available';
    if (!Number.isFinite(durationMinutes) || durationMinutes < 0) return 'Duration cannot be negative';
    if (!questions.length) return 'Add at least one question';

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.question.trim()) return `Question ${i + 1} is empty`;
      if (q.type === 'multiple_choice') {
        const options = q.options.map((opt) => opt.trim()).filter(Boolean);
        if (options.length < 2) return `Question ${i + 1} needs at least 2 options`;
      } else if (!q.correctTextAnswer.trim()) {
        return `Question ${i + 1} needs a correct short answer`;
      }
    }

    return null;
  };

  const handleCreate = async () => {
    const validationError = isValid();
    if (validationError) {
      setError(validationError);
      return;
    }

    const payloadQuestions = questions.map((q) => {
      if (q.type === 'short_answer') {
        return {
          id: q.id,
          question: q.question.trim(),
          type: 'short_answer' as const,
          options: [],
          correctTextAnswer: q.correctTextAnswer.trim(),
          imageUrl: q.imageUrl || undefined,
        };
      }
      const cleanedOptions = q.options.map((opt) => opt.trim()).filter(Boolean);
      return {
        id: q.id,
        question: q.question.trim(),
        type: 'multiple_choice' as const,
        options: cleanedOptions,
        correctAnswer: Math.min(q.correctAnswer, cleanedOptions.length - 1),
        imageUrl: q.imageUrl || undefined,
      };
    });

    const basePayload = {
      title: title.trim(),
      description: description.trim() || undefined,
      durationMinutes,
      retakeable,
      questions: payloadQuestions,
    };

    setSaving(true);
    setError('');
    try {
      const targetBatchIds = batchId === ALL_BATCHES_VALUE
        ? batches.map((batch) => batch.id)
        : [batchId];

      const created = await api.createQuiz({
        ...basePayload,
        batchId: targetBatchIds[0],
        batchIds: targetBatchIds,
      }) as Quiz;

      onCreated(created);
      setTitle('');
      setDescription('');
      setDurationMinutes(10);
      setRetakeable(true);
      setBatchId('');
      setQuestions([newQuestion()]);
    } catch (e) {
      setError((e as Error).message ?? 'Failed to create quiz');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border/70 bg-card overflow-hidden shadow-card">
        <div className="gradient-primary px-5 py-4 text-primary-foreground">
          <div className="flex items-center gap-2 text-sm font-medium opacity-95">
            <Sparkles className="h-4 w-4" /> Quiz Builder
          </div>
          <h2 className="text-xl font-bold mt-1">Create Class Test</h2>
          <p className="text-xs opacity-90 mt-1">Multiple choice and short answer, with automatic scoring for students.</p>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Quiz title"
              className="px-3 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus-within:ring-2 focus-within:ring-primary/30">
              <Timer className="h-4 w-4 text-muted-foreground" />
              <input
                type="number"
                min={0}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Math.max(0, Number.parseInt(e.target.value || '0', 10)))}
                placeholder="Duration in minutes"
                className="w-full bg-transparent outline-none"
              />
            </label>
          </div>

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description (optional)"
            rows={2}
            className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <select
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              <option value="">Select batch</option>
              <option value={ALL_BATCHES_VALUE}>All Batches</option>
              {batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
            </select>
            <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-muted-foreground">
              <Clock3 className="h-4 w-4" />
              {durationMinutes === 0 ? '0 means no time limit' : 'Timer starts when student clicks Start Quiz'}
            </div>
          </div>

          <label className="inline-flex w-fit items-center gap-3 rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground">
            <button
              type="button"
              aria-pressed={retakeable}
              onClick={() => setRetakeable((prev) => !prev)}
              className={cn(
                'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                retakeable ? 'bg-primary' : 'bg-muted-foreground/30',
              )}
            >
              <span
                className={cn(
                  'inline-block h-5 w-5 rounded-full bg-white transition-transform',
                  retakeable ? 'translate-x-5' : 'translate-x-1',
                )}
              />
            </button>
            <span>
              Allow retakes
              <span className="ml-2 text-xs text-muted-foreground">
                {retakeable ? 'Students can retake this quiz.' : 'Only one submission allowed.'}
              </span>
            </span>
          </label>
        </div>
      </div>

      <div className="space-y-4">
        {questions.map((question, index) => (
          <div key={question.id} className="rounded-2xl border border-border/70 bg-card p-4 shadow-card">
            <div className="flex items-center gap-2">
              <GripVertical className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs font-semibold text-muted-foreground">Question {index + 1}</span>
              <div className="ml-auto flex items-center gap-2">
                <select
                  value={question.type}
                  onChange={(e) => {
                    const nextType = e.target.value as QuestionType;
                    updateQuestion(question.id, {
                      type: nextType,
                      correctAnswer: 0,
                      options: nextType === 'multiple_choice' ? (question.options.length >= 2 ? question.options : ['', '']) : question.options,
                    });
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs text-foreground"
                >
                  <option value="multiple_choice">Multiple choice</option>
                  <option value="short_answer">Short answer</option>
                </select>
                {questions.length > 1 && (
                  <button
                    onClick={() => removeQuestion(question.id)}
                    className="p-1.5 rounded-lg text-destructive hover:bg-destructive/10"
                    title="Delete question"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <input
                value={question.question}
                onChange={(e) => updateQuestion(question.id, { question: e.target.value })}
                placeholder="Type your question"
                className="flex-1 px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <label
                className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-red-200 bg-red-50 p-2 text-red-600 hover:bg-red-100 hover:text-red-700"
                title="Add question image"
              >
                <Image className="h-4 w-4" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleQuestionImageUpload(question.id, e.target.files?.[0] ?? null);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>
            {question.imageUrl && (
              <div className="mt-2 relative overflow-hidden rounded-lg border border-border/70 bg-muted/20 p-2">
                <img src={question.imageUrl} alt="Question diagram" className="max-h-64 w-full rounded object-contain" />
                <button
                  onClick={() => updateQuestion(question.id, { imageUrl: '' })}
                  className="absolute right-3 top-3 rounded-full bg-card/90 p-1 text-muted-foreground hover:text-destructive"
                  title="Remove image"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {question.type === 'multiple_choice' ? (
              <div className="mt-3 space-y-2">
                {question.options.map((option, optionIndex) => (
                  <div key={`${question.id}-option-${optionIndex}`} className="flex items-center gap-2">
                    <button
                      onClick={() => updateQuestion(question.id, { correctAnswer: optionIndex })}
                      className="shrink-0"
                      title="Set as correct answer"
                    >
                      {question.correctAnswer === optionIndex ? (
                        <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600" />
                      ) : (
                        <Circle className="h-4.5 w-4.5 text-muted-foreground" />
                      )}
                    </button>
                    <input
                      value={option}
                      onChange={(e) => {
                        const nextOptions = [...question.options];
                        nextOptions[optionIndex] = e.target.value;
                        updateQuestion(question.id, { options: nextOptions });
                      }}
                      placeholder={`Option ${optionIndex + 1}`}
                      className="flex-1 px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                    {question.options.length > 2 && (
                      <button
                        onClick={() => removeOption(question.id, optionIndex)}
                        className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        title="Remove option"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  onClick={() => addOption(question.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-muted text-foreground text-xs font-semibold hover:bg-muted/80"
                >
                  <Plus className="h-3.5 w-3.5" /> Add option
                </button>
                <p className="text-xs text-muted-foreground">Select the circle beside the correct option.</p>
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-muted px-2.5 py-1 rounded-full">
                  <Type className="h-3.5 w-3.5" /> Short answer grading
                </div>
                <input
                  value={question.correctTextAnswer}
                  onChange={(e) => updateQuestion(question.id, { correctTextAnswer: e.target.value })}
                  placeholder="Enter expected answer"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={addQuestion}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary/10 text-primary text-sm font-semibold hover:bg-primary/20"
        >
          <Plus className="h-4 w-4" /> Add question
        </button>

        <div className="ml-auto flex items-center gap-2">
          {error && <p className="text-xs text-destructive">{error}</p>}
          <button
            onClick={handleCreate}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? 'Publishing...' : 'Publish Quiz'}
          </button>
        </div>
      </div>
    </div>
  );
}

function QuizList({
  quizzes,
  onStart,
  onDelete,
}: {
  quizzes: Quiz[];
  onStart: (q: Quiz) => void;
  onDelete?: (quiz: Quiz) => void;
}) {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canViewResults = user?.role === 'coach' || user?.role === 'admin' || user?.role === 'super_admin';

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h2 className="text-lg md:text-xl font-bold text-foreground">Published Quizzes</h2>
        <p className="text-sm text-muted-foreground mt-0.5">Launch, retake, and track quick performance.</p>
      </div>
      {quizzes.length === 0 ? (
        <p className="text-muted-foreground">No quizzes available yet.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {quizzes.map(q => (
            <div key={q.id} className="bg-card rounded-xl p-5 shadow-card border border-border/50 hover:shadow-card-hover transition-all">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <h3 className="font-semibold text-foreground">{q.title}</h3>
                  <p className="text-sm text-muted-foreground">{q.subject}{q.chapter ? ` • ${q.chapter}` : ''}</p>
                </div>
                {q.completed && q.score !== undefined && (
                  <span className={cn(
                    'px-2 py-0.5 rounded-full text-xs font-semibold',
                    q.score >= 80 ? 'bg-success/10 text-success' : q.score >= 50 ? 'bg-warning/10 text-warning' : 'bg-live/10 text-live',
                  )}>
                    {q.score}%
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mb-3">{q.totalQuestions} questions • {q.duration}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => onStart(q)}
                  disabled={q.completed && q.retakeable === false}
                  className="flex-1 py-2 rounded-lg bg-primary/10 text-primary font-semibold text-sm hover:bg-primary/20 transition-colors disabled:opacity-50"
                >
                  {q.completed
                    ? (q.retakeable === false ? 'Retake Disabled' : 'Retake Quiz')
                    : 'Start Quiz'}
                </button>
                {canViewResults && (
                  <button
                    onClick={() => navigate(`/quizzes/${q.id}/results`, { state: { quizTitle: q.title } })}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <Eye className="h-4 w-4" /> Show Result
                  </button>
                )}
                {onDelete && (
                  <button
                    onClick={() => onDelete(q)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive hover:bg-destructive/20"
                  >
                    <Trash2 className="h-4 w-4" /> Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function buildQuizSubmissionResult(
  normalized: ReturnType<typeof normalizeQuizQuestion>[],
  answers: Array<number | string | null>,
): QuizSubmissionResult {
  let correctCount = 0;
  const review = normalized.map((q, i) => {
    const userAnswer = answers[i] ?? null;
    const isCorrect = q.type === 'short_answer'
      ? typeof userAnswer === 'string' && userAnswer.trim().toLowerCase() === q.correctTextAnswer.trim().toLowerCase()
      : typeof userAnswer === 'number' && userAnswer === q.correctAnswer;
    if (isCorrect) correctCount += 1;
    return {
      question: q.question,
      type: q.type,
      imageUrl: q.imageUrl,
      options: q.options,
      userAnswer,
      correctAnswerIndex: q.type === 'multiple_choice' ? q.correctAnswer : null,
      correctTextAnswer: q.correctTextAnswer,
      isCorrect,
    };
  });

  return {
    score: Math.round((correctCount / normalized.length) * 100),
    correctCount,
    totalQuestions: normalized.length,
    review,
  };
}

function QuizPlayer({ quiz, onFinish }: { quiz: Quiz; onFinish: (result: QuizSubmissionResult) => void }) {
  const normalized = useMemo(() => quiz.questions.map(normalizeQuizQuestion), [quiz.questions]);
  const durationMinutes = useMemo(() => getQuizDurationMinutes(quiz), [quiz]);
  const durationSeconds = useMemo(() => durationMinutes * 60, [durationMinutes]);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Array<number | string | null>>(new Array(normalized.length).fill(null));
  const [secondsLeft, setSecondsLeft] = useState(durationSeconds);
  const [submitting, setSubmitting] = useState(false);
  const submittedRef = useRef(false);

  const question = normalized[current];
  const isLast = current === normalized.length - 1;

  const selectOption = (idx: number) => {
    const next = [...answers];
    next[current] = idx;
    setAnswers(next);
  };

  const answerText = (value: string) => {
    const next = [...answers];
    next[current] = value;
    setAnswers(next);
  };

  const questionAnswered = question.type === 'short_answer'
    ? typeof answers[current] === 'string' && answers[current]!.trim().length > 0
    : typeof answers[current] === 'number';

  const submit = useCallback(async () => {
    if (submittedRef.current || submitting) return;
    submittedRef.current = true;
    setSubmitting(true);
    try {
      const result = await api.submitQuiz(quiz.id, answers) as { score?: number; correct?: number; total?: number };
      const reviewResult = buildQuizSubmissionResult(normalized, answers);
      onFinish({
        ...reviewResult,
        score: typeof result.score === 'number' ? result.score : reviewResult.score,
        correctCount: typeof result.correct === 'number' ? result.correct : reviewResult.correctCount,
        totalQuestions: typeof result.total === 'number' ? result.total : reviewResult.totalQuestions,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('Retakes are disabled')) {
        submittedRef.current = false;
        setSubmitting(false);
        window.alert('Retakes are disabled for this quiz.');
        return;
      }
      onFinish(buildQuizSubmissionResult(normalized, answers));
    } finally {
      setSubmitting(false);
    }
  }, [answers, normalized, onFinish, quiz.id, submitting]);

  useEffect(() => {
    setSecondsLeft(durationSeconds);
  }, [durationSeconds]);

  useEffect(() => {
    if (durationSeconds <= 0) return;
    if (submitting || submittedRef.current) return;
    if (secondsLeft <= 0) {
      void submit();
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(prev - 1, 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [durationSeconds, secondsLeft, submit, submitting]);

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-foreground">{quiz.title}</h2>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">{current + 1}/{normalized.length}</span>
          {durationSeconds > 0 ? (
            <span className={cn(
              'rounded-full px-2.5 py-1 text-xs font-semibold',
              secondsLeft <= 60 ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary',
            )}>
              {formatSeconds(secondsLeft)}
            </span>
          ) : (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
              No time limit
            </span>
          )}
        </div>
      </div>
      <div className="w-full bg-muted rounded-full h-1.5">
        <div className="h-full rounded-full gradient-primary transition-all" style={{ width: `${((current + 1) / normalized.length) * 100}%` }} />
      </div>
      <div className="bg-card rounded-xl p-6 shadow-card border border-border/50">
        <p className="text-lg font-bold text-foreground mb-2">{question.question}</p>
        {question.imageUrl && (
          <div className="mb-4 overflow-hidden rounded-lg border border-border/70 bg-muted/20 p-2">
            <img src={question.imageUrl} alt="Question diagram" className="max-h-72 w-full rounded object-contain" />
          </div>
        )}
        <p className="text-xs text-muted-foreground mb-5">
          {question.type === 'short_answer' ? 'Short answer question' : 'Multiple choice question'}
        </p>

        {question.type === 'short_answer' ? (
          <textarea
            value={typeof answers[current] === 'string' ? answers[current] : ''}
            onChange={(e) => answerText(e.target.value)}
            placeholder="Type your answer"
            rows={4}
            className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        ) : (
          <div className="space-y-3">
            {question.options.map((opt, i) => (
              <button
                key={i}
                onClick={() => selectOption(i)}
                className={cn(
                  'w-full flex items-center gap-3 p-4 rounded-lg border text-left transition-all text-sm',
                  answers[current] === i
                    ? 'border-primary bg-primary/5 text-foreground'
                    : 'border-border hover:border-primary/30 text-foreground',
                )}
              >
                {answers[current] === i
                  ? <CheckCircle2 className="h-5 w-5 text-primary shrink-0" />
                  : <Circle className="h-5 w-5 text-muted-foreground shrink-0" />}
                {opt}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex gap-3">
        {current > 0 && (
          <button onClick={() => setCurrent(current - 1)} className="px-6 py-2.5 rounded-lg bg-muted text-foreground font-medium text-sm hover:bg-muted/80 transition-colors">
            Previous
          </button>
        )}
        <div className="flex-1" />
        {isLast ? (
          <button
            onClick={submit}
            disabled={answers.some((a, i) => {
              const q = normalized[i];
              if (q.type === 'short_answer') return !(typeof a === 'string' && a.trim().length > 0);
              return typeof a !== 'number';
            }) || submitting}
            className="px-6 py-2.5 rounded-lg gradient-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit'}
          </button>
        ) : (
          <button
            onClick={() => setCurrent(current + 1)}
            disabled={!questionAnswered}
            className="flex items-center gap-1 px-6 py-2.5 rounded-lg gradient-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            Next <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function QuizResult({ result, onBack }: { result: QuizSubmissionResult; onBack: () => void }) {
  const { score, correctCount, totalQuestions, review } = result;

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-in py-8">
      <div className="text-center space-y-6">
        <div className="inline-flex h-20 w-20 rounded-full bg-primary/10 items-center justify-center">
          <Trophy className="h-10 w-10 text-primary" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-foreground">Quiz Complete!</h2>
          <p className="text-4xl font-bold text-primary mt-2">{score}%</p>
          <p className="text-sm text-muted-foreground mt-1">
            {correctCount} of {totalQuestions} answers correct
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            {score >= 80 ? 'Excellent work!' : score >= 50 ? 'Good effort!' : 'Keep practicing!'}
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {review.map((item, index) => (
          <div key={`${item.question}-${index}`} className="rounded-2xl border border-border/70 bg-card p-4 shadow-card">
            <div className="flex items-start gap-3">
              <div className={cn(
                'mt-0.5 rounded-full p-1.5',
                item.isCorrect ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive',
              )}>
                {item.isCorrect ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
              </div>
              <div className="flex-1 space-y-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Question {index + 1}</p>
                  <p className="text-sm font-semibold text-foreground">{item.question}</p>
                </div>
                {item.imageUrl && (
                  <div className="overflow-hidden rounded-lg border border-border/70 bg-muted/20 p-2">
                    <img src={item.imageUrl} alt="Question diagram" className="max-h-64 w-full rounded object-contain" />
                  </div>
                )}
                {item.type === 'multiple_choice' ? (
                  <div className="space-y-2">
                    {item.options.map((option, optionIndex) => {
                      const isUserChoice = item.userAnswer === optionIndex;
                      const isCorrectChoice = item.correctAnswerIndex === optionIndex;
                      return (
                        <div
                          key={`${item.question}-review-${optionIndex}`}
                          className={cn(
                            'rounded-lg border px-3 py-2 text-sm',
                            isCorrectChoice
                              ? 'border-success/30 bg-success/10 text-foreground'
                              : isUserChoice
                                ? 'border-destructive/30 bg-destructive/10 text-foreground'
                                : 'border-border/70 bg-background text-muted-foreground',
                          )}
                        >
                          {option}
                          {isCorrectChoice ? ' • Correct answer' : isUserChoice ? ' • Your answer' : ''}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-border/70 bg-background px-3 py-2 text-sm text-foreground">
                      <span className="block text-xs text-muted-foreground">Your answer</span>
                      {typeof item.userAnswer === 'string' && item.userAnswer.trim() ? item.userAnswer : 'No answer'}
                    </div>
                    <div className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-foreground">
                      <span className="block text-xs text-muted-foreground">Correct answer</span>
                      {item.correctTextAnswer}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <button onClick={onBack} className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-primary/10 text-primary font-semibold text-sm hover:bg-primary/20 transition-colors">
        <RotateCcw className="h-4 w-4" /> Back to Quizzes
      </button>
    </div>
  );
}

export default function QuizzesPage() {
  const { user } = useAuthStore();
  const canManage = user?.role === 'coach' || user?.role === 'admin' || user?.role === 'super_admin';

  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [result, setResult] = useState<QuizSubmissionResult | null>(null);

  const loadQuizzes = () => {
    setLoading(true);
    api.getQuizzes()
      .then((data) => setQuizzes(data as Quiz[]))
      .catch(() => setQuizzes([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadQuizzes();
  }, []);

  useBackNavigationHandler(() => {
    if (result !== null) {
      setResult(null);
      return true;
    }

    if (activeQuiz) {
      setActiveQuiz(null);
      return true;
    }

    return false;
  });

  const sortedQuizzes = useMemo(() => {
    if (canManage) return quizzes;

    return [...quizzes].sort((a, b) => {
      const timeDiff = getQuizSortTime(b) - getQuizSortTime(a);
      return timeDiff || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    });
  }, [canManage, quizzes]);

  const handleDeleteQuiz = async (quiz: Quiz) => {
    const confirmed = window.confirm(`Delete "${quiz.title}"? This will also remove its submissions.`);
    if (!confirmed) return;

    try {
      await api.deleteQuiz(quiz.id);
      setQuizzes((prev) => prev.filter((item) => item.id !== quiz.id));
      if (activeQuiz?.id === quiz.id) setActiveQuiz(null);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Failed to delete quiz');
    }
  };

  if (result !== null) {
    return <QuizResult result={result} onBack={() => { setActiveQuiz(null); setResult(null); loadQuizzes(); }} />;
  }

  if (activeQuiz) {
    return <QuizPlayer quiz={activeQuiz} onFinish={setResult} />;
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 rounded bg-muted animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[...Array(4)].map((_, i) => <div key={i} className="h-36 rounded-xl bg-muted animate-pulse" />)}
        </div>
      </div>
    );
  }

  if (!canManage) {
    return <QuizList quizzes={sortedQuizzes} onStart={setActiveQuiz} />;
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="rounded-2xl border border-border/70 bg-card p-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-foreground">Quiz Studio</h1>
            <p className="text-xs text-muted-foreground mt-1">Build and publish quizzes with instant auto-scoring.</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted px-3 py-1.5 rounded-full">
            <BookOpen className="h-3.5 w-3.5" /> {quizzes.length} published
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.2fr_0.8fr] gap-6">
        <QuizBuilder onCreated={(createdQuizzes) => {
          setQuizzes((prev) => [createdQuizzes, ...prev]);
        }} />
        <div className="space-y-4">
          <div className="rounded-2xl border border-border/70 bg-card p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ListChecks className="h-4 w-4 text-primary" /> Published quizzes
            </div>
            <p className="text-xs text-muted-foreground mt-1">Click to preview and play as a student.</p>
          </div>
          <QuizList quizzes={quizzes} onStart={setActiveQuiz} onDelete={handleDeleteQuiz} />
        </div>
      </div>
    </div>
  );
}
