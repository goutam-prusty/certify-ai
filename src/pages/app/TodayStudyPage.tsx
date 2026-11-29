import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Layers,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  Target,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiService } from '../../services/api';
import {
  fetchLessonsByCertification,
  fetchStudyMaterialsByCertification,
  fetchTodayStudySession,
  generateOrRefreshTodaySession,
  logStudyActivityAndGamification,
  savePersistedLesson,
  updateStudySessionStep,
} from '../../services/firestoreService';
import type { Lesson, StudyMaterial, StudySession } from '../../types/models';

type DepthTab = 'Beginner' | 'Intermediate' | 'Advanced';

export default function TodayStudyPage() {
  const {
    firebaseUser,
    profile,
    activeCertification,
    activeEnrollment,
    isAdmin,
    refreshUserData,
  } = useAuth();

  const [session, setSession] = useState<StudySession | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [studyMaterials, setStudyMaterials] = useState<StudyMaterial[]>([]);
  const [expandedMaterialId, setExpandedMaterialId] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [depthTab, setDepthTab] = useState<DepthTab>('Intermediate');
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());

  // Review quiz inside lesson
  const [reviewSelections, setReviewSelections] = useState<Record<number, number>>({});
  const [reviewSubmitted, setReviewSubmitted] = useState<Record<number, boolean>>({});

  // AI Enhancements
  const [generatingLesson, setGeneratingLesson] = useState(false);
  const [coachingBusy, setCoachingBusy] = useState(false);
  const [coachingNote, setCoachingNote] = useState<{
    rationale: string;
    recommendedOrder: string[];
    dailyTips: string[];
  } | null>(null);

  const [extraAiPanel, setExtraAiPanel] = useState<{ title: string; body: string } | null>(null);
  const [extraAiBusy, setExtraAiBusy] = useState(false);
  const [extraGeneratedQs, setExtraGeneratedQs] = useState<
    { questionText: string; options: { id: string; text: string }[]; correctAnswer: string[]; explanation: string }[]
  >([]);
  const [aiError, setAiError] = useState('');

  // Follow-up Tutor Chat
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!firebaseUser || !activeCertification) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        let sess = await fetchTodayStudySession(
          firebaseUser.uid,
          activeCertification.certificationId,
        );
        if (!sess) {
          sess = await generateOrRefreshTodaySession(
            firebaseUser.uid,
            activeCertification,
            activeEnrollment?.dailyStudyMinutes || profile?.preferences?.dailyStudyMinutes || 20,
          );
        }
        const [certLessons, certMaterials] = await Promise.all([
          fetchLessonsByCertification(activeCertification.certificationId),
          fetchStudyMaterialsByCertification(activeCertification.certificationId).catch(() => []),
        ]);
        if (!active) return;
        setSession(sess);
        setLessons(certLessons);
        setStudyMaterials(certMaterials);
        const focusMatch =
          certLessons.find((l) => l.domainId === sess.focusDomainId) || certLessons[0];
        if (focusMatch) setSelectedLessonId(focusMatch.lessonId);
      } catch (err) {
        console.error('Error loading today session:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, activeCertification, activeEnrollment?.dailyStudyMinutes, profile?.preferences?.dailyStudyMinutes]);

  const activeLesson = useMemo(
    () => lessons.find((l) => l.lessonId === selectedLessonId) || lessons[0] || null,
    [lessons, selectedLessonId],
  );

  const focusDomain = useMemo(
    () =>
      activeCertification?.domains.find((d) => d.domainId === session?.focusDomainId) ||
      activeCertification?.domains[0] ||
      null,
    [activeCertification, session?.focusDomainId],
  );

  async function handleToggleStep(stepId: string, currentlyCompleted: boolean) {
    if (!session || !firebaseUser || !activeCertification) return;
    const updated = await updateStudySessionStep(session, stepId, !currentlyCompleted);
    setSession(updated);
    if (!currentlyCompleted) {
      const step = session.activities.find((a) => a.id === stepId);
      await logStudyActivityAndGamification({
        userId: firebaseUser.uid,
        certificationId: activeCertification.certificationId,
        activityType: step?.type === 'practice' ? 'practice' : step?.type === 'flashcards' ? 'flashcards' : 'lesson',
        duration: step?.durationMinutes || 8,
        xpEarned: 60,
      });
      await refreshUserData();
    }
  }

  function buildMaterialContext(domainId?: string): string | undefined {
    const matching = studyMaterials.filter((m) => !domainId || !m.domainId || m.domainId === domainId);
    const chosen = (matching.length > 0 ? matching : studyMaterials).slice(0, 2);
    if (chosen.length === 0) return undefined;
    return chosen
      .map((m) => `[${m.title}]\n${m.content.slice(0, 1100)}`)
      .join('\n\n')
      .slice(0, 2400);
  }

  async function handleGenerateAiLesson() {
    if (!activeCertification || !focusDomain || !firebaseUser) return;
    setAiError('');
    setGeneratingLesson(true);
    try {
      const topic = focusDomain.topics[0] || focusDomain.name;
      const res = await apiService.generateLesson({
        certificationId: activeCertification.certificationId,
        certificationName: activeCertification.name,
        examCode: activeCertification.examCode,
        domainName: focusDomain.name,
        topic,
        difficulty: depthTab,
        studyMaterialContext: buildMaterialContext(focusDomain.domainId),
      });
      // Admins can persist published lessons globally; learners keep AI lesson in session state (or save if admin)
      const localLesson: Lesson = {
        lessonId: `ai_lesson_${Date.now()}`,
        certificationId: activeCertification.certificationId,
        domainId: focusDomain.domainId,
        topicId: topic,
        title: res.title,
        content: res.content,
        difficulty: depthTab,
        source: 'ai_generated',
        status: 'published',
      };
      if (isAdmin) {
        const persisted = await savePersistedLesson({
          certificationId: localLesson.certificationId,
          domainId: localLesson.domainId,
          topicId: localLesson.topicId,
          title: localLesson.title,
          content: localLesson.content,
          difficulty: localLesson.difficulty,
          source: 'ai_generated',
          status: 'published',
          createdBy: firebaseUser.uid,
        });
        setLessons((prev) => [persisted, ...prev]);
        setSelectedLessonId(persisted.lessonId);
      } else {
        setLessons((prev) => [localLesson, ...prev]);
        setSelectedLessonId(localLesson.lessonId);
      }
      setReviewSelections({});
      setReviewSubmitted({});
      setChatMessages([]);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI lesson.');
    } finally {
      setGeneratingLesson(false);
    }
  }

  async function handleAiStudyCoach() {
    if (!activeCertification) return;
    setAiError('');
    setCoachingBusy(true);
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
      const daysRemaining = activeEnrollment?.targetExamDate
        ? Math.max(
            1,
            Math.ceil(
              (new Date(activeEnrollment.targetExamDate).getTime() - Date.now()) / 86400_000,
            ),
          )
        : 30;
      const res = await apiService.generateStudyPlan({
        certificationId: activeCertification.certificationId,
        certificationName: activeCertification.name,
        examCode: activeCertification.examCode,
        domainScores,
        daysRemaining,
        dailyMinutes:
          activeEnrollment?.dailyStudyMinutes || profile?.preferences?.dailyStudyMinutes || 20,
      });
      setCoachingNote({
        rationale: res.rationale,
        recommendedOrder: res.recommendedOrder,
        dailyTips: res.dailyTips,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to refresh AI coaching plan.');
    } finally {
      setCoachingBusy(false);
    }
  }

  async function handleExplainAction(mode: 'simpler' | 'examples') {
    if (!activeCertification || !activeLesson) return;
    setAiError('');
    setExtraAiBusy(true);
    try {
      const res = await apiService.explainConcept({
        certificationId: activeCertification.certificationId,
        certificationName: activeCertification.name,
        topic: activeLesson.title,
        mode,
        contextText: activeLesson.content.intermediateExplanation,
      });
      setExtraAiPanel({
        title: mode === 'simpler' ? 'Simpler Plain-Language Explanation' : 'Additional Real-World Engineering Examples',
        body: res.explanation,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI explanation failed.');
    } finally {
      setExtraAiBusy(false);
    }
  }

  async function handleGenerateExtraQuestions() {
    if (!activeCertification || !activeLesson || !focusDomain) return;
    setAiError('');
    setExtraAiBusy(true);
    try {
      const res = await apiService.generateQuestions({
        certificationId: activeCertification.certificationId,
        certificationName: activeCertification.name,
        examCode: activeCertification.examCode,
        domainId: activeLesson.domainId,
        domainName: focusDomain.name,
        topic: activeLesson.topicId || activeLesson.title,
        difficulty: 'Medium',
        count: 3,
        studyMaterialContext: buildMaterialContext(activeLesson.domainId),
      });
      setExtraGeneratedQs(
        res.questions.map((q) => ({
          questionText: q.questionText,
          options: q.options,
          correctAnswer: q.correctAnswer,
          explanation: q.explanations.correct,
        })),
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate extra practice questions.');
    } finally {
      setExtraAiBusy(false);
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim() || !activeCertification || !activeLesson || chatBusy) return;
    const nextMessages = [...chatMessages, { role: 'user' as const, text: chatInput.trim() }];
    setChatMessages(nextMessages);
    setChatInput('');
    setChatBusy(true);
    setAiError('');
    try {
      const matCtx = buildMaterialContext(activeLesson.domainId);
      const res = await apiService.tutorChat({
        certificationId: activeCertification.certificationId,
        certificationName: activeCertification.name,
        topic: activeLesson.title,
        lessonContext: `${activeLesson.content.intermediateExplanation}\nTraps: ${activeLesson.content.commonExamTraps.join('; ')}${matCtx ? `\n\nApproved Study Notes:\n${matCtx}` : ''}`,
        messages: nextMessages,
      });
      setChatMessages([...nextMessages, { role: 'assistant', text: res.reply }]);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Tutor response unavailable.');
    } finally {
      setChatBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[360px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
      </div>
    );
  }

  const completedCount = session?.activities.filter((a) => a.completed).length || 0;
  const totalSteps = session?.activities.length || 3;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
            Daily Adaptive Study Plan · {activeCertification?.examCode}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Today’s Personalized Session
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {session?.rationale || 'Focused micro-learning aligned to your highest-impact exam domain.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleAiStudyCoach}
            disabled={coachingBusy}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-blue-500/50 hover:text-white disabled:opacity-50"
          >
            {coachingBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5 text-blue-400" />}
            AI Study Coach Refresh
          </button>
          <div className="rounded-lg border border-slate-800 bg-[#111827] px-3.5 py-2 text-xs font-mono text-slate-300 tabular-nums">
            {completedCount}/{totalSteps} Steps Completed
          </div>
        </div>
      </div>

      {aiError && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{aiError}</span>
        </div>
      )}

      {coachingNote && (
        <div className="rounded-xl border border-blue-500/30 bg-blue-950/25 p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-400">
            <Sparkles className="h-4 w-4" />
            AI Study Plan Guidance
          </div>
          <p className="mt-2 text-sm text-slate-200">{coachingNote.rationale}</p>
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <p className="text-xs font-semibold text-slate-300">Priority Domain Order</p>
              <ol className="mt-1.5 list-inside list-decimal space-y-1 text-xs text-slate-400">
                {coachingNote.recommendedOrder.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ol>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-300">Today’s Execution Tips</p>
              <ul className="mt-1.5 list-inside list-disc space-y-1 text-xs text-slate-400">
                {coachingNote.dailyTips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* 3-Step Daily Checklist */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {(session?.activities || []).map((step, index) => (
          <div
            key={step.id}
            className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
              step.completed
                ? 'border-emerald-500/30 bg-emerald-950/15'
                : 'border-slate-800 bg-[#111827]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-mono uppercase">Step {index + 1} · {step.durationMinutes} min</span>
                <button
                  type="button"
                  onClick={() => handleToggleStep(step.id, step.completed)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                    step.completed
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {step.completed ? 'Completed' : 'Mark Done'}
                </button>
              </div>
              <h2 className="mt-3 font-display text-base font-semibold text-white">{step.title}</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{step.description}</p>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800/80">
              {step.type === 'lesson' ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400">
                  <BookOpen className="h-3.5 w-3.5" /> Active Below
                </span>
              ) : step.type === 'practice' ? (
                <Link
                  to={
                    step.domainId
                      ? `/app/practice?domain=${encodeURIComponent(step.domainId)}`
                      : '/app/practice'
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300"
                >
                  <Target className="h-3.5 w-3.5" />
                  Launch Targeted Practice <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <Link
                  to="/app/flashcards"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Review Due Flashcards <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Approved Certification Study Materials (from Admin Content Library) */}
      {studyMaterials.length > 0 && (
        <div className="rounded-xl border border-emerald-500/25 bg-[#111827] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-sm font-semibold text-white">
                Approved Certification Study Materials ({studyMaterials.length})
              </h2>
            </div>
            <span className="text-[11px] font-medium text-emerald-400">
              Verified Library · Used to ground AI tutoring
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {studyMaterials.map((mat) => {
              const open = expandedMaterialId === mat.materialId;
              return (
                <div
                  key={mat.materialId}
                  className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-white">{mat.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {mat.materialType.replace('_', ' ')}
                        {mat.provenance?.sourceFileName ? ` · ${mat.provenance.sourceFileName}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedMaterialId(open ? null : mat.materialId)}
                      className="shrink-0 font-semibold text-blue-400 hover:text-blue-300"
                    >
                      {open ? 'Hide' : 'Read'}
                    </button>
                  </div>
                  {open ? (
                    <div className="mt-3 max-h-64 overflow-y-auto whitespace-pre-line border-t border-slate-800 pt-2.5 text-slate-300 leading-relaxed">
                      {mat.content}
                    </div>
                  ) : (
                    <p className="mt-2 line-clamp-2 text-slate-400">
                      {mat.summary || mat.content}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Lesson & AI Tutor Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Lesson Library & Reader */}
        <div className="space-y-6 lg:col-span-8">
          {/* Lesson selector bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-400">Select Lesson:</span>
              <select
                value={selectedLessonId}
                onChange={(e) => {
                  setSelectedLessonId(e.target.value);
                  setReviewSelections({});
                  setReviewSubmitted({});
                  setExtraAiPanel(null);
                  setExtraGeneratedQs([]);
                }}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-blue-500 focus:outline-none"
              >
                {lessons.map((l) => (
                  <option key={l.lessonId} value={l.lessonId}>
                    {l.title} ({l.difficulty})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleGenerateAiLesson}
              disabled={generatingLesson}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {generatingLesson ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Generate Custom AI Lesson
            </button>
          </div>

          {activeLesson ? (
            <article className="space-y-6 rounded-xl border border-slate-800 bg-[#111827] p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
                <div>
                  <p className="text-xs font-medium text-blue-400">
                    {activeLesson.topicId} · {activeLesson.difficulty}
                    {activeLesson.source === 'ai_generated' ? ' · AI Tailored' : ' · Curated Blueprint Lesson'}
                  </p>
                  <h2 className="mt-1 font-display text-xl font-bold text-white sm:text-2xl">
                    {activeLesson.title}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBookmarkedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(activeLesson.lessonId)) next.delete(activeLesson.lessonId);
                        else next.add(activeLesson.lessonId);
                        return next;
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      bookmarkedIds.has(activeLesson.lessonId)
                        ? 'border-blue-500 bg-blue-500/15 text-blue-300'
                        : 'border-slate-700 text-slate-300 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    {bookmarkedIds.has(activeLesson.lessonId) ? 'Bookmarked' : 'Bookmark'}
                  </button>
                </div>
              </div>

              {/* Depth Toggle Tabs */}
              <div>
                <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                  {(['Beginner', 'Intermediate', 'Advanced'] as DepthTab[]).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setDepthTab(tab)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        depthTab === tab
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab} Depth
                    </button>
                  ))}
                </div>
                <p className="mt-4 text-sm leading-relaxed text-slate-200">
                  {depthTab === 'Beginner'
                    ? activeLesson.content.beginnerExplanation || activeLesson.content.simpleExplanation
                    : depthTab === 'Intermediate'
                      ? activeLesson.content.intermediateExplanation
                      : activeLesson.content.advancedExplanation || activeLesson.content.detailedTechnicalExplanation}
                </p>
              </div>

              {/* Action Buttons: Simpler / Real-World Examples / Extra Practice */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleExplainAction('simpler')}
                  disabled={extraAiBusy}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-500/50 hover:text-white disabled:opacity-50"
                >
                  Simpler Explanation
                </button>
                <button
                  type="button"
                  onClick={() => handleExplainAction('examples')}
                  disabled={extraAiBusy}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-500/50 hover:text-white disabled:opacity-50"
                >
                  More Real-World Examples
                </button>
                <button
                  type="button"
                  onClick={handleGenerateExtraQuestions}
                  disabled={extraAiBusy}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-500/50 hover:text-white disabled:opacity-50"
                >
                  Generate Extra Practice Questions
                </button>
                {extraAiBusy && <Loader2 className="h-4 w-4 animate-spin text-blue-400" />}
              </div>

              {extraAiPanel && (
                <div className="rounded-xl border border-blue-500/30 bg-blue-950/20 p-4">
                  <p className="text-xs font-semibold text-blue-300">{extraAiPanel.title}</p>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-200">
                    {extraAiPanel.body}
                  </p>
                </div>
              )}

              {extraGeneratedQs.length > 0 && (
                <div className="space-y-3 rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                    AI Bonus Practice Drills
                  </p>
                  {extraGeneratedQs.map((q, idx) => (
                    <div key={idx} className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 text-xs">
                      <p className="font-semibold text-white">
                        {idx + 1}. {q.questionText}
                      </p>
                      <ul className="mt-2 space-y-1 text-slate-300">
                        {q.options.map((opt) => (
                          <li key={opt.id}>
                            <span className="font-mono text-slate-400">{opt.id}.</span> {opt.text}
                          </li>
                        ))}
                      </ul>
                      <details className="mt-2 text-emerald-300">
                        <summary className="cursor-pointer font-medium">Reveal Answer & Explanation</summary>
                        <p className="mt-1 text-slate-300">
                          <strong>Answer: {q.correctAnswer.join(', ')}</strong> — {q.explanation}
                        </p>
                      </details>
                    </div>
                  ))}
                </div>
              )}

              {/* Structured Lesson Sections */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Important Concepts
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-300">
                    {activeLesson.content.importantConcepts.map((item, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-blue-400">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-amber-500/25 bg-amber-950/15 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Common Exam Traps
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-amber-100/90">
                    {activeLesson.content.commonExamTraps.map((trap, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-amber-400">!</span>
                        <span>{trap}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Real-World Examples
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-300">
                    {activeLesson.content.realWorldExamples.map((ex, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-emerald-400">→</span>
                        <span>{ex}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Practical Scenarios
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-300">
                    {activeLesson.content.practicalScenarios.map((sc, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-indigo-400">▸</span>
                        <span>{sc}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Key Takeaways */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                  Key Takeaways
                </h3>
                <ul className="mt-2.5 grid grid-cols-1 gap-2 text-xs text-slate-200 sm:grid-cols-2">
                  {activeLesson.content.keyTakeaways.map((tk, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{tk}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Interactive Review Questions (5 Questions) */}
              {activeLesson.content.reviewQuestions.length > 0 && (
                <div className="space-y-4 border-t border-slate-800 pt-5">
                  <h3 className="font-display text-base font-semibold text-white">
                    Lesson Knowledge Check ({activeLesson.content.reviewQuestions.length} Questions)
                  </h3>
                  {activeLesson.content.reviewQuestions.map((rq, qIdx) => {
                    const selected = reviewSelections[qIdx];
                    const submitted = Boolean(reviewSubmitted[qIdx]);
                    const isRight = selected === rq.correctIndex;

                    return (
                      <div
                        key={qIdx}
                        className="rounded-lg border border-slate-800 bg-slate-900/60 p-4"
                      >
                        <p className="text-sm font-medium text-white">
                          {qIdx + 1}. {rq.question}
                        </p>
                        <div className="mt-3 space-y-2">
                          {rq.options.map((opt, oIdx) => {
                            const picked = selected === oIdx;
                            let optStyle =
                              'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-slate-500';
                            if (submitted) {
                              if (oIdx === rq.correctIndex) {
                                optStyle = 'border-emerald-500 bg-emerald-950/30 text-emerald-200';
                              } else if (picked) {
                                optStyle = 'border-red-500 bg-red-950/30 text-red-200';
                              }
                            } else if (picked) {
                              optStyle = 'border-blue-500 bg-blue-950/40 text-white';
                            }

                            return (
                              <button
                                key={oIdx}
                                type="button"
                                disabled={submitted}
                                onClick={() =>
                                  setReviewSelections((prev) => ({ ...prev, [qIdx]: oIdx }))
                                }
                                className={`block w-full rounded-lg border px-3.5 py-2 text-left text-xs transition-colors ${optStyle}`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>

                        <div className="mt-3 flex items-center justify-between">
                          {!submitted ? (
                            <button
                              type="button"
                              disabled={selected === undefined}
                              onClick={() =>
                                setReviewSubmitted((prev) => ({ ...prev, [qIdx]: true }))
                              }
                              className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
                            >
                              Check Answer
                            </button>
                          ) : (
                            <p
                              className={`text-xs leading-relaxed ${
                                isRight ? 'text-emerald-300' : 'text-amber-300'
                              }`}
                            >
                              <strong>{isRight ? 'Correct.' : 'Review:'}</strong> {rq.explanation}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
              No lessons loaded for this certification yet. Click “Generate Custom AI Lesson” above to create one immediately.
            </div>
          )}
        </div>

        {/* Right: Contextual AI Follow-Up Tutor */}
        <div className="lg:col-span-4">
          <div className="sticky top-20 flex h-[600px] flex-col rounded-xl border border-slate-800 bg-[#111827]">
            <div className="border-b border-slate-800 p-4">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-blue-400" />
                <h3 className="font-display text-sm font-semibold text-white">
                  Lesson Follow-Up Tutor
                </h3>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Ask clarifying questions about {activeLesson?.topicId || 'this topic'} or compare tricky exam services.
              </p>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
              {chatMessages.length === 0 && (
                <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 text-slate-400">
                  <p className="font-medium text-slate-300">Suggested prompts:</p>
                  <button
                    type="button"
                    onClick={() =>
                      setChatInput(
                        `Give me a quick comparison table for the most easily confused concepts in ${activeLesson?.title || 'this lesson'}.`,
                      )
                    }
                    className="block w-full rounded bg-slate-800/80 px-2.5 py-1.5 text-left text-slate-300 hover:bg-slate-800 hover:text-white"
                  >
                    Compare commonly confused exam concepts
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setChatInput(
                        `What exact keywords in an ${activeCertification?.examCode || 'exam'} question signal this solution?`,
                      )
                    }
                    className="block w-full rounded bg-slate-800/80 px-2.5 py-1.5 text-left text-slate-300 hover:bg-slate-800 hover:text-white"
                  >
                    Exam keyword triggers to watch for
                  </button>
                </div>
              )}

              {chatMessages.map((msg, i) => (
                <div
                  key={i}
                  className={`rounded-lg p-3 leading-relaxed ${
                    msg.role === 'user'
                      ? 'ml-6 bg-blue-600 text-white'
                      : 'mr-4 border border-slate-800 bg-slate-900 text-slate-200 whitespace-pre-line'
                  }`}
                >
                  {msg.text}
                </div>
              ))}

              {chatBusy && (
                <div className="flex items-center gap-2 text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400" />
                  Thinking through exam specifics...
                </div>
              )}
            </div>

            <form onSubmit={handleSendChat} className="border-t border-slate-800 p-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask a follow-up question..."
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || chatBusy}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40"
                  aria-label="Send message"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
