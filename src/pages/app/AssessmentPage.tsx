import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  Target,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { QuestionInteractive } from '../../components/QuestionInteractive';
import { useAuth } from '../../contexts/AuthContext';
import { useChartTheme } from '../../contexts/ThemeContext';
import { isVerifiedLibraryQuestion, validateQuestionAnswer } from '../../lib/questionEngine';
import { selectNextAdaptiveQuestion } from '../../lib/readinessEngine';
import {
  fetchQuestionsByCertification,
  fetchUserAssessments,
  saveAssessmentResult,
} from '../../services/firestoreService';
import type {
  Assessment,
  AssessmentResponseItem,
  DomainPerformance,
  Question,
  QuestionDifficulty,
} from '../../types/models';

export default function AssessmentPage() {
  const { firebaseUser, activeCertification, refreshUserData } = useAuth();
  const chartTheme = useChartTheme();

  const [pool, setPool] = useState<Question[]>([]);
  const [pastAssessments, setPastAssessments] = useState<Assessment[]>([]);
  const [loading, setLoading] = useState(true);

  // Active diagnostic state
  const [phase, setPhase] = useState<'lobby' | 'active' | 'results'>('lobby');
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [answeredIds, setAnsweredIds] = useState<Set<string>>(new Set());
  const [domainStats, setDomainStats] = useState<
    Record<string, { attempted: number; correct: number }>
  >({});
  const [responses, setResponses] = useState<AssessmentResponseItem[]>([]);
  const [missedQuestions, setMissedQuestions] = useState<Question[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<string[]>([]);
  const [submittedCurrent, setSubmittedCurrent] = useState(false);
  const [lastWasCorrect, setLastWasCorrect] = useState<boolean | null>(null);
  const [lastDifficulty, setLastDifficulty] = useState<QuestionDifficulty>('Medium');

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [questionStartTime, setQuestionStartTime] = useState(Date.now());
  const [saving, setSaving] = useState(false);
  const [completedRecord, setCompletedRecord] = useState<Assessment | null>(null);

  const targetCount = Math.min(12, Math.max(4, pool.length));

  useEffect(() => {
    let active = true;
    async function load() {
      if (!firebaseUser || !activeCertification) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [qs, past] = await Promise.all([
          fetchQuestionsByCertification(activeCertification.certificationId),
          fetchUserAssessments(firebaseUser.uid, activeCertification.certificationId),
        ]);
        if (!active) return;
        const prioritized = [...qs].sort((a, b) => {
          const av = isVerifiedLibraryQuestion(a) ? 0 : 1;
          const bv = isVerifiedLibraryQuestion(b) ? 0 : 1;
          return av - bv;
        });
        setPool(prioritized);
        setPastAssessments(past);
      } catch (err) {
        console.error('Failed loading assessment pool:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, activeCertification]);

  useEffect(() => {
    if (phase !== 'active') return;
    const id = window.setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  function startAssessment() {
    if (!activeCertification || pool.length === 0) return;
    const initialStats: Record<string, { attempted: number; correct: number }> = {};
    for (const d of activeCertification.domains) {
      initialStats[d.domainId] = { attempted: 0, correct: 0 };
    }
    const first = selectNextAdaptiveQuestion(
      pool,
      new Set(),
      initialStats,
      activeCertification.domains,
      null,
      'Medium',
    );
    setAnsweredIds(new Set());
    setDomainStats(initialStats);
    setResponses([]);
    setMissedQuestions([]);
    setSelectedAnswers([]);
    setSubmittedCurrent(false);
    setLastWasCorrect(null);
    setLastDifficulty('Medium');
    setElapsedSeconds(0);
    setQuestionStartTime(Date.now());
    setCurrentQuestion(first);
    setCompletedRecord(null);
    setPhase('active');
  }

  function handleSubmitAnswer() {
    if (!currentQuestion || selectedAnswers.length === 0 || submittedCurrent) return;
    const isCorrect = validateQuestionAnswer(currentQuestion, selectedAnswers);

    const spent = Math.max(1, Math.round((Date.now() - questionStartTime) / 1000));
    const item: AssessmentResponseItem = {
      questionId: currentQuestion.questionId,
      domainId: currentQuestion.domainId,
      topicId: currentQuestion.topicId,
      difficulty: currentQuestion.difficulty,
      selectedAnswer: selectedAnswers,
      isCorrect,
      timeSpent: spent,
    };

    setResponses((prev) => [...prev, item]);
    if (!isCorrect) {
      setMissedQuestions((prev) => [...prev, currentQuestion]);
    }
    setAnsweredIds((prev) => {
      const next = new Set(prev);
      next.add(currentQuestion.questionId);
      return next;
    });
    setDomainStats((prev) => {
      const cur = prev[currentQuestion.domainId] || { attempted: 0, correct: 0 };
      return {
        ...prev,
        [currentQuestion.domainId]: {
          attempted: cur.attempted + 1,
          correct: cur.correct + (isCorrect ? 1 : 0),
        },
      };
    });
    setLastWasCorrect(isCorrect);
    setLastDifficulty(currentQuestion.difficulty);
    setSubmittedCurrent(true);
  }

  async function handleNextQuestion() {
    if (!activeCertification || !firebaseUser) return;
    if (responses.length >= targetCount) {
      await finishAssessment();
      return;
    }

    const nextQ = selectNextAdaptiveQuestion(
      pool,
      answeredIds,
      domainStats,
      activeCertification.domains,
      lastWasCorrect,
      lastDifficulty,
    );
    if (!nextQ) {
      await finishAssessment();
      return;
    }

    setCurrentQuestion(nextQ);
    setSelectedAnswers([]);
    setSubmittedCurrent(false);
    setQuestionStartTime(Date.now());
  }

  async function finishAssessment() {
    if (!activeCertification || !firebaseUser) return;
    setSaving(true);
    try {
      const domainScores: Record<string, DomainPerformance> = {};
      for (const d of activeCertification.domains) {
        const stat = domainStats[d.domainId] || { attempted: 0, correct: 0 };
        domainScores[d.domainId] = {
          domainId: d.domainId,
          domainName: d.name,
          weight: d.weight,
          attempted: stat.attempted,
          correct: stat.correct,
          accuracy: stat.attempted > 0 ? Math.round((stat.correct / stat.attempted) * 100) : 0,
        };
      }

      const correctTotal = responses.filter((r) => r.isCorrect).length;
      const overallScore =
        responses.length > 0 ? Math.round((correctTotal / responses.length) * 100) : 0;

      const sortedDomains = Object.values(domainScores).sort((a, b) => a.accuracy - b.accuracy);
      const weakestDomainId = sortedDomains[0]?.domainId || activeCertification.domains[0]?.domainId || '';
      const strongestDomainId =
        sortedDomains[sortedDomains.length - 1]?.domainId ||
        activeCertification.domains[0]?.domainId ||
        '';
      const recommendedStudyDays =
        overallScore >= 80 ? 14 : overallScore >= 60 ? 28 : 42;

      const saved = await saveAssessmentResult({
        userId: firebaseUser.uid,
        certification: activeCertification,
        responses,
        overallScore,
        domainScores,
        weakestDomainId,
        strongestDomainId,
        recommendedStudyDays,
        durationSeconds: Math.max(10, elapsedSeconds),
        missedQuestions,
      });

      setCompletedRecord(saved);
      setPastAssessments((prev) => [saved, ...prev]);
      setPhase('results');
      await refreshUserData();
    } catch (err) {
      console.error('Failed saving assessment:', err);
    } finally {
      setSaving(false);
    }
  }

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const resultsChartData = useMemo(() => {
    if (!completedRecord) return [];
    return Object.values(completedRecord.domainScores).map((d) => ({
      name: d.domainName.length > 22 ? `${d.domainName.slice(0, 22)}…` : d.domainName,
      fullName: d.domainName,
      accuracy: d.accuracy,
      weight: d.weight,
    }));
  }, [completedRecord]);

  if (loading) {
    return (
      <div className="flex min-h-[360px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {phase === 'lobby' && (
        <>
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 sm:p-8">
            <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
              Adaptive Diagnostic Engine · {activeCertification?.examCode}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
              Knowledge Assessment
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
              Our adaptive diagnostic samples across every official examination domain, dynamically increases or lowers question difficulty based on your answers, and allocates extra items to weak spots so your personalized study plan targets what matters most.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
                <p className="text-xs text-slate-400">Adaptive Items</p>
                <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                  {targetCount} questions
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
                <p className="text-xs text-slate-400">Blueprint Coverage</p>
                <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                  {activeCertification?.domains.length || 0} domains
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
                <p className="text-xs text-slate-400">Automatic Remediation</p>
                <p className="mt-1 text-sm font-semibold text-emerald-400">
                  Misses → Flashcards + Plan
                </p>
              </div>
            </div>

            <div className="mt-6">
              <button
                type="button"
                onClick={startAssessment}
                disabled={pool.length === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                Start Adaptive Assessment
              </button>
            </div>
          </div>

          {pastAssessments.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
              <h2 className="font-display text-base font-semibold text-white">
                Previous Diagnostic Assessments
              </h2>
              <div className="mt-4 divide-y divide-slate-800">
                {pastAssessments.map((a) => (
                  <div
                    key={a.assessmentId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-200">
                        Diagnostic Score:{' '}
                        <span className="font-mono font-bold text-blue-400">{a.overallScore}%</span>
                      </p>
                      <p className="text-xs text-slate-400">
                        {a.responses?.length || 0} questions · Recommended timeline:{' '}
                        {a.recommendedStudyDays || 28} days
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCompletedRecord(a);
                        setPhase('results');
                      }}
                      className="text-xs font-semibold text-blue-400 hover:text-blue-300"
                    >
                      View Report →
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {phase === 'active' && currentQuestion && (
        <div className="space-y-5">
          {/* Progress header */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="font-mono text-sm font-bold text-white tabular-nums">
                Question {Math.min(responses.length + (submittedCurrent ? 0 : 1), targetCount)} of{' '}
                {targetCount}
              </span>
              <span className="text-xs text-slate-400">
                · {currentQuestion.difficulty} · {currentQuestion.topicId}
              </span>
            </div>
            <div className="flex items-center gap-2 font-mono text-xs text-slate-300 tabular-nums">
              <Clock className="h-3.5 w-3.5 text-blue-400" />
              {formatTimer(elapsedSeconds)}
            </div>
          </div>

          {/* Progress bar */}
          <div className="h-2 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-blue-500 transition-all duration-300"
              style={{
                width: `${Math.round(
                  ((responses.length + (submittedCurrent ? 0 : 0.2)) / targetCount) * 100,
                )}%`,
              }}
            />
          </div>

          {/* Question card */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
            <p className="text-xs font-medium text-blue-400">
              {activeCertification?.domains.find((d) => d.domainId === currentQuestion.domainId)
                ?.name || currentQuestion.domainId}
            </p>
            <QuestionInteractive
              question={currentQuestion}
              selectedAnswer={selectedAnswers}
              onChange={setSelectedAnswers}
              revealed={submittedCurrent}
            />

            {submittedCurrent && (
              <div className="mt-5 rounded-lg border border-slate-700 bg-slate-900/90 p-4 text-sm">
                <p className="font-semibold text-white">
                  {lastWasCorrect ? 'Correct! Difficulty adapted upward.' : 'Incorrect — Added to your Flashcard Queue.'}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  {currentQuestion.explanations.correct}
                </p>
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-3">
              {!submittedCurrent ? (
                <button
                  type="button"
                  onClick={handleSubmitAnswer}
                  disabled={selectedAnswers.length === 0}
                  className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
                >
                  Submit Answer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleNextQuestion}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : responses.length >= targetCount ? (
                    'Finish & Generate Study Plan'
                  ) : (
                    <>
                      Next Adaptive Question <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {phase === 'results' && completedRecord && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-emerald-400">
                  Diagnostic Complete · Study Plan Updated
                </p>
                <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
                  Overall Assessment Score:{' '}
                  <span className="font-mono text-blue-400 tabular-nums">
                    {completedRecord.overallScore}%
                  </span>
                </h1>
                <p className="mt-1 text-sm text-slate-400">
                  Recommended study horizon:{' '}
                  <strong className="text-slate-200">
                    {completedRecord.recommendedStudyDays || 28} days
                  </strong>{' '}
                  · Missed questions were automatically saved as spaced-repetition flashcards.
                </p>
              </div>
              <button
                type="button"
                onClick={startAssessment}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retake Assessment
              </button>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/15 p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-emerald-400">
                  Strongest Domain
                </p>
                <p className="mt-1 font-display text-base font-semibold text-white">
                  {completedRecord.weakestDomainId &&
                  completedRecord.strongestDomainId &&
                  completedRecord.domainScores[completedRecord.strongestDomainId]
                    ? completedRecord.domainScores[completedRecord.strongestDomainId].domainName
                    : '—'}
                </p>
                <p className="mt-1 font-mono text-xs text-emerald-300">
                  {completedRecord.strongestDomainId &&
                  completedRecord.domainScores[completedRecord.strongestDomainId]
                    ? `${completedRecord.domainScores[completedRecord.strongestDomainId].accuracy}% accuracy`
                    : ''}
                </p>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-950/15 p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-amber-400">
                  Priority Domain to Improve First
                </p>
                <p className="mt-1 font-display text-base font-semibold text-white">
                  {completedRecord.weakestDomainId &&
                  completedRecord.domainScores[completedRecord.weakestDomainId]
                    ? completedRecord.domainScores[completedRecord.weakestDomainId].domainName
                    : '—'}
                </p>
                <p className="mt-1 font-mono text-xs text-amber-300">
                  {completedRecord.weakestDomainId &&
                  completedRecord.domainScores[completedRecord.weakestDomainId]
                    ? `${completedRecord.domainScores[completedRecord.weakestDomainId].accuracy}% accuracy · Weight ${completedRecord.domainScores[completedRecord.weakestDomainId].weight}%`
                    : ''}
                </p>
              </div>
            </div>

            {/* Domain Accuracy BarChart */}
            <div className="mt-6">
              <h2 className="text-sm font-semibold text-white">Domain Breakdown</h2>
              <div className="mt-3 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={resultsChartData} margin={{ top: 8, right: 16, left: -16, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
                    <XAxis dataKey="name" stroke={chartTheme.axis} fontSize={11} tickLine={false} />
                    <YAxis domain={[0, 100]} stroke={chartTheme.axis} fontSize={11} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: chartTheme.tooltipBg,
                        borderColor: chartTheme.tooltipBorder,
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                        color: chartTheme.tooltipText,
                      }}
                    />
                    <Bar dataKey="accuracy" name="Accuracy %" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Recommended Study Order */}
            <div className="mt-6 border-t border-slate-800 pt-5">
              <h2 className="text-sm font-semibold text-white">Recommended Study Order</h2>
              <ol className="mt-3 space-y-2 text-xs text-slate-300">
                {Object.values(completedRecord.domainScores)
                  .sort((a, b) => a.accuracy - a.weight * 0.25 - (b.accuracy - b.weight * 0.25))
                  .map((dom, idx) => (
                    <li
                      key={dom.domainId}
                      className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-2.5"
                    >
                      <span>
                        <strong className="font-mono text-blue-400">#{idx + 1}</strong> {dom.domainName}
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {dom.accuracy}% · Weight {dom.weight}%
                      </span>
                    </li>
                  ))}
              </ol>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to="/app/today"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
              >
                Start Personalized Daily Plan <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/app/flashcards"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-600"
              >
                <Layers className="h-4 w-4 text-amber-400" />
                Review Generated Flashcards
              </Link>
              <Link
                to="/app/practice"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-600"
              >
                <Target className="h-4 w-4 text-blue-400" />
                Practice Weak Domains
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
