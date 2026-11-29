import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Flag,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { QuestionInteractive } from '../../components/QuestionInteractive';
import { useAuth } from '../../contexts/AuthContext';
import {
  isVerifiedLibraryQuestion,
  selectBlueprintWeightedQuestions,
  SUPPORTED_QUESTION_TYPES,
  validateQuestionAnswer,
} from '../../lib/questionEngine';
import { apiService } from '../../services/api';
import {
  fetchQuestionsByCertification,
  fetchStudyMaterialsByCertification,
  fetchUserPracticeAttempts,
  logStudyActivityAndGamification,
  recalculateAndPersistReadiness,
  recordPracticeAttempt,
  togglePracticeBookmarkFlag,
} from '../../services/firestoreService';
import type {
  PracticeAttempt,
  Question,
  QuestionDifficulty,
  QuestionType,
  StudyMaterial,
} from '../../types/models';

export default function PracticePage() {
  const {
    firebaseUser,
    activeCertification,
    activeEnrollment,
    refreshUserData,
  } = useAuth();
  const [searchParams] = useSearchParams();

  const [questions, setQuestions] = useState<Question[]>([]);
  const [studyMaterials, setStudyMaterials] = useState<StudyMaterial[]>([]);
  const [history, setHistory] = useState<PracticeAttempt[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [scope, setScope] = useState<string>(searchParams.get('domain') || 'all');
  const [difficulty, setDifficulty] = useState<'All' | QuestionDifficulty>('All');
  const [format, setFormat] = useState<'All' | QuestionType>('All');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'verified' | 'ai'>('all');
  const [count, setCount] = useState<number>(10);
  const [searchQuery, setSearchQuery] = useState('');

  // Session state
  const [phase, setPhase] = useState<'configure' | 'session' | 'summary'>('configure');
  const [sessionQuestions, setSessionQuestions] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [currentAttemptId, setCurrentAttemptId] = useState<string | null>(null);
  const [bookmarked, setBookmarked] = useState(false);
  const [flagged, setFlagged] = useState(false);
  const [questionStartTime, setQuestionStartTime] = useState(Date.now());
  const [sessionStartTime, setSessionStartTime] = useState(Date.now());
  const [sessionResults, setSessionResults] = useState<
    { question: Question; isCorrect: boolean; timeSpent: number }[]
  >([]);

  // AI helpers
  const [aiBreakdown, setAiBreakdown] = useState<string>('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiGenBusy, setAiGenBusy] = useState(false);
  const [aiError, setAiError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      if (!firebaseUser || !activeCertification) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [qs, attempts, materials] = await Promise.all([
          fetchQuestionsByCertification(activeCertification.certificationId),
          fetchUserPracticeAttempts(firebaseUser.uid, activeCertification.certificationId),
          fetchStudyMaterialsByCertification(activeCertification.certificationId).catch(() => []),
        ]);
        if (!active) return;
        setQuestions(qs);
        setHistory(attempts);
        setStudyMaterials(materials);
      } catch (err) {
        console.error('Failed loading practice pool:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, activeCertification]);

  const weakestDomainIds = useMemo(() => {
    if (!activeCertification) return new Set<string>();
    const scores = activeEnrollment?.domainScores || {};
    const sorted = [...activeCertification.domains].sort(
      (a, b) => (scores[a.domainId]?.accuracy ?? 50) - (scores[b.domainId]?.accuracy ?? 50),
    );
    return new Set(sorted.slice(0, 2).map((d) => d.domainId));
  }, [activeCertification, activeEnrollment?.domainScores]);

  const incorrectQuestionIds = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const h of history) {
      map.set(h.questionId, h.isCorrect);
    }
    const wrong = new Set<string>();
    for (const [qId, ok] of map.entries()) {
      if (!ok) wrong.add(qId);
    }
    return wrong;
  }, [history]);

  const filteredPool = useMemo(() => {
    return questions.filter((q) => {
      if (scope === 'weakest' && !weakestDomainIds.has(q.domainId)) return false;
      if (scope === 'incorrect' && !incorrectQuestionIds.has(q.questionId)) return false;
      if (scope !== 'all' && scope !== 'weakest' && scope !== 'incorrect' && q.domainId !== scope) {
        return false;
      }
      if (difficulty !== 'All' && q.difficulty !== difficulty) return false;
      if (format !== 'All' && q.questionType !== format) return false;
      if (sourceFilter === 'verified' && !isVerifiedLibraryQuestion(q)) return false;
      if (sourceFilter === 'ai' && isVerifiedLibraryQuestion(q)) return false;
      if (searchQuery.trim()) {
        const term = searchQuery.toLowerCase();
        const hay = `${q.questionText} ${q.topicId} ${(q.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [questions, scope, difficulty, format, sourceFilter, searchQuery, weakestDomainIds, incorrectQuestionIds]);

  const verifiedCount = useMemo(
    () => filteredPool.filter(isVerifiedLibraryQuestion).length,
    [filteredPool],
  );

  function buildMaterialContext(domainId?: string): string | undefined {
    const matching = studyMaterials.filter((m) => !domainId || !m.domainId || m.domainId === domainId);
    const picked = (matching.length > 0 ? matching : studyMaterials).slice(0, 2);
    if (picked.length === 0) return undefined;
    return picked
      .map((m) => `[${m.title}]\n${m.content.slice(0, 1100)}`)
      .join('\n\n')
      .slice(0, 2400);
  }

  function startSession() {
    if (filteredPool.length === 0 || !activeCertification) return;
    const chosen = selectBlueprintWeightedQuestions(
      filteredPool,
      activeCertification,
      Math.min(filteredPool.length, Math.max(1, count)),
      {
        prioritizeWeakestDomainIds: Array.from(weakestDomainIds),
        preferVerifiedOnly: sourceFilter === 'verified',
      },
    );
    setSessionQuestions(chosen);
    setCurrentIndex(0);
    setSelectedAnswers([]);
    setSubmitted(false);
    setCurrentAttemptId(null);
    setBookmarked(false);
    setFlagged(false);
    setAiBreakdown('');
    setSessionResults([]);
    setQuestionStartTime(Date.now());
    setSessionStartTime(Date.now());
    setPhase('session');
  }

  async function handleGenerateAiQuestions() {
    if (!activeCertification) return;
    setAiError('');
    setAiGenBusy(true);
    try {
      const targetDom =
        activeCertification.domains.find((d) => d.domainId === scope) ||
        activeCertification.domains[0];
      const res = await apiService.generateQuestions({
        certificationId: activeCertification.certificationId,
        certificationName: activeCertification.name,
        examCode: activeCertification.examCode,
        domainId: targetDom.domainId,
        domainName: targetDom.name,
        topic: targetDom.topics[0] || targetDom.name,
        difficulty: difficulty === 'All' ? 'Medium' : difficulty,
        count: 5,
        studyMaterialContext: buildMaterialContext(targetDom.domainId),
      });
      const built: Question[] = res.questions.map((q, idx) => ({
        ...q,
        questionId: `ai_prac_${Date.now()}_${idx}`,
      }));
      setQuestions((prev) => [...built, ...prev]);
      setSessionQuestions(built);
      setCurrentIndex(0);
      setSelectedAnswers([]);
      setSubmitted(false);
      setCurrentAttemptId(null);
      setBookmarked(false);
      setFlagged(false);
      setAiBreakdown('');
      setSessionResults([]);
      setQuestionStartTime(Date.now());
      setSessionStartTime(Date.now());
      setPhase('session');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI practice questions.');
    } finally {
      setAiGenBusy(false);
    }
  }

  const currentQuestion = sessionQuestions[currentIndex] || null;

  async function handleSubmit() {
    if (!currentQuestion || !firebaseUser || !activeCertification || selectedAnswers.length === 0) {
      return;
    }
    const isCorrect = validateQuestionAnswer(currentQuestion, selectedAnswers);

    const spent = Math.max(1, Math.round((Date.now() - questionStartTime) / 1000));
    setSubmitted(true);
    setSessionResults((prev) => [...prev, { question: currentQuestion, isCorrect, timeSpent: spent }]);

    try {
      const attempt = await recordPracticeAttempt({
        userId: firebaseUser.uid,
        certification: activeCertification,
        question: currentQuestion,
        selectedAnswer: selectedAnswers,
        isCorrect,
        timeSpent: spent,
        bookmarked,
        flagged,
      });
      setCurrentAttemptId(attempt.attemptId);
      setHistory((prev) => [attempt, ...prev]);
    } catch (err) {
      console.error('Failed recording practice attempt:', err);
    }
  }

  async function handleToggleFlag(kind: 'bookmarked' | 'flagged') {
    const nextVal = kind === 'bookmarked' ? !bookmarked : !flagged;
    if (kind === 'bookmarked') setBookmarked(nextVal);
    else setFlagged(nextVal);
    if (currentAttemptId) {
      await togglePracticeBookmarkFlag(currentAttemptId, { [kind]: nextVal }).catch(() => {});
    }
  }

  async function handleAskDeepBreakdown() {
    if (!activeCertification || !currentQuestion) return;
    setAiBusy(true);
    setAiError('');
    try {
      const res = await apiService.explainConcept({
        certificationId: activeCertification.certificationId,
        certificationName: activeCertification.name,
        topic: currentQuestion.topicId,
        mode: 'deep_question_breakdown',
        contextText: `Question: ${currentQuestion.questionText}\nCorrect: ${currentQuestion.correctAnswer.join(', ')}\nBase Explanation: ${currentQuestion.explanations.correct}`,
      });
      setAiBreakdown(res.explanation);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to fetch AI breakdown.');
    } finally {
      setAiBusy(false);
    }
  }

  async function handleNext() {
    if (currentIndex + 1 < sessionQuestions.length) {
      setCurrentIndex((i) => i + 1);
      setSelectedAnswers([]);
      setSubmitted(false);
      setCurrentAttemptId(null);
      setBookmarked(false);
      setFlagged(false);
      setAiBreakdown('');
      setQuestionStartTime(Date.now());
      return;
    }

    // Complete session: log activity + XP + recalculate readiness
    if (firebaseUser && activeCertification) {
      const totalMins = Math.max(1, Math.round((Date.now() - sessionStartTime) / 60000));
      const correctCount = sessionResults.filter((r) => r.isCorrect).length;
      const xp = correctCount * 15 + sessionResults.length * 5;
      await logStudyActivityAndGamification({
        userId: firebaseUser.uid,
        certificationId: activeCertification.certificationId,
        activityType: 'practice',
        duration: totalMins,
        xpEarned: xp,
      });
      await recalculateAndPersistReadiness(firebaseUser.uid, activeCertification);
      await refreshUserData();
    }
    setPhase('summary');
  }

  if (loading) {
    return (
      <div className="flex min-h-[360px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {phase === 'configure' && (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
                Practice Question Engine · {activeCertification?.examCode}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
                Targeted Practice
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Drill specific domains, weakest topics, or previously missed items with option-by-option explanations.
              </p>
            </div>
          </div>

          {aiError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{aiError}</span>
            </div>
          )}

          {/* Filter Config Card */}
          <div className="space-y-5 rounded-xl border border-slate-800 bg-[#111827] p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-medium text-slate-400">Practice Scope</label>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                >
                  <option value="all">All Domains ({questions.length})</option>
                  <option value="weakest">Weakest Domains</option>
                  <option value="incorrect">
                    Previously Incorrect ({incorrectQuestionIds.size})
                  </option>
                  {(activeCertification?.domains || []).map((d) => (
                    <option key={d.domainId} value={d.domainId}>
                      {d.name} ({d.weight}%)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400">Difficulty</label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as 'All' | QuestionDifficulty)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                >
                  <option value="All">All Difficulties</option>
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400">Question Format</label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as 'All' | QuestionType)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                >
                  <option value="All">All 8 Formats</option>
                  {SUPPORTED_QUESTION_TYPES.map((qt) => (
                    <option key={qt.value} value={qt.value}>
                      {qt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400">Session Length</label>
                <select
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                >
                  {[5, 10, 15, 20].map((n) => (
                    <option key={n} value={n}>
                      {n} Questions
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="relative sm:col-span-8">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by keyword or topic (e.g., Bedrock, IAM, VPC, Terraform state, tool_use)..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-9 pr-4 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-4">
                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value as 'all' | 'verified' | 'ai')}
                  aria-label="Question source filter"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                >
                  <option value="all">Source: Verified Library First</option>
                  <option value="verified">Verified Library Only</option>
                  <option value="ai">AI-Generated Practice Only</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-4">
              <p className="text-xs text-slate-400">
                Matching pool:{' '}
                <span className="font-mono font-bold text-white tabular-nums">
                  {filteredPool.length}
                </span>{' '}
                questions ({verifiedCount} verified library)
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleGenerateAiQuestions}
                  disabled={aiGenBusy}
                  className="inline-flex items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-950/30 px-4 py-2.5 text-xs font-semibold text-blue-300 hover:bg-blue-950/50 disabled:opacity-50"
                >
                  {aiGenBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Generate 5 Fresh AI Questions
                </button>
                <button
                  type="button"
                  onClick={startSession}
                  disabled={filteredPool.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
                >
                  <Play className="h-4 w-4" />
                  Start Practice Set
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {phase === 'session' && currentQuestion && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] px-5 py-3.5">
            <div className="flex items-center gap-3">
              <span className="font-mono text-sm font-bold text-white tabular-nums">
                Question {currentIndex + 1} / {sessionQuestions.length}
              </span>
              <span className="text-xs text-slate-400">
                · {currentQuestion.difficulty} · {currentQuestion.topicId}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleToggleFlag('bookmarked')}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs ${
                  bookmarked
                    ? 'border-blue-500 bg-blue-500/15 text-blue-300'
                    : 'border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" />
                Save
              </button>
              <button
                type="button"
                onClick={() => handleToggleFlag('flagged')}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs ${
                  flagged
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
                Flag
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
            <p className="text-xs font-medium text-blue-400">
              {activeCertification?.domains.find((d) => d.domainId === currentQuestion.domainId)
                ?.name || currentQuestion.domainId}
            </p>
            <QuestionInteractive
              question={currentQuestion}
              selectedAnswer={selectedAnswers}
              onChange={setSelectedAnswers}
              revealed={submitted}
            />

            {submitted && (
              <div className="mt-5 space-y-3 rounded-lg border border-slate-700 bg-slate-900/80 p-4">
                <p className="text-sm font-semibold text-white">
                  {sessionResults[sessionResults.length - 1]?.isCorrect
                    ? 'Correct!'
                    : 'Incorrect — Automatically added to your spaced-repetition flashcard queue.'}
                </p>
                <p className="text-xs leading-relaxed text-slate-300">
                  {currentQuestion.explanations.correct}
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={handleAskDeepBreakdown}
                    disabled={aiBusy}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300 disabled:opacity-50"
                  >
                    {aiBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Ask AI for Deep Architectural Breakdown
                  </button>
                </div>
                {aiBreakdown && (
                  <div className="rounded-lg border border-blue-500/30 bg-blue-950/20 p-3 text-xs leading-relaxed text-slate-200 whitespace-pre-line">
                    {aiBreakdown}
                  </div>
                )}
              </div>
            )}

            <div className="mt-6 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setPhase('configure')}
                className="text-xs font-medium text-slate-400 hover:text-white"
              >
                Exit Practice Set
              </button>
              {!submitted ? (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={selectedAnswers.length === 0}
                  className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
                >
                  Submit Answer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
                >
                  {currentIndex + 1 < sessionQuestions.length ? (
                    <>
                      Next Question <ArrowRight className="h-4 w-4" />
                    </>
                  ) : (
                    'Finish Practice Set'
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {phase === 'summary' && (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 sm:p-8 space-y-6">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-emerald-400">
              Practice Session Complete · Readiness Recalculated
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
              {sessionResults.filter((r) => r.isCorrect).length} / {sessionResults.length} Correct (
              {sessionResults.length > 0
                ? Math.round(
                    (sessionResults.filter((r) => r.isCorrect).length / sessionResults.length) * 100,
                  )
                : 0}
              %)
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {sessionResults.filter((r) => !r.isCorrect).length} missed questions were automatically turned into flashcards in your review queue.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-white">Question Review</h2>
            {sessionResults.map((res, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 text-xs"
              >
                <div>
                  <p className="font-medium text-slate-100">
                    {idx + 1}. {res.question.questionText}
                  </p>
                  <p className="mt-1 text-slate-400">
                    {res.question.topicId} · {res.timeSpent}s
                  </p>
                </div>
                <span
                  className={`shrink-0 font-semibold ${
                    res.isCorrect ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {res.isCorrect ? 'Correct' : 'Missed → Flashcard'}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setPhase('configure')}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
            >
              <RotateCcw className="h-4 w-4" />
              New Practice Set
            </button>
            <Link
              to="/app/flashcards"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-600"
            >
              <Layers className="h-4 w-4 text-amber-400" />
              Review Missed Flashcards
            </Link>
            <Link
              to="/app/dashboard"
              className="text-sm font-medium text-slate-400 hover:text-white"
            >
              Return to Dashboard
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
