import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Monitor,
  Moon,
  Save,
  Sun,
  User,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { updateUserProfile } from '../../services/firestoreService';
import type { DifficultyLevel, ExperienceLevel, ThemePreference } from '../../types/models';

export function ProfilePage() {
  const { firebaseUser, profile, enrollments, refreshUserData } = useAuth();

  const [name, setName] = useState(profile?.name || '');
  const [professionalRole, setProfessionalRole] = useState(profile?.professionalRole || '');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(
    profile?.experienceLevel || 'intermediate',
  );
  const [goal, setGoal] = useState(profile?.goal || '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (profile) {
      setName(profile.name || '');
      setProfessionalRole(profile.professionalRole || '');
      setExperienceLevel(profile.experienceLevel || 'intermediate');
      setGoal(profile.goal || '');
    }
  }, [profile]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser) return;
    setSaving(true);
    setSavedNotice('');
    try {
      await updateUserProfile(firebaseUser.uid, {
        name,
        professionalRole,
        experienceLevel,
        goal,
      });
      await refreshUserData();
      setSavedNotice('Profile saved successfully.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-blue-400">Learner Account</p>
        <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">My Profile</h1>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-blue-600/20 text-blue-400">
            <User className="h-7 w-7" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-white">{profile?.name}</h2>
          <p className="text-xs text-slate-400">{profile?.email}</p>
          <dl className="mt-5 space-y-2 border-t border-slate-800 pt-4 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-400">Total XP</dt>
              <dd className="font-mono text-white">{(profile?.xp || 0).toLocaleString()}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Active Tracks</dt>
              <dd className="font-mono text-white">{enrollments.length}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Best Streak</dt>
              <dd className="font-mono text-orange-400">{profile?.longestStreak || 0} days</dd>
            </div>
          </dl>
        </div>

        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-xl border border-slate-800 bg-[#111827] p-6 md:col-span-2"
        >
          <h2 className="font-display text-base font-semibold text-white">
            Professional Background & Goals
          </h2>
          <div>
            <label className="block text-xs text-slate-400">Display Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-slate-400">Professional Role</label>
              <input
                type="text"
                value={professionalRole}
                onChange={(e) => setProfessionalRole(e.target.value)}
                placeholder="e.g., Cloud Architect, DevOps Engineer"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">Experience Level</label>
              <select
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
                <option value="expert">Expert</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-400">Primary Certification Goal</label>
            <textarea
              rows={3}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
          </div>
          {savedNotice && (
            <p className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> {savedNotice}
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Profile
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { firebaseUser, profile, refreshUserData } = useAuth();
  const { themePreference, resolvedTheme, setThemePreference } = useTheme();

  const [dailyMinutes, setDailyMinutes] = useState(profile?.preferences?.dailyStudyMinutes || 20);
  const [preferredDifficulty, setPreferredDifficulty] = useState<DifficultyLevel>(
    profile?.preferences?.preferredDifficulty || 'Intermediate',
  );
  const [preferredFormat, setPreferredFormat] = useState<
    'mixed' | 'visual_lessons' | 'practice_heavy' | 'flashcards_first'
  >(profile?.preferences?.preferredFormat || 'mixed');
  const [emailNotifications, setEmailNotifications] = useState(
    profile?.preferences?.emailNotifications ?? true,
  );
  const [dailyReminder, setDailyReminder] = useState(profile?.preferences?.dailyReminder ?? true);
  const [examCountdownAlerts, setExamCountdownAlerts] = useState(
    profile?.preferences?.examCountdownAlerts ?? true,
  );
  const [leaderboardOptIn, setLeaderboardOptIn] = useState(profile?.leaderboardOptIn !== false);

  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsNotice, setPrefsNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser) return;
    setSavingPrefs(true);
    setPrefsNotice('');
    setErrorMsg('');
    try {
      await updateUserProfile(firebaseUser.uid, {
        leaderboardOptIn,
        preferences: {
          dailyStudyMinutes: dailyMinutes,
          preferredDifficulty,
          preferredFormat,
          emailNotifications,
          dailyReminder,
          examCountdownAlerts,
          theme: themePreference,
        },
      });
      await refreshUserData();
      setPrefsNotice('Study preferences and notification settings updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
          Preferences & Notifications
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">Settings</h1>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Appearance & Theme */}
      <div className="space-y-4 rounded-xl border border-slate-800 bg-[#111827] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Appearance & Theme
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Choose Light, Dark, or follow your operating system preference. Saved automatically to your profile.
            </p>
          </div>
          <span className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-300">
            Active: {resolvedTheme === 'light' ? 'Light' : 'Dark'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {(
            [
              {
                id: 'light',
                title: 'Light',
                desc: 'Bright daytime workspace with high-contrast slate ink.',
                icon: Sun,
              },
              {
                id: 'dark',
                title: 'Dark',
                desc: 'Deep navy study workspace optimized for low-light focus.',
                icon: Moon,
              },
              {
                id: 'system',
                title: 'System',
                desc: 'Automatically matches your OS appearance setting.',
                icon: Monitor,
              },
            ] as { id: ThemePreference; title: string; desc: string; icon: typeof Sun }[]
          ).map((opt) => {
            const Icon = opt.icon;
            const active = themePreference === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setThemePreference(opt.id)}
                aria-pressed={active}
                className={`flex flex-col items-start gap-2 rounded-lg border p-4 text-left transition-colors ${
                  active
                    ? 'border-blue-500 bg-blue-600/15'
                    : 'border-slate-800 bg-slate-900/50 hover:border-slate-600'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                    <Icon className="h-4 w-4 text-blue-400" />
                    {opt.title}
                  </span>
                  {active && (
                    <span className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white theme-on-accent">
                      Selected
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">{opt.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Study & Notification Preferences */}
      <form
        onSubmit={handleSavePreferences}
        className="space-y-5 rounded-xl border border-slate-800 bg-[#111827] p-6"
      >
        <h2 className="font-display text-base font-semibold text-white">
          Study Schedule, Notifications & Privacy
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs text-slate-400">Daily Study Goal (Minutes)</label>
            <select
              value={dailyMinutes}
              onChange={(e) => setDailyMinutes(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            >
              {[15, 20, 30, 45, 60, 90].map((m) => (
                <option key={m} value={m}>
                  {m} minutes / day
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400">Default Lesson Depth</label>
            <select
              value={preferredDifficulty}
              onChange={(e) => setPreferredDifficulty(e.target.value as DifficultyLevel)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400">Study Format Priority</label>
            <select
              value={preferredFormat}
              onChange={(e) =>
                setPreferredFormat(
                  e.target.value as 'mixed' | 'visual_lessons' | 'practice_heavy' | 'flashcards_first',
                )
              }
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            >
              <option value="mixed">Balanced (Lesson + Practice + Cards)</option>
              <option value="visual_lessons">Lesson-First</option>
              <option value="practice_heavy">Practice-Heavy</option>
              <option value="flashcards_first">Flashcards-First</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
          {[
            {
              checked: emailNotifications,
              onChange: setEmailNotifications,
              label: 'Weekly readiness & domain progress emails',
            },
            {
              checked: dailyReminder,
              onChange: setDailyReminder,
              label: 'Daily study streak reminders',
            },
            {
              checked: examCountdownAlerts,
              onChange: setExamCountdownAlerts,
              label: 'Target exam date countdown alerts',
            },
            {
              checked: leaderboardOptIn,
              onChange: setLeaderboardOptIn,
              label: 'Show my display name on the community leaderboard',
            },
          ].map((item) => (
            <label
              key={item.label}
              className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/50 px-3.5 py-2.5 text-xs text-slate-200"
            >
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => item.onChange(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-800 text-blue-600"
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2">
          {prefsNotice ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> {prefsNotice}
            </span>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={savingPrefs}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {savingPrefs ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Preferences
          </button>
        </div>
      </form>
    </div>
  );
}
