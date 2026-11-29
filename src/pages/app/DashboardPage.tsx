import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Flame,
  Layers,
  Play,
  Sparkles,
  Target,
  TrendingUp,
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
import { useAuth } from '../../contexts/AuthContext';
import { DEMO_DASHBOARD_DATA } from '../../data/seedCatalog';
import { calculateReadinessScore } from '../../lib/readinessEngine';
import {
  fetchReadinessHistory,
  fetchTodayStudySession,
  fetchUserExamAttempts,
  fetchUserFlashcards,
  fetchUserPracticeAttempts,
  fetchUserStudyActivity,
  generateOrRefreshTodaySession,
} from '../../services/firestoreService';
import type {
  ExamAttempt,
  Flashcard,
  PracticeAttempt,
  ReadinessRecord,
  StudyActivity,
  StudySession,
} from '../../types/models';

function formatDuration(totalMinutes: number): string {
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

function CircularReadinessGauge({ score, status }: { score: number; status: string }) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 85
      ? '#10B981'
      : clamped >= 75
        ? '#3B82F6'
        : clamped >= 65
          ? '#60A5FA'
          : clamped >= 50
            ? '#F59E0B'
            : '#EF4444';

  return (
    <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
      <svg className="h-36 w-36 -rotate-90" viewBox="0 0 140 140">
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="#1F2937"
          strokeWidth="10"
        />
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-3xl font-bold tracking-tight text-white tabular-nums">
          {clamped}%
        </span>
        <span className="mt-0.5 max-w-[92px] text-[11px] font-medium leading-tight text-slate-400">
          {status}
        </span>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const {
    firebaseUser,
    profile,
    activeCertification,
    activeEnrollment,
    isEmailVerified,
  } = useAuth();

  const [demoPreview, setDemoPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [todaySession, setTodaySession] = useState<StudySession | null>(null);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [studyActivity, setStudyActivity] = useState<StudyActivity[]>([]);
  const [examAttempts, setExamAttempts] = useState<ExamAttempt[]>([]);
  const [practiceAttempts, setPracticeAttempts] = useState<PracticeAttempt[]>([]);
  const [readinessHistory, setReadinessHistory] = useState<ReadinessRecord[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!firebaseUser || !activeCertification || !isEmailVerified) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [session, fcs, acts, exams, prac, hist] = await Promise.all([
          fetchTodayStudySession(firebaseUser.uid, activeCertification.certificationId),
          fetchUserFlashcards(firebaseUser.uid, activeCertification.certificationId),
          fetchUserStudyActivity(firebaseUser.uid, activeCertification.certificationId),
          fetchUserExamAttempts(firebaseUser.uid, activeCertification.certificationId),
          fetchUserPracticeAttempts(firebaseUser.uid, activeCertification.certificationId),
          fetchReadinessHistory(firebaseUser.uid, activeCertification.certificationId),
        ]);

        let activeSession = session;
        if (!activeSession && activeEnrollment) {
          activeSession = await generateOrRefreshTodaySession(
            firebaseUser.uid,
            activeCertification,
            activeEnrollment.dailyStudyMinutes || profile?.preferences?.dailyStudyMinutes || 20,
          );
        }

        if (!active) return;
        setTodaySession(activeSession);
        setFlashcards(fcs);
        setStudyActivity(acts);
        setExamAttempts(exams);
        setPracticeAttempts(prac);
        setReadinessHistory(hist);
      } catch (err) {
        console.error('Dashboard hydration error:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, activeCertification, activeEnrollment, isEmailVerified, profile?.preferences?.dailyStudyMinutes]);

  const liveReadiness = useMemo(() => {
    if (!activeCertification) return null;
    return calculateReadinessScore({
      certification: activeCertification,
      domainScores: activeEnrollment?.domainScores || {},
      practiceAttempts,
      examAttempts,
      flashcards,
    });
  }, [activeCertification, activeEnrollment?.domainScores, practiceAttempts, examAttempts, flashcards]);

  const liveMetrics = useMemo(() => {
    const now = Date.now();
    const dueCards = flashcards.filter((f) => new Date(f.nextReviewAt).getTime() <= now);
    const overdueCards = flashcards.filter(
      (f) => new Date(f.nextReviewAt).getTime() < now - 24 * 60 * 60 * 1000,
    );
    const masteredCards = flashcards.filter((f) => f.masteryStatus === 'mastered');
    const totalStudyMins = studyActivity.reduce((sum, a) => sum + (a.duration || 0), 0);
    const totalCorrect = practiceAttempts.filter((p) => p.isCorrect).length;
    const pracAccuracy =
      practiceAttempts.length > 0 ? Math.round((totalCorrect / practiceAttempts.length) * 100) : 0;

    // Previous readiness delta from readinessHistory
    const previousScore =
      readinessHistory.length >= 2
        ? readinessHistory[readinessHistory.length - 2].readinessScore
        : 0;
    const currentScore = liveReadiness?.readinessScore ?? activeEnrollment?.currentReadiness ?? 0;
    const delta = readinessHistory.length >= 2 ? currentScore - previousScore : 0;

    // Build 7-day activity chart
    const days: { day: string; dateKey: string; minutes: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400_000);
      const dateKey = d.toISOString().slice(0, 10);
      const dayLabel = d.toLocaleDateString('en-US', { weekday: 'short' });
      const mins = studyActivity
        .filter((a) => a.date === dateKey)
        .reduce((sum, a) => sum + (a.duration || 0), 0);
      days.push({ day: dayLabel, dateKey, minutes: mins });
    }

    const activeDaysLast7 = days.filter((d) => d.minutes > 0).length;
    const weeklyConsistency = Math.round((activeDaysLast7 / 7) * 100);

    const domainList = (activeCertification?.domains || []).map((dom) => {
      const perf = activeEnrollment?.domainScores?.[dom.domainId];
      return {
        domainId: dom.domainId,
        domainName: dom.name,
        weight: dom.weight,
        accuracy: perf?.accuracy ?? 0,
        attempted: perf?.attempted ?? 0,
      };
    });

    return {
      currentScore,
      previousScore,
      delta,
      dueCount: dueCards.length,
      overdueCount: overdueCards.length,
      masteredCount: masteredCards.length,
      totalStudyMins,
      pracAccuracy,
      weeklyActivity: days,
      weeklyConsistency,
      domainList,
    };
  }, [
    flashcards,
    studyActivity,
    practiceAttempts,
    readinessHistory,
    liveReadiness,
    activeEnrollment,
    activeCertification,
  ]);

  // Resolve active display values (real Firestore data vs explicit Demo preview)
  const display = demoPreview
    ? {
        certName: DEMO_DASHBOARD_DATA.certificationName,
        examCode: DEMO_DASHBOARD_DATA.examCode,
        readinessScore: DEMO_DASHBOARD_DATA.readinessScore,
        previousScore: DEMO_DASHBOARD_DATA.previousReadinessScore,
        weeklyDelta: DEMO_DASHBOARD_DATA.weeklyImprovement,
        statusLabel: DEMO_DASHBOARD_DATA.readinessStatus,
        confidence: DEMO_DASHBOARD_DATA.readinessConfidence,
        weightedDomain: DEMO_DASHBOARD_DATA.weightedDomainPerformance,
        questionsAttempted: DEMO_DASHBOARD_DATA.questionsAttempted,
        accuracy: DEMO_DASHBOARD_DATA.practiceAccuracy,
        totalStudyMinutes: DEMO_DASHBOARD_DATA.totalStudyMinutes,
        streak: DEMO_DASHBOARD_DATA.currentStreak,
        longestStreak: DEMO_DASHBOARD_DATA.longestStreak,
        weeklyConsistency: DEMO_DASHBOARD_DATA.weeklyConsistency,
        xp: DEMO_DASHBOARD_DATA.xpEarned,
        dueCount: DEMO_DASHBOARD_DATA.flashcardsDue,
        overdueCount: DEMO_DASHBOARD_DATA.flashcardsOverdue,
        masteredCount: DEMO_DASHBOARD_DATA.flashcardsMastered,
        weakestDomain: DEMO_DASHBOARD_DATA.weakestDomain,
        domainMap: DEMO_DASHBOARD_DATA.domainMap,
        weeklyActivity: DEMO_DASHBOARD_DATA.weeklyActivity.map((d) => ({
          day: d.day,
          minutes: d.minutes,
        })),
        recentMocks: DEMO_DASHBOARD_DATA.recentMockExams,
        todaySteps: DEMO_DASHBOARD_DATA.todayPlan,
        nextAction:
          'Focus on Applications of Foundation Models (58% accuracy, 28% exam weight) with today’s RAG lesson and targeted practice set.',
      }
    : {
        certName: activeCertification?.name || 'Select a Certification',
        examCode: activeCertification?.examCode || '—',
        readinessScore: liveMetrics.currentScore,
        previousScore: liveMetrics.previousScore,
        weeklyDelta: liveMetrics.delta,
        statusLabel: liveReadiness?.statusLabel || 'Not Ready',
        confidence: liveReadiness?.confidence || 'Low',
        weightedDomain: liveReadiness?.weightedDomainScore ?? 0,
        questionsAttempted: practiceAttempts.length,
        accuracy: liveMetrics.pracAccuracy,
        totalStudyMinutes: liveMetrics.totalStudyMins,
        streak: profile?.streak || 0,
        longestStreak: profile?.longestStreak || 0,
        weeklyConsistency: liveMetrics.weeklyConsistency,
        xp: profile?.xp || 0,
        dueCount: liveMetrics.dueCount,
        overdueCount: liveMetrics.overdueCount,
        masteredCount: liveMetrics.masteredCount,
        weakestDomain: liveReadiness?.weakestDomain || null,
        domainMap: liveMetrics.domainList,
        weeklyActivity: liveMetrics.weeklyActivity.map((d) => ({
          day: d.day,
          minutes: d.minutes,
        })),
        recentMocks: examAttempts.slice(0, 4).map((m) => ({
          title: m.examTitle || 'Timed Mock Exam',
          score: m.score,
          passed: m.passed,
          date: m.startedAt ? new Date(m.startedAt).toLocaleDateString() : 'Recent',
          duration: m.timeSpentSeconds ? `${Math.max(1, Math.round(m.timeSpentSeconds / 60))} min` : 'Timed',
        })),
        todaySteps: todaySession?.activities || [],
        nextAction:
          liveReadiness?.nextRecommendedAction ||
          'Complete your initial adaptive knowledge assessment to calibrate your personalized daily study plan.',
      };

  const needsBaseline = !demoPreview && practiceAttempts.length === 0 && examAttempts.length === 0 && liveMetrics.currentScore === 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
            {display.examCode} · Active Preparation Track
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {display.certName}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Your daily adaptive command center — every score reflects real domain evidence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setDemoPreview((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
              demoPreview
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600 hover:text-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            {demoPreview ? 'Exit Demo Preview' : 'Preview Sample Dashboard'}
          </button>
          <Link
            to="/app/today"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
          >
            <Play className="h-4 w-4" />
            Start Today’s Session
          </Link>
        </div>
      </div>

      {/* Explicit Demo Banner */}
      {demoPreview && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong>Demonstration Data Active:</strong> Viewing sample metrics for AWS AI Practitioner (72% readiness, 384 attempted, 6h 42m study). Your real personal progress starts fresh when you exit preview.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDemoPreview(false)}
            className="shrink-0 font-semibold text-amber-300 underline hover:text-amber-100"
          >
            Return to My Data
          </button>
        </div>
      )}

      {/* First-time Onboarding CTA if no baseline yet */}
      {needsBaseline && !loading && (
        <div className="flex flex-col gap-4 rounded-xl border border-blue-500/30 bg-blue-950/30 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Establish your baseline with the Adaptive Knowledge Assessment
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Your account starts with clean personal metrics. Complete a 10-minute diagnostic across all {activeCertification?.domains.length || 4} exam domains to unlock calibrated domain scores and your priority study plan.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Link
              to="/app/assessment"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
            >
              Take Diagnostic Assessment
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      )}

      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Weighted Domain Avg</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {display.weightedDomain}%
          </p>
          <p className="mt-1 text-xs text-slate-500">Official blueprint weighted</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Questions Attempted</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {display.questionsAttempted}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Practice accuracy: <span className="font-mono text-emerald-400">{display.accuracy}%</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Total Study Time</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {formatDuration(display.totalStudyMinutes)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Tracked across all sessions</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs font-medium text-slate-400">Flashcards Due</p>
          <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {display.dueCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {display.masteredCount} mastered · {display.overdueCount} overdue
          </p>
        </div>
      </div>

      {/* Main 8-Widget Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Widget 1: Readiness Score */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Exam Readiness Score
              </h2>
              <p className="text-xs text-slate-400">
                Confidence: <span className="font-medium text-slate-200">{display.confidence}</span>
                {display.weeklyDelta !== 0 && (
                  <>
                    {' '}·{' '}
                    <span className={display.weeklyDelta > 0 ? 'text-emerald-400' : 'text-amber-400'}>
                      {display.weeklyDelta > 0 ? '+' : ''}
                      {display.weeklyDelta}% vs previous
                    </span>
                  </>
                )}
              </p>
            </div>
            <Link
              to="/app/readiness"
              className="text-xs font-medium text-blue-400 hover:text-blue-300"
            >
              Full breakdown →
            </Link>
          </div>

          <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
            <CircularReadinessGauge
              score={display.readinessScore}
              status={display.statusLabel}
            />
            <div className="flex-1 space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                  <span className="text-slate-400">Previous Score</span>
                  <p className="mt-1 font-mono text-base font-semibold text-slate-200 tabular-nums">
                    {display.previousScore}%
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                  <span className="text-slate-400">Passing Benchmark</span>
                  <p className="mt-1 font-mono text-base font-semibold text-slate-200 tabular-nums">
                    {activeCertification?.passingThreshold || 72}%
                  </p>
                </div>
              </div>
              <div className="rounded-lg border border-slate-800/80 bg-slate-900/50 p-3">
                <p className="text-[11px] font-medium uppercase tracking-wider text-blue-400">
                  Next Recommended Action
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  {display.nextAction}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Widget 2: Biggest Knowledge Gap */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">
                Biggest Knowledge Gap
              </h2>
              <AlertTriangle className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Highest-impact domain prioritized by blueprint weight & accuracy
            </p>

            {display.weakestDomain ? (
              <div className="mt-5 space-y-4">
                <div>
                  <p className="font-display text-lg font-semibold text-white">
                    {display.weakestDomain.domainName}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Exam weight: <span className="font-mono text-slate-200">{display.weakestDomain.weight}%</span> ·
                    Current accuracy:{' '}
                    <span className="font-mono text-amber-400">{display.weakestDomain.accuracy}%</span>
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Domain Proficiency</span>
                    <span className="font-mono text-slate-200 tabular-nums">
                      {display.weakestDomain.accuracy}% / 80% target
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-amber-500 transition-all"
                      style={{ width: `${Math.max(4, display.weakestDomain.accuracy)}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-5 text-sm text-slate-400">
                Complete your diagnostic assessment to reveal your highest-priority gap.
              </p>
            )}
          </div>

          <div className="mt-6 flex items-center gap-3">
            <Link
              to={
                display.weakestDomain
                  ? `/app/practice?domain=${encodeURIComponent(display.weakestDomain.domainId)}`
                  : '/app/practice'
              }
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700"
            >
              <Target className="h-3.5 w-3.5 text-blue-400" />
              Practice Weak Domain
            </Link>
            <Link
              to="/app/today"
              className="inline-flex items-center justify-center rounded-lg border border-slate-700 px-3.5 py-2.5 text-xs font-medium text-slate-300 hover:border-slate-600 hover:text-white"
            >
              Open Lesson
            </Link>
          </div>
        </div>

        {/* Widget 3: Today's Learning Session */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Today’s Learning Session
              </h2>
              <p className="text-xs text-slate-400">
                Structured micro-session tailored to your current weaknesses
              </p>
            </div>
            <Link
              to="/app/today"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300"
            >
              Start Session <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 space-y-3">
            {display.todaySteps.length > 0 ? (
              display.todaySteps.map((step) => (
                <div
                  key={step.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    {step.completed ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : step.type === 'lesson' ? (
                      <BookOpen className="h-4 w-4 shrink-0 text-blue-400" />
                    ) : step.type === 'practice' ? (
                      <Target className="h-4 w-4 shrink-0 text-indigo-400" />
                    ) : (
                      <Layers className="h-4 w-4 shrink-0 text-amber-400" />
                    )}
                    <div>
                      <p
                        className={`text-sm font-medium ${
                          step.completed ? 'text-slate-400 line-through' : 'text-slate-100'
                        }`}
                      >
                        {step.title}
                      </p>
                      <p className="text-xs text-slate-500">
                        {step.type === 'lesson'
                          ? 'Concept Lesson'
                          : step.type === 'practice'
                            ? 'Targeted Practice'
                            : 'Spaced-Repetition Queue'}{' '}
                        · {step.durationMinutes} min
                      </p>
                    </div>
                  </div>
                  <Link
                    to={
                      step.type === 'practice'
                        ? '/app/practice'
                        : step.type === 'flashcards'
                          ? '/app/flashcards'
                          : '/app/today'
                    }
                    className="text-xs font-medium text-blue-400 hover:text-blue-300"
                  >
                    {step.completed ? 'Review' : 'Open'}
                  </Link>
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-4 text-sm text-slate-400">
                Open Today’s Study Plan to generate your daily lesson, practice quiz, and flashcard steps.
              </div>
            )}
          </div>
        </div>

        {/* Widget 4: Flashcards Due & Widget 8: Study Streak & XP */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-6">
          {/* Widget 4: Flashcards Due */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#111827] p-6">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  Flashcards Due
                </h2>
                <Layers className="h-4 w-4 text-blue-400" />
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-900/80 p-3">
                  <p className="font-mono text-xl font-bold text-white tabular-nums">
                    {display.dueCount}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">Due Today</p>
                </div>
                <div className="rounded-lg bg-slate-900/80 p-3">
                  <p className="font-mono text-xl font-bold text-amber-400 tabular-nums">
                    {display.overdueCount}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">Overdue</p>
                </div>
                <div className="rounded-lg bg-slate-900/80 p-3">
                  <p className="font-mono text-xl font-bold text-emerald-400 tabular-nums">
                    {display.masteredCount}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">Mastered</p>
                </div>
              </div>
            </div>
            <Link
              to="/app/flashcards"
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Review Spaced-Repetition Queue
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Widget 8: Study Streak & XP */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#111827] p-6">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  Study Streak & XP
                </h2>
                <Flame className="h-4 w-4 text-orange-400" />
              </div>
              <div className="mt-4 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold text-white tabular-nums">
                  {display.streak}
                </span>
                <span className="text-sm text-slate-400">day streak</span>
              </div>
              <dl className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-400">Longest Streak</dt>
                  <dd className="font-mono font-semibold text-slate-200 tabular-nums">
                    {display.longestStreak} days
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Weekly Consistency</dt>
                  <dd className="font-mono font-semibold text-emerald-400 tabular-nums">
                    {display.weeklyConsistency}%
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Total XP Earned</dt>
                  <dd className="font-mono font-semibold text-blue-400 tabular-nums">
                    {display.xp.toLocaleString()} XP
                  </dd>
                </div>
              </dl>
            </div>
            <Link
              to="/app/achievements"
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:border-slate-600 hover:text-white"
            >
              View Milestones & Leaderboard
            </Link>
          </div>
        </div>

        {/* Widget 6: Domain Readiness Map */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Domain Readiness Map
              </h2>
              <p className="text-xs text-slate-400">
                Blueprint weights paired with live accuracy per exam objective
              </p>
            </div>
            <Link
              to="/app/analytics"
              className="text-xs font-medium text-blue-400 hover:text-blue-300"
            >
              Deep analytics →
            </Link>
          </div>

          <div className="mt-5 space-y-4">
            {display.domainMap.map((dom) => {
              const level =
                dom.attempted === 0
                  ? 'Unassessed'
                  : dom.accuracy >= 80
                    ? 'Strong'
                    : dom.accuracy >= 65
                      ? 'Developing'
                      : 'Priority Gap';
              const barColor =
                dom.attempted === 0
                  ? 'bg-slate-700'
                  : dom.accuracy >= 80
                    ? 'bg-emerald-500'
                    : dom.accuracy >= 65
                      ? 'bg-blue-500'
                      : 'bg-amber-500';
              return (
                <div key={dom.domainId} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-200">{dom.domainName}</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      Weight {dom.weight}% · {dom.accuracy}% ({level})
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${Math.max(dom.accuracy > 0 ? 4 : 0, dom.accuracy)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Widget 5: Weekly Activity */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Weekly Study Activity
              </h2>
              <p className="text-xs text-slate-400">Minutes studied over the past 7 days</p>
            </div>
            <TrendingUp className="h-4 w-4 text-blue-400" />
          </div>

          <div className="mt-4 h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={display.weeklyActivity} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" vertical={false} />
                <XAxis dataKey="day" stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                />
                <Bar dataKey="minutes" name="Minutes" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Widget 7: Recent Mock Exams */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-12">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Recent Timed Mock Exams
              </h2>
              <p className="text-xs text-slate-400">
                Full-length timed simulations account for 40% of your readiness score
              </p>
            </div>
            <Link
              to="/app/mock-exams"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300"
            >
              <ClipboardCheck className="h-4 w-4" />
              Open Mock Exam Simulator →
            </Link>
          </div>

          {display.recentMocks.length > 0 ? (
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
              {display.recentMocks.map((mock, idx) => (
                <div
                  key={`${mock.title}-${idx}`}
                  className="rounded-lg border border-slate-800 bg-slate-900/60 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-slate-100">{mock.title}</p>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        mock.passed ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {mock.score}%
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-400">
                    {mock.passed ? 'Passed benchmark' : 'Below threshold'} · {mock.duration} · {mock.date}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-lg border border-dashed border-slate-700 bg-slate-900/40 p-5 sm:flex-row sm:items-center">
              <p className="text-sm text-slate-400">
                No mock exams recorded for {display.examCode} yet. Complete at least two timed mock exams to move your readiness confidence to High.
              </p>
              <Link
                to="/app/mock-exams"
                className="shrink-0 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
              >
                Launch First Mock
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
