import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Search } from 'lucide-react';
import { BrandMark } from '../components/PublicLayout';
import { ThemeToggle } from '../components/ThemeToggle';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import {
  generateOrRefreshTodaySession,
  updateUserProfile,
  upsertEnrollment,
} from '../services/firestoreService';
import type { DifficultyLevel, ExperienceLevel, UserPreferences } from '../types/models';

export function OnboardingPage() {
  const { firebaseUser, profile, certifications, isEmailVerified, refreshUserData } = useAuth();
  const { themePreference } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const initialStep = location.pathname.includes('certification')
    ? 2
    : location.pathname.includes('preferences')
      ? 4
      : location.pathname.includes('assessment')
        ? 5
        : 1;

  const [step, setStep] = useState(initialStep);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Step 1: Welcome
  const [professionalRole, setProfessionalRole] = useState(
    profile?.professionalRole || 'Cloud / Software Engineer',
  );
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(
    profile?.experienceLevel || 'intermediate',
  );
  const [goal, setGoal] = useState(
    profile?.goal || 'Earn certification to validate architecture skills and advance career',
  );

  // Step 2: Select Certification
  const [certSearch, setCertSearch] = useState('');
  const [selectedCertId, setSelectedCertId] = useState(
    searchParams.get('cert') || profile?.activeCertificationId || 'aws-aif-c01',
  );

  // Step 3: Exam Target
  const defaultExamDate = new Date(Date.now() + 35 * 86400_000).toISOString().slice(0, 10);
  const [targetExamDate, setTargetExamDate] = useState(defaultExamDate);
  const [currentKnowledgeLevel, setCurrentKnowledgeLevel] = useState('Some hands-on exposure');
  const [dailyStudyMinutes, setDailyStudyMinutes] = useState(20);
  const [previousAttempts, setPreviousAttempts] = useState(0);

  // Step 4: Learning Preferences
  const [preferredDifficulty, setPreferredDifficulty] = useState<DifficultyLevel>('Intermediate');
  const [preferredFormat, setPreferredFormat] =
    useState<UserPreferences['preferredFormat']>('mixed');

  const filteredCerts = useMemo(() => {
    if (!certSearch.trim()) return certifications;
    const q = certSearch.toLowerCase();
    return certifications.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.examCode.toLowerCase().includes(q) ||
        c.provider.toLowerCase().includes(q),
    );
  }, [certSearch, certifications]);

  const selectedCert = certifications.find((c) => c.certificationId === selectedCertId);

  const handleFinishAndLaunchAssessment = async (launchAssessment: boolean) => {
    if (!firebaseUser) {
      navigate('/sign-in');
      return;
    }
    setError('');
    setSaving(true);
    try {
      if (isEmailVerified) {
        await updateUserProfile(firebaseUser.uid, {
          professionalRole,
          experienceLevel,
          goal,
          activeCertificationId: selectedCertId,
          preferences: {
            preferredDifficulty,
            dailyStudyMinutes,
            preferredFormat,
            emailNotifications: true,
            dailyReminder: true,
            examCountdownAlerts: true,
            theme: themePreference,
          },
        });

        await upsertEnrollment({
          userId: firebaseUser.uid,
          certificationId: selectedCertId,
          targetExamDate,
          currentKnowledgeLevel,
          dailyStudyMinutes,
          previousAttempts,
          onboardingCompleted: true,
        });

        if (selectedCert) {
          await generateOrRefreshTodaySession(firebaseUser.uid, selectedCert, dailyStudyMinutes);
        }

        await refreshUserData();
      }
      navigate(launchAssessment ? '/app/assessment' : '/app/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save onboarding preferences.');
    } finally {
      setSaving(false);
    }
  };

  const stepLabels = [
    'Welcome',
    'Certification',
    'Exam Target',
    'Preferences',
    'Assessment',
  ];

  return (
    <div className="workspace-theme min-h-screen bg-[#090E1A] text-slate-100 flex flex-col">
      <header className="h-16 border-b border-slate-800 px-6 flex items-center justify-between gap-4">
        <BrandMark dark />
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            Step {step} of 5 · {stepLabels[step - 1]}
          </span>
          <ThemeToggle compact />
        </div>
      </header>

      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 flex-1 space-y-8">
        {/* Progress bar */}
        <div className="grid grid-cols-5 gap-2">
          {stepLabels.map((lbl, idx) => (
            <div key={lbl} className="space-y-1.5">
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  idx + 1 <= step ? 'bg-blue-500' : 'bg-slate-800'
                }`}
              />
              <p
                className={`text-[11px] truncate ${
                  idx + 1 === step ? 'text-blue-400 font-semibold' : 'text-slate-500'
                }`}
              >
                {idx + 1}. {lbl}
              </p>
            </div>
          ))}
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-rose-950/50 border border-rose-800 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
          {step === 1 && (
            <>
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-bold text-white">
                  Welcome to CERTIFYAI
                </h1>
                <p className="text-sm text-slate-400">
                  Tell us about your technical background so we calibrate explanations and pacing.
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    What is your professional role?
                  </label>
                  <select
                    value={professionalRole}
                    onChange={(e) => setProfessionalRole(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#090E1A] border border-slate-700 text-sm text-white"
                  >
                    <option>Cloud / Software Engineer</option>
                    <option>Solutions Architect</option>
                    <option>DevOps / Platform Engineer</option>
                    <option>AI / Machine Learning Engineer</option>
                    <option>Security / Network Engineer</option>
                    <option>Engineering Manager / Technical Lead</option>
                    <option>Student / Career Switcher</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    What is your experience level?
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(['beginner', 'intermediate', 'advanced', 'expert'] as ExperienceLevel[]).map(
                      (lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setExperienceLevel(lvl)}
                          className={`py-2.5 px-3 rounded-lg border text-xs font-semibold capitalize transition-colors ${
                            experienceLevel === lvl
                              ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                              : 'bg-[#090E1A] border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          {lvl}
                        </button>
                      ),
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Why are you pursuing this certification?
                  </label>
                  <textarea
                    rows={3}
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#090E1A] border border-slate-700 text-sm text-white"
                  />
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-bold text-white">
                  Select your target certification
                </h1>
                <p className="text-sm text-slate-400">
                  You can add and switch between multiple certification paths anytime later.
                </p>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={certSearch}
                  onChange={(e) => setCertSearch(e.target.value)}
                  placeholder="Search AWS, HashiCorp, Anthropic, or exam code..."
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[#090E1A] border border-slate-700 text-sm text-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
                {filteredCerts.map((c) => {
                  const selected = c.certificationId === selectedCertId;
                  return (
                    <button
                      key={c.certificationId}
                      type="button"
                      onClick={() => setSelectedCertId(c.certificationId)}
                      className={`text-left p-4 rounded-lg border transition-colors space-y-1.5 ${
                        selected
                          ? 'bg-blue-600/15 border-blue-500'
                          : 'bg-[#090E1A] border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-blue-400">
                          {c.provider} · {c.examCode}
                        </span>
                        <span className="text-slate-400">{c.level}</span>
                      </div>
                      <p className="text-sm font-semibold text-white">{c.name}</p>
                      <p className="text-xs text-slate-400">{c.domains.length} exam domains</p>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-bold text-white">
                  Set your exam target
                </h1>
                <p className="text-sm text-slate-400">
                  Target path: <strong className="text-white">{selectedCert?.name}</strong> (
                  {selectedCert?.examCode})
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Planned Examination Date
                  </label>
                  <input
                    type="date"
                    value={targetExamDate}
                    onChange={(e) => setTargetExamDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#090E1A] border border-slate-700 text-sm text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Available Daily Study Time (minutes)
                  </label>
                  <select
                    value={dailyStudyMinutes}
                    onChange={(e) => setDailyStudyMinutes(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#090E1A] border border-slate-700 text-sm text-white"
                  >
                    <option value={15}>15 minutes / day (Focused sprint)</option>
                    <option value={20}>20 minutes / day (Recommended)</option>
                    <option value={30}>30 minutes / day (Accelerated)</option>
                    <option value={45}>45 minutes / day (Intensive)</option>
                    <option value={60}>60 minutes / day (Exam crunch)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Current Knowledge Level
                  </label>
                  <select
                    value={currentKnowledgeLevel}
                    onChange={(e) => setCurrentKnowledgeLevel(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#090E1A] border border-slate-700 text-sm text-white"
                  >
                    <option>Brand new to this exam blueprint</option>
                    <option>Some hands-on exposure</option>
                    <option>Use these tools weekly at work</option>
                    <option>Previously studied and refreshing</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Previous Official Exam Attempts
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={previousAttempts}
                    onChange={(e) => setPreviousAttempts(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#090E1A] border border-slate-700 text-sm text-white font-mono"
                  />
                </div>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-bold text-white">
                  Learning preferences
                </h1>
                <p className="text-sm text-slate-400">
                  Tailor how AI lessons and daily practice sessions are structured.
                </p>
              </div>
              <div className="space-y-5">
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Preferred Explanation & Question Depth
                  </label>
                  <div className="grid grid-cols-3 gap-3">
                    {(['Beginner', 'Intermediate', 'Advanced'] as DifficultyLevel[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setPreferredDifficulty(d)}
                        className={`py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                          preferredDifficulty === d
                            ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                            : 'bg-[#090E1A] border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Preferred Learning Format
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      { id: 'mixed', title: 'Balanced Loop (Recommended)', desc: 'Short concept lesson + practice quiz + flashcards' },
                      { id: 'practice_heavy', title: 'Practice-Heavy Drills', desc: 'More scenario questions with deep option breakdowns' },
                      { id: 'visual_lessons', title: 'Concept-First Deep Dives', desc: 'Longer structured AI lessons before quizzing' },
                      { id: 'flashcards_first', title: 'Rapid Recall & Flashcards', desc: 'Higher spaced-repetition review cadence' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setPreferredFormat(f.id as UserPreferences['preferredFormat'])
                        }
                        className={`text-left p-4 rounded-lg border transition-colors ${
                          preferredFormat === f.id
                            ? 'bg-blue-600/15 border-blue-500'
                            : 'bg-[#090E1A] border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <p className="text-sm font-semibold text-white">{f.title}</p>
                        <p className="text-xs text-slate-400 mt-1">{f.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {step === 5 && (
            <div className="space-y-6">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h1 className="font-display text-2xl font-bold text-white">
                    Ready for your Adaptive Baseline Assessment
                  </h1>
                  <p className="text-sm text-slate-400 mt-1">
                    Your study profile is configured for{' '}
                    <strong className="text-white">{selectedCert?.name}</strong> ({dailyStudyMinutes}{' '}
                    min/day, exam target {targetExamDate}).
                  </p>
                </div>
              </div>

              <div className="bg-[#090E1A] border border-slate-800 rounded-lg p-5 space-y-2.5 text-sm text-slate-300">
                <p className="font-semibold text-white">What happens next:</p>
                <ul className="space-y-1.5 text-xs text-slate-400 list-disc pl-5">
                  <li>Sample across all {selectedCert?.domains.length || 4} official examination domains.</li>
                  <li>Difficulty adapts in real time based on your answers.</li>
                  <li>Instant gap analysis and your personalized daily study session generate automatically upon completion.</li>
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleFinishAndLaunchAssessment(true)}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold"
                >
                  {saving ? 'Saving Profile...' : 'Begin Initial Adaptive Assessment'}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleFinishAndLaunchAssessment(false)}
                  className="px-5 py-3 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-300 hover:text-white text-sm font-medium"
                >
                  Go to Dashboard First
                </button>
              </div>
            </div>
          )}

          {/* Navigation Controls */}
          {step < 5 && (
            <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
              <button
                type="button"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white disabled:opacity-30 text-sm font-medium"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(5, s + 1))}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
              >
                Continue
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
