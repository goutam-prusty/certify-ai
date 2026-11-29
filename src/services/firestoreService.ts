import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { calculateReadinessScore, scheduleFlashcardReview } from '../lib/readinessEngine';
import {
  buildSeedMockExams,
  SEED_CERTIFICATIONS,
  SEED_FLASHCARDS_TEMPLATE,
  SEED_LESSONS,
} from '../data/seedCatalog';
import { SEED_QUESTIONS } from '../data/seedQuestions';
import { computeQuestionFingerprint } from '../lib/questionEngine';
import type {
  Achievement,
  Assessment,
  Certification,
  ContentVersionRecord,
  DomainPerformance,
  Enrollment,
  ExamAttempt,
  ExamBlueprint,
  Flashcard,
  ImportCandidateFlashcard,
  ImportCandidateMaterial,
  ImportCandidateQuestion,
  LeaderboardEntry,
  Lesson,
  LibraryFlashcard,
  MockExam,
  NotificationItem,
  PracticeAttempt,
  Question,
  ReadinessRecord,
  SourceDocumentRecord,
  StudyActivity,
  StudyMaterial,
  StudySession,
  UserProfile,
} from '../types/models';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'localprofit6919@gmail.com';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

export function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function cleanStr(val: string | undefined, max: number, fallback = ''): string {
  return (val ?? fallback).trim().slice(0, max);
}

// ---------------------------------------------------------------------------
// Catalog Loading & Seeding
// ---------------------------------------------------------------------------
export async function fetchCertifications(includeInactive = false): Promise<Certification[]> {
  try {
    const ref = collection(db, 'certifications');
    const q = includeInactive ? query(ref) : query(ref, where('active', '==', true));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs.map((d) => d.data() as Certification);
    }
    // If catalog hasn't been seeded to Firestore yet, return structured catalog so visitors aren't blocked
    return SEED_CERTIFICATIONS as Certification[];
  } catch (err) {
    // Allow unauthenticated public view fallback if Firestore rules/empty state throws
    if (!includeInactive) {
      return SEED_CERTIFICATIONS as Certification[];
    }
    handleFirestoreError(err, OperationType.LIST, 'certifications');
  }
}

export async function fetchCertificationById(certId: string): Promise<Certification | null> {
  try {
    const snap = await getDoc(doc(db, 'certifications', certId));
    if (snap.exists()) return snap.data() as Certification;
    const seed = SEED_CERTIFICATIONS.find((c) => c.certificationId === certId);
    return (seed as Certification) || null;
  } catch {
    const seed = SEED_CERTIFICATIONS.find((c) => c.certificationId === certId);
    return (seed as Certification) || null;
  }
}

export async function fetchQuestionsByCertification(
  certificationId: string,
  includeAllStatuses = false,
): Promise<Question[]> {
  try {
    const ref = collection(db, 'questions');
    const q = includeAllStatuses
      ? query(ref, where('certificationId', '==', certificationId))
      : query(
          ref,
          where('certificationId', '==', certificationId),
          where('status', '==', 'published'),
        );
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs.map((d) => d.data() as Question);
    }
    return SEED_QUESTIONS.filter((item) => item.certificationId === certificationId) as Question[];
  } catch {
    return SEED_QUESTIONS.filter((item) => item.certificationId === certificationId) as Question[];
  }
}

export async function fetchAllQuestionsAdmin(): Promise<Question[]> {
  try {
    const snap = await getDocs(collection(db, 'questions'));
    if (!snap.empty) return snap.docs.map((d) => d.data() as Question);
    return SEED_QUESTIONS as Question[];
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'questions');
  }
}

export async function fetchLessonsByCertification(
  certificationId: string,
  includeDrafts = false,
): Promise<Lesson[]> {
  try {
    const ref = collection(db, 'lessons');
    const q = includeDrafts
      ? query(ref, where('certificationId', '==', certificationId))
      : query(
          ref,
          where('certificationId', '==', certificationId),
          where('status', '==', 'published'),
        );
    const snap = await getDocs(q);
    const fromDb = snap.docs.map((d) => d.data() as Lesson);
    if (fromDb.length > 0) return fromDb;
    return SEED_LESSONS.filter((l) => l.certificationId === certificationId) as Lesson[];
  } catch {
    return SEED_LESSONS.filter((l) => l.certificationId === certificationId) as Lesson[];
  }
}

export async function fetchAllLessonsAdmin(): Promise<Lesson[]> {
  try {
    const snap = await getDocs(collection(db, 'lessons'));
    if (!snap.empty) return snap.docs.map((d) => d.data() as Lesson);
    return SEED_LESSONS as Lesson[];
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'lessons');
  }
}

export async function fetchMockExamsByCertification(certificationId: string): Promise<MockExam[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'mockExams'),
        where('certificationId', '==', certificationId),
        where('status', '==', 'published'),
      ),
    );
    if (!snap.empty) {
      return snap.docs.map((d) => d.data() as MockExam);
    }
    const seedExams = buildSeedMockExams(SEED_QUESTIONS).filter(
      (m) => m.certificationId === certificationId,
    );
    if (seedExams.length > 0) return seedExams as MockExam[];
    // Fallback generated mock from cert questions if cert is secondary
    const qs = SEED_QUESTIONS.filter((q) => q.certificationId === certificationId).map(
      (q) => q.questionId,
    );
    if (qs.length > 0) {
      return [
        {
          examId: `mock-${certificationId}-1`,
          certificationId,
          title: 'Diagnostic Timed Practice Exam',
          duration: 30,
          passingThreshold: 72,
          questions: qs,
          status: 'published',
        },
      ];
    }
    return [];
  } catch {
    return buildSeedMockExams(SEED_QUESTIONS).filter(
      (m) => m.certificationId === certificationId,
    ) as MockExam[];
  }
}

/**
 * Seeds certifications, pricingConfig, questions, lessons, and mockExams into Firestore.
 * Must be executed by an authenticated Admin.
 */
export async function seedCatalogToFirestore(): Promise<{
  certifications: number;
  questions: number;
  lessons: number;
  mockExams: number;
}> {
  try {
    const mockExams = buildSeedMockExams(SEED_QUESTIONS);
    const items: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];

    for (const cert of SEED_CERTIFICATIONS) {
      items.push({
        col: 'certifications',
        id: cert.certificationId,
        data: { ...cert, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }
    for (const q of SEED_QUESTIONS) {
      items.push({
        col: 'questions',
        id: q.questionId,
        data: { ...q, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }
    for (const l of SEED_LESSONS) {
      items.push({
        col: 'lessons',
        id: l.lessonId,
        data: { ...l, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }
    for (const m of mockExams) {
      items.push({
        col: 'mockExams',
        id: m.examId,
        data: { ...m, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }

    // Commit in chunks of 400 to stay safely below Firestore 500 batch limit
    for (let i = 0; i < items.length; i += 400) {
      const batch = writeBatch(db);
      for (const entry of items.slice(i, i + 400)) {
        batch.set(doc(db, entry.col, entry.id), entry.data, { merge: false });
      }
      await batch.commit();
    }

    return {
      certifications: SEED_CERTIFICATIONS.length,
      questions: SEED_QUESTIONS.length,
      lessons: SEED_LESSONS.length,
      mockExams: mockExams.length,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'catalog-seed');
  }
}

// ---------------------------------------------------------------------------
// User Profile & Leaderboard Sync
// ---------------------------------------------------------------------------
export async function getOrCreateUserProfile(params: {
  uid: string;
  name: string;
  email: string;
  photoURL?: string;
  emailVerified: boolean;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  try {
    const ref = doc(db, 'users', params.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const isBootstrappedAdmin =
      params.emailVerified && params.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;

    const newProfile: UserProfile = {
      userId: params.uid,
      name: cleanStr(params.name || params.email.split('@')[0], 120, 'Learner'),
      email: cleanStr(params.email, 200),
      photoURL: cleanStr(params.photoURL, 500),
      role: isBootstrappedAdmin ? 'admin' : 'learner',
      professionalRole: 'Cloud / Software Engineer',
      experienceLevel: 'intermediate',
      goal: 'Pass my target technical certification exam',
      activeCertificationId: '',
      xp: 0,
      weeklyXP: 0,
      streak: 0,
      longestStreak: 0,
      lastStudyDate: '',
      leaderboardOptIn: true,
      suspended: false,
      preferences: {
        preferredDifficulty: 'Intermediate',
        dailyStudyMinutes: 20,
        preferredFormat: 'mixed',
        emailNotifications: true,
        dailyReminder: true,
        examCountdownAlerts: true,
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (params.emailVerified) {
      await setDoc(ref, newProfile);
      await syncLeaderboardEntry(params.uid, {
        displayName: newProfile.name,
        weeklyXP: 0,
        totalXP: 0,
        streak: 0,
        isPublic: true,
      });
    }

    return newProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'name'
      | 'photoURL'
      | 'professionalRole'
      | 'experienceLevel'
      | 'goal'
      | 'preferences'
      | 'leaderboardOptIn'
      | 'activeCertificationId'
    >
  >,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.name !== undefined) payload.name = cleanStr(updates.name, 120, 'Learner');
    if (updates.photoURL !== undefined) payload.photoURL = cleanStr(updates.photoURL, 500);
    if (updates.professionalRole !== undefined)
      payload.professionalRole = cleanStr(updates.professionalRole, 120);
    if (updates.experienceLevel !== undefined) payload.experienceLevel = updates.experienceLevel;
    if (updates.goal !== undefined) payload.goal = cleanStr(updates.goal, 300);
    if (updates.preferences !== undefined) payload.preferences = updates.preferences;
    if (updates.leaderboardOptIn !== undefined) payload.leaderboardOptIn = updates.leaderboardOptIn;
    if (updates.activeCertificationId !== undefined)
      payload.activeCertificationId = cleanStr(updates.activeCertificationId, 128);

    await updateDoc(doc(db, 'users', uid), payload);

    if (updates.name !== undefined || updates.leaderboardOptIn !== undefined) {
      const userSnap = await getDoc(doc(db, 'users', uid));
      if (userSnap.exists()) {
        const u = userSnap.data() as UserProfile;
        await syncLeaderboardEntry(uid, {
          displayName: u.name,
          weeklyXP: u.weeklyXP || 0,
          totalXP: u.xp || 0,
          streak: u.streak || 0,
          isPublic: u.leaderboardOptIn !== false,
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncLeaderboardEntry(
  uid: string,
  entry: Omit<LeaderboardEntry, 'userId' | 'updatedAt'>,
): Promise<void> {
  const path = `leaderboardEntries/${uid}`;
  try {
    const ref = doc(db, 'leaderboardEntries', uid);
    await setDoc(ref, {
      userId: uid,
      displayName: cleanStr(entry.displayName, 80, 'Learner'),
      weeklyXP: Math.max(0, Math.round(entry.weeklyXP)),
      totalXP: Math.max(0, Math.round(entry.totalXP)),
      streak: Math.max(0, Math.round(entry.streak)),
      isPublic: Boolean(entry.isPublic),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  try {
    const q = query(
      collection(db, 'leaderboardEntries'),
      where('isPublic', '==', true),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as LeaderboardEntry)
      .sort((a, b) => b.totalXP - a.totalXP);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'leaderboardEntries');
  }
}

// ---------------------------------------------------------------------------
// Enrollments (Isolated per Certification)
// ---------------------------------------------------------------------------
export async function fetchUserEnrollments(userId: string): Promise<Enrollment[]> {
  try {
    const q = query(collection(db, 'enrollments'), where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Enrollment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'enrollments');
  }
}

export async function upsertEnrollment(params: {
  userId: string;
  certificationId: string;
  targetExamDate?: string;
  currentKnowledgeLevel?: string;
  dailyStudyMinutes?: number;
  previousAttempts?: number;
  onboardingCompleted?: boolean;
}): Promise<Enrollment> {
  const enrollmentId = `${params.userId}_${params.certificationId}`.slice(0, 120);
  const path = `enrollments/${enrollmentId}`;
  try {
    const ref = doc(db, 'enrollments', enrollmentId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const updates: Record<string, unknown> = {
        targetExamDate: cleanStr(params.targetExamDate, 40),
        currentKnowledgeLevel: cleanStr(params.currentKnowledgeLevel, 60),
        dailyStudyMinutes: params.dailyStudyMinutes ?? 20,
        previousAttempts: params.previousAttempts ?? 0,
        onboardingCompleted: params.onboardingCompleted ?? true,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(ref, updates);
      return { ...(existing.data() as Enrollment), ...updates } as Enrollment;
    }

    const record: Enrollment = {
      enrollmentId,
      userId: params.userId,
      certificationId: params.certificationId,
      targetExamDate: cleanStr(params.targetExamDate, 40),
      currentKnowledgeLevel: cleanStr(params.currentKnowledgeLevel || 'Some hands-on exposure', 60),
      dailyStudyMinutes: params.dailyStudyMinutes ?? 20,
      previousAttempts: params.previousAttempts ?? 0,
      onboardingCompleted: params.onboardingCompleted ?? false,
      currentReadiness: 0,
      readinessConfidence: 'Low',
      domainScores: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, record);

    // Seed starter flashcards for this user's new certification path
    await seedUserStarterFlashcards(params.userId, params.certificationId);

    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteEnrollment(enrollmentId: string): Promise<void> {
  const path = `enrollments/${enrollmentId}`;
  try {
    await deleteDoc(doc(db, 'enrollments', enrollmentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

async function seedUserStarterFlashcards(userId: string, certificationId: string): Promise<void> {
  const templates = SEED_FLASHCARDS_TEMPLATE.filter((t) => t.certificationId === certificationId);
  if (templates.length === 0) return;
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);
  for (let i = 0; i < templates.length; i++) {
    const t = templates[i];
    const id = `fc_${userId.slice(0, 12)}_${certificationId.slice(0, 16)}_${i}`.replace(
      /[^a-zA-Z0-9_-]/g,
      '',
    );
    const dueOffset = i < 4 ? 0 : (i - 3) * 24 * 60 * 60 * 1000;
    batch.set(doc(db, 'flashcards', id), {
      flashcardId: id,
      userId,
      certificationId,
      domainId: t.domainId,
      topic: t.topic,
      difficulty: t.difficulty,
      front: t.front.slice(0, 1200),
      back: t.back.slice(0, 2000),
      nextReviewAt: new Date(Date.now() + dueOffset).toISOString(),
      interval: i < 4 ? 0 : i - 3,
      repetitions: 0,
      easeFactor: 2.5,
      masteryStatus: i < 4 ? 'new' : 'learning',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  void nowIso;
}

// ---------------------------------------------------------------------------
// Assessments, Practice Attempts, Flashcards & Mock Exams
// ---------------------------------------------------------------------------
export async function fetchUserAssessments(
  userId: string,
  certificationId?: string,
): Promise<Assessment[]> {
  try {
    const ref = collection(db, 'assessments');
    const q = certificationId
      ? query(ref, where('userId', '==', userId), where('certificationId', '==', certificationId))
      : query(ref, where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Assessment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'assessments');
  }
}

export async function saveAssessmentResult(params: {
  userId: string;
  certification: Certification;
  responses: Assessment['responses'];
  overallScore: number;
  domainScores: Record<string, DomainPerformance>;
  weakestDomainId: string;
  strongestDomainId: string;
  recommendedStudyDays: number;
  durationSeconds: number;
  missedQuestions: Question[];
}): Promise<Assessment> {
  const assessmentId = makeId('assess');
  const path = `assessments/${assessmentId}`;
  try {
    const record: Assessment = {
      assessmentId,
      userId: params.userId,
      certificationId: params.certification.certificationId,
      responses: params.responses,
      overallScore: params.overallScore,
      domainScores: params.domainScores,
      weakestDomainId: params.weakestDomainId,
      strongestDomainId: params.strongestDomainId,
      recommendedStudyDays: params.recommendedStudyDays,
      durationSeconds: params.durationSeconds,
      completedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'assessments', assessmentId), record);

    // Auto-create flashcards for missed questions
    for (const q of params.missedQuestions) {
      await createFlashcardFromQuestion(params.userId, q);
    }

    // Log study activity & XP
    const minutes = Math.max(2, Math.round(params.durationSeconds / 60));
    await logStudyActivityAndGamification({
      userId: params.userId,
      certificationId: params.certification.certificationId,
      activityType: 'assessment',
      duration: minutes,
      xpEarned: 150,
    });

    // Unlock first assessment achievement
    await unlockAchievement(
      params.userId,
      'first_assessment',
      'First Assessment Completed',
      'Completed your adaptive baseline diagnostic assessment.',
    );

    // Update enrollment readiness & regenerate daily study plan
    await recalculateAndPersistReadiness(params.userId, params.certification);
    await generateOrRefreshTodaySession(params.userId, params.certification);

    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchUserPracticeAttempts(
  userId: string,
  certificationId?: string,
): Promise<PracticeAttempt[]> {
  try {
    const ref = collection(db, 'practiceAttempts');
    const q = certificationId
      ? query(ref, where('userId', '==', userId), where('certificationId', '==', certificationId))
      : query(ref, where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PracticeAttempt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'practiceAttempts');
  }
}

export async function recordPracticeAttempt(params: {
  userId: string;
  certification: Certification;
  question: Question;
  selectedAnswer: string[];
  isCorrect: boolean;
  timeSpent: number;
  bookmarked?: boolean;
  flagged?: boolean;
}): Promise<PracticeAttempt> {
  const attemptId = makeId('prac');
  const path = `practiceAttempts/${attemptId}`;
  try {
    const attempt: PracticeAttempt = {
      attemptId,
      userId: params.userId,
      certificationId: params.certification.certificationId,
      domainId: params.question.domainId,
      topicId: params.question.topicId,
      questionId: params.question.questionId,
      selectedAnswer: params.selectedAnswer,
      isCorrect: params.isCorrect,
      timeSpent: Math.max(1, Math.round(params.timeSpent)),
      bookmarked: Boolean(params.bookmarked),
      flagged: Boolean(params.flagged),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'practiceAttempts', attemptId), attempt);

    // Automatically convert incorrect answer into a spaced-repetition flashcard
    if (!params.isCorrect) {
      await createFlashcardFromQuestion(params.userId, params.question);
    }

    return attempt;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function togglePracticeBookmarkFlag(
  attemptId: string,
  updates: { bookmarked?: boolean; flagged?: boolean },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'practiceAttempts', attemptId), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `practiceAttempts/${attemptId}`);
  }
}

export async function createFlashcardFromQuestion(
  userId: string,
  question: Question,
): Promise<Flashcard> {
  const flashcardId = `fc_q_${userId.slice(0, 10)}_${question.questionId}`.replace(
    /[^a-zA-Z0-9_-]/g,
    '',
  ).slice(0, 120);
  const path = `flashcards/${flashcardId}`;
  try {
    const ref = doc(db, 'flashcards', flashcardId);
    const existing = await getDoc(ref);
    let correctTexts = '';
    if (question.questionType === 'matching' && question.matchingPairs?.length) {
      correctTexts = question.matchingPairs
        .map((p) => `${p.leftText} → ${p.rightText}`)
        .join(' | ');
    } else if (question.questionType === 'ordering' && question.orderingItems?.length) {
      const byId = new Map(question.orderingItems.map((i) => [i.id, i.text]));
      correctTexts = question.correctAnswer
        .map((id, idx) => `${idx + 1}. ${byId.get(id) || id}`)
        .join(' → ');
    } else {
      correctTexts = question.options
        .filter((o) => question.correctAnswer.includes(o.id))
        .map((o) => `${o.id}. ${o.text}`)
        .join(' | ');
    }
    const backText = `Answer: ${correctTexts || question.correctAnswer.join(', ')}\n\nExplanation: ${question.explanations.correct}`.slice(
      0,
      1950,
    );

    if (existing.exists()) {
      // Reset to due immediately for repair review
      await updateDoc(ref, {
        nextReviewAt: new Date().toISOString(),
        interval: 0,
        repetitions: 0,
        easeFactor: 2.3,
        masteryStatus: 'learning',
        updatedAt: serverTimestamp(),
      });
      return existing.data() as Flashcard;
    }

    const card: Flashcard = {
      flashcardId,
      userId,
      certificationId: question.certificationId,
      domainId: question.domainId,
      topic: cleanStr(question.topicId, 160),
      difficulty: question.difficulty,
      sourceQuestionId: question.questionId,
      front: cleanStr(question.questionText, 1180),
      back: backText,
      nextReviewAt: new Date().toISOString(),
      interval: 0,
      repetitions: 0,
      easeFactor: 2.5,
      masteryStatus: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, card);
    return card;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createCustomFlashcard(params: {
  userId: string;
  certificationId: string;
  domainId?: string;
  topic?: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard';
  front: string;
  back: string;
}): Promise<Flashcard> {
  const flashcardId = makeId('fc');
  const path = `flashcards/${flashcardId}`;
  try {
    const card: Flashcard = {
      flashcardId,
      userId: params.userId,
      certificationId: params.certificationId,
      domainId: cleanStr(params.domainId, 128),
      topic: cleanStr(params.topic || 'General', 160),
      difficulty: params.difficulty || 'Medium',
      front: cleanStr(params.front, 1180),
      back: cleanStr(params.back, 1950),
      nextReviewAt: new Date().toISOString(),
      interval: 0,
      repetitions: 0,
      easeFactor: 2.5,
      masteryStatus: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'flashcards', flashcardId), card);
    return card;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchUserFlashcards(
  userId: string,
  certificationId?: string,
): Promise<Flashcard[]> {
  try {
    const ref = collection(db, 'flashcards');
    const q = certificationId
      ? query(ref, where('userId', '==', userId), where('certificationId', '==', certificationId))
      : query(ref, where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Flashcard);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'flashcards');
  }
}

export async function reviewFlashcard(
  card: Flashcard,
  rating: 'again' | 'hard' | 'good' | 'easy',
): Promise<Flashcard> {
  const next = scheduleFlashcardReview(card, rating);
  const path = `flashcards/${card.flashcardId}`;
  try {
    await updateDoc(doc(db, 'flashcards', card.flashcardId), {
      nextReviewAt: next.nextReviewAt,
      interval: next.interval,
      repetitions: next.repetitions,
      easeFactor: next.easeFactor,
      masteryStatus: next.masteryStatus,
      updatedAt: serverTimestamp(),
    });
    return { ...card, ...next };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteFlashcard(flashcardId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'flashcards', flashcardId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `flashcards/${flashcardId}`);
  }
}

// ---------------------------------------------------------------------------
// Mock Exam Attempts
// ---------------------------------------------------------------------------
export async function fetchUserExamAttempts(
  userId: string,
  certificationId?: string,
): Promise<ExamAttempt[]> {
  try {
    const ref = collection(db, 'examAttempts');
    const q = certificationId
      ? query(ref, where('userId', '==', userId), where('certificationId', '==', certificationId))
      : query(ref, where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ExamAttempt)
      .sort((a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'examAttempts');
  }
}

export async function saveExamAttempt(params: {
  userId: string;
  certification: Certification;
  examId: string;
  examTitle: string;
  answers: Record<string, string[]>;
  score: number;
  passed: boolean;
  domainScores: Record<string, DomainPerformance>;
  timeSpentSeconds: number;
  startedAt: string;
  xpEarned: number;
  missedQuestions: Question[];
}): Promise<ExamAttempt> {
  const attemptId = makeId('exam');
  const path = `examAttempts/${attemptId}`;
  try {
    const record: ExamAttempt = {
      attemptId,
      userId: params.userId,
      certificationId: params.certification.certificationId,
      examId: params.examId,
      examTitle: cleanStr(params.examTitle, 160),
      answers: params.answers,
      score: params.score,
      passed: params.passed,
      domainScores: params.domainScores,
      timeSpentSeconds: params.timeSpentSeconds,
      startedAt: params.startedAt,
      completedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'examAttempts', attemptId), record);

    // Convert missed questions into flashcards automatically
    for (const q of params.missedQuestions.slice(0, 15)) {
      await createFlashcardFromQuestion(params.userId, q);
    }

    await logStudyActivityAndGamification({
      userId: params.userId,
      certificationId: params.certification.certificationId,
      activityType: 'mock_exam',
      duration: Math.max(5, Math.round(params.timeSpentSeconds / 60)),
      xpEarned: params.xpEarned,
    });

    await unlockAchievement(
      params.userId,
      'first_mock_exam',
      'First Mock Exam Completed',
      'Completed a full timed certification examination simulation.',
    );

    const allMocks = await fetchUserExamAttempts(params.userId);
    if (allMocks.length >= 5) {
      await unlockAchievement(
        params.userId,
        'five_mock_exams',
        'Exam Veteran (5 Mock Exams)',
        'Completed five timed mock certification examinations.',
      );
    }

    await recalculateAndPersistReadiness(params.userId, params.certification);
    await generateOrRefreshTodaySession(params.userId, params.certification);

    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ---------------------------------------------------------------------------
// Daily Study Sessions & Persisted AI Lessons
// ---------------------------------------------------------------------------
export async function fetchTodayStudySession(
  userId: string,
  certificationId: string,
): Promise<StudySession | null> {
  const dateKey = todayDateKey();
  const sessionId = `sess_${userId.slice(0, 12)}_${certificationId.slice(0, 18)}_${dateKey}`.replace(
    /[^a-zA-Z0-9_-]/g,
    '',
  );
  try {
    const snap = await getDoc(doc(db, 'studySessions', sessionId));
    if (snap.exists()) return snap.data() as StudySession;
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `studySessions/${sessionId}`);
  }
}

export async function generateOrRefreshTodaySession(
  userId: string,
  certification: Certification,
  dailyMinutes = 20,
): Promise<StudySession> {
  const dateKey = todayDateKey();
  const sessionId = `sess_${userId.slice(0, 12)}_${certification.certificationId.slice(0, 18)}_${dateKey}`.replace(
    /[^a-zA-Z0-9_-]/g,
    '',
  );
  const path = `studySessions/${sessionId}`;

  try {
    const existingSnap = await getDoc(doc(db, 'studySessions', sessionId));
    if (existingSnap.exists()) {
      const existing = existingSnap.data() as StudySession;
      if (existing.completionStatus === 'completed') {
        return existing;
      }
    }

    // Prioritize weakest domain weighted by official exam weight
    const enrollmentId = `${userId}_${certification.certificationId}`.slice(0, 120);
    const enrSnap = await getDoc(doc(db, 'enrollments', enrollmentId));
    const domainScores = (enrSnap.exists() ? (enrSnap.data() as Enrollment).domainScores : {}) || {};

    const rankedDomains = [...certification.domains].sort((a, b) => {
      const accA = domainScores[a.domainId]?.accuracy ?? 45;
      const accB = domainScores[b.domainId]?.accuracy ?? 45;
      // Lower accuracy + higher exam weight -> higher priority
      return accA - a.weight * 0.4 - (accB - b.weight * 0.4);
    });

    const focusDomain = rankedDomains[0] || certification.domains[0];
    const focusAcc = domainScores[focusDomain.domainId]?.accuracy;
    const focusTopic = focusDomain.topics[0] || focusDomain.name;

    const lessonMins = Math.max(5, Math.round(dailyMinutes * 0.25));
    const practiceMins = Math.max(8, Math.round(dailyMinutes * 0.5));
    const flashcardMins = Math.max(5, dailyMinutes - lessonMins - practiceMins);

    const flashcards = await fetchUserFlashcards(userId, certification.certificationId);
    const dueCount = flashcards.filter((f) => new Date(f.nextReviewAt).getTime() <= Date.now()).length;

    const rationale =
      focusAcc !== undefined
        ? `${focusDomain.name} carries ${focusDomain.weight}% of the ${certification.examCode} exam weight and is currently at ${focusAcc}% accuracy — closing this gap delivers the fastest readiness lift.`
        : `${focusDomain.name} represents ${focusDomain.weight}% of the ${certification.examCode} blueprint. Start here to build strong core foundations.`;

    const session: StudySession = {
      sessionId,
      userId,
      certificationId: certification.certificationId,
      dateKey,
      focusDomainId: focusDomain.domainId,
      focusDomainName: focusDomain.name,
      rationale: rationale.slice(0, 580),
      activities: [
        {
          id: 'step-lesson',
          type: 'lesson',
          title: `Concept Lesson: ${focusTopic}`,
          description: `Study core architectural rules and common exam traps in ${focusDomain.name}.`,
          durationMinutes: lessonMins,
          completed: false,
          domainId: focusDomain.domainId,
          topicId: focusTopic,
        },
        {
          id: 'step-practice',
          type: 'practice',
          title: `Targeted Practice Quiz (${focusDomain.name})`,
          description: 'Answer adaptive scenario questions focused on your weakest exam objectives.',
          durationMinutes: practiceMins,
          completed: false,
          domainId: focusDomain.domainId,
          topicId: focusTopic,
        },
        {
          id: 'step-flashcards',
          type: 'flashcards',
          title: `Spaced-Repetition Flashcards (${dueCount > 0 ? `${dueCount} due` : 'Active queue'})`,
          description: 'Reinforce previous mistakes and high-yield exam distinctions.',
          durationMinutes: flashcardMins,
          completed: false,
          domainId: focusDomain.domainId,
        },
      ],
      completionStatus: 'pending',
      duration: dailyMinutes,
      createdAt: existingSnap.exists() ? (existingSnap.data() as StudySession).createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(doc(db, 'studySessions', sessionId), {
        activities: session.activities,
        completionStatus: 'in_progress',
        duration: session.duration,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'studySessions', sessionId), session);
    }

    return session;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateStudySessionStep(
  session: StudySession,
  stepId: string,
  completed: boolean,
): Promise<StudySession> {
  const path = `studySessions/${session.sessionId}`;
  try {
    const nextActivities = session.activities.map((a) =>
      a.id === stepId ? { ...a, completed } : a,
    );
    const allDone = nextActivities.every((a) => a.completed);
    const anyDone = nextActivities.some((a) => a.completed);
    const completionStatus = allDone ? 'completed' : anyDone ? 'in_progress' : 'pending';

    await updateDoc(doc(db, 'studySessions', session.sessionId), {
      activities: nextActivities,
      completionStatus,
      duration: session.duration,
      updatedAt: serverTimestamp(),
    });

    return {
      ...session,
      activities: nextActivities,
      completionStatus,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function savePersistedLesson(
  lesson: Omit<Lesson, 'lessonId' | 'createdAt' | 'updatedAt'> & { lessonId?: string },
): Promise<Lesson> {
  const lessonId = lesson.lessonId || makeId('lesson');
  const path = `lessons/${lessonId}`;
  try {
    const record: Lesson = {
      ...lesson,
      lessonId,
      title: cleanStr(lesson.title, 200),
      topicId: cleanStr(lesson.topicId, 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'lessons', lessonId), record);
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ---------------------------------------------------------------------------
// Readiness Calculation, Persistence, Activity & Achievements
// ---------------------------------------------------------------------------
export async function recalculateAndPersistReadiness(
  userId: string,
  certification: Certification,
) {
  const [assessments, practiceAttempts, examAttempts, flashcards] = await Promise.all([
    fetchUserAssessments(userId, certification.certificationId),
    fetchUserPracticeAttempts(userId, certification.certificationId),
    fetchUserExamAttempts(userId, certification.certificationId),
    fetchUserFlashcards(userId, certification.certificationId),
  ]);

  // Aggregate domain accuracy across assessments, practice attempts, and exam attempts
  const domainBuckets: Record<string, { attempted: number; correct: number }> = {};
  for (const d of certification.domains) {
    domainBuckets[d.domainId] = { attempted: 0, correct: 0 };
  }

  for (const a of assessments) {
    for (const r of a.responses || []) {
      if (!domainBuckets[r.domainId]) domainBuckets[r.domainId] = { attempted: 0, correct: 0 };
      domainBuckets[r.domainId].attempted += 1;
      if (r.isCorrect) domainBuckets[r.domainId].correct += 1;
    }
  }
  for (const p of practiceAttempts) {
    if (p.domainId) {
      if (!domainBuckets[p.domainId]) domainBuckets[p.domainId] = { attempted: 0, correct: 0 };
      domainBuckets[p.domainId].attempted += 1;
      if (p.isCorrect) domainBuckets[p.domainId].correct += 1;
    }
  }
  for (const ex of examAttempts) {
    for (const [dId, perf] of Object.entries(ex.domainScores || {})) {
      if (!domainBuckets[dId]) domainBuckets[dId] = { attempted: 0, correct: 0 };
      domainBuckets[dId].attempted += perf.attempted || 0;
      domainBuckets[dId].correct += perf.correct || 0;
    }
  }

  const domainScores: Record<string, DomainPerformance> = {};
  for (const d of certification.domains) {
    const b = domainBuckets[d.domainId] || { attempted: 0, correct: 0 };
    domainScores[d.domainId] = {
      domainId: d.domainId,
      domainName: d.name,
      weight: d.weight,
      attempted: b.attempted,
      correct: b.correct,
      accuracy: b.attempted > 0 ? Math.round((b.correct / b.attempted) * 100) : 0,
    };
  }

  const calc = calculateReadinessScore({
    certification,
    domainScores,
    practiceAttempts,
    examAttempts,
    flashcards,
  });

  // Persist to enrollment
  const enrollmentId = `${userId}_${certification.certificationId}`.slice(0, 120);
  try {
    const enrRef = doc(db, 'enrollments', enrollmentId);
    const enrSnap = await getDoc(enrRef);
    if (enrSnap.exists()) {
      await updateDoc(enrRef, {
        currentReadiness: calc.readinessScore,
        readinessConfidence: calc.confidence,
        domainScores,
        onboardingCompleted: true,
        updatedAt: serverTimestamp(),
      });
    }

    // Record historical readiness snapshot
    const recordId = makeId('ready');
    await setDoc(doc(db, 'readinessHistory', recordId), {
      recordId,
      userId,
      certificationId: certification.certificationId,
      readinessScore: calc.readinessScore,
      confidence: calc.confidence,
      statusLabel: calc.statusLabel,
      domainScores,
      recordedAt: serverTimestamp(),
    });

    // Check Domain Master & Exam Ready achievements
    if (Object.values(domainScores).some((d) => d.attempted >= 5 && d.accuracy >= 85)) {
      await unlockAchievement(
        userId,
        'domain_master',
        'Domain Master',
        'Achieved 85%+ accuracy on a full examination domain.',
      );
    }
    if (calc.statusLabel === 'Exam Ready') {
      await unlockAchievement(
        userId,
        'exam_ready',
        'Exam Ready',
        `Reached Exam Ready status for ${certification.examCode}.`,
      );
    }
    if (practiceAttempts.length >= 100) {
      await unlockAchievement(
        userId,
        'hundred_questions',
        '100 Questions Practiced',
        'Answered over 100 certification practice questions.',
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `enrollments/${enrollmentId}`);
  }

  return { calc, domainScores };
}

export async function fetchReadinessHistory(
  userId: string,
  certificationId?: string,
): Promise<ReadinessRecord[]> {
  try {
    const ref = collection(db, 'readinessHistory');
    const q = certificationId
      ? query(ref, where('userId', '==', userId), where('certificationId', '==', certificationId))
      : query(ref, where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ReadinessRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'readinessHistory');
  }
}

export async function logStudyActivityAndGamification(params: {
  userId: string;
  certificationId: string;
  activityType: StudyActivity['activityType'];
  duration: number;
  xpEarned: number;
}): Promise<void> {
  const activityId = makeId('act');
  const date = todayDateKey();
  try {
    await setDoc(doc(db, 'studyActivity', activityId), {
      activityId,
      userId: params.userId,
      certificationId: params.certificationId,
      activityType: params.activityType,
      duration: Math.max(1, Math.min(600, Math.round(params.duration))),
      xpEarned: Math.max(0, Math.min(5000, Math.round(params.xpEarned))),
      date,
      createdAt: serverTimestamp(),
    });

    const userRef = doc(db, 'users', params.userId);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const u = snap.data() as UserProfile;
      const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
      let nextStreak = u.streak || 0;
      if (u.lastStudyDate === date) {
        nextStreak = Math.max(1, nextStreak);
      } else if (u.lastStudyDate === yesterday) {
        nextStreak += 1;
      } else {
        nextStreak = 1;
      }
      const nextLongest = Math.max(u.longestStreak || 0, nextStreak);
      const nextXP = (u.xp || 0) + params.xpEarned;
      const nextWeeklyXP = (u.weeklyXP || 0) + params.xpEarned;

      await updateDoc(userRef, {
        xp: nextXP,
        weeklyXP: nextWeeklyXP,
        streak: nextStreak,
        longestStreak: nextLongest,
        lastStudyDate: date,
        activeCertificationId: u.activeCertificationId || params.certificationId,
        updatedAt: serverTimestamp(),
      });

      await syncLeaderboardEntry(params.userId, {
        displayName: u.name,
        weeklyXP: nextWeeklyXP,
        totalXP: nextXP,
        streak: nextStreak,
        isPublic: u.leaderboardOptIn !== false,
      });

      if (nextStreak >= 7) {
        await unlockAchievement(
          params.userId,
          'seven_day_streak',
          'Seven-Day Study Streak',
          'Maintained seven consecutive days of certification study.',
        );
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `studyActivity/${activityId}`);
  }
}

export async function fetchUserStudyActivity(
  userId: string,
  certificationId?: string,
): Promise<StudyActivity[]> {
  try {
    const ref = collection(db, 'studyActivity');
    const q = certificationId
      ? query(ref, where('userId', '==', userId), where('certificationId', '==', certificationId))
      : query(ref, where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StudyActivity);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'studyActivity');
  }
}

export async function unlockAchievement(
  userId: string,
  achievementType: string,
  title: string,
  description: string,
): Promise<void> {
  const achievementId = `ach_${userId.slice(0, 14)}_${achievementType}`.replace(/[^a-zA-Z0-9_-]/g, '');
  try {
    const ref = doc(db, 'achievements', achievementId);
    const snap = await getDoc(ref);
    if (snap.exists()) return;
    await setDoc(ref, {
      achievementId,
      userId,
      achievementType,
      title: cleanStr(title, 120),
      description: cleanStr(description, 300),
      earnedAt: serverTimestamp(),
    });
    await createNotification(userId, 'achievement', `Achievement unlocked: ${title}`);
  } catch {
    // Non-fatal if already unlocked
  }
}

export async function fetchUserAchievements(userId: string): Promise<Achievement[]> {
  try {
    const snap = await getDocs(query(collection(db, 'achievements'), where('userId', '==', userId)));
    return snap.docs.map((d) => d.data() as Achievement);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'achievements');
  }
}

export async function createNotification(
  userId: string,
  type: string,
  message: string,
): Promise<void> {
  const notificationId = makeId('notif');
  try {
    await setDoc(doc(db, 'notifications', notificationId), {
      notificationId,
      userId,
      type: cleanStr(type, 60),
      message: cleanStr(message, 400),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal notification
  }
}

export async function fetchUserNotifications(userId: string): Promise<NotificationItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'notifications'), where('userId', '==', userId)),
    );
    return snap.docs.map((d) => d.data() as NotificationItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

// ---------------------------------------------------------------------------
// Admin Operations (Protected by Firestore Security Rules)
// ---------------------------------------------------------------------------
export async function adminUpsertCertification(
  cert: Omit<Certification, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = `certifications/${cert.certificationId}`;
  try {
    const ref = doc(db, 'certifications', cert.certificationId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...cert,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...cert,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export async function adminUpsertQuestion(
  q: Omit<Question, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = `questions/${q.questionId}`;
  try {
    const fingerprint =
      q.contentFingerprint ||
      computeQuestionFingerprint({
        certificationId: q.certificationId,
        questionType: q.questionType,
        questionText: q.questionText,
        options: q.options,
        matchingPairs: q.matchingPairs,
        orderingItems: q.orderingItems,
      });
    const cleanPayload = stripUndefined({
      ...q,
      contentFingerprint: fingerprint,
    });
    const ref = doc(db, 'questions', q.questionId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { ...cleanPayload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminDeleteQuestion(questionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'questions', questionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `questions/${questionId}`);
  }
}

export async function adminUpdateLessonStatus(
  lessonId: string,
  status: 'published' | 'draft',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'lessons', lessonId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `lessons/${lessonId}`);
  }
}

export async function adminDeleteLesson(lessonId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'lessons', lessonId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `lessons/${lessonId}`);
  }
}

export async function adminFetchAllUsers(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(collection(db, 'users'));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function adminUpdateUserAccess(
  userId: string,
  updates: { suspended?: boolean; role?: 'learner' | 'admin' },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', userId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
  }
}

export async function adminFetchPlatformAnalytics(): Promise<{
  totalUsers: number;
  activeLearners: number;
  totalAssessments: number;
  totalPracticeAttempts: number;
  totalMockExams: number;
  totalEnrollments: number;
}> {
  try {
    const [usersSnap, assessSnap, pracSnap, examSnap, enrSnap] = await Promise.all([
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'assessments')),
      getDocs(collection(db, 'practiceAttempts')),
      getDocs(collection(db, 'examAttempts')),
      getDocs(collection(db, 'enrollments')),
    ]);
    const users = usersSnap.docs.map((d) => d.data() as UserProfile);
    const activeLearners = users.filter((u) => !u.suspended).length;
    return {
      totalUsers: users.length,
      activeLearners,
      totalAssessments: assessSnap.size,
      totalPracticeAttempts: pracSnap.size,
      totalMockExams: examSnap.size,
      totalEnrollments: enrSnap.size,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin-analytics');
  }
}

// ---------------------------------------------------------------------------
// Content Library Normalized Collections (Study Materials, Library Flashcards,
// Blueprints, Source Documents, Content Versions & Safe Rollback)
// ---------------------------------------------------------------------------
export async function fetchStudyMaterialsByCertification(
  certificationId: string,
  includeAllStatuses = false,
): Promise<StudyMaterial[]> {
  try {
    const ref = collection(db, 'studyMaterials');
    const q = includeAllStatuses
      ? query(ref, where('certificationId', '==', certificationId))
      : query(
          ref,
          where('certificationId', '==', certificationId),
          where('status', '==', 'published'),
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StudyMaterial);
  } catch {
    return [];
  }
}

export async function fetchAllStudyMaterialsAdmin(): Promise<StudyMaterial[]> {
  try {
    const snap = await getDocs(collection(db, 'studyMaterials'));
    return snap.docs.map((d) => d.data() as StudyMaterial);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'studyMaterials');
  }
}

export async function adminUpsertStudyMaterial(
  mat: Omit<StudyMaterial, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = `studyMaterials/${mat.materialId}`;
  try {
    const clean = stripUndefined({ ...mat });
    const ref = doc(db, 'studyMaterials', mat.materialId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { ...clean, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminDeleteStudyMaterial(materialId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'studyMaterials', materialId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `studyMaterials/${materialId}`);
  }
}

export async function fetchLibraryFlashcardsByCertification(
  certificationId: string,
  includeAllStatuses = false,
): Promise<LibraryFlashcard[]> {
  try {
    const ref = collection(db, 'libraryFlashcards');
    const q = includeAllStatuses
      ? query(ref, where('certificationId', '==', certificationId))
      : query(
          ref,
          where('certificationId', '==', certificationId),
          where('status', '==', 'published'),
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LibraryFlashcard);
  } catch {
    return [];
  }
}

export async function fetchAllLibraryFlashcardsAdmin(): Promise<LibraryFlashcard[]> {
  try {
    const snap = await getDocs(collection(db, 'libraryFlashcards'));
    return snap.docs.map((d) => d.data() as LibraryFlashcard);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'libraryFlashcards');
  }
}

export async function adminUpsertLibraryFlashcard(
  card: Omit<LibraryFlashcard, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = `libraryFlashcards/${card.cardId}`;
  try {
    const clean = stripUndefined({ ...card });
    const ref = doc(db, 'libraryFlashcards', card.cardId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { ...clean, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminDeleteLibraryFlashcard(cardId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'libraryFlashcards', cardId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `libraryFlashcards/${cardId}`);
  }
}

/**
 * Syncs approved Library Flashcards into a learner's personal spaced-repetition deck
 * without duplicating already-synced cards.
 */
export async function syncLibraryFlashcardsToLearner(
  userId: string,
  certificationId: string,
): Promise<number> {
  const libraryCards = await fetchLibraryFlashcardsByCertification(certificationId, false);
  if (libraryCards.length === 0) return 0;

  const existing = await fetchUserFlashcards(userId, certificationId);
  const existingFronts = new Set(existing.map((c) => c.front.trim().toLowerCase()));

  let added = 0;
  const batch = writeBatch(db);
  for (const lib of libraryCards) {
    if (existingFronts.has(lib.front.trim().toLowerCase())) continue;
    const id = `fc_lib_${userId.slice(0, 10)}_${lib.cardId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
    batch.set(doc(db, 'flashcards', id), {
      flashcardId: id,
      userId,
      certificationId,
      domainId: lib.domainId,
      topic: cleanStr(lib.topic, 160),
      difficulty: lib.difficulty,
      front: cleanStr(lib.front, 1180),
      back: cleanStr(lib.back, 1950),
      nextReviewAt: new Date().toISOString(),
      interval: 0,
      repetitions: 0,
      easeFactor: 2.5,
      masteryStatus: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    added += 1;
    if (added >= 100) break;
  }

  if (added > 0) {
    await batch.commit();
  }
  return added;
}

export async function fetchExamBlueprintsByCertification(
  certificationId: string,
): Promise<ExamBlueprint[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'examBlueprints'),
        where('certificationId', '==', certificationId),
        where('status', '==', 'published'),
      ),
    );
    return snap.docs.map((d) => d.data() as ExamBlueprint);
  } catch {
    return [];
  }
}

export async function adminUpsertExamBlueprint(
  bp: Omit<ExamBlueprint, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = `examBlueprints/${bp.blueprintId}`;
  try {
    const clean = stripUndefined({ ...bp });
    const ref = doc(db, 'examBlueprints', bp.blueprintId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { ...clean, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminFetchSourceDocuments(): Promise<SourceDocumentRecord[]> {
  try {
    const snap = await getDocs(collection(db, 'sourceDocuments'));
    return snap.docs
      .map((d) => d.data() as SourceDocumentRecord)
      .sort((a, b) => new Date(b.uploadedAt || 0).getTime() - new Date(a.uploadedAt || 0).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sourceDocuments');
  }
}

export async function adminFetchContentVersions(): Promise<ContentVersionRecord[]> {
  try {
    const snap = await getDocs(collection(db, 'contentVersions'));
    return snap.docs.map((d) => d.data() as ContentVersionRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'contentVersions');
  }
}

/**
 * Commits ONLY admin-approved candidate questions, study materials, and flashcards
 * into Firestore with full provenance and version tracking. Never silently overwrites
 * existing approved questions — strictly honors duplicateResolution ('skip' | 'update' | 'keep_separate').
 */
export async function adminCommitApprovedImport(params: {
  adminUid: string;
  certificationId: string;
  importJobId: string;
  documents: SourceDocumentRecord[];
  candidateQuestions: ImportCandidateQuestion[];
  candidateMaterials: ImportCandidateMaterial[];
  candidateFlashcards: ImportCandidateFlashcard[];
}): Promise<ContentVersionRecord> {
  const versionId = makeId('ver');
  const createdQuestionIds: string[] = [];
  const updatedQuestionIds: string[] = [];
  const createdMaterialIds: string[] = [];
  const createdFlashcardIds: string[] = [];

  try {
    // 1. Save source document metadata records
    for (const srcDoc of params.documents) {
      const cleanDoc = stripUndefined({ ...srcDoc });
      await setDoc(doc(db, 'sourceDocuments', srcDoc.documentId), cleanDoc);
    }

    // 2. Commit approved questions honoring duplicateResolution
    for (const cand of params.candidateQuestions) {
      if (cand.decision !== 'approve') continue;
      if (cand.validationIssues.some((i) => i.severity === 'error')) continue;

      if (cand.duplicateOfQuestionId && cand.duplicateResolution === 'skip') {
        continue;
      }

      const provenance = stripUndefined({
        ...(cand.data.provenance || {}),
        contentVersionId: versionId,
      });

      if (cand.duplicateOfQuestionId && cand.duplicateResolution === 'update') {
        const targetRef = doc(db, 'questions', cand.duplicateOfQuestionId);
        const existingSnap = await getDoc(targetRef);
        if (existingSnap.exists()) {
          const prev = existingSnap.data() as Question;
          const payload = stripUndefined({
            ...cand.data,
            questionId: cand.duplicateOfQuestionId,
            provenance,
            approvedBy: params.adminUid,
            versionNumber: (prev.versionNumber || 1) + 1,
            status: 'published',
          });
          await updateDoc(targetRef, { ...payload, updatedAt: serverTimestamp() });
          updatedQuestionIds.push(cand.duplicateOfQuestionId);
          continue;
        }
      }

      const questionId = makeId('q_lib');
      const payload = stripUndefined({
        ...cand.data,
        questionId,
        provenance,
        approvedBy: params.adminUid,
        versionNumber: 1,
        status: 'published',
      });
      await setDoc(doc(db, 'questions', questionId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdQuestionIds.push(questionId);
    }

    // 3. Commit approved study materials
    for (const cand of params.candidateMaterials) {
      if (cand.decision !== 'approve') continue;
      if (cand.validationIssues.some((i) => i.severity === 'error')) continue;
      const materialId = makeId('mat');
      const provenance = stripUndefined({
        ...(cand.data.provenance || {}),
        contentVersionId: versionId,
      });
      const payload = stripUndefined({
        ...cand.data,
        materialId,
        provenance,
        createdBy: params.adminUid,
        status: 'published',
      });
      await setDoc(doc(db, 'studyMaterials', materialId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdMaterialIds.push(materialId);
    }

    // 4. Commit approved library flashcards
    for (const cand of params.candidateFlashcards) {
      if (cand.decision !== 'approve') continue;
      if (cand.validationIssues.some((i) => i.severity === 'error')) continue;
      const cardId = makeId('lfc');
      const provenance = stripUndefined({
        ...(cand.data.provenance || {}),
        contentVersionId: versionId,
      });
      const payload = stripUndefined({
        ...cand.data,
        cardId,
        provenance,
        status: 'published',
      });
      await setDoc(doc(db, 'libraryFlashcards', cardId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdFlashcardIds.push(cardId);
    }

    // 5. Record Content Version for audit & safe rollback
    const summary = `Imported ${createdQuestionIds.length} new question(s), updated ${updatedQuestionIds.length}, ${createdMaterialIds.length} study material(s), ${createdFlashcardIds.length} flashcard(s).`;
    const versionRecord: ContentVersionRecord = {
      versionId,
      certificationId: params.certificationId,
      importJobId: params.importJobId,
      sourceDocumentIds: params.documents.map((d) => d.documentId),
      sourceFileNames: params.documents.map((d) => d.originalFileName),
      createdQuestionIds,
      updatedQuestionIds,
      createdMaterialIds,
      createdFlashcardIds,
      status: 'active',
      summary,
      createdBy: params.adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'contentVersions', versionId), versionRecord);
    return versionRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `contentVersions/${versionId}`);
  }
}

/**
 * Safely rolls back an import version by archiving all content items created by that version
 * without deleting historical learner attempts.
 */
export async function adminRollbackContentVersion(version: ContentVersionRecord): Promise<void> {
  try {
    for (const qId of version.createdQuestionIds || []) {
      const ref = doc(db, 'questions', qId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, { status: 'archived', updatedAt: serverTimestamp() });
      }
    }
    for (const mId of version.createdMaterialIds || []) {
      const ref = doc(db, 'studyMaterials', mId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, { status: 'archived', updatedAt: serverTimestamp() });
      }
    }
    for (const fId of version.createdFlashcardIds || []) {
      const ref = doc(db, 'libraryFlashcards', fId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, { status: 'archived', updatedAt: serverTimestamp() });
      }
    }
    await updateDoc(doc(db, 'contentVersions', version.versionId), {
      status: 'rolled_back',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `contentVersions/${version.versionId}`);
  }
}

void orderBy;
