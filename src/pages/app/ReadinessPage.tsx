import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Info,
  Loader2,
  Sparkles,
  Target,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../../contexts/AuthContext';
import { calculateReadinessScore } from '../../lib/readinessEngine';
import { apiService } from '../../services/api';
import {
  fetchReadinessHistory,
  fetchUserExamAttempts,
  fetchUserFlashcards,
  fetchUserPracticeAttempts,
} from '../../services/firestoreService';
import type {
  ExamAttempt,
  Flashcard,
  PracticeAttempt,
  ReadinessCalculationResult,
  ReadinessRecord,
} from '../../types/models';

const STATUS_TIERS: { label: ReadinessCalculationResult['statusLabel']; range: string }[] = [
  { label: 'Not Ready', range: '0–49%' },
  { label: 'Building Foundations', range: '50–64%' },
  { label: 'Almost Ready', range: '65–74%' },
  { label: 'Strong Preparation', range: '75–84%' },
  { label: 'Exam Ready', range: '85%+ & 2+ mocks' },
];

export default function ReadinessPage() {
  const { firebaseUser, activeCertification, activeEnrollment } = useAuth();

  const [loading, setLoading] = useState(true);
  const [readiness, setReadiness] = useState<ReadinessCalculationResult | null>(null);
  const [history, setHistory] = useState<ReadinessRecord[]>([]);
  const [examAttempts, setExamAttempts] = useState<ExamAttempt[]>([]);
  const [practiceAttempts, setPracticeAttempts] = useState<PracticeAttempt[]>([]);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);

  const [aiSummary, setAiSummary] = useState<{ summary: string; actionItems: string[] } | null>(
    null,
  );
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      if (!firebaseUser || !activeCertification) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [hist, exams, prac, fcs] = await Promise.all([
          fetchReadinessHistory(firebaseUser.uid, activeCertification.certificationId),
          fetchUserExamAttempts(firebaseUser.uid, activeCertification.certificationId),
          fetchUserPracticeAttempts(firebaseUser.uid, activeCertification.certificationId),
          fetchUserFlashcards(firebaseUser.uid, activeCertification.certificationId),
        ]);
        if (!active) return;
        setHistory(hist);
        setExamAttempts(exams);
        setPracticeAttempts(prac);
        setFlashcards(fcs);

        // Prefer server-validated readiness calculation, fall back to deterministic engine
        try {
          const serverCalc = await apiService.calculateReadiness({
            certification: activeCertification,
            domainScores: activeEnrollment?.domainScores || {},
            practiceAttempts: prac,
            examAttempts: exams,
            flashcards: fcs,
          });
          if (active) setReadiness(serverCalc);
        } catch {
          const localCalc = calculateReadinessScore({
            certification: activeCertification,
            domainScores: activeEnrollment?.domainScores || {},
            practiceAttempts: prac,
            examAttempts: exams,
            flashcards: fcs,
          });
          if (active) setReadiness(localCalc);
        }
      } catch (err) {
        console.error('Failed loading readiness page:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, activeCertification, activeEnrollment?.domainScores]);

  async function handleGenerateAiSummary() {
    if (!activeCertification || !readiness) return;
    setSummaryBusy(true);
    setErrorMsg('');
    try {
      const domainScores = activeCertification.domains.map((d) => {
        const perf = activeEnrollment?.domainScores?.[d.domainId];
        return (
          perf || {
            domainId: d.domainId,
            domainName: d.name,
            weight: d.weight,
            accuracy: 0,
            attempted: 0,
            correct: 0,
          }
        );
      });
      const res = await apiService.generateLearningSummary({
        certificationName: activeCertification.name,
        readinessScore: readiness.readinessScore,
        confidence: readiness.confidence,
        domainScores,
        recentMockScores: examAttempts.slice(0, 5).map((e) => e.score),
      });
      setAiSummary(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate AI readiness summary.');
    } finally {
      setSummaryBusy(false);
    }
  }

  const trendData = useMemo(() => {
    if (history.length === 0) {
      return [{ label: 'Current', score: readiness?.readinessScore || 0 }];
    }
    return history.slice(-14).map((h, i) => {
      const ts = h.recordedAt as { toDate?: () => Date } | undefined;
      const dateStr =
        ts && typeof ts.toDate === 'function'
          ? ts.toDate().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : `Check #${i + 1}`;
      return { label: dateStr, score: h.readinessScore };
    });
  }, [history, readiness?.readinessScore]);

  if (loading || !readiness) {
    return (
      <div className="flex min-h-[360px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
            Evidence-Weighted Scoring · {activeCertification?.examCode}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Exam Readiness Score
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Transparent formula combining domain proficiency, mock exam performance, consistency, and retention.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateAiSummary}
          disabled={summaryBusy}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {summaryBusy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          Generate AI Readiness Briefing
        </button>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {aiSummary && (
        <div className="rounded-xl border border-blue-500/30 bg-blue-950/25 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
            AI Readiness Briefing
          </p>
          <p className="mt-2 text-sm leading-relaxed text-slate-200">{aiSummary.summary}</p>
          <ul className="mt-3 space-y-1.5 text-xs text-slate-300">
            {aiSummary.actionItems.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <Target className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Hero Score & 4-Component Model */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 lg:col-span-5">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-medium text-slate-400">Current Readiness Estimate</span>
            <span className="font-mono text-xs text-slate-300">
              Confidence: <strong className="text-white">{readiness.confidence}</strong>
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-3">
            <span className="font-mono text-5xl font-bold text-white tabular-nums">
              {readiness.readinessScore}%
            </span>
            <span className="text-sm font-semibold text-blue-400">{readiness.statusLabel}</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-300">
            {readiness.nextRecommendedAction}
          </p>

          {/* 5-Tier Ladder */}
          <div className="mt-6 space-y-2 border-t border-slate-800 pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Readiness Status Tiers
            </p>
            {STATUS_TIERS.map((tier) => {
              const active = tier.label === readiness.statusLabel;
              return (
                <div
                  key={tier.label}
                  className={`flex items-center justify-between rounded-lg px-3 py-1.5 text-xs ${
                    active
                      ? 'bg-blue-600/20 font-semibold text-blue-300'
                      : 'text-slate-400'
                  }`}
                >
                  <span>{tier.label}</span>
                  <span className="font-mono">{tier.range}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 4-Component Formula Breakdown + Booking Checklist */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
            <h2 className="font-display text-base font-semibold text-white">
              Weighted Readiness Components
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Raw composite: <span className="font-mono text-slate-200">{readiness.rawCompositeScore}%</span> ·
              Adjusted for evidence sample size & mock coverage
            </p>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                { label: 'Weighted Domain Accuracy', weight: '40%', val: readiness.weightedDomainScore },
                { label: 'Recent Mock Exam Average', weight: '40%', val: readiness.recentMockExamScore },
                { label: 'Performance Consistency', weight: '10%', val: readiness.consistencyScore },
                { label: 'Spaced-Repetition Retention', weight: '10%', val: readiness.retentionScore },
              ].map((c) => (
                <div
                  key={c.label}
                  className="rounded-lg border border-slate-800 bg-slate-900/60 p-4"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{c.label}</span>
                    <span className="font-mono text-slate-500">Weight {c.weight}</span>
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                    {c.val}%
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-blue-500"
                      style={{ width: `${Math.max(3, c.val)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Exam Booking Readiness Criteria */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">
                Exam Booking Readiness Checklist
              </h2>
              <span
                className={`text-xs font-semibold ${
                  readiness.recommendBooking ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {readiness.recommendBooking ? 'Ready to Schedule' : 'Not Yet Recommended'}
              </span>
            </div>
            <div className="mt-4 space-y-2.5 text-xs">
              {[
                {
                  ok: readiness.bookingCriteria.meetsScoreThreshold,
                  text: 'Readiness estimate at or above 85% benchmark',
                },
                {
                  ok: readiness.bookingCriteria.sufficientDomainCoverage,
                  text: 'Minimum evidence collected across all official exam domains',
                },
                {
                  ok: readiness.bookingCriteria.multipleMockExamsCompleted,
                  text: `At least 2 timed mock exams completed (${examAttempts.length} completed)`,
                },
                {
                  ok: readiness.bookingCriteria.consistentRecentPerformance,
                  text: 'Recent mock exams consistently above passing threshold',
                },
              ].map((item) => (
                <div key={item.text} className="flex items-center gap-2.5 text-slate-200">
                  {item.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-slate-600" />
                  )}
                  <span className={item.ok ? 'text-slate-100' : 'text-slate-400'}>{item.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Historical Readiness Trend */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Historical Readiness Trend
            </h2>
            <p className="text-xs text-slate-400">
              Tracked across {practiceAttempts.length} practice items, {examAttempts.length} mock exams, and {flashcards.length} flashcards
            </p>
          </div>
          <Link to="/app/mock-exams" className="text-xs font-semibold text-blue-400 hover:text-blue-300">
            Take Timed Mock →
          </Link>
        </div>
        <div className="mt-4 h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trendData} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" vertical={false} />
              <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} tickLine={false} />
              <YAxis domain={[0, 100]} stroke="#94A3B8" fontSize={11} tickLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0F172A',
                  borderColor: '#334155',
                  borderRadius: '0.5rem',
                  fontSize: '12px',
                  color: '#F8FAFC',
                }}
              />
              <Line
                type="monotone"
                dataKey="score"
                name="Readiness %"
                stroke="#3B82F6"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#3B82F6' }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Explicit Non-Guarantee Disclaimer */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-xs leading-relaxed text-slate-400">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
        <p>{readiness.disclaimer}</p>
      </div>
    </div>
  );
}
