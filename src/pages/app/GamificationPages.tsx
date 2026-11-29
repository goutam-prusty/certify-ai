import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  EyeOff,
  Flame,
  Loader2,
  Lock,
  Trophy,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  fetchLeaderboard,
  fetchUserAchievements,
  updateUserProfile,
} from '../../services/firestoreService';
import type { Achievement, LeaderboardEntry } from '../../types/models';

export function LeaderboardPage() {
  const { firebaseUser, profile, refreshUserData } = useAuth();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [tab, setTab] = useState<'weekly' | 'alltime'>('weekly');
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const list = await fetchLeaderboard();
        if (active) setEntries(list);
      } catch (err) {
        console.error('Failed loading leaderboard:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const sorted = useMemo(() => {
    return [...entries].sort((a, b) =>
      tab === 'weekly' ? b.weeklyXP - a.weeklyXP : b.totalXP - a.totalXP,
    );
  }, [entries, tab]);

  async function handleTogglePrivacy() {
    if (!firebaseUser || !profile) return;
    setToggling(true);
    try {
      const next = profile.leaderboardOptIn === false;
      await updateUserProfile(firebaseUser.uid, { leaderboardOptIn: next });
      await refreshUserData();
      const list = await fetchLeaderboard();
      setEntries(list);
    } finally {
      setToggling(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
            Learner Community · Consistent Daily Prep
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Leaderboard
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Earn XP from adaptive assessments, daily lessons, practice questions, flashcards, and timed mocks.
          </p>
        </div>

        <button
          type="button"
          onClick={handleTogglePrivacy}
          disabled={toggling}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600"
        >
          <EyeOff className="h-3.5 w-3.5 text-slate-400" />
          {profile?.leaderboardOptIn === false
            ? 'Hidden from Leaderboard (Click to Opt In)'
            : 'Visible on Leaderboard (Click to Opt Out)'}
        </button>
      </div>

      <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setTab('weekly')}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
            tab === 'weekly' ? 'bg-blue-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          Weekly XP
        </button>
        <button
          type="button"
          onClick={() => setTab('alltime')}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
            tab === 'alltime' ? 'bg-blue-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
          }`}
        >
          All-Time XP
        </button>
      </div>

      {loading ? (
        <div className="flex min-h-[260px] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
        </div>
      ) : sorted.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
          No public leaderboard entries yet. Complete your first study activity to claim #1!
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#111827]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/60 text-xs text-slate-400">
                <th className="px-5 py-3 font-medium">Rank</th>
                <th className="px-5 py-3 font-medium">Learner</th>
                <th className="px-5 py-3 font-medium">Streak</th>
                <th className="px-5 py-3 text-right font-medium">
                  {tab === 'weekly' ? 'Weekly XP' : 'Total XP'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {sorted.map((entry, idx) => {
                const isMe = entry.userId === firebaseUser?.uid;
                return (
                  <tr
                    key={entry.userId}
                    className={isMe ? 'bg-blue-950/30' : 'hover:bg-slate-900/40'}
                  >
                    <td className="px-5 py-3.5 font-mono text-xs font-bold text-slate-300">
                      {idx < 3 ? (
                        <span className="inline-flex items-center gap-1 text-amber-400">
                          <Trophy className="h-3.5 w-3.5" /> #{idx + 1}
                        </span>
                      ) : (
                        `#${idx + 1}`
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-white">
                      {entry.displayName}{' '}
                      {isMe && <span className="ml-1.5 text-xs text-blue-400">(You)</span>}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-orange-400">
                      <span className="inline-flex items-center gap-1">
                        <Flame className="h-3.5 w-3.5" /> {entry.streak}d
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono font-bold text-blue-400 tabular-nums">
                      {(tab === 'weekly' ? entry.weeklyXP : entry.totalXP).toLocaleString()} XP
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const ALL_MILESTONES = [
  {
    type: 'first_assessment',
    title: 'First Assessment Completed',
    description: 'Complete your initial adaptive baseline knowledge diagnostic.',
  },
  {
    type: 'seven_day_streak',
    title: 'Seven-Day Study Streak',
    description: 'Maintain seven consecutive days of certification preparation.',
  },
  {
    type: 'hundred_questions',
    title: '100 Questions Practiced',
    description: 'Answer over 100 exam-style practice questions across your tracks.',
  },
  {
    type: 'first_mock_exam',
    title: 'First Mock Exam Completed',
    description: 'Finish a full timed certification mock examination simulation.',
  },
  {
    type: 'five_mock_exams',
    title: 'Exam Veteran (5 Mock Exams)',
    description: 'Complete five full-length timed mock examinations.',
  },
  {
    type: 'domain_master',
    title: 'Domain Master',
    description: 'Achieve 85%+ accuracy across a full official exam domain.',
  },
  {
    type: 'exam_ready',
    title: 'Exam Ready',
    description: 'Reach Exam Ready status with high evidence confidence and mock validation.',
  },
];

export function AchievementsPage() {
  const { firebaseUser, profile } = useAuth();
  const [earned, setEarned] = useState<Achievement[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!firebaseUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const list = await fetchUserAchievements(firebaseUser.uid);
        if (active) setEarned(list);
      } catch (err) {
        console.error('Failed loading achievements:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  const earnedMap = useMemo(() => {
    const map = new Map<string, Achievement>();
    for (const a of earned) map.set(a.achievementType, a);
    return map;
  }, [earned]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
            Preparation Milestones
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Achievements & Streaks
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Milestones unlock automatically as your diagnostic, practice, streak, and mock exam evidence grows.
          </p>
        </div>
        <div className="flex items-center gap-4 rounded-xl border border-slate-800 bg-[#111827] px-4 py-2.5 text-xs">
          <div>
            <span className="text-slate-400">Unlocked: </span>
            <strong className="font-mono text-white">
              {earned.length}/{ALL_MILESTONES.length}
            </strong>
          </div>
          <div>
            <span className="text-slate-400">Total XP: </span>
            <strong className="font-mono text-blue-400">
              {(profile?.xp || 0).toLocaleString()}
            </strong>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex min-h-[260px] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ALL_MILESTONES.map((m) => {
            const record = earnedMap.get(m.type);
            const unlocked = Boolean(record);
            return (
              <div
                key={m.type}
                className={`rounded-xl border p-5 ${
                  unlocked
                    ? 'border-emerald-500/35 bg-emerald-950/15'
                    : 'border-slate-800 bg-[#111827] opacity-80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                      unlocked
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-slate-800 text-slate-500'
                    }`}
                  >
                    {unlocked ? <Award className="h-5 w-5" /> : <Lock className="h-4 w-4" />}
                  </div>
                  {unlocked ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Unlocked
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500">In Progress</span>
                  )}
                </div>
                <h2 className="mt-4 font-display text-base font-semibold text-white">{m.title}</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{m.description}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
