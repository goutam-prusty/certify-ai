export type UserRole = 'learner' | 'admin';
export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';
export type CertificationLevel = 'Foundational' | 'Associate' | 'Professional' | 'Specialty';
export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced';
export type QuestionDifficulty = 'Easy' | 'Medium' | 'Hard';
export type ThemePreference = 'light' | 'dark' | 'system';

export type QuestionType =
  | 'single_choice'
  | 'multi_select'
  | 'true_false'
  | 'scenario'
  | 'troubleshooting'
  | 'case_study'
  | 'matching'
  | 'ordering';

export type QuestionSource =
  | 'curated'
  | 'imported'
  | 'imported_ai_structured'
  | 'ai_generated';

export type ReadinessConfidence = 'Low' | 'Moderate' | 'High';
export type MasteryStatus = 'new' | 'learning' | 'review' | 'mastered';

export interface UserPreferences {
  preferredDifficulty: DifficultyLevel;
  dailyStudyMinutes: number;
  preferredFormat: 'mixed' | 'visual_lessons' | 'practice_heavy' | 'flashcards_first';
  emailNotifications: boolean;
  dailyReminder: boolean;
  examCountdownAlerts: boolean;
  theme?: ThemePreference;
}

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  photoURL?: string;
  role: UserRole;
  professionalRole?: string;
  experienceLevel?: ExperienceLevel;
  goal?: string;
  activeCertificationId?: string;
  xp: number;
  weeklyXP: number;
  streak: number;
  longestStreak: number;
  lastStudyDate?: string;
  leaderboardOptIn: boolean;
  suspended: boolean;
  preferences?: UserPreferences;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamDomain {
  domainId: string;
  name: string;
  weight: number; // percentage e.g. 28
  description: string;
  topics: string[];
  subtopics?: string[];
  learningObjectives?: string[];
}

export interface Certification {
  certificationId: string;
  name: string;
  provider: string;
  examCode: string;
  level: CertificationLevel;
  difficulty: DifficultyLevel;
  description: string;
  domains: ExamDomain[];
  examDuration: number; // minutes
  questionCount: number;
  passingThreshold: number; // percentage e.g. 72
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LearningObjective {
  objectiveId: string;
  domainId: string;
  topic: string;
  subtopic?: string;
  statement: string;
}

export interface ExamBlueprint {
  blueprintId: string;
  certificationId: string;
  version: string;
  title: string;
  examCode: string;
  domains: ExamDomain[];
  objectives: LearningObjective[];
  sourceDocumentId?: string;
  importJobId?: string;
  contentVersionId?: string;
  status: 'published' | 'draft' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DomainPerformance {
  domainId: string;
  domainName: string;
  weight: number;
  accuracy: number;
  attempted: number;
  correct: number;
}

export interface Enrollment {
  enrollmentId: string;
  userId: string;
  certificationId: string;
  targetExamDate?: string;
  currentKnowledgeLevel?: string;
  dailyStudyMinutes?: number;
  previousAttempts?: number;
  onboardingCompleted: boolean;
  currentReadiness: number;
  readinessConfidence?: ReadinessConfidence;
  domainScores?: Record<string, DomainPerformance>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuestionOption {
  id: string;
  text: string;
}

export interface MatchingPair {
  leftId: string;
  leftText: string;
  rightId: string;
  rightText: string;
}

export interface OrderingItem {
  id: string;
  text: string;
}

export interface QuestionReference {
  title: string;
  section?: string;
  url?: string;
}

export interface QuestionProvenance {
  sourceDocumentId?: string;
  sourceFileName?: string;
  importJobId?: string;
  sourceSection?: string;
  sourcePage?: number;
  contentVersionId?: string;
}

export interface Question {
  questionId: string;
  certificationId: string;
  domainId: string;
  topicId: string;
  subtopic?: string;
  learningObjectiveId?: string;
  caseContext?: string;
  questionText: string;
  options: QuestionOption[];
  matchingPairs?: MatchingPair[];
  orderingItems?: OrderingItem[];
  correctAnswer: string[];
  explanations: {
    correct: string;
    options: Record<string, string>;
  };
  references?: QuestionReference[];
  difficulty: QuestionDifficulty;
  questionType: QuestionType;
  tags?: string[];
  source?: QuestionSource;
  contentFingerprint?: string;
  provenance?: QuestionProvenance;
  versionNumber?: number;
  approvedBy?: string;
  status: 'published' | 'draft' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudyMaterial {
  materialId: string;
  certificationId: string;
  domainId: string;
  topic: string;
  subtopic?: string;
  title: string;
  materialType: 'study_guide' | 'summary' | 'cheat_sheet' | 'reference_table' | 'case_brief' | 'objective_notes';
  summary: string;
  content: string;
  keyPoints: string[];
  tags?: string[];
  source?: QuestionSource;
  contentFingerprint?: string;
  provenance?: QuestionProvenance;
  status: 'published' | 'draft' | 'archived';
  createdBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LibraryFlashcard {
  cardId: string;
  certificationId: string;
  domainId: string;
  topic: string;
  difficulty: QuestionDifficulty;
  front: string;
  back: string;
  tags?: string[];
  source?: QuestionSource;
  contentFingerprint?: string;
  provenance?: QuestionProvenance;
  status: 'published' | 'draft' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ImportJobStatus =
  | 'uploaded'
  | 'queued'
  | 'extracting'
  | 'parsing'
  | 'validating'
  | 'awaiting_approval'
  | 'importing'
  | 'completed'
  | 'failed';

export type DuplicateResolution = 'skip' | 'update' | 'keep_separate';

export interface ImportValidationIssue {
  severity: 'error' | 'warning';
  field: string;
  message: string;
}

export interface ImportCandidateQuestion {
  candidateId: string;
  decision: 'approve' | 'reject';
  duplicateResolution: DuplicateResolution;
  duplicateOfQuestionId?: string;
  duplicateSimilarity?: number;
  validationIssues: ImportValidationIssue[];
  data: Omit<Question, 'questionId' | 'createdAt' | 'updatedAt'>;
}

export interface ImportCandidateMaterial {
  candidateId: string;
  decision: 'approve' | 'reject';
  validationIssues: ImportValidationIssue[];
  data: Omit<StudyMaterial, 'materialId' | 'createdAt' | 'updatedAt'>;
}

export interface ImportCandidateFlashcard {
  candidateId: string;
  decision: 'approve' | 'reject';
  validationIssues: ImportValidationIssue[];
  data: Omit<LibraryFlashcard, 'cardId' | 'createdAt' | 'updatedAt'>;
}

export interface ImportStepEvent {
  status: ImportJobStatus;
  timestamp: string;
  detail: string;
}

export interface SourceDocumentRecord {
  documentId: string;
  certificationId: string;
  originalFileName: string;
  storageKey: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  sha256: string;
  pageCount?: number;
  rowCount?: number;
  extractedCharCount?: number;
  uploadedBy: string;
  uploadedAt: string;
}

export interface ImportJobRecord {
  jobId: string;
  certificationId: string;
  certificationName: string;
  status: ImportJobStatus;
  useAiStructuring: boolean;
  documents: SourceDocumentRecord[];
  steps: ImportStepEvent[];
  detectedDomains: { name: string; weight?: number; topics: string[] }[];
  detectedObjectives: string[];
  candidateQuestions: ImportCandidateQuestion[];
  candidateMaterials: ImportCandidateMaterial[];
  candidateFlashcards: ImportCandidateFlashcard[];
  summary: {
    totalQuestions: number;
    validQuestions: number;
    errorQuestions: number;
    duplicateQuestions: number;
    totalMaterials: number;
    totalFlashcards: number;
  };
  errorMessage?: string;
  contentVersionId?: string;
  aiRequestIds: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContentVersionRecord {
  versionId: string;
  certificationId: string;
  importJobId?: string;
  sourceDocumentIds: string[];
  sourceFileNames: string[];
  createdQuestionIds: string[];
  updatedQuestionIds: string[];
  createdMaterialIds: string[];
  createdFlashcardIds: string[];
  status: 'active' | 'rolled_back';
  summary: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AssessmentResponseItem {
  questionId: string;
  domainId: string;
  topicId: string;
  difficulty: QuestionDifficulty;
  selectedAnswer: string[];
  isCorrect: boolean;
  timeSpent: number;
}

export interface Assessment {
  assessmentId: string;
  userId: string;
  certificationId: string;
  responses: AssessmentResponseItem[];
  overallScore: number;
  domainScores: Record<string, DomainPerformance>;
  weakestDomainId?: string;
  strongestDomainId?: string;
  recommendedStudyDays?: number;
  durationSeconds?: number;
  completedAt?: unknown;
}

export interface StudyActivityStep {
  id: string;
  type: 'lesson' | 'practice' | 'flashcards';
  title: string;
  description: string;
  durationMinutes: number;
  completed: boolean;
  domainId?: string;
  topicId?: string;
  lessonId?: string;
}

export interface StudySession {
  sessionId: string;
  userId: string;
  certificationId: string;
  dateKey?: string;
  focusDomainId?: string;
  focusDomainName?: string;
  rationale?: string;
  activities: StudyActivityStep[];
  completionStatus: 'pending' | 'in_progress' | 'completed';
  duration: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Flashcard {
  flashcardId: string;
  userId: string;
  certificationId: string;
  domainId?: string;
  topic?: string;
  difficulty?: QuestionDifficulty;
  sourceQuestionId?: string;
  front: string;
  back: string;
  nextReviewAt: string; // ISO string
  interval: number; // days
  repetitions: number;
  easeFactor?: number;
  masteryStatus: MasteryStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PracticeAttempt {
  attemptId: string;
  userId: string;
  certificationId: string;
  domainId?: string;
  topicId?: string;
  questionId: string;
  selectedAnswer: string[];
  isCorrect: boolean;
  timeSpent: number;
  bookmarked?: boolean;
  flagged?: boolean;
  createdAt?: unknown;
}

export interface MockExam {
  examId: string;
  certificationId: string;
  title: string;
  duration: number; // minutes
  passingThreshold?: number;
  questions: string[]; // questionIds
  status: 'published' | 'draft';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamAttempt {
  attemptId: string;
  userId: string;
  certificationId: string;
  examId: string;
  examTitle?: string;
  answers: Record<string, string[]>;
  score: number;
  passed: boolean;
  domainScores: Record<string, DomainPerformance>;
  timeSpentSeconds?: number;
  startedAt: string;
  completedAt?: unknown;
}

export interface ReadinessRecord {
  recordId: string;
  userId: string;
  certificationId: string;
  readinessScore: number;
  confidence: ReadinessConfidence;
  statusLabel?: string;
  domainScores: Record<string, DomainPerformance>;
  recordedAt?: unknown;
}

export interface StudyActivity {
  activityId: string;
  userId: string;
  certificationId: string;
  activityType: 'assessment' | 'lesson' | 'practice' | 'flashcards' | 'mock_exam';
  duration: number; // minutes
  xpEarned: number;
  date: string; // YYYY-MM-DD
  createdAt?: unknown;
}

export interface Achievement {
  achievementId: string;
  userId: string;
  achievementType: string;
  title?: string;
  description?: string;
  earnedAt?: unknown;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  weeklyXP: number;
  totalXP: number;
  streak: number;
  isPublic: boolean;
  updatedAt?: unknown;
}

export interface LessonReviewQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LessonContent {
  simpleExplanation: string;
  beginnerExplanation: string;
  intermediateExplanation: string;
  advancedExplanation: string;
  detailedTechnicalExplanation: string;
  importantConcepts: string[];
  realWorldExamples: string[];
  practicalScenarios: string[];
  commonExamTraps: string[];
  keyTakeaways: string[];
  reviewQuestions: LessonReviewQuestion[];
}

export interface Lesson {
  lessonId: string;
  certificationId: string;
  domainId: string;
  topicId: string;
  title: string;
  content: LessonContent;
  difficulty: DifficultyLevel;
  source?: QuestionSource;
  provenance?: QuestionProvenance;
  status: 'published' | 'draft';
  createdBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  notificationId: string;
  userId: string;
  type: string;
  message: string;
  read: boolean;
  createdAt?: unknown;
}

export interface ReadinessCalculationResult {
  readinessScore: number;
  rawCompositeScore: number;
  weightedDomainScore: number;
  recentMockExamScore: number;
  consistencyScore: number;
  retentionScore: number;
  confidence: ReadinessConfidence;
  statusLabel:
    | 'Not Ready'
    | 'Building Foundations'
    | 'Almost Ready'
    | 'Strong Preparation'
    | 'Exam Ready';
  recommendBooking: boolean;
  bookingCriteria: {
    meetsScoreThreshold: boolean;
    sufficientDomainCoverage: boolean;
    multipleMockExamsCompleted: boolean;
    consistentRecentPerformance: boolean;
  };
  weakestDomain: DomainPerformance | null;
  strongestDomain: DomainPerformance | null;
  nextRecommendedAction: string;
  disclaimer: string;
}

// ---------------------------------------------------------------------------
// Module 3 & 4: AI Observability & Execution Map Models
// ---------------------------------------------------------------------------
export type AiOperationType =
  | 'ai_tutor'
  | 'question_generation'
  | 'lesson_generation'
  | 'answer_explanation'
  | 'flashcard_generation'
  | 'diagnostic_question_generation'
  | 'study_plan_generation'
  | 'readiness_recommendations'
  | 'content_extraction'
  | 'other';

export type AiErrorCategory =
  | 'none'
  | 'auth'
  | 'quota'
  | 'rate_limit'
  | 'validation'
  | 'upstream_api'
  | 'parse_error'
  | 'network'
  | 'unknown';

export interface AiRequestLog {
  requestId: string;
  timestamp: string;
  userId: string;
  feature: string;
  operation: AiOperationType;
  trigger: string;
  certificationId?: string;
  model: string;
  promptTemplateId: string;
  promptTemplateVersion: string;
  inputContextMetadata: Record<string, unknown>;
  sanitizedPrompt?: string | null;
  sanitizedOutput?: string | null;
  rawContentStored: boolean;
  outputUsage: string;
  savedToFirestore: string;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  tokenSource: 'provider_reported' | 'unavailable';
  latencyMs: number;
  status: 'success' | 'error';
  errorCategory: AiErrorCategory;
  errorMessage?: string;
  retryCount: number;
  estimatedCostUsd: number | null;
  costBasis: 'estimated_from_provider_tokens' | 'unavailable';
}

export interface AiObservabilityConfig {
  storeRawPromptsAndOutputs: boolean;
  retentionDays: number;
  redactPii: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export interface AiAnalyticsSummary {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  successRate: number;
  averageLatencyMs: number;
  totalProviderReportedInputTokens: number;
  totalProviderReportedOutputTokens: number;
  totalProviderReportedTokens: number;
  requestsWithTokenData: number;
  totalEstimatedCostUsd: number | null;
  requestsByFeature: { feature: string; count: number; failed: number }[];
  requestsByOperation: { operation: AiOperationType; count: number; failed: number }[];
  requestsByModel: { model: string; count: number; tokens: number }[];
  tokensOverTime: { date: string; inputTokens: number; outputTokens: number; requests: number }[];
  errorTrends: { date: string; errors: number; total: number }[];
}

export interface ExecutionMapEntry {
  id: string;
  name: string;
  category: 'llm' | 'deterministic';
  featureArea: string;
  backendService: string;
  endpointOrModule: string;
  operation?: AiOperationType;
  model?: string;
  promptTemplateId?: string;
  dataSentToLlm?: string;
  dataReturned?: string;
  storageLocation: string;
  deterministicLogic: string;
}
