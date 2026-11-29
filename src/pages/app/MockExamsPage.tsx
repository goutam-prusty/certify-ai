import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Loader2,
  Play,
  ShieldCheck,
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
import { QuestionInteractive, QuestionSourceBadge } from '../../components/QuestionInteractive';
import { useAuth } from '../../contexts/AuthContext';
import { useChartTheme } from '../../contexts/ThemeContext';
import {
  isVerifiedLibraryQuestion,
  selectBlueprintWeightedQuestions,
  validateQuestionAnswer,
} from '../../lib/questionEngine';
import { apiService } from '../../services/api';
import {
  fetchMockExamsByCertification,
  fetchQuestionsByCertification,
  fetchUserExamAttempts,
  saveExamAttempt,
} from '../../services/firestoreService';
import type { ExamAttempt, MockExam, Question } from '../../types/models';

export default function MockExamsPage() {
  const {
    firebaseUser,
    activeCertification,
    refreshUserData,
  } = useAuth();
  const chartTheme = useChartTheme();

  const [exams, setExams] = useState<MockExam[]>([]);
  const [questionMap, setQuestionMap] = useState<Record<string, Question>>({});
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Active timed exam state
  const [phase, setPhase] = useState<'lobby' | 'exam' | 'results'>('lobby');
  const [activeExam, setActiveExam] = useState<MockExam | null>(null);
  const [examQuestions, setExamQuestions] = useState<Question[]>([]);
  const [sessionToken, setSessionToken] = useState('');
  const [expiresAtMs, setExpiresAtMs] = useState<number>(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [flaggedIds, setFlaggedIds] = useState<Set<string>>(new Set());
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [startingExamId, setStartingExamId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Results state
  const [lastResult, setLastResult] = useState<{
    attempt: ExamAttempt;
    questions: Question[];
    timedOut: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!firebaseUser || !activeCertification) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [mockList, qs, pastAttempts] = await Promise.all([
          fetchMockExamsByCertification(activeCertification.certificationId),
          fetchQuestionsByCertification(activeCertification.certificationId),
          fetchUserExamAttempts(firebaseUser.uid, activeCertification.certificationId),
        ]);
        if (!active) return;
        const map: Record<string, Question> = {};
        for (const q of qs) map[q.questionId] = q;
        setExams(mockList);
        setQuestionMap(map);
        setAttempts(pastAttempts);
      } catch (err) {
        console.error('Failed loading mock exams:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, activeCertification]);

  const handleFinalizeSubmit = useCallback(async () => {
    if (!activeExam || !activeCertification || !firebaseUser || submitting) return;
    setSubmitting(true);
    setShowConfirmSubmit(false);
    setErrorMsg('');
    try {
      const graded = await apiService.submitMockExam({
        sessionToken,
        examId: activeExam.examId,
        certificationId: activeCertification.certificationId,
        passingThreshold: activeExam.passingThreshold || activeCertification.passingThreshold || 72,
        domains: activeCertification.domains,
        questions: examQuestions.map((q) => ({
          questionId: q.questionId,
          domainId: q.domainId,
          questionType: q.questionType,
          correctAnswer: q.correctAnswer,
        })),
        answers,
      });

      const missedQuestions = examQuestions.filter(
        (q) => !validateQuestionAnswer(q, answers[q.questionId] || []),
      );

      const savedAttempt = await saveExamAttempt({
        userId: firebaseUser.uid,
        certification: activeCertification,
        examId: activeExam.examId,
        examTitle: activeExam.title,
        answers,
        score: graded.score,
        passed: graded.passed,
        domainScores: graded.domainScores,
        timeSpentSeconds: graded.timeSpentSeconds,
        startedAt: graded.startedAt,
        xpEarned: graded.xpEarned,
        missedQuestions,
      });

      setAttempts((prev) => [savedAttempt, ...prev]);
      setLastResult({
        attempt: savedAttempt,
        questions: examQuestions,
        timedOut: graded.timedOut,
      });
      setPhase('results');
      await refreshUserData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed submitting mock exam.');
    } finally {
      setSubmitting(false);
    }
  }, [
    activeExam,
    activeCertification,
    firebaseUser,
    submitting,
    sessionToken,
    examQuestions,
    answers,
    refreshUserData,
  ]);

  // Live server-anchored countdown timer
  useEffect(() => {
    if (phase !== 'exam' || !expiresAtMs) return;
    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
      setRemainingSeconds(rem);
      if (rem === 0) {
        window.clearInterval(id);
        void handleFinalizeSubmit();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, expiresAtMs, handleFinalizeSubmit]);

  async function handleStartExam(exam: MockExam) {
    if (!activeCertification) return;
    setErrorMsg('');
    setStartingExamId(exam.examId);
    try {
      const resolvedQs = exam.questions
        .map((qId) => questionMap[qId])
        .filter((q): q is Question => Boolean(q));
      const finalQs =
        resolvedQs.length > 0 ? resolvedQs : Object.values(questionMap).slice(0, 15);
      if (finalQs.length === 0) {
        throw new Error('No published questions available for this certification yet.');
      }

      const startRes = await apiService.startMockExam({
        examId: exam.examId,
        certificationId: activeCertification.certificationId,
        durationMinutes: exam.duration,
      });

      const expMs = new Date(startRes.expiresAt).getTime();
      setActiveExam(exam);
      setExamQuestions(finalQs);
      setSessionToken(startRes.sessionToken);
      setExpiresAtMs(expMs);
      setRemainingSeconds(Math.max(1, Math.floor((expMs - Date.now()) / 1000)));
      setCurrentIdx(0);
      setAnswers({});
      setFlaggedIds(new Set());
      setShowConfirmSubmit(false);
      setPhase('exam');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start timed mock exam.');
    } finally {
      setStartingExamId(null);
    }
  }

  async function handleStartBlueprintLibraryMock() {
    if (!activeCertification) return;
    const allQuestions = Object.values(questionMap);
    const verified = allQuestions.filter(isVerifiedLibraryQuestion);
    const targetLen = Math.min(verified.length || allQuestions.length, 25);
    if (targetLen === 0) {
      setErrorMsg('No published questions available for this certification yet.');
      return;
    }
    const chosen = selectBlueprintWeightedQuestions(
      allQuestions,
      activeCertification,
      targetLen,
      { preferVerifiedOnly: verified.length > 0 },
    );
    const dynamicExam: MockExam = {
      examId: `blueprint_mock_${activeCertification.certificationId}`,
      certificationId: activeCertification.certificationId,
      title: `${activeCertification.examCode} Blueprint-Weighted Library Mock`,
      questions: chosen.map((q) => q.questionId),
      duration: Math.max(15, Math.round(chosen.length * 1.8)),
      passingThreshold: activeCertification.passingThreshold || 72,
      status: 'published',
    };
    await handleStartExam(dynamicExam);
  }

  const formatCountdown = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const answeredCount = useMemo(
    () => examQuestions.filter((q) => (answers[q.questionId] || []).length > 0).length,
    [examQuestions, answers],
  );
  const unansweredCount = examQuestions.length - answeredCount;

  const resultChartData = useMemo(() => {
    if (!lastResult) return [];
    return Object.values(lastResult.attempt.domainScores || {}).map((d) => ({
      name: d.domainName.length > 20 ? `${d.domainName.slice(0, 20)}…` : d.domainName,
      accuracy: d.accuracy,
    }));
  }, [lastResult]);

  if (loading) {
    return (
      <div className="flex min-h-[360px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
      </div>
    );
  }

  const activeQuestion = examQuestions[currentIdx];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {phase === 'lobby' && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
                Server-Verified Timed Simulator · {activeCertification?.examCode}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
                Full-Length Timed Mock Exams
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Distraction-free exam simulation with HMAC-signed server timing, review flagging, and post-exam domain diagnostics.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#111827] px-3.5 py-2 text-xs text-slate-300">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Passing Benchmark: <strong className="font-mono text-white">{activeCertification?.passingThreshold || 72}%</strong>
            </div>
          </div>

          {/* Available Mock Exams */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {Object.values(questionMap).filter(isVerifiedLibraryQuestion).length > 0 && (
              <div className="flex flex-col justify-between rounded-xl border border-emerald-500/30 bg-[#111827] p-6">
                <div>
                  <p className="font-mono text-xs text-emerald-400">
                    Dynamic Blueprint-Weighted ·{' '}
                    {Math.min(
                      Object.values(questionMap).filter(isVerifiedLibraryQuestion).length,
                      25,
                    )}{' '}
                    Verified Library Questions · Pass ≥{' '}
                    {activeCertification?.passingThreshold || 72}%
                  </p>
                  <h2 className="mt-2 font-display text-lg font-semibold text-white">
                    Blueprint-Weighted Library Mock Exam
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    Samples proportionally across all official exam domains exclusively from approved, verified library content (including newly imported Content Library questions).
                  </p>
                </div>
                <div className="mt-5">
                  <button
                    type="button"
                    disabled={startingExamId === `blueprint_mock_${activeCertification?.certificationId}`}
                    onClick={() => void handleStartBlueprintLibraryMock()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {startingExamId === `blueprint_mock_${activeCertification?.certificationId}` ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    Start Blueprint Library Mock
                  </button>
                </div>
              </div>
            )}
            {exams.map((exam) => (
              <div
                key={exam.examId}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#111827] p-6"
              >
                <div>
                  <p className="font-mono text-xs text-blue-400">
                    {exam.questions.length} Questions · {exam.duration} Minutes · Pass ≥{' '}
                    {exam.passingThreshold || activeCertification?.passingThreshold || 72}%
                  </p>
                  <h2 className="mt-2 font-display text-lg font-semibold text-white">
                    {exam.title}
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    Explanations are hidden during the exam to mirror official test-center conditions. Missed items automatically populate your flashcard review queue upon submission.
                  </p>
                </div>
                <div className="mt-5">
                  <button
                    type="button"
                    disabled={startingExamId === exam.examId}
                    onClick={() => handleStartExam(exam)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {startingExamId === exam.examId ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    Start Timed Simulation
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Past Attempts */}
          {attempts.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
              <h2 className="font-display text-base font-semibold text-white">
                Completed Mock Exam History
              </h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="pb-2.5 font-medium">Exam</th>
                      <th className="pb-2.5 font-medium">Score</th>
                      <th className="pb-2.5 font-medium">Outcome</th>
                      <th className="pb-2.5 font-medium">Time</th>
                      <th className="pb-2.5 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-slate-200">
                    {attempts.map((a) => (
                      <tr key={a.attemptId}>
                        <td className="py-3 font-medium">{a.examTitle || a.examId}</td>
                        <td className="py-3 font-mono font-bold tabular-nums">{a.score}%</td>
                        <td className="py-3">
                          <span className={a.passed ? 'text-emerald-400' : 'text-amber-400'}>
                            {a.passed ? 'Passed' : 'Below Pass Benchmark'}
                          </span>
                        </td>
                        <td className="py-3 font-mono text-slate-400">
                          {a.timeSpentSeconds
                            ? `${Math.max(1, Math.round(a.timeSpentSeconds / 60))}m`
                            : '—'}
                        </td>
                        <td className="py-3 text-slate-400">
                          {a.startedAt ? new Date(a.startedAt).toLocaleDateString() : 'Recent'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {phase === 'exam' && activeExam && activeQuestion && (
        <div className="space-y-5">
          {/* Distraction-free exam top bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-700 bg-[#111827] px-5 py-4">
            <div>
              <p className="text-xs text-slate-400">{activeExam.title}</p>
              <p className="font-mono text-sm font-bold text-white tabular-nums">
                Question {currentIdx + 1} of {examQuestions.length} · Answered {answeredCount} ·
                Flagged {flaggedIds.size}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <div
                className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-sm font-bold tabular-nums ${
                  remainingSeconds < 300
                    ? 'border-red-500/50 bg-red-950/40 text-red-300'
                    : 'border-slate-700 bg-slate-900 text-white'
                }`}
              >
                <Clock className="h-4 w-4 text-blue-400" />
                {formatCountdown(remainingSeconds)}
              </div>
              <button
                type="button"
                onClick={() => setShowConfirmSubmit(true)}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Submit Exam
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Main Question Panel */}
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-8 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-blue-400">
                  {activeCertification?.domains.find((d) => d.domainId === activeQuestion.domainId)
                    ?.name || activeQuestion.domainId}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setFlaggedIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(activeQuestion.questionId)) next.delete(activeQuestion.questionId);
                      else next.add(activeQuestion.questionId);
                      return next;
                    })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-medium ${
                    flaggedIds.has(activeQuestion.questionId)
                      ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                      : 'border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  {flaggedIds.has(activeQuestion.questionId) ? 'Flagged for Review' : 'Flag for Review'}
                </button>
              </div>

              <QuestionInteractive
                question={activeQuestion}
                selectedAnswer={answers[activeQuestion.questionId] || []}
                onChange={(next) =>
                  setAnswers((prev) => ({ ...prev, [activeQuestion.questionId]: next }))
                }
                revealed={false}
              />

              <div className="mt-6 flex items-center justify-between border-t border-slate-800 pt-4">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </button>
                <button
                  type="button"
                  disabled={currentIdx + 1 >= examQuestions.length}
                  onClick={() => setCurrentIdx((i) => Math.min(examQuestions.length - 1, i + 1))}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-35"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Question Navigation Grid */}
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 lg:col-span-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Question Navigator
              </h3>
              <div className="mt-4 grid grid-cols-5 gap-2">
                {examQuestions.map((q, idx) => {
                  const isCurrent = idx === currentIdx;
                  const isAnswered = (answers[q.questionId] || []).length > 0;
                  const isFlagged = flaggedIds.has(q.questionId);
                  return (
                    <button
                      key={q.questionId}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      className={`relative flex h-10 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors ${
                        isCurrent
                          ? 'border-blue-400 bg-blue-600 text-white'
                          : isAnswered
                            ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
                      }`}
                    >
                      {idx + 1}
                      {isFlagged && (
                        <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-400" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 space-y-1.5 border-t border-slate-800 pt-4 text-xs text-slate-400">
                <div className="flex justify-between">
                  <span>Answered</span>
                  <span className="font-mono text-emerald-400">{answeredCount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Unanswered</span>
                  <span className="font-mono text-slate-200">{unansweredCount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Flagged for review</span>
                  <span className="font-mono text-amber-400">{flaggedIds.size}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Unanswered Confirmation Modal */}
          {showConfirmSubmit && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
              <div className="w-full max-w-md rounded-xl border border-slate-700 bg-[#111827] p-6">
                <div className="flex items-center gap-2 text-amber-400">
                  <AlertTriangle className="h-5 w-5" />
                  <h3 className="font-display text-lg font-bold text-white">Submit Mock Exam?</h3>
                </div>
                <p className="mt-2 text-sm text-slate-300">
                  {unansweredCount > 0
                    ? `You still have ${unansweredCount} unanswered question${unansweredCount > 1 ? 's' : ''} and ${flaggedIds.size} flagged item${flaggedIds.size === 1 ? '' : 's'}. Unanswered questions are scored as incorrect.`
                    : `All ${examQuestions.length} questions have been answered. Ready to submit for server-verified grading?`}
                </p>
                <div className="mt-6 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowConfirmSubmit(false)}
                    className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
                  >
                    Return to Exam
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleFinalizeSubmit()}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Confirm & Grade Exam
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {phase === 'results' && lastResult && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p
                  className={`text-xs font-semibold uppercase tracking-wider ${
                    lastResult.attempt.passed ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {lastResult.attempt.passed
                    ? 'Passed Exam Benchmark'
                    : 'Below Passing Benchmark — Targeted Remediation Ready'}
                  {lastResult.timedOut ? ' · Time Limit Reached' : ''}
                </p>
                <h1 className="mt-1 font-display text-3xl font-bold text-white">
                  Mock Exam Score:{' '}
                  <span className="font-mono text-blue-400 tabular-nums">
                    {lastResult.attempt.score}%
                  </span>
                </h1>
                <p className="mt-1 text-sm text-slate-400">
                  Time elapsed:{' '}
                  <span className="font-mono text-slate-200">
                    {Math.max(1, Math.round((lastResult.attempt.timeSpentSeconds || 60) / 60))} min
                  </span>{' '}
                  · Missed items were automatically added to your spaced-repetition flashcards.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhase('lobby')}
                className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:text-white"
              >
                Back to Mock Lobby
              </button>
            </div>

            <div className="mt-6 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={resultChartData} margin={{ top: 8, right: 16, left: -16, bottom: 8 }}>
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
                  <Bar dataKey="accuracy" name="Domain %" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Full Post-Exam Question Explanation Review */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-[#111827] p-6">
            <h2 className="font-display text-base font-semibold text-white">
              Complete Question-by-Question Review
            </h2>
            {lastResult.questions.map((q, idx) => {
              const userAns = lastResult.attempt.answers[q.questionId] || [];
              const ok = validateQuestionAnswer(q, userAns);
              return (
                <div
                  key={q.questionId}
                  className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <QuestionSourceBadge question={q} />
                      <p className="font-semibold text-white">
                        {idx + 1}. {q.questionText}
                      </p>
                    </div>
                    {ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-red-400" />
                    )}
                  </div>
                  <p className="text-slate-400">
                    Your answer:{' '}
                    <span className={ok ? 'text-emerald-300' : 'text-red-300'}>
                      {userAns.length > 0 ? userAns.join(', ') : 'Unanswered'}
                    </span>{' '}
                    · Correct:{' '}
                    <span className="font-mono text-emerald-300">{q.correctAnswer.join(', ')}</span>
                  </p>
                  <p className="leading-relaxed text-slate-300">{q.explanations.correct}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
