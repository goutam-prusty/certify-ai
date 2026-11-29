import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  FileQuestion,
  FolderOpen,
  GraduationCap,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiService } from '../../services/api';
import AiArchitectureTab from './AiArchitectureTab';
import AiOperationsTab from './AiOperationsTab';
import ContentLibraryTab from './ContentLibraryTab';
import {
  adminDeleteLesson,
  adminDeleteQuestion,
  adminFetchAllUsers,
  adminFetchPlatformAnalytics,
  adminUpdateLessonStatus,
  adminUpdateUserAccess,
  adminUpsertCertification,
  adminUpsertQuestion,
  fetchAllLessonsAdmin,
  fetchAllQuestionsAdmin,
  fetchCertifications,
  makeId,
  savePersistedLesson,
  seedCatalogToFirestore,
} from '../../services/firestoreService';
import type {
  Certification,
  Lesson,
  Question,
  QuestionDifficulty,
  UserProfile,
} from '../../types/models';

type AdminTab =
  | 'overview'
  | 'content-library'
  | 'ai-operations'
  | 'ai-architecture'
  | 'certifications'
  | 'questions'
  | 'lessons'
  | 'users';

export default function AdminDashboardPage() {
  const { firebaseUser, refreshCatalog } = useAuth();
  const location = useLocation();

  const initialTab: AdminTab = location.pathname.includes('/content-library')
    ? 'content-library'
    : location.pathname.includes('/ai-operations')
      ? 'ai-operations'
      : location.pathname.includes('/ai-architecture')
        ? 'ai-architecture'
        : location.pathname.includes('/users')
          ? 'users'
          : location.pathname.includes('/certifications')
            ? 'certifications'
            : location.pathname.includes('/questions')
              ? 'questions'
              : location.pathname.includes('/lessons')
                ? 'lessons'
                : 'overview';

  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Data collections
  const [analytics, setAnalytics] = useState({
    totalUsers: 0,
    activeLearners: 0,
    totalAssessments: 0,
    totalPracticeAttempts: 0,
    totalMockExams: 0,
    totalEnrollments: 0,
  });
  const [certs, setCerts] = useState<Certification[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);

  // Seeding
  const [seeding, setSeeding] = useState(false);

  // New Cert Form
  const [certName, setCertName] = useState('');
  const [certProvider, setCertProvider] = useState('AWS');
  const [certCode, setCertCode] = useState('');
  const [certLevel, setCertLevel] = useState<Certification['level']>('Associate');
  const [certDuration, setCertDuration] = useState(130);
  const [certPass, setCertPass] = useState(72);

  // Question Management (AI Drafts + Bulk JSON Import)
  const [qCertId, setQCertId] = useState('aws-aif-c01');
  const [qDiff, setQDiff] = useState<QuestionDifficulty>('Medium');
  const [aiDraftQuestions, setAiDraftQuestions] = useState<
    Omit<Question, 'questionId' | 'createdAt' | 'updatedAt'>[]
  >([]);
  const [bulkJson, setBulkJson] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  // Lesson Generation
  const [lCertId, setLCertId] = useState('aws-aif-c01');
  const [lTopic, setLTopic] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  async function loadAll() {
    setLoading(true);
    setErrorMsg('');
    try {
      const [an, cList, qList, lList, uList] = await Promise.all([
        adminFetchPlatformAnalytics(),
        fetchCertifications(true),
        fetchAllQuestionsAdmin(),
        fetchAllLessonsAdmin(),
        adminFetchAllUsers(),
      ]);
      setAnalytics(an);
      setCerts(cList);
      setQuestions(qList);
      setLessons(lList);
      setUsers(uList);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load admin datasets.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleSeedCatalog() {
    setSeeding(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const counts = await seedCatalogToFirestore();
      await refreshCatalog();
      await loadAll();
      setStatusMsg(
        `Seeded ${counts.certifications} certifications, ${counts.questions} questions, ${counts.lessons} lessons, and ${counts.mockExams} mock exams into Firestore.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Seeding failed.');
    } finally {
      setSeeding(false);
    }
  }

  async function handleCreateCertification(e: React.FormEvent) {
    e.preventDefault();
    if (!certName.trim() || !certCode.trim()) return;
    setErrorMsg('');
    const id = `${certProvider}-${certCode}`.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    try {
      await adminUpsertCertification({
        certificationId: id,
        name: certName.trim(),
        provider: certProvider.trim(),
        examCode: certCode.trim().toUpperCase(),
        level: certLevel,
        difficulty: certLevel === 'Foundational' ? 'Beginner' : certLevel === 'Professional' ? 'Advanced' : 'Intermediate',
        description: `Official blueprint aligned preparation path for ${certName.trim()} (${certCode.trim().toUpperCase()}).`,
        examDuration: certDuration,
        questionCount: 65,
        passingThreshold: certPass,
        active: true,
        domains: [
          { domainId: `${id}-d1`, name: 'Core Architecture & Fundamentals', weight: 35, description: 'Foundational concepts and design.', topics: ['Core Services', 'Architecture'] },
          { domainId: `${id}-d2`, name: 'Implementation & Security', weight: 35, description: 'Security controls and implementation.', topics: ['Security', 'Operations'] },
          { domainId: `${id}-d3`, name: 'Optimization & Troubleshooting', weight: 30, description: 'Cost, performance, and reliability.', topics: ['Troubleshooting', 'Optimization'] },
        ],
      });
      setCertName('');
      setCertCode('');
      await refreshCatalog();
      await loadAll();
      setStatusMsg(`Certification ${certCode.toUpperCase()} saved to Firestore.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save certification.');
    }
  }

  async function handleToggleCertActive(cert: Certification) {
    try {
      await adminUpsertCertification({ ...cert, active: !cert.active });
      await refreshCatalog();
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update certification.');
    }
  }

  async function handleGenerateDraftQuestions() {
    const cert = certs.find((c) => c.certificationId === qCertId) || certs[0];
    if (!cert) return;
    setAiBusy(true);
    setErrorMsg('');
    try {
      const dom = cert.domains[0];
      const res = await apiService.generateQuestions({
        certificationId: cert.certificationId,
        certificationName: cert.name,
        examCode: cert.examCode,
        domainId: dom.domainId,
        domainName: dom.name,
        topic: dom.topics[0] || dom.name,
        difficulty: qDiff,
        count: 3,
      });
      setAiDraftQuestions(res.questions);
      setStatusMsg('Generated 3 AI draft questions. Review and click Approve & Publish below.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI question generation failed.');
    } finally {
      setAiBusy(false);
    }
  }

  async function handlePublishDraftQuestion(idx: number) {
    const draft = aiDraftQuestions[idx];
    if (!draft) return;
    try {
      await adminUpsertQuestion({
        ...draft,
        questionId: makeId('q'),
        status: 'published',
      });
      setAiDraftQuestions((prev) => prev.filter((_, i) => i !== idx));
      await loadAll();
      setStatusMsg('Question approved and published to live bank.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish question.');
    }
  }

  async function handleBulkImport() {
    if (!bulkJson.trim()) return;
    setErrorMsg('');
    try {
      const parsed = JSON.parse(bulkJson);
      if (!Array.isArray(parsed)) throw new Error('Bulk import must be a JSON array of questions.');
      let imported = 0;
      for (const item of parsed) {
        if (!item.questionText || !item.certificationId || !item.domainId) continue;
        await adminUpsertQuestion({
          questionId: item.questionId || makeId('q_imp'),
          certificationId: item.certificationId,
          domainId: item.domainId,
          topicId: item.topicId || 'Imported Topic',
          questionText: String(item.questionText),
          options: item.options || [],
          correctAnswer: item.correctAnswer || ['A'],
          explanations: item.explanations || { correct: 'Imported explanation', options: {} },
          difficulty: item.difficulty || 'Medium',
          questionType: item.questionType || 'single_choice',
          source: 'curated',
          status: 'published',
        });
        imported += 1;
      }
      setBulkJson('');
      await loadAll();
      setStatusMsg(`Imported ${imported} questions successfully.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid JSON import payload.');
    }
  }

  async function handleGenerateAdminLesson(e: React.FormEvent) {
    e.preventDefault();
    const cert = certs.find((c) => c.certificationId === lCertId) || certs[0];
    if (!cert || !firebaseUser) return;
    setAiBusy(true);
    setErrorMsg('');
    try {
      const dom = cert.domains[0];
      const topic = lTopic.trim() || dom.topics[0] || dom.name;
      const res = await apiService.generateLesson({
        certificationName: cert.name,
        examCode: cert.examCode,
        domainName: dom.name,
        topic,
        difficulty: 'Intermediate',
      });
      await savePersistedLesson({
        certificationId: cert.certificationId,
        domainId: dom.domainId,
        topicId: topic,
        title: res.title,
        content: res.content,
        difficulty: 'Intermediate',
        source: 'ai_generated',
        status: 'draft',
        createdBy: firebaseUser.uid,
      });
      setLTopic('');
      await loadAll();
      setStatusMsg('AI lesson generated as Draft. Approve & Publish when ready.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI lesson generation failed.');
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
            Role-Protected Operations Console
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            CERTIFYAI Admin Console
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage certifications, question banks, AI-assisted content approval, and learner accounts.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSeedCatalog}
          disabled={seeding}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {seeding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />}
          Seed / Sync Full Catalog to Firestore
        </button>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-4 py-3 text-sm text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        {(
          [
            ['overview', 'Overview', '/admin', BarChart3],
            ['content-library', 'Content Library', '/admin/content-library', FolderOpen],
            ['ai-operations', 'AI Operations', '/admin/ai-operations', Activity],
            ['ai-architecture', 'AI Architecture', '/admin/ai-architecture', Cpu],
            ['certifications', `Certifications (${certs.length})`, '/admin/certifications', GraduationCap],
            ['questions', `Questions (${questions.length})`, '/admin/questions', FileQuestion],
            ['lessons', `Lessons (${lessons.length})`, '/admin/lessons', BookOpen],
            ['users', `Users (${users.length})`, '/admin/users', Users],
          ] as [AdminTab, string, string, typeof BarChart3][]
        ).map(([key, label, path, Icon]) => (
          <Link
            key={key}
            to={path}
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === key
                ? 'bg-blue-600 text-white'
                : 'bg-slate-900 text-slate-400 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </Link>
        ))}
      </div>

      {loading ? (
        <div className="flex min-h-[260px] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-blue-500" />
        </div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
              {[
                { label: 'Total Registered Users', val: analytics.totalUsers },
                { label: 'Active Learners', val: analytics.activeLearners },
                { label: 'Certification Enrollments', val: analytics.totalEnrollments },
                { label: 'Completed Assessments', val: analytics.totalAssessments },
                { label: 'Practice Attempts Logged', val: analytics.totalPracticeAttempts },
                { label: 'Timed Mock Exams Graded', val: analytics.totalMockExams },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl border border-slate-800 bg-[#111827] p-5">
                  <p className="text-xs text-slate-400">{stat.label}</p>
                  <p className="mt-2 font-mono text-3xl font-bold text-white tabular-nums">
                    {stat.val}
                  </p>
                </div>
              ))}
            </div>
          )}

          {tab === 'content-library' && (
            <ContentLibraryTab
              certifications={certs}
              questions={questions}
              onDataChanged={loadAll}
            />
          )}

          {tab === 'ai-operations' && <AiOperationsTab />}

          {tab === 'ai-architecture' && <AiArchitectureTab />}

          {tab === 'certifications' && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateCertification}
                className="grid grid-cols-1 gap-4 rounded-xl border border-slate-800 bg-[#111827] p-5 sm:grid-cols-6"
              >
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-400">Certification Name</label>
                  <input
                    required
                    value={certName}
                    onChange={(e) => setCertName(e.target.value)}
                    placeholder="e.g., AWS Security Specialty"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Provider</label>
                  <input
                    required
                    value={certProvider}
                    onChange={(e) => setCertProvider(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Exam Code</label>
                  <input
                    required
                    value={certCode}
                    onChange={(e) => setCertCode(e.target.value)}
                    placeholder="SCS-C02"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Level</label>
                  <select
                    value={certLevel}
                    onChange={(e) => setCertLevel(e.target.value as Certification['level'])}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  >
                    <option value="Foundational">Foundational</option>
                    <option value="Associate">Associate</option>
                    <option value="Professional">Professional</option>
                    <option value="Specialty">Specialty</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Cert
                  </button>
                </div>
              </form>

              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#111827]">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/60 text-slate-400">
                      <th className="px-4 py-3">Exam</th>
                      <th className="px-4 py-3">Provider</th>
                      <th className="px-4 py-3">Domains</th>
                      <th className="px-4 py-3">Pass %</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-slate-200">
                    {certs.map((c) => (
                      <tr key={c.certificationId}>
                        <td className="px-4 py-3 font-medium">
                          {c.name} <span className="font-mono text-blue-400">({c.examCode})</span>
                        </td>
                        <td className="px-4 py-3">{c.provider}</td>
                        <td className="px-4 py-3 font-mono">{c.domains.length}</td>
                        <td className="px-4 py-3 font-mono">{c.passingThreshold}%</td>
                        <td className="px-4 py-3">
                          <span className={c.active ? 'text-emerald-400' : 'text-slate-500'}>
                            {c.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleToggleCertActive(c)}
                            className="text-blue-400 hover:text-blue-300"
                          >
                            {c.active ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'questions' && (
            <div className="space-y-6">
              {/* AI Question Generator with Review-before-Publish */}
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      value={qCertId}
                      onChange={(e) => setQCertId(e.target.value)}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    >
                      {certs.map((c) => (
                        <option key={c.certificationId} value={c.certificationId}>
                          {c.examCode} — {c.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={qDiff}
                      onChange={(e) => setQDiff(e.target.value as QuestionDifficulty)}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    >
                      <option value="Easy">Easy</option>
                      <option value="Medium">Medium</option>
                      <option value="Hard">Hard</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => void handleGenerateDraftQuestions()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    Generate AI Drafts (Review Before Publish)
                  </button>
                </div>

                {aiDraftQuestions.length > 0 && (
                  <div className="space-y-3 border-t border-slate-800 pt-4">
                    <p className="text-xs font-semibold text-amber-300">
                      Pending AI Drafts ({aiDraftQuestions.length})
                    </p>
                    {aiDraftQuestions.map((dq, i) => (
                      <div
                        key={i}
                        className="flex flex-col gap-3 rounded-lg border border-slate-700 bg-slate-900/70 p-4 text-xs sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div>
                          <p className="font-semibold text-white">{dq.questionText}</p>
                          <p className="mt-1 text-slate-400">
                            Answer: {dq.correctAnswer.join(', ')} · {dq.explanations.correct}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handlePublishDraftQuestion(i)}
                          className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500"
                        >
                          Approve & Publish
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Bulk JSON Import */}
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Upload className="h-4 w-4 text-blue-400" />
                  Bulk Import Questions (JSON Array)
                </div>
                <textarea
                  rows={3}
                  value={bulkJson}
                  onChange={(e) => setBulkJson(e.target.value)}
                  placeholder='[{"certificationId":"aws-aif-c01","domainId":"aif-d1","topicId":"ML Basics","questionText":"...","options":[{"id":"A","text":"..."}],"correctAnswer":["A"],"explanations":{"correct":"...","options":{}}}]'
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 font-mono text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => void handleBulkImport()}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  Import JSON Questions
                </button>
              </div>

              {/* Question List */}
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
                <p className="text-xs font-semibold text-slate-300">
                  Live Question Bank ({questions.length} items — showing latest 25)
                </p>
                <div className="mt-3 divide-y divide-slate-800/80 text-xs">
                  {questions.slice(0, 25).map((q) => (
                    <div key={q.questionId} className="flex items-start justify-between gap-4 py-3">
                      <div>
                        <p className="font-medium text-slate-100">{q.questionText}</p>
                        <p className="mt-1 text-slate-400">
                          {q.certificationId} · {q.topicId} · {q.difficulty} · {q.status}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminDeleteQuestion(q.questionId);
                          await loadAll();
                        }}
                        className="text-slate-500 hover:text-red-400"
                        aria-label="Delete question"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'lessons' && (
            <div className="space-y-6">
              <form
                onSubmit={handleGenerateAdminLesson}
                className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-800 bg-[#111827] p-5"
              >
                <div>
                  <label className="block text-xs text-slate-400">Certification</label>
                  <select
                    value={lCertId}
                    onChange={(e) => setLCertId(e.target.value)}
                    className="mt-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  >
                    {certs.map((c) => (
                      <option key={c.certificationId} value={c.certificationId}>
                        {c.examCode} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs text-slate-400">Lesson Topic</label>
                  <input
                    value={lTopic}
                    onChange={(e) => setLTopic(e.target.value)}
                    placeholder="e.g., VPC Gateway vs Interface Endpoints"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={aiBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Generate AI Lesson Draft
                </button>
              </form>

              <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#111827] px-5">
                {lessons.map((l) => (
                  <div
                    key={l.lessonId}
                    className="flex flex-wrap items-center justify-between gap-3 py-4 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-white">{l.title}</p>
                      <p className="mt-0.5 text-slate-400">
                        {l.certificationId} · {l.topicId} · {l.difficulty} ·{' '}
                        <span className={l.status === 'published' ? 'text-emerald-400' : 'text-amber-400'}>
                          {l.status}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={async () => {
                          await adminUpdateLessonStatus(
                            l.lessonId,
                            l.status === 'published' ? 'draft' : 'published',
                          );
                          await loadAll();
                        }}
                        className="font-semibold text-blue-400 hover:text-blue-300"
                      >
                        {l.status === 'published' ? 'Unpublish' : 'Approve & Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminDeleteLesson(l.lessonId);
                          await loadAll();
                        }}
                        className="text-slate-500 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#111827]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/60 text-slate-400">
                    <th className="px-4 py-3">Learner</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">XP / Streak</th>
                    <th className="px-4 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-slate-200">
                  {users.map((u) => (
                    <tr key={u.userId}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white">{u.name}</p>
                        <p className="text-slate-400">{u.email}</p>
                      </td>
                      <td className="px-4 py-3 capitalize">{u.role}</td>
                      <td className="px-4 py-3 font-mono">
                        {u.xp || 0} XP · {u.streak || 0}d
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminUpdateUserAccess(u.userId, { suspended: !u.suspended });
                            await loadAll();
                          }}
                          className={`rounded px-2.5 py-1 font-semibold ${
                            u.suspended
                              ? 'bg-red-950/50 text-red-300'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {u.suspended ? 'Suspended (Restore)' : 'Active (Suspend)'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
