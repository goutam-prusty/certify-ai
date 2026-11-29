import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../../contexts/AuthContext';
import {
  fetchReadinessHistory,
  fetchUserExamAttempts,
  fetchUserFlashcards,
  fetchUserPracticeAttempts,
  fetchUserStudyActivity,
} from '../../services/firestoreService';
import type {
  ExamAttempt,
  Flashcard,
  PracticeAttempt,
  ReadinessRecord,
  StudyActivity,
} from '../../types/models';

type RangeFilter = '7d' | '30d' | '90d' | 'all';

function cutoffMs(range: RangeFilter): number {
  if (range === 'all') return 0;
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  return Date.now() - days * 86400_000;
}

export default function AnalyticsPage() {
  const { firebaseUser, profile, activeCertification, activeEnrollment } = useAuth();
  const [range, setRange] = useState<RangeFilter>('30d');
  const [loading, setLoading] = useState(true);

  const [activity, setActivity] = useState<StudyActivity[]>([]);
  const [practice, setPractice] = useState<PracticeAttempt[]>([]);
  const [exams, setExams] = useState<ExamAttempt[]>([]);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [readinessHistory, setReadinessHistory] = useState<ReadinessRecord[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!firebaseUser || !activeCertification) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [acts, prac, exs, fcs, hist] = await Promise.all([
          fetchUserStudyActivity(firebaseUser.uid, activeCertification.certificationId),
          fetchUserPracticeAttempts(firebaseUser.uid, activeCertification.certificationId),
          fetchUserExamAttempts(firebaseUser.uid, activeCertification.certificationId),
          fetchUserFlashcards(firebaseUser.uid, activeCertification.certificationId),
          fetchReadinessHistory(firebaseUser.uid, activeCertification.certificationId),
        ]);
        if (!active) return;
        setActivity(acts);
        setPractice(prac);
        setExams(exs);
        setFlashcards(fcs);
        setReadinessHistory(hist);
      } catch (err) {
        console.error('Failed loading analytics:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, activeCertification]);

  const filtered = useMemo(() => {
    const cut = cutoffMs(range);
    const acts = activity.filter((a) => !cut || new Date(a.date).getTime() >= cut);
    const exs = exams.filter((e) => !cut || new Date(e.startedAt || 0).getTime() >= cut);
    const pracs = practice.filter((p) => {
      if (!cut) return true;
      const ts = p.createdAt as { toDate?: () => Date } | undefined;
      return ts && typeof ts.toDate === 'function' ? ts.toDate().getTime() >= cut : true;
    });
    return { acts, exs, pracs };
  }, [range, activity, exams, practice]);

  const kpis = useMemo(() => {
    const totalMins = filtered.acts.reduce((s, a) => s + (a.duration || 0), 0);
    const attempted = filtered.pracs.length;
    const correct = filtered.pracs.filter((p) => p.isCorrect).length;
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
    const retained = flashcards.filter(
      (f) => f.masteryStatus === 'mastered' || f.masteryStatus === 'review',
    ).length;
    const retention = flashcards.length > 0 ? Math.round((retained / flashcards.length) * 100) : 0;
    return { totalMins, attempted, accuracy, retention };
  }, [filtered, flashcards]);

  const dailyStudyData = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of filtered.acts) {
      map.set(a.date, (map.get(a.date) || 0) + (a.duration || 0));
    }
    return [...map.entries()]
      .sort(([d1], [d2]) => d1.localeCompare(d2))
      .slice(-14)
      .map(([date, minutes]) => ({ date: date.slice(5), minutes }));
  }, [filtered.acts]);

  const domainData = useMemo(() => {
    return (activeCertification?.domains || []).map((d) => {
      const perf = activeEnrollment?.domainScores?.[d.domainId];
      return {
        name: d.name.length > 20 ? `${d.name.slice(0, 20)}…` : d.name,
        fullName: d.name,
        accuracy: perf?.accuracy ?? 0,
        attempted: perf?.attempted ?? 0,
        weight: d.weight,
      };
    });
  }, [activeCertification, activeEnrollment?.domainScores]);

  const topicMastery = useMemo(() => {
    const buckets: Record<string, { attempted: number; correct: number }> = {};
    for (const p of filtered.pracs) {
      const key = p.topicId || 'General';
      if (!buckets[key]) buckets[key] = { attempted: 0, correct: 0 };
      buckets[key].attempted += 1;
      if (p.isCorrect) buckets[key].correct += 1;
    }
    return Object.entries(buckets)
      .map(([topic, s]) => ({
        topic,
        attempted: s.attempted,
        accuracy: Math.round((s.correct / s.attempted) * 100),
      }))
      .sort((a, b) => a.accuracy - b.accuracy);
  }, [filtered.pracs]);

  const readinessChartData = useMemo(() => {
    return readinessHistory.slice(-15).map((h, i) => ({
      point: `#${i + 1}`,
      score: h.readinessScore,
    }));
  }, [readinessHistory]);

  if (loading) {
    return (
      <div className="flex min-h-[360px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
            Performance Telemetry · {activeCertification?.examCode}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Learning Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Track study consistency, domain mastery, topic-level accuracy, and exam score velocity.
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#111827] p-1">
          {(['7d', '30d', '90d', 'all'] as RangeFilter[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                range === r ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {r === 'all' ? 'All Time' : r.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs text-slate-400">Study Time</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-white tabular-nums">
            {Math.floor(kpis.totalMins / 60)}h {kpis.totalMins % 60}m
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs text-slate-400">Questions Practiced</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-white tabular-nums">
            {kpis.attempted}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs text-slate-400">Practice Accuracy</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-emerald-400 tabular-nums">
            {kpis.accuracy}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs text-slate-400">Current Readiness</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-blue-400 tabular-nums">
            {activeEnrollment?.currentReadiness || 0}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs text-slate-400">Flashcard Retention</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-white tabular-nums">
            {kpis.retention}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-xs text-slate-400">Streak / Best</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-orange-400 tabular-nums">
            {profile?.streak || 0}d / {profile?.longestStreak || 0}d
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Daily Study Duration (Minutes)
          </h2>
          <div className="mt-4 h-60 w-full">
            {dailyStudyData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyStudyData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" vertical={false} />
                  <XAxis dataKey="date" stroke="#94A3B8" fontSize={11} tickLine={false} />
                  <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} />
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
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Complete a lesson, practice set, or flashcard review to populate daily activity.
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Readiness Progression
          </h2>
          <div className="mt-4 h-60 w-full">
            {readinessChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={readinessChartData} margin={{ top: 8, right: 16, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" vertical={false} />
                  <XAxis dataKey="point" stroke="#94A3B8" fontSize={11} tickLine={false} />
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
                    stroke="#10B981"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#10B981' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Readiness snapshots record automatically after each assessment, practice set, or mock exam.
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Domain Accuracy Breakdown
          </h2>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={domainData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" vertical={false} />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} tickLine={false} />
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
                <Bar dataKey="accuracy" name="Accuracy %" fill="#6366F1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Topic Mastery Breakdown
          </h2>
          {topicMastery.length > 0 ? (
            <div className="mt-4 max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-2 font-medium">Topic</th>
                    <th className="pb-2 font-medium">Attempts</th>
                    <th className="pb-2 font-medium">Accuracy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-slate-200">
                  {topicMastery.map((t) => (
                    <tr key={t.topic}>
                      <td className="py-2.5 font-medium">{t.topic}</td>
                      <td className="py-2.5 font-mono text-slate-400">{t.attempted}</td>
                      <td
                        className={`py-2.5 font-mono font-semibold ${
                          t.accuracy >= 80
                            ? 'text-emerald-400'
                            : t.accuracy >= 60
                              ? 'text-blue-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {t.accuracy}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex h-60 items-center justify-center text-xs text-slate-500">
              No topic attempts logged in this date range yet.
            </div>
          )}
        </div>
      </div>

      {/* Recent Study Activity Log */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
        <h2 className="font-display text-base font-semibold text-white">
          Recent Study Activity Log
        </h2>
        {filtered.acts.length > 0 ? (
          <div className="mt-4 divide-y divide-slate-800/80 text-xs">
            {filtered.acts.slice(0, 12).map((a) => (
              <div key={a.activityId} className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-slate-400">{a.date}</span>
                  <span className="capitalize text-slate-200">
                    {a.activityType.replace('_', ' ')}
                  </span>
                </div>
                <span className="font-mono text-slate-300">
                  {a.duration} min · <span className="text-blue-400">+{a.xpEarned} XP</span>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-500">No logged activity in this period.</p>
        )}
      </div>
    </div>
  );
}
