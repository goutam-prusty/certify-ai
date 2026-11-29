import { auth } from '../lib/firebase';
import type {
  AiAnalyticsSummary,
  AiObservabilityConfig,
  AiRequestLog,
  Certification,
  DomainPerformance,
  ExamAttempt,
  ExecutionMapEntry,
  Flashcard,
  ImportJobRecord,
  ImportJobStatus,
  LessonContent,
  PracticeAttempt,
  Question,
  QuestionType,
  ReadinessCalculationResult,
} from '../types/models';

async function getAuthTokenHeader(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  return {
    'Content-Type': 'application/json',
    ...(await getAuthTokenHeader()),
  };
}

async function apiRequest<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  endpoint: string,
  body?: unknown,
): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(endpoint, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

async function apiPost<T>(endpoint: string, body: unknown): Promise<T> {
  return apiRequest<T>('POST', endpoint, body);
}

export const apiService = {
  // AI Services (Centralized Instrumented Gemini Routes)
  generateLesson: (payload: {
    certificationId?: string;
    certificationName: string;
    examCode: string;
    domainName: string;
    topic: string;
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
    studyMaterialContext?: string;
  }) => apiPost<{ title: string; content: LessonContent; aiRequestId?: string }>('/api/ai/lesson', payload),

  generateQuestions: (payload: {
    certificationId: string;
    certificationName: string;
    examCode: string;
    domainId: string;
    domainName: string;
    topic: string;
    difficulty: 'Easy' | 'Medium' | 'Hard';
    count: number;
    studyMaterialContext?: string;
  }) =>
    apiPost<{
      questions: Omit<Question, 'questionId' | 'createdAt' | 'updatedAt'>[];
      aiRequestId?: string;
    }>('/api/ai/questions', payload),

  generateDiagnosticQuestions: (payload: {
    certificationId: string;
    certificationName: string;
    examCode: string;
    domainId: string;
    domainName: string;
    topic: string;
    difficulty: 'Easy' | 'Medium' | 'Hard';
    count: number;
  }) =>
    apiPost<{
      questions: Omit<Question, 'questionId' | 'createdAt' | 'updatedAt'>[];
      aiRequestId?: string;
    }>('/api/ai/diagnostic-questions', payload),

  explainConcept: (payload: {
    certificationId?: string;
    certificationName: string;
    topic: string;
    mode: 'simpler' | 'examples' | 'deep_question_breakdown';
    contextText: string;
  }) => apiPost<{ explanation: string; aiRequestId?: string }>('/api/ai/explain', payload),

  generateFlashcards: (payload: {
    certificationId?: string;
    certificationName: string;
    domainName: string;
    topic: string;
    count: number;
    studyMaterialContext?: string;
  }) =>
    apiPost<{
      flashcards: { front: string; back: string; difficulty: 'Easy' | 'Medium' | 'Hard' }[];
      aiRequestId?: string;
    }>('/api/ai/flashcards', payload),

  generateStudyPlan: (payload: {
    certificationId?: string;
    certificationName: string;
    examCode: string;
    domainScores: DomainPerformance[];
    daysRemaining: number;
    dailyMinutes: number;
  }) =>
    apiPost<{
      focusDomainName: string;
      rationale: string;
      recommendedOrder: string[];
      dailyTips: string[];
      aiRequestId?: string;
    }>('/api/ai/study-plan', payload),

  tutorChat: (payload: {
    certificationId?: string;
    certificationName: string;
    topic: string;
    lessonContext: string;
    messages: { role: 'user' | 'assistant'; text: string }[];
  }) => apiPost<{ reply: string; aiRequestId?: string }>('/api/ai/chat', payload),

  generateLearningSummary: (payload: {
    certificationId?: string;
    certificationName: string;
    readinessScore: number;
    confidence: string;
    domainScores: DomainPerformance[];
    recentMockScores: number[];
  }) => apiPost<{ summary: string; actionItems: string[]; aiRequestId?: string }>('/api/ai/summary', payload),

  // Server-side Validated Deterministic Engine Routes
  startMockExam: (payload: {
    examId: string;
    certificationId: string;
    durationMinutes: number;
  }) =>
    apiPost<{
      sessionToken: string;
      startedAt: string;
      expiresAt: string;
      durationMinutes: number;
    }>('/api/engine/mock-exam/start', payload),

  submitMockExam: (payload: {
    sessionToken: string;
    examId: string;
    certificationId: string;
    passingThreshold: number;
    domains: Certification['domains'];
    questions: {
      questionId: string;
      domainId: string;
      questionType?: QuestionType;
      correctAnswer: string[];
    }[];
    answers: Record<string, string[]>;
  }) =>
    apiPost<{
      score: number;
      passed: boolean;
      correctCount: number;
      totalCount: number;
      timeSpentSeconds: number;
      timedOut: boolean;
      domainScores: Record<string, DomainPerformance>;
      xpEarned: number;
      startedAt: string;
    }>('/api/engine/mock-exam/submit', payload),

  calculateReadiness: (payload: {
    certification: Certification;
    domainScores: Record<string, DomainPerformance>;
    practiceAttempts: PracticeAttempt[];
    examAttempts: ExamAttempt[];
    flashcards: Flashcard[];
  }) => apiPost<ReadinessCalculationResult>('/api/engine/readiness/calculate', payload),

  submitContactForm: (payload: {
    name: string;
    email: string;
    topic: string;
    message: string;
  }) => apiPost<{ ok: boolean; referenceId: string }>('/api/contact', payload),

  // -------------------------------------------------------------------------
  // Admin Content Library & Document Import Engine (Admin-Only)
  // -------------------------------------------------------------------------
  uploadContentDocuments: async (payload: {
    files: File[];
    certification: Certification;
    useAiStructuring: boolean;
    existingQuestions: { questionId: string; questionText: string; contentFingerprint?: string }[];
  }): Promise<{ job: ImportJobRecord }> => {
    const form = new FormData();
    for (const file of payload.files) {
      form.append('files', file);
    }
    form.append('certification', JSON.stringify(payload.certification));
    form.append('useAiStructuring', String(payload.useAiStructuring));
    form.append('existingQuestions', JSON.stringify(payload.existingQuestions));

    const headers = await getAuthTokenHeader();
    const res = await fetch('/api/admin/content/upload', {
      method: 'POST',
      headers,
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.job) return { job: data.job as ImportJobRecord };
      throw new Error(data.error || `Upload failed (${res.status})`);
    }
    return data as { job: ImportJobRecord };
  },

  listImportJobs: () => apiRequest<{ jobs: ImportJobRecord[] }>('GET', '/api/admin/content/jobs'),

  getImportJob: (jobId: string) =>
    apiRequest<{ job: ImportJobRecord }>('GET', `/api/admin/content/jobs/${encodeURIComponent(jobId)}`),

  retryImportJob: (
    jobId: string,
    payload: {
      certification: Certification;
      existingQuestions: { questionId: string; questionText: string; contentFingerprint?: string }[];
      useAiStructuring?: boolean;
    },
  ) =>
    apiRequest<{ job: ImportJobRecord }>(
      'POST',
      `/api/admin/content/jobs/${encodeURIComponent(jobId)}/retry`,
      payload,
    ),

  updateImportJobStatus: (
    jobId: string,
    payload: {
      status: Extract<ImportJobStatus, 'importing' | 'completed' | 'failed' | 'awaiting_approval'>;
      detail: string;
      contentVersionId?: string;
      errorMessage?: string;
    },
  ) =>
    apiRequest<{ job: ImportJobRecord }>(
      'PATCH',
      `/api/admin/content/jobs/${encodeURIComponent(jobId)}/status`,
      payload,
    ),

  deleteImportJob: (jobId: string) =>
    apiRequest<{ ok: boolean }>('DELETE', `/api/admin/content/jobs/${encodeURIComponent(jobId)}`),

  // -------------------------------------------------------------------------
  // Admin AI Observability & Execution Map (Admin-Only)
  // -------------------------------------------------------------------------
  fetchAiLogs: (filters?: {
    operation?: string;
    feature?: string;
    status?: string;
    model?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (filters) {
      for (const [k, v] of Object.entries(filters)) {
        if (v !== undefined && v !== '' && v !== 'all') {
          qs.set(k, String(v));
        }
      }
    }
    const queryStr = qs.toString();
    return apiRequest<{ logs: AiRequestLog[]; summary: AiAnalyticsSummary }>(
      'GET',
      `/api/admin/ai-logs${queryStr ? `?${queryStr}` : ''}`,
    );
  },

  fetchAiLogDetail: (requestId: string) =>
    apiRequest<{ log: AiRequestLog }>(
      'GET',
      `/api/admin/ai-logs/${encodeURIComponent(requestId)}`,
    ),

  fetchAiConfig: () => apiRequest<{ config: AiObservabilityConfig }>('GET', '/api/admin/ai-config'),

  updateAiConfig: (
    patch: Partial<Pick<AiObservabilityConfig, 'storeRawPromptsAndOutputs' | 'retentionDays' | 'redactPii'>>,
  ) =>
    apiRequest<{ config: AiObservabilityConfig; prunedRawCount: number }>(
      'PUT',
      '/api/admin/ai-config',
      patch,
    ),

  fetchAiArchitecture: () =>
    apiRequest<{
      entries: ExecutionMapEntry[];
      liveOperationCounts: Record<string, { count: number; failed: number }>;
      totalLoggedCalls: number;
    }>('GET', '/api/admin/ai-architecture'),
};
