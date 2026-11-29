import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  History,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  computeQuestionFingerprint,
  SUPPORTED_QUESTION_TYPES,
} from '../../lib/questionEngine';
import { apiService } from '../../services/api';
import {
  adminCommitApprovedImport,
  adminDeleteLibraryFlashcard,
  adminDeleteQuestion,
  adminDeleteStudyMaterial,
  adminFetchContentVersions,
  adminFetchSourceDocuments,
  adminRollbackContentVersion,
  adminUpsertCertification,
  adminUpsertLibraryFlashcard,
  adminUpsertQuestion,
  adminUpsertStudyMaterial,
  fetchAllLibraryFlashcardsAdmin,
  fetchAllStudyMaterialsAdmin,
  makeId,
} from '../../services/firestoreService';
import type {
  Certification,
  ContentVersionRecord,
  DuplicateResolution,
  ImportCandidateQuestion,
  ImportJobRecord,
  ImportJobStatus,
  LibraryFlashcard,
  MatchingPair,
  OrderingItem,
  Question,
  QuestionDifficulty,
  QuestionOption,
  QuestionSource,
  QuestionType,
  SourceDocumentRecord,
  StudyMaterial,
} from '../../types/models';

interface ContentLibraryTabProps {
  certifications: Certification[];
  questions: Question[];
  onDataChanged: () => Promise<void>;
}

type SubTab = 'upload' | 'preview' | 'browser' | 'versions';

const STATUS_BADGE_MAP: Record<ImportJobStatus, { label: string; cls: string }> = {
  uploaded: { label: 'Uploaded', cls: 'border-slate-600 bg-slate-800 text-slate-200' },
  queued: { label: 'Queued', cls: 'border-slate-600 bg-slate-800 text-slate-200' },
  extracting: { label: 'Extracting', cls: 'border-blue-500/40 bg-blue-500/15 text-blue-300' },
  parsing: { label: 'Parsing', cls: 'border-blue-500/40 bg-blue-500/15 text-blue-300' },
  validating: { label: 'Validating', cls: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300' },
  awaiting_approval: {
    label: 'Awaiting Approval',
    cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  importing: { label: 'Importing', cls: 'border-blue-500/40 bg-blue-500/15 text-blue-300' },
  completed: {
    label: 'Completed',
    cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  failed: { label: 'Failed', cls: 'border-rose-500/40 bg-rose-500/15 text-rose-300' },
};

const SUPPORTED_FORMATS = ['PDF', 'DOCX', 'MD', 'TXT', 'JSON', 'CSV', 'XLSX'];

export default function ContentLibraryTab({
  certifications,
  questions,
  onDataChanged,
}: ContentLibraryTabProps) {
  const { firebaseUser, refreshCatalog } = useAuth();

  const [subTab, setSubTab] = useState<SubTab>('upload');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Server & Firestore datasets
  const [jobs, setJobs] = useState<ImportJobRecord[]>([]);
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [libFlashcards, setLibFlashcards] = useState<LibraryFlashcard[]>([]);
  const [versions, setVersions] = useState<ContentVersionRecord[]>([]);
  const [sourceDocs, setSourceDocs] = useState<SourceDocumentRecord[]>([]);
  const [loadingExtra, setLoadingExtra] = useState(true);

  // Upload state
  const [selectedCertId, setSelectedCertId] = useState(
    certifications[0]?.certificationId || 'aws-aif-c01',
  );
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [useAiStructuring, setUseAiStructuring] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

  // Quick-create certification inline drawer
  const [showNewCertForm, setShowNewCertForm] = useState(false);
  const [newCertName, setNewCertName] = useState('');
  const [newCertProvider, setNewCertProvider] = useState('AWS');
  const [newCertCode, setNewCertCode] = useState('');
  const [newCertLevel, setNewCertLevel] = useState<Certification['level']>('Associate');
  const [creatingCert, setCreatingCert] = useState(false);

  // Active job for Preview & Approval
  const [activeJob, setActiveJob] = useState<ImportJobRecord | null>(null);
  const [editingCandidateId, setEditingCandidateId] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);

  // Content Browser filters
  const [browserCertFilter, setBrowserCertFilter] = useState<string>('all');
  const [browserDomainFilter, setBrowserDomainFilter] = useState<string>('all');
  const [browserTypeFilter, setBrowserTypeFilter] = useState<'all' | QuestionType>('all');
  const [browserDiffFilter, setBrowserDiffFilter] = useState<'all' | QuestionDifficulty>('all');
  const [browserStatusFilter, setBrowserStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived'>('all');
  const [browserSourceFilter, setBrowserSourceFilter] = useState<'all' | QuestionSource>('all');
  const [browserSearch, setBrowserSearch] = useState('');

  // Manual Question Editor modal (create or edit existing)
  const [questionModalOpen, setQuestionModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [qFormCertId, setQFormCertId] = useState(certifications[0]?.certificationId || 'aws-aif-c01');
  const [qFormDomainId, setQFormDomainId] = useState('');
  const [qFormTopic, setQFormTopic] = useState('');
  const [qFormType, setQFormType] = useState<QuestionType>('single_choice');
  const [qFormDiff, setQFormDiff] = useState<QuestionDifficulty>('Medium');
  const [qFormStatus, setQFormStatus] = useState<'published' | 'draft' | 'archived'>('published');
  const [qFormCaseContext, setQFormCaseContext] = useState('');
  const [qFormText, setQFormText] = useState('');
  const [qFormOptions, setQFormOptions] = useState<QuestionOption[]>([
    { id: 'A', text: '' },
    { id: 'B', text: '' },
    { id: 'C', text: '' },
    { id: 'D', text: '' },
  ]);
  const [qFormMatching, setQFormMatching] = useState<MatchingPair[]>([
    { leftId: 'L1', leftText: '', rightId: 'R1', rightText: '' },
    { leftId: 'L2', leftText: '', rightId: 'R2', rightText: '' },
  ]);
  const [qFormOrdering, setQFormOrdering] = useState<OrderingItem[]>([
    { id: 'S1', text: '' },
    { id: 'S2', text: '' },
    { id: 'S3', text: '' },
  ]);
  const [qFormCorrect, setQFormCorrect] = useState<string>('A');
  const [qFormExplanation, setQFormExplanation] = useState('');
  const [savingQuestion, setSavingQuestion] = useState(false);

  // Study material preview modal
  const [previewMaterial, setPreviewMaterial] = useState<StudyMaterial | null>(null);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);

  useEffect(() => {
    if (certifications.length > 0 && !certifications.some((c) => c.certificationId === selectedCertId)) {
      setSelectedCertId(certifications[0].certificationId);
    }
  }, [certifications, selectedCertId]);

  const loadLibraryDatasets = useCallback(async () => {
    setLoadingExtra(true);
    try {
      const [jobsRes, matList, fcList, verList, docList] = await Promise.all([
        apiService.listImportJobs().catch(() => ({ jobs: [] })),
        fetchAllStudyMaterialsAdmin().catch(() => []),
        fetchAllLibraryFlashcardsAdmin().catch(() => []),
        adminFetchContentVersions().catch(() => []),
        adminFetchSourceDocuments().catch(() => []),
      ]);
      setJobs(jobsRes.jobs || []);
      setMaterials(matList);
      setLibFlashcards(fcList);
      setVersions(verList);
      setSourceDocs(docList);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Content Library records.');
    } finally {
      setLoadingExtra(false);
    }
  }, []);

  useEffect(() => {
    void loadLibraryDatasets();
  }, [loadLibraryDatasets]);

  const selectedCertification = useMemo(
    () => certifications.find((c) => c.certificationId === selectedCertId) || certifications[0],
    [certifications, selectedCertId],
  );

  // Detect duplicate fingerprints across the existing question bank
  const duplicateFingerprintSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of questions) {
      const fp =
        q.contentFingerprint ||
        computeQuestionFingerprint({
          certificationId: q.certificationId,
          questionType: q.questionType,
          questionText: q.questionText,
          options: q.options,
          matchingPairs: q.matchingPairs,
          orderingItems: q.orderingItems,
        });
      counts.set(fp, (counts.get(fp) || 0) + 1);
    }
    const dupes = new Set<string>();
    for (const [fp, count] of counts.entries()) {
      if (count > 1) dupes.add(fp);
    }
    return dupes;
  }, [questions]);

  async function handleQuickCreateCert(e: React.FormEvent) {
    e.preventDefault();
    if (!newCertName.trim() || !newCertCode.trim()) return;
    setCreatingCert(true);
    setErrorMsg('');
    const id = `${newCertProvider}-${newCertCode}`.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    try {
      await adminUpsertCertification({
        certificationId: id,
        name: newCertName.trim(),
        provider: newCertProvider.trim(),
        examCode: newCertCode.trim().toUpperCase(),
        level: newCertLevel,
        difficulty:
          newCertLevel === 'Foundational'
            ? 'Beginner'
            : newCertLevel === 'Professional'
              ? 'Advanced'
              : 'Intermediate',
        description: `Exam blueprint preparation track for ${newCertName.trim()} (${newCertCode.trim().toUpperCase()}).`,
        examDuration: 120,
        questionCount: 65,
        passingThreshold: 72,
        active: true,
        domains: [
          {
            domainId: `${id}-d1`,
            name: 'Core Foundations & Architecture',
            weight: 35,
            description: 'Core certification architecture and services.',
            topics: ['Fundamentals', 'Architecture'],
          },
          {
            domainId: `${id}-d2`,
            name: 'Implementation & Security',
            weight: 35,
            description: 'Security controls, access management, and deployment.',
            topics: ['Security', 'Implementation'],
          },
          {
            domainId: `${id}-d3`,
            name: 'Operations & Troubleshooting',
            weight: 30,
            description: 'Monitoring, reliability, and troubleshooting.',
            topics: ['Operations', 'Troubleshooting'],
          },
        ],
      });
      await refreshCatalog();
      await onDataChanged();
      setSelectedCertId(id);
      setNewCertName('');
      setNewCertCode('');
      setShowNewCertForm(false);
      setStatusMsg(`Created certification "${newCertName.trim()}" (${newCertCode.toUpperCase()}) and selected it for import.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create certification.');
    } finally {
      setCreatingCert(false);
    }
  }

  async function handleUploadFiles(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCertification || selectedFiles.length === 0) return;
    setUploading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const existingForCert = questions
        .filter((q) => q.certificationId === selectedCertification.certificationId)
        .map((q) => ({
          questionId: q.questionId,
          questionText: q.questionText,
          contentFingerprint: q.contentFingerprint,
        }));

      const { job } = await apiService.uploadContentDocuments({
        files: selectedFiles,
        certification: selectedCertification,
        useAiStructuring,
        existingQuestions: existingForCert,
      });

      setSelectedFiles([]);
      setJobs((prev) => [job, ...prev.filter((j) => j.jobId !== job.jobId)]);

      if (job.status === 'awaiting_approval') {
        setActiveJob(job);
        setSubTab('preview');
        setStatusMsg(
          `Extracted ${job.summary.totalQuestions} question(s), ${job.summary.totalMaterials} study material(s), and ${job.summary.totalFlashcards} flashcard(s). Review and approve below before publishing.`,
        );
      } else if (job.status === 'failed') {
        setErrorMsg(job.errorMessage || 'Document import job failed validation or parsing.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleRetryJob(job: ImportJobRecord) {
    const cert =
      certifications.find((c) => c.certificationId === job.certificationId) || selectedCertification;
    if (!cert) return;
    setRetryingJobId(job.jobId);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const existingForCert = questions
        .filter((q) => q.certificationId === cert.certificationId)
        .map((q) => ({
          questionId: q.questionId,
          questionText: q.questionText,
          contentFingerprint: q.contentFingerprint,
        }));

      const { job: updated } = await apiService.retryImportJob(job.jobId, {
        certification: cert,
        existingQuestions: existingForCert,
        useAiStructuring: job.useAiStructuring,
      });

      setJobs((prev) => prev.map((j) => (j.jobId === updated.jobId ? updated : j)));
      if (updated.status === 'awaiting_approval') {
        setActiveJob(updated);
        setSubTab('preview');
        setStatusMsg(`Retry succeeded for job ${updated.jobId}. Ready for approval.`);
      } else if (updated.status === 'failed') {
        setErrorMsg(updated.errorMessage || 'Retry failed.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Retry request failed.');
    } finally {
      setRetryingJobId(null);
    }
  }

  async function handleDeleteJob(jobId: string) {
    try {
      await apiService.deleteImportJob(jobId);
      setJobs((prev) => prev.filter((j) => j.jobId !== jobId));
      if (activeJob?.jobId === jobId) setActiveJob(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete job.');
    }
  }

  // Preview editing helpers
  function updateCandidateQuestion(
    candidateId: string,
    updater: (c: ImportCandidateQuestion) => ImportCandidateQuestion,
  ) {
    if (!activeJob) return;
    setActiveJob({
      ...activeJob,
      candidateQuestions: activeJob.candidateQuestions.map((c) =>
        c.candidateId === candidateId ? updater(c) : c,
      ),
    });
  }

  async function handleCommitApproved() {
    if (!activeJob || !firebaseUser) return;
    setCommitting(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiService.updateImportJobStatus(activeJob.jobId, {
        status: 'importing',
        detail: 'Writing admin-approved records to Firestore with version tracking.',
      });

      const version = await adminCommitApprovedImport({
        adminUid: firebaseUser.uid,
        certificationId: activeJob.certificationId,
        importJobId: activeJob.jobId,
        documents: activeJob.documents,
        candidateQuestions: activeJob.candidateQuestions,
        candidateMaterials: activeJob.candidateMaterials,
        candidateFlashcards: activeJob.candidateFlashcards,
      });

      const { job: completedJob } = await apiService.updateImportJobStatus(activeJob.jobId, {
        status: 'completed',
        detail: version.summary,
        contentVersionId: version.versionId,
      });

      setActiveJob(completedJob);
      setJobs((prev) => prev.map((j) => (j.jobId === completedJob.jobId ? completedJob : j)));
      await Promise.all([onDataChanged(), loadLibraryDatasets()]);
      setStatusMsg(`Published version ${version.versionId}: ${version.summary}`);
      setSubTab('versions');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed committing approved import.';
      setErrorMsg(msg);
      await apiService
        .updateImportJobStatus(activeJob.jobId, {
          status: 'failed',
          detail: 'Firestore commit failed.',
          errorMessage: msg,
        })
        .catch(() => {});
    } finally {
      setCommitting(false);
    }
  }

  // Content browser filtering
  const filteredBrowserQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (browserCertFilter !== 'all' && q.certificationId !== browserCertFilter) return false;
      if (browserDomainFilter !== 'all' && q.domainId !== browserDomainFilter) return false;
      if (browserTypeFilter !== 'all' && q.questionType !== browserTypeFilter) return false;
      if (browserDiffFilter !== 'all' && q.difficulty !== browserDiffFilter) return false;
      if (browserStatusFilter !== 'all' && q.status !== browserStatusFilter) return false;
      if (browserSourceFilter !== 'all' && (q.source || 'curated') !== browserSourceFilter) {
        return false;
      }
      if (browserSearch.trim()) {
        const term = browserSearch.toLowerCase();
        const hay = `${q.questionText} ${q.topicId} ${q.domainId} ${q.provenance?.sourceFileName || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [
    questions,
    browserCertFilter,
    browserDomainFilter,
    browserTypeFilter,
    browserDiffFilter,
    browserStatusFilter,
    browserSourceFilter,
    browserSearch,
  ]);

  const browserDomains = useMemo(() => {
    if (browserCertFilter === 'all') return [];
    return certifications.find((c) => c.certificationId === browserCertFilter)?.domains || [];
  }, [certifications, browserCertFilter]);

  function openManualQuestionModal(existing?: Question) {
    if (existing) {
      setEditingQuestion(existing);
      setQFormCertId(existing.certificationId);
      setQFormDomainId(existing.domainId);
      setQFormTopic(existing.topicId);
      setQFormType(existing.questionType);
      setQFormDiff(existing.difficulty);
      setQFormStatus(existing.status);
      setQFormCaseContext(existing.caseContext || '');
      setQFormText(existing.questionText);
      setQFormOptions(
        existing.options?.length
          ? existing.options
          : [
              { id: 'A', text: '' },
              { id: 'B', text: '' },
            ],
      );
      setQFormMatching(
        existing.matchingPairs?.length
          ? existing.matchingPairs
          : [
              { leftId: 'L1', leftText: '', rightId: 'R1', rightText: '' },
              { leftId: 'L2', leftText: '', rightId: 'R2', rightText: '' },
            ],
      );
      setQFormOrdering(
        existing.orderingItems?.length
          ? existing.orderingItems
          : [
              { id: 'S1', text: '' },
              { id: 'S2', text: '' },
              { id: 'S3', text: '' },
            ],
      );
      setQFormCorrect((existing.correctAnswer || []).join(', '));
      setQFormExplanation(existing.explanations?.correct || '');
    } else {
      const cert = certifications[0];
      setEditingQuestion(null);
      setQFormCertId(cert?.certificationId || 'aws-aif-c01');
      setQFormDomainId(cert?.domains[0]?.domainId || '');
      setQFormTopic(cert?.domains[0]?.topics[0] || '');
      setQFormType('single_choice');
      setQFormDiff('Medium');
      setQFormStatus('published');
      setQFormCaseContext('');
      setQFormText('');
      setQFormOptions([
        { id: 'A', text: '' },
        { id: 'B', text: '' },
        { id: 'C', text: '' },
        { id: 'D', text: '' },
      ]);
      setQFormMatching([
        { leftId: 'L1', leftText: '', rightId: 'R1', rightText: '' },
        { leftId: 'L2', leftText: '', rightId: 'R2', rightText: '' },
      ]);
      setQFormOrdering([
        { id: 'S1', text: '' },
        { id: 'S2', text: '' },
        { id: 'S3', text: '' },
      ]);
      setQFormCorrect('A');
      setQFormExplanation('');
    }
    setQuestionModalOpen(true);
  }

  async function handleSaveManualQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!qFormText.trim() || !qFormExplanation.trim()) return;
    setSavingQuestion(true);
    setErrorMsg('');
    try {
      const targetCert = certifications.find((c) => c.certificationId === qFormCertId);
      const domainId = qFormDomainId || targetCert?.domains[0]?.domainId || 'general';

      let options: QuestionOption[] = [];
      let matchingPairs: MatchingPair[] | undefined;
      let orderingItems: OrderingItem[] | undefined;
      let correctAnswer: string[] = [];

      if (qFormType === 'true_false') {
        options = [
          { id: 'T', text: 'True' },
          { id: 'F', text: 'False' },
        ];
        correctAnswer = [qFormCorrect.trim().toUpperCase().startsWith('F') ? 'F' : 'T'];
      } else if (qFormType === 'matching') {
        matchingPairs = qFormMatching.filter((p) => p.leftText.trim() && p.rightText.trim());
        correctAnswer = matchingPairs.map((p) => `${p.leftId}=${p.rightId}`);
      } else if (qFormType === 'ordering') {
        orderingItems = qFormOrdering.filter((o) => o.text.trim());
        correctAnswer = orderingItems.map((o) => o.id);
      } else {
        options = qFormOptions.filter((o) => o.text.trim());
        correctAnswer = qFormCorrect
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean);
      }

      if (correctAnswer.length === 0) {
        throw new Error('Please specify at least one valid correct answer.');
      }

      await adminUpsertQuestion({
        questionId: editingQuestion?.questionId || makeId('q_man'),
        certificationId: qFormCertId,
        domainId,
        topicId: qFormTopic.trim() || 'Core Objective',
        caseContext: qFormCaseContext.trim() || undefined,
        questionText: qFormText.trim(),
        options,
        matchingPairs,
        orderingItems,
        correctAnswer,
        explanations: {
          correct: qFormExplanation.trim(),
          options: editingQuestion?.explanations?.options || {},
        },
        difficulty: qFormDiff,
        questionType: qFormType,
        source: editingQuestion?.source || 'curated',
        provenance: editingQuestion?.provenance,
        approvedBy: firebaseUser?.uid,
        versionNumber: editingQuestion ? (editingQuestion.versionNumber || 1) + 1 : 1,
        status: qFormStatus,
      });

      setQuestionModalOpen(false);
      await onDataChanged();
      setStatusMsg(editingQuestion ? 'Question updated.' : 'Manual question saved to Content Library.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save question.');
    } finally {
      setSavingQuestion(false);
    }
  }

  async function handleRollbackVersion(ver: ContentVersionRecord) {
    setRollingBackId(ver.versionId);
    setErrorMsg('');
    try {
      await adminRollbackContentVersion(ver);
      await Promise.all([onDataChanged(), loadLibraryDatasets()]);
      setStatusMsg(`Rolled back version ${ver.versionId}. Created items have been archived safely.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setRollingBackId(null);
    }
  }

  const approvedCandidateCounts = useMemo(() => {
    if (!activeJob) return { q: 0, m: 0, f: 0 };
    const q = activeJob.candidateQuestions.filter(
      (c) =>
        c.decision === 'approve' &&
        !c.validationIssues.some((i) => i.severity === 'error') &&
        !(c.duplicateOfQuestionId && c.duplicateResolution === 'skip'),
    ).length;
    const m = activeJob.candidateMaterials.filter(
      (c) => c.decision === 'approve' && !c.validationIssues.some((i) => i.severity === 'error'),
    ).length;
    const f = activeJob.candidateFlashcards.filter(
      (c) => c.decision === 'approve' && !c.validationIssues.some((i) => i.severity === 'error'),
    ).length;
    return { q, m, f };
  }, [activeJob]);

  const certModalDomains = useMemo(
    () => certifications.find((c) => c.certificationId === qFormCertId)?.domains || [],
    [certifications, qFormCertId],
  );

  return (
    <div className="space-y-6">
      {/* Alerts */}
      {statusMsg && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-4 py-3 text-sm text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{statusMsg}</span>
          </div>
          <button type="button" onClick={() => setStatusMsg('')} className="text-emerald-400">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg('')} className="text-red-400">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['upload', 'Upload & Import Pipeline', Upload],
              [
                'preview',
                `Preview & Approval${activeJob ? ` (${activeJob.summary.totalQuestions + activeJob.summary.totalMaterials + activeJob.summary.totalFlashcards})` : ''}`,
                Eye,
              ],
              ['browser', `Content Browser (${questions.length} Q · ${materials.length} Guides)`, FolderOpen],
              ['versions', `Versions & Rollback (${versions.length})`, History],
            ] as [SubTab, string, typeof Upload][]
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                subTab === key
                  ? 'border-blue-500 bg-blue-600 text-white theme-on-accent'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadLibraryDatasets()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingExtra ? 'animate-spin' : ''}`} />
          Refresh Library
        </button>
      </div>

      {/* =====================================================================
          SUB-TAB 1: UPLOAD & IMPORT PIPELINE
      ===================================================================== */}
      {subTab === 'upload' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Document Import Engine
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Upload official blueprints, question banks, spreadsheets, or study guides. Every file undergoes server-side extension, MIME, size (max 10MB), and binary signature checks before parsing.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SUPPORTED_FORMATS.map((fmt) => (
                  <span
                    key={fmt}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-blue-300"
                  >
                    {fmt}
                  </span>
                ))}
              </div>
            </div>

            <form onSubmit={handleUploadFiles} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-7">
                  <label className="block text-xs font-medium text-slate-400">
                    1. Select Target Certification
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <select
                      value={selectedCertId}
                      onChange={(e) => setSelectedCertId(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                    >
                      {certifications.map((c) => (
                        <option key={c.certificationId} value={c.certificationId}>
                          {c.examCode} — {c.name} ({c.provider})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowNewCertForm((v) => !v)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-blue-400 hover:border-blue-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      New Cert
                    </button>
                  </div>
                </div>

                <div className="md:col-span-5 flex items-end">
                  <label className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg border border-slate-700 bg-slate-900/70 p-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={useAiStructuring}
                      onChange={(e) => setUseAiStructuring(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-600 text-blue-600"
                    />
                    <span>
                      <strong className="text-white">Enable Gemini AI Structuring</strong>
                      <span className="block text-[11px] text-slate-400">
                        Extracts questions, guides & flashcards from unstructured PDF/DOCX/MD/TXT. All AI items require approval.
                      </span>
                    </span>
                  </label>
                </div>
              </div>

              {showNewCertForm && (
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-blue-500/30 bg-blue-950/15 p-4 sm:grid-cols-5">
                  <input
                    value={newCertName}
                    onChange={(e) => setNewCertName(e.target.value)}
                    placeholder="Certification Name"
                    className="sm:col-span-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                  />
                  <input
                    value={newCertProvider}
                    onChange={(e) => setNewCertProvider(e.target.value)}
                    placeholder="Provider (e.g. AWS)"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                  />
                  <input
                    value={newCertCode}
                    onChange={(e) => setNewCertCode(e.target.value)}
                    placeholder="Code (e.g. DOP-C02)"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                  />
                  <div className="flex items-center gap-2">
                    <select
                      value={newCertLevel}
                      onChange={(e) => setNewCertLevel(e.target.value as Certification['level'])}
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                    >
                      <option value="Foundational">Foundational</option>
                      <option value="Associate">Associate</option>
                      <option value="Professional">Professional</option>
                      <option value="Specialty">Specialty</option>
                    </select>
                    <button
                      type="button"
                      disabled={creatingCert}
                      onClick={(ev) => void handleQuickCreateCert(ev)}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                    >
                      {creatingCert ? '...' : 'Save'}
                    </button>
                  </div>
                </div>
              )}

              {/* Multi-file Picker */}
              <div className="rounded-xl border-2 border-dashed border-slate-700 bg-slate-900/50 p-6 text-center">
                <Upload className="mx-auto h-7 w-7 text-blue-400" />
                <p className="mt-2 text-sm font-medium text-white">
                  2. Select one or more source documents to ingest
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Accepts .pdf, .docx, .md, .txt, .json, .csv, .xlsx (up to 10 files, 10MB each)
                </p>
                <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700">
                  <FileSpreadsheet className="h-4 w-4 text-blue-400" />
                  Choose Files
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.docx,.md,.markdown,.txt,.json,.csv,.xlsx"
                    onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
                    className="hidden"
                  />
                </label>

                {selectedFiles.length > 0 && (
                  <div className="mt-4 space-y-1.5 text-left max-w-xl mx-auto">
                    {selectedFiles.map((f, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                      >
                        <span className="truncate font-mono text-slate-200">{f.name}</span>
                        <span className="shrink-0 text-slate-400">
                          {(f.size / 1024).toFixed(1)} KB
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-4">
                <p className="text-xs text-slate-400">
                  Only explicitly approved records in the Preview stage will be published to learners.
                </p>
                <button
                  type="submit"
                  disabled={uploading || selectedFiles.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-45"
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  {uploading ? 'Running Ingestion Pipeline...' : 'Upload & Run Import Pipeline'}
                </button>
              </div>
            </form>
          </div>

          {/* Import Jobs Queue */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-white">
              Import Jobs & Processing Pipeline ({jobs.length})
            </h3>
            {jobs.length === 0 ? (
              <p className="text-xs text-slate-400">
                No import jobs yet. Upload one or more certification files above to start.
              </p>
            ) : (
              <div className="space-y-3">
                {jobs.map((job) => {
                  const badge = STATUS_BADGE_MAP[job.status] || STATUS_BADGE_MAP.uploaded;
                  return (
                    <div
                      key={job.jobId}
                      className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span className="font-mono text-xs text-slate-400">{job.jobId}</span>
                            <span className="text-xs font-semibold text-white">
                              {job.certificationName}
                            </span>
                            {job.useAiStructuring && (
                              <span className="inline-flex items-center gap-1 rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-medium text-purple-300">
                                <Sparkles className="h-3 w-3" /> AI-Structured
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-400">
                            Files: {job.documents.map((d) => d.originalFileName).join(', ') || 'None'} ·{' '}
                            {new Date(job.createdAt).toLocaleString()}
                          </p>
                          <p className="mt-1 text-xs text-slate-300">
                            Parsed: <strong className="font-mono">{job.summary.validQuestions}</strong> valid Q ·{' '}
                            <strong className="font-mono text-amber-300">{job.summary.duplicateQuestions}</strong> duplicates ·{' '}
                            <strong className="font-mono text-rose-300">{job.summary.errorQuestions}</strong> errors ·{' '}
                            <strong className="font-mono">{job.summary.totalMaterials}</strong> study guides ·{' '}
                            <strong className="font-mono">{job.summary.totalFlashcards}</strong> flashcards
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {(job.status === 'awaiting_approval' || job.status === 'completed') && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveJob(job);
                                setSubTab('preview');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              {job.status === 'completed' ? 'Inspect' : 'Review & Approve'}
                            </button>
                          )}
                          {job.status === 'failed' && (
                            <button
                              type="button"
                              disabled={retryingJobId === job.jobId}
                              onClick={() => void handleRetryJob(job)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-950/50 disabled:opacity-50"
                            >
                              {retryingJobId === job.jobId ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                              )}
                              Retry Job
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDeleteJob(job.jobId)}
                            className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:text-rose-400"
                            aria-label="Delete job"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {job.errorMessage && (
                        <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-200">
                          <strong>Error Details:</strong> {job.errorMessage}
                        </div>
                      )}

                      {/* Pipeline Step Timeline */}
                      <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2.5 text-[11px] text-slate-400">
                        {job.steps.map((st, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-500" />
                            <strong className="capitalize text-slate-300">{st.status.replace('_', ' ')}</strong>
                            {idx < job.steps.length - 1 ? ' →' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 2: PREVIEW & APPROVAL WORKSPACE
      ===================================================================== */}
      {subTab === 'preview' && (
        <div className="space-y-5">
          {!activeJob ? (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
              Select an import job from the Upload & Import Pipeline tab to preview, edit, and approve records.
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE_MAP[activeJob.status].cls}`}
                      >
                        {STATUS_BADGE_MAP[activeJob.status].label}
                      </span>
                      <h2 className="font-display text-lg font-bold text-white">
                        Import Preview · {activeJob.certificationName}
                      </h2>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Job {activeJob.jobId} · Ready to publish:{' '}
                      <strong className="text-emerald-400">{approvedCandidateCounts.q}</strong> questions,{' '}
                      <strong className="text-emerald-400">{approvedCandidateCounts.m}</strong> study guides,{' '}
                      <strong className="text-emerald-400">{approvedCandidateCounts.f}</strong> flashcards.
                    </p>
                  </div>

                  {activeJob.status === 'awaiting_approval' && (
                    <button
                      type="button"
                      disabled={
                        committing ||
                        approvedCandidateCounts.q +
                          approvedCandidateCounts.m +
                          approvedCandidateCounts.f ===
                          0
                      }
                      onClick={() => void handleCommitApproved()}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-45"
                    >
                      {committing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-4 w-4" />
                      )}
                      Commit Approved Content to Live Library
                    </button>
                  )}
                </div>

                {/* Detected Blueprint Domains / Objectives */}
                {(activeJob.detectedDomains.length > 0 || activeJob.detectedObjectives.length > 0) && (
                  <div className="grid grid-cols-1 gap-3 border-t border-slate-800 pt-3 md:grid-cols-2 text-xs">
                    {activeJob.detectedDomains.length > 0 && (
                      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                        <p className="font-semibold text-blue-300">
                          Detected Domains ({activeJob.detectedDomains.length})
                        </p>
                        <ul className="mt-1.5 space-y-1 text-slate-300">
                          {activeJob.detectedDomains.slice(0, 6).map((d, i) => (
                            <li key={i}>
                              • {d.name} {d.weight ? `(${d.weight}%)` : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {activeJob.detectedObjectives.length > 0 && (
                      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                        <p className="font-semibold text-blue-300">
                          Detected Exam Objectives ({activeJob.detectedObjectives.length})
                        </p>
                        <ul className="mt-1.5 space-y-1 text-slate-300">
                          {activeJob.detectedObjectives.slice(0, 6).map((o, i) => (
                            <li key={i}>• {o}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Candidate Questions */}
              {activeJob.candidateQuestions.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-white">
                      Candidate Questions ({activeJob.candidateQuestions.length})
                    </h3>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveJob({
                            ...activeJob,
                            candidateQuestions: activeJob.candidateQuestions.map((c) => ({
                              ...c,
                              decision: c.validationIssues.some((i) => i.severity === 'error')
                                ? 'reject'
                                : 'approve',
                            })),
                          })
                        }
                        className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-emerald-300 hover:border-emerald-500"
                      >
                        Approve All Valid
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveJob({
                            ...activeJob,
                            candidateQuestions: activeJob.candidateQuestions.map((c) => ({
                              ...c,
                              decision: 'reject',
                            })),
                          })
                        }
                        className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-rose-300 hover:border-rose-500"
                      >
                        Reject All
                      </button>
                    </div>
                  </div>

                  {activeJob.candidateQuestions.map((cand, idx) => {
                    const hasErrors = cand.validationIssues.some((i) => i.severity === 'error');
                    const isEditing = editingCandidateId === cand.candidateId;
                    return (
                      <div
                        key={cand.candidateId}
                        className={`rounded-xl border p-4 space-y-3 text-xs ${
                          cand.decision === 'reject'
                            ? 'border-slate-800 bg-slate-900/35 opacity-75'
                            : hasErrors
                              ? 'border-rose-500/40 bg-rose-950/15'
                              : cand.duplicateOfQuestionId
                                ? 'border-amber-500/40 bg-amber-950/15'
                                : 'border-slate-800 bg-[#111827]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-slate-400">#{idx + 1}</span>
                            <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-blue-300">
                              {cand.data.questionType}
                            </span>
                            <span className="text-slate-400">
                              {cand.data.domainId} · {cand.data.topicId} · {cand.data.difficulty}
                            </span>
                            {cand.data.provenance?.sourceFileName && (
                              <span className="text-slate-500">
                                ({cand.data.provenance.sourceFileName}
                                {cand.data.provenance.sourceSection
                                  ? ` · ${cand.data.provenance.sourceSection}`
                                  : ''}
                                )
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingCandidateId(isEditing ? null : cand.candidateId)
                              }
                              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:text-white"
                            >
                              <Edit3 className="h-3 w-3" />
                              {isEditing ? 'Done' : 'Edit'}
                            </button>
                            <button
                              type="button"
                              disabled={hasErrors}
                              onClick={() =>
                                updateCandidateQuestion(cand.candidateId, (c) => ({
                                  ...c,
                                  decision: c.decision === 'approve' ? 'reject' : 'approve',
                                }))
                              }
                              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-semibold ${
                                cand.decision === 'approve'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-800 text-slate-300 hover:text-white'
                              } disabled:opacity-40`}
                            >
                              {cand.decision === 'approve' ? (
                                <>
                                  <CheckCircle2 className="h-3 w-3" /> Approved
                                </>
                              ) : (
                                <>
                                  <XCircle className="h-3 w-3" /> Rejected
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Duplicate Detection Warning */}
                        {cand.duplicateOfQuestionId && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-amber-200">
                            <div className="flex items-center gap-1.5">
                              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                              <span>
                                Duplicate detected ({Math.round((cand.duplicateSimilarity || 1) * 100)}% match with{' '}
                                <span className="font-mono">{cand.duplicateOfQuestionId}</span>)
                              </span>
                            </div>
                            <select
                              value={cand.duplicateResolution}
                              onChange={(e) =>
                                updateCandidateQuestion(cand.candidateId, (c) => ({
                                  ...c,
                                  duplicateResolution: e.target.value as DuplicateResolution,
                                }))
                              }
                              className="rounded border border-amber-500/40 bg-slate-950 px-2 py-1 text-xs text-white"
                            >
                              <option value="skip">Skip Duplicate (Recommended)</option>
                              <option value="update">Update Existing Record</option>
                              <option value="keep_separate">Keep as Separate Question</option>
                            </select>
                          </div>
                        )}

                        {/* Validation Issues */}
                        {cand.validationIssues.length > 0 && (
                          <div className="space-y-1">
                            {cand.validationIssues.map((iss, i) => (
                              <p
                                key={i}
                                className={
                                  iss.severity === 'error' ? 'text-rose-300' : 'text-amber-300'
                                }
                              >
                                • [{iss.severity.toUpperCase()}] {iss.field}: {iss.message}
                              </p>
                            ))}
                          </div>
                        )}

                        {isEditing ? (
                          <div className="space-y-3 rounded-lg border border-slate-700 bg-slate-950/70 p-3.5">
                            <div>
                              <label className="block text-slate-400">Question Text</label>
                              <textarea
                                rows={2}
                                value={cand.data.questionText}
                                onChange={(e) =>
                                  updateCandidateQuestion(cand.candidateId, (c) => ({
                                    ...c,
                                    data: { ...c.data, questionText: e.target.value },
                                  }))
                                }
                                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 p-2 text-white"
                              />
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                              <div>
                                <label className="block text-slate-400">Type</label>
                                <select
                                  value={cand.data.questionType}
                                  onChange={(e) =>
                                    updateCandidateQuestion(cand.candidateId, (c) => ({
                                      ...c,
                                      data: {
                                        ...c.data,
                                        questionType: e.target.value as QuestionType,
                                      },
                                    }))
                                  }
                                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                                >
                                  {SUPPORTED_QUESTION_TYPES.map((qt) => (
                                    <option key={qt.value} value={qt.value}>
                                      {qt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-slate-400">Topic</label>
                                <input
                                  value={cand.data.topicId}
                                  onChange={(e) =>
                                    updateCandidateQuestion(cand.candidateId, (c) => ({
                                      ...c,
                                      data: { ...c.data, topicId: e.target.value },
                                    }))
                                  }
                                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-slate-400">Correct Answer (comma-separated)</label>
                                <input
                                  value={cand.data.correctAnswer.join(', ')}
                                  onChange={(e) =>
                                    updateCandidateQuestion(cand.candidateId, (c) => ({
                                      ...c,
                                      data: {
                                        ...c.data,
                                        correctAnswer: e.target.value
                                          .split(',')
                                          .map((s) => s.trim())
                                          .filter(Boolean),
                                      },
                                    }))
                                  }
                                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-slate-400">Explanation</label>
                              <textarea
                                rows={2}
                                value={cand.data.explanations.correct}
                                onChange={(e) =>
                                  updateCandidateQuestion(cand.candidateId, (c) => ({
                                    ...c,
                                    data: {
                                      ...c.data,
                                      explanations: {
                                        ...c.data.explanations,
                                        correct: e.target.value,
                                      },
                                    },
                                  }))
                                }
                                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 p-2 text-white"
                              />
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="text-sm font-medium text-white">{cand.data.questionText}</p>
                            {cand.data.options?.length > 0 && (
                              <ul className="space-y-1 text-slate-300">
                                {cand.data.options.map((o) => (
                                  <li key={o.id}>
                                    <span className="font-mono text-blue-400">{o.id}.</span> {o.text}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {cand.data.matchingPairs && cand.data.matchingPairs.length > 0 && (
                              <ul className="space-y-1 text-slate-300">
                                {cand.data.matchingPairs.map((p) => (
                                  <li key={p.leftId}>
                                    {p.leftText} → <strong className="text-emerald-300">{p.rightText}</strong>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {cand.data.orderingItems && cand.data.orderingItems.length > 0 && (
                              <ol className="list-decimal pl-5 space-y-0.5 text-slate-300">
                                {cand.data.orderingItems.map((o) => (
                                  <li key={o.id}>{o.text}</li>
                                ))}
                              </ol>
                            )}
                            <p className="text-slate-400">
                              <strong className="text-emerald-400">
                                Correct: {cand.data.correctAnswer.join(', ')}
                              </strong>{' '}
                              — {cand.data.explanations.correct}
                            </p>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Candidate Study Materials */}
              {activeJob.candidateMaterials.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-white">
                    Candidate Study Materials ({activeJob.candidateMaterials.length})
                  </h3>
                  {activeJob.candidateMaterials.map((mat) => (
                    <div
                      key={mat.candidateId}
                      className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-800 bg-[#111827] p-4 text-xs"
                    >
                      <div className="flex-1 min-w-[240px]">
                        <p className="font-semibold text-white">{mat.data.title}</p>
                        <p className="mt-0.5 text-slate-400">
                          {mat.data.materialType} · {mat.data.domainId} ·{' '}
                          {mat.data.provenance?.sourceFileName}
                        </p>
                        <p className="mt-2 line-clamp-3 text-slate-300">{mat.data.content}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveJob({
                            ...activeJob,
                            candidateMaterials: activeJob.candidateMaterials.map((m) =>
                              m.candidateId === mat.candidateId
                                ? { ...m, decision: m.decision === 'approve' ? 'reject' : 'approve' }
                                : m,
                            ),
                          })
                        }
                        className={`rounded px-3 py-1.5 font-semibold ${
                          mat.decision === 'approve'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {mat.decision === 'approve' ? 'Approved' : 'Rejected'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Candidate Flashcards */}
              {activeJob.candidateFlashcards.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-white">
                    Candidate Library Flashcards ({activeJob.candidateFlashcards.length})
                  </h3>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {activeJob.candidateFlashcards.map((fc) => (
                      <div
                        key={fc.candidateId}
                        className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#111827] p-4 text-xs space-y-2"
                      >
                        <div>
                          <p className="font-semibold text-white">{fc.data.front}</p>
                          <p className="mt-1 text-slate-300">{fc.data.back}</p>
                        </div>
                        <div className="flex items-center justify-between border-t border-slate-800 pt-2">
                          <span className="text-slate-400">
                            {fc.data.topic} · {fc.data.difficulty}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveJob({
                                ...activeJob,
                                candidateFlashcards: activeJob.candidateFlashcards.map((c) =>
                                  c.candidateId === fc.candidateId
                                    ? {
                                        ...c,
                                        decision: c.decision === 'approve' ? 'reject' : 'approve',
                                      }
                                    : c,
                                ),
                              })
                            }
                            className={`rounded px-2.5 py-1 font-semibold ${
                              fc.decision === 'approve'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {fc.decision === 'approve' ? 'Approved' : 'Rejected'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 3: CONTENT BROWSER (QUESTIONS, MATERIALS, FLASHCARDS)
      ===================================================================== */}
      {subTab === 'browser' && (
        <div className="space-y-6">
          {/* Filters + Manual Add */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Normalized Question Bank ({filteredBrowserQuestions.length} of {questions.length})
                </h2>
                <p className="text-xs text-slate-400">
                  Browse by certification, domain, all 8 question types, provenance, and status.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openManualQuestionModal()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Question Manually
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <select
                value={browserCertFilter}
                onChange={(e) => {
                  setBrowserCertFilter(e.target.value);
                  setBrowserDomainFilter('all');
                }}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value="all">All Certifications</option>
                {certifications.map((c) => (
                  <option key={c.certificationId} value={c.certificationId}>
                    {c.examCode}
                  </option>
                ))}
              </select>

              <select
                value={browserDomainFilter}
                onChange={(e) => setBrowserDomainFilter(e.target.value)}
                disabled={browserDomains.length === 0}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white disabled:opacity-45"
              >
                <option value="all">All Domains</option>
                {browserDomains.map((d) => (
                  <option key={d.domainId} value={d.domainId}>
                    {d.name}
                  </option>
                ))}
              </select>

              <select
                value={browserTypeFilter}
                onChange={(e) => setBrowserTypeFilter(e.target.value as 'all' | QuestionType)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value="all">All 8 Types</option>
                {SUPPORTED_QUESTION_TYPES.map((qt) => (
                  <option key={qt.value} value={qt.value}>
                    {qt.label}
                  </option>
                ))}
              </select>

              <select
                value={browserDiffFilter}
                onChange={(e) =>
                  setBrowserDiffFilter(e.target.value as 'all' | QuestionDifficulty)
                }
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value="all">All Difficulties</option>
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>

              <select
                value={browserStatusFilter}
                onChange={(e) =>
                  setBrowserStatusFilter(
                    e.target.value as 'all' | 'published' | 'draft' | 'archived',
                  )
                }
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value="all">All Statuses</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>

              <select
                value={browserSourceFilter}
                onChange={(e) => setBrowserSourceFilter(e.target.value as 'all' | QuestionSource)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value="all">All Sources</option>
                <option value="curated">Curated</option>
                <option value="imported">Imported</option>
                <option value="imported_ai_structured">Imported (AI-Structured)</option>
                <option value="ai_generated">AI-Generated</option>
              </select>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={browserSearch}
                onChange={(e) => setBrowserSearch(e.target.value)}
                placeholder="Search by question text, topic, domain, or source filename..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-9 pr-4 text-xs text-white placeholder-slate-500"
              />
            </div>

            <div className="divide-y divide-slate-800/80 text-xs">
              {filteredBrowserQuestions.slice(0, 50).map((q) => {
                const fp =
                  q.contentFingerprint ||
                  computeQuestionFingerprint({
                    certificationId: q.certificationId,
                    questionType: q.questionType,
                    questionText: q.questionText,
                    options: q.options,
                    matchingPairs: q.matchingPairs,
                    orderingItems: q.orderingItems,
                  });
                const isDup = duplicateFingerprintSet.has(fp);
                return (
                  <div
                    key={q.questionId}
                    className="flex flex-wrap items-start justify-between gap-4 py-3.5"
                  >
                    <div className="flex-1 min-w-[260px] space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-blue-300">
                          {q.questionType}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            q.status === 'published'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : q.status === 'archived'
                                ? 'bg-slate-800 text-slate-400'
                                : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {q.status}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {q.source || 'curated'}
                        </span>
                        {isDup && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            <AlertTriangle className="h-3 w-3" /> Potential Duplicate
                          </span>
                        )}
                      </div>
                      <p className="font-medium text-white">{q.questionText}</p>
                      <p className="text-slate-400">
                        {q.certificationId} · {q.domainId} · {q.topicId} · {q.difficulty}
                        {q.provenance?.sourceFileName ? ` · Source: ${q.provenance.sourceFileName}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openManualQuestionModal(q)}
                        className="rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:text-white"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminUpsertQuestion({
                            ...q,
                            status: q.status === 'published' ? 'archived' : 'published',
                          });
                          await onDataChanged();
                        }}
                        className="rounded border border-slate-700 px-2.5 py-1 text-blue-400 hover:text-blue-300"
                      >
                        {q.status === 'published' ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminDeleteQuestion(q.questionId);
                          await onDataChanged();
                        }}
                        className="p-1 text-slate-500 hover:text-rose-400"
                        aria-label="Delete question"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredBrowserQuestions.length === 0 && (
                <p className="py-6 text-center text-slate-400">
                  No questions match your current filters.
                </p>
              )}
            </div>
          </div>

          {/* Study Materials & Library Flashcards */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-3">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-emerald-400" />
                <h3 className="font-display text-sm font-semibold text-white">
                  Study Materials ({materials.length})
                </h3>
              </div>
              {materials.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No study materials imported yet. Upload Markdown, PDF, DOCX, or TXT guides to populate this library.
                </p>
              ) : (
                <div className="divide-y divide-slate-800 text-xs">
                  {materials.map((m) => (
                    <div key={m.materialId} className="flex items-start justify-between gap-3 py-3">
                      <div>
                        <p className="font-semibold text-white">{m.title}</p>
                        <p className="text-slate-400">
                          {m.certificationId} · {m.materialType} ·{' '}
                          <span className={m.status === 'published' ? 'text-emerald-400' : 'text-slate-500'}>
                            {m.status}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewMaterial(m)}
                          className="text-blue-400 hover:text-blue-300"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminUpsertStudyMaterial({
                              ...m,
                              status: m.status === 'published' ? 'archived' : 'published',
                            });
                            await loadLibraryDatasets();
                          }}
                          className="text-slate-300 hover:text-white"
                        >
                          {m.status === 'published' ? 'Archive' : 'Publish'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminDeleteStudyMaterial(m.materialId);
                            await loadLibraryDatasets();
                          }}
                          className="text-slate-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-blue-400" />
                <h3 className="font-display text-sm font-semibold text-white">
                  Library Flashcards ({libFlashcards.length})
                </h3>
              </div>
              {libFlashcards.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No library flashcards imported yet. Approved cards can be synced directly into learners’ SM-2 queues.
                </p>
              ) : (
                <div className="divide-y divide-slate-800 text-xs">
                  {libFlashcards.slice(0, 20).map((fc) => (
                    <div key={fc.cardId} className="flex items-start justify-between gap-3 py-3">
                      <div>
                        <p className="font-semibold text-white">{fc.front}</p>
                        <p className="mt-0.5 text-slate-400">
                          {fc.certificationId} · {fc.topic} · {fc.status}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminUpsertLibraryFlashcard({
                              ...fc,
                              status: fc.status === 'published' ? 'archived' : 'published',
                            });
                            await loadLibraryDatasets();
                          }}
                          className="text-blue-400 hover:text-blue-300"
                        >
                          {fc.status === 'published' ? 'Archive' : 'Publish'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminDeleteLibraryFlashcard(fc.cardId);
                            await loadLibraryDatasets();
                          }}
                          className="text-slate-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 4: CONTENT VERSIONS & SAFE ROLLBACK + SOURCE DOCUMENTS
      ===================================================================== */}
      {subTab === 'versions' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-white">
              Content Versions & Safe Rollback ({versions.length})
            </h2>
            {versions.length === 0 ? (
              <p className="text-xs text-slate-400">
                No committed import versions yet. Versions are automatically created whenever an admin commits approved imports.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                {versions.map((v) => (
                  <div
                    key={v.versionId}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-800 bg-slate-900/60 p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-blue-400">{v.versionId}</span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                            v.status === 'active'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {v.status === 'active' ? 'Active' : 'Rolled Back'}
                        </span>
                        <span className="text-slate-400">{v.certificationId}</span>
                      </div>
                      <p className="mt-1 text-white">{v.summary}</p>
                      <p className="mt-0.5 text-slate-400">
                        Files: {(v.sourceFileNames || []).join(', ') || 'Manual'}
                      </p>
                    </div>
                    {v.status === 'active' && (
                      <button
                        type="button"
                        disabled={rollingBackId === v.versionId}
                        onClick={() => void handleRollbackVersion(v)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/25 px-3 py-1.5 font-semibold text-amber-300 hover:bg-amber-950/45 disabled:opacity-50"
                      >
                        {rollingBackId === v.versionId ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        Safe Rollback
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-blue-400" />
              <h3 className="font-display text-sm font-semibold text-white">
                Ingested Source Documents Audit ({sourceDocs.length})
              </h3>
            </div>
            {sourceDocs.length === 0 ? (
              <p className="text-xs text-slate-400">No committed source documents recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2">File Name</th>
                      <th className="py-2">Format</th>
                      <th className="py-2">Size</th>
                      <th className="py-2">SHA-256</th>
                      <th className="py-2">Certification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-slate-200">
                    {sourceDocs.map((d) => (
                      <tr key={d.documentId}>
                        <td className="py-2.5 font-medium">{d.originalFileName}</td>
                        <td className="py-2.5 font-mono uppercase">{d.extension}</td>
                        <td className="py-2.5 font-mono">{(d.sizeBytes / 1024).toFixed(1)} KB</td>
                        <td className="py-2.5 font-mono text-slate-400">{d.sha256.slice(0, 14)}…</td>
                        <td className="py-2.5 text-slate-400">{d.certificationId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: MANUAL QUESTION EDITOR (ALL 8 QUESTION TYPES)
      ===================================================================== */}
      {questionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 overflow-y-auto">
          <div className="my-8 w-full max-w-2xl rounded-xl border border-slate-700 bg-[#111827] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                {editingQuestion ? 'Edit Library Question' : 'Add Question Manually'}
              </h2>
              <button
                type="button"
                onClick={() => setQuestionModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveManualQuestion} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-slate-400">Certification</label>
                  <select
                    value={qFormCertId}
                    onChange={(e) => setQFormCertId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
                  >
                    {certifications.map((c) => (
                      <option key={c.certificationId} value={c.certificationId}>
                        {c.examCode} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400">Domain</label>
                  <select
                    value={qFormDomainId}
                    onChange={(e) => setQFormDomainId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
                  >
                    {certModalDomains.map((d) => (
                      <option key={d.domainId} value={d.domainId}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400">Topic</label>
                  <input
                    value={qFormTopic}
                    onChange={(e) => setQFormTopic(e.target.value)}
                    placeholder="e.g., IAM Federation"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-slate-400">Question Type (8 Supported)</label>
                  <select
                    value={qFormType}
                    onChange={(e) => {
                      const next = e.target.value as QuestionType;
                      setQFormType(next);
                      if (next === 'true_false') setQFormCorrect('T');
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
                  >
                    {SUPPORTED_QUESTION_TYPES.map((qt) => (
                      <option key={qt.value} value={qt.value}>
                        {qt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400">Difficulty</label>
                  <select
                    value={qFormDiff}
                    onChange={(e) => setQFormDiff(e.target.value as QuestionDifficulty)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400">Status</label>
                  <select
                    value={qFormStatus}
                    onChange={(e) =>
                      setQFormStatus(e.target.value as 'published' | 'draft' | 'archived')
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
                  >
                    <option value="published">Published (Live)</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              {qFormType === 'case_study' && (
                <div>
                  <label className="block text-slate-400">Case Study Context</label>
                  <textarea
                    rows={2}
                    value={qFormCaseContext}
                    onChange={(e) => setQFormCaseContext(e.target.value)}
                    placeholder="Extended organization or architecture background..."
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-white"
                  />
                </div>
              )}

              <div>
                <label className="block text-slate-400">Question Stem</label>
                <textarea
                  required
                  rows={3}
                  value={qFormText}
                  onChange={(e) => setQFormText(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-white"
                />
              </div>

              {qFormType === 'matching' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-slate-400">Matching Pairs (Left ↔ Correct Right)</label>
                    <button
                      type="button"
                      onClick={() =>
                        setQFormMatching((prev) => [
                          ...prev,
                          {
                            leftId: `L${prev.length + 1}`,
                            leftText: '',
                            rightId: `R${prev.length + 1}`,
                            rightText: '',
                          },
                        ])
                      }
                      className="text-blue-400"
                    >
                      + Add Pair
                    </button>
                  </div>
                  {qFormMatching.map((p, idx) => (
                    <div key={p.leftId} className="grid grid-cols-2 gap-2">
                      <input
                        value={p.leftText}
                        onChange={(e) =>
                          setQFormMatching((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, leftText: e.target.value } : x)),
                          )
                        }
                        placeholder={`Left item ${idx + 1}`}
                        className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                      />
                      <input
                        value={p.rightText}
                        onChange={(e) =>
                          setQFormMatching((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, rightText: e.target.value } : x)),
                          )
                        }
                        placeholder={`Matching right ${idx + 1}`}
                        className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                      />
                    </div>
                  ))}
                </div>
              ) : qFormType === 'ordering' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-slate-400">Steps in Exact Correct Order (1 → N)</label>
                    <button
                      type="button"
                      onClick={() =>
                        setQFormOrdering((prev) => [
                          ...prev,
                          { id: `S${prev.length + 1}`, text: '' },
                        ])
                      }
                      className="text-blue-400"
                    >
                      + Add Step
                    </button>
                  </div>
                  {qFormOrdering.map((o, idx) => (
                    <input
                      key={o.id}
                      value={o.text}
                      onChange={(e) =>
                        setQFormOrdering((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)),
                        )
                      }
                      placeholder={`Step ${idx + 1}`}
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                    />
                  ))}
                </div>
              ) : qFormType === 'true_false' ? (
                <div>
                  <label className="block text-slate-400">Correct Answer</label>
                  <select
                    value={qFormCorrect}
                    onChange={(e) => setQFormCorrect(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
                  >
                    <option value="T">True</option>
                    <option value="F">False</option>
                  </select>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block text-slate-400">Answer Options</label>
                  {qFormOptions.map((opt, idx) => (
                    <div key={opt.id} className="flex items-center gap-2">
                      <span className="w-6 font-mono font-bold text-blue-400">{opt.id}</span>
                      <input
                        value={opt.text}
                        onChange={(e) =>
                          setQFormOptions((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)),
                          )
                        }
                        placeholder={`Option ${opt.id} text`}
                        className="flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                      />
                    </div>
                  ))}
                  <div>
                    <label className="block text-slate-400 mt-2">
                      Correct Answer IDs (e.g., A or A, C for Multi-Select)
                    </label>
                    <input
                      required
                      value={qFormCorrect}
                      onChange={(e) => setQFormCorrect(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-slate-400">Authoritative Explanation</label>
                <textarea
                  required
                  rows={3}
                  value={qFormExplanation}
                  onChange={(e) => setQFormExplanation(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setQuestionModalOpen(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingQuestion}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {savingQuestion && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Question
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Study Material Preview Modal */}
      {previewMaterial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl border border-slate-700 bg-[#111827] p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  {previewMaterial.title}
                </h3>
                <p className="text-xs text-slate-400">
                  {previewMaterial.certificationId} · {previewMaterial.materialType} ·{' '}
                  {previewMaterial.provenance?.sourceFileName || 'Manual'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMaterial(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 flex-1 overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-slate-200">
              {previewMaterial.content}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
