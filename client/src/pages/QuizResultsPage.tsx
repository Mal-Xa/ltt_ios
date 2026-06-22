import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, FileText, Trophy } from 'lucide-react';
import { api } from '@/services/api';
import type { QuizResultSummary } from '@/types';

export default function QuizResultsPage() {
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const location = useLocation();
  const quizTitle = (location.state as { quizTitle?: string } | null)?.quizTitle || 'Quiz Results';

  const [results, setResults] = useState<QuizResultSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [batchFilter, setBatchFilter] = useState('all');

  useEffect(() => {
    if (!id) {
      setError('Quiz not found');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    api.getQuizResults(id)
      .then((data) => setResults(data as QuizResultSummary[]))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load results'))
      .finally(() => setLoading(false));
  }, [id]);

  const batchOptions = useMemo(() => {
    return [...new Set(results.flatMap((item) => item.batchNames || []).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }),
    );
  }, [results]);

  const filteredResults = useMemo(() => {
    if (batchFilter === 'all') return results;
    return results.filter((item) => (item.batchNames || []).includes(batchFilter));
  }, [batchFilter, results]);

  const averageScore = useMemo(() => {
    if (!filteredResults.length) return 0;
    return Math.round(filteredResults.reduce((sum, item) => sum + item.score, 0) / filteredResults.length);
  }, [filteredResults]);

  return (
    <div className="space-y-6">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .print-area, .print-area * { visibility: visible; }
          .print-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            padding: 24px;
            background: white;
          }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="no-print flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{quizTitle}</h1>
          <p className="text-sm text-muted-foreground">Student names, batch, student IDs, and latest marks.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="all">All batches</option>
            {batchOptions.map((batchName) => (
              <option key={batchName} value={batchName}>{batchName}</option>
            ))}
          </select>
          <button
            onClick={() => navigate('/quizzes')}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            <Download className="h-4 w-4" /> Export PDF
          </button>
        </div>
      </div>

      <div className="print-area space-y-6">
        <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-card">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Quiz Results</p>
              <h2 className="text-xl font-bold text-foreground mt-1">{quizTitle}</h2>
              <p className="text-sm text-muted-foreground mt-1">Generated on {new Date().toLocaleString()}</p>
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-primary">
              <Trophy className="h-4 w-4" />
              <span className="text-sm font-semibold">Average score: {averageScore}%</span>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-border/70 bg-card p-6 text-sm text-muted-foreground">Loading results...</div>
        ) : error ? (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">{error}</div>
        ) : filteredResults.length === 0 ? (
          <div className="rounded-2xl border border-border/70 bg-card p-10 text-center">
            <FileText className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-3 text-sm text-muted-foreground">No student results found for this batch filter.</p>
          </div>
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {filteredResults.map((item, index) => (
                <div key={item.id} className="rounded-2xl border border-border/70 bg-card p-4 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">#{index + 1}</p>
                      <p className="text-base font-semibold text-foreground">{item.studentName}</p>
                      <p className="text-xs text-muted-foreground">Batch</p>
                      <p className="text-sm font-medium text-foreground">{(item.batchNames || []).join(', ') || '—'}</p>
                      <p className="text-xs text-muted-foreground">Student ID</p>
                      <p className="text-sm font-medium text-foreground">{item.studentRollId || item.studentId}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-primary">{item.score}%</p>
                      <p className="text-xs text-muted-foreground">Marks</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden overflow-hidden rounded-2xl border border-border/70 bg-card shadow-card md:block">
              <div className="grid grid-cols-[72px_minmax(0,1.5fr)_minmax(0,1.4fr)_minmax(0,1fr)_120px] gap-3 border-b border-border bg-muted/40 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <span>#</span>
                <span>Name</span>
                <span>Batch</span>
                <span>Student ID</span>
                <span>Marks</span>
              </div>
              <div>
                {filteredResults.map((item, index) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-[72px_minmax(0,1.5fr)_minmax(0,1.4fr)_minmax(0,1fr)_120px] gap-3 border-b border-border/60 px-5 py-4 text-sm last:border-b-0"
                  >
                    <span className="font-semibold text-muted-foreground">{index + 1}</span>
                    <span className="font-semibold text-foreground">{item.studentName}</span>
                    <span className="font-medium text-foreground">{(item.batchNames || []).join(', ') || '—'}</span>
                    <span className="break-all font-medium text-foreground">{item.studentRollId || item.studentId}</span>
                    <span className="font-semibold text-primary">{item.score}%</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
