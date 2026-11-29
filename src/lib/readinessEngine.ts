import type {
  Certification,
  DomainPerformance,
  ExamAttempt,
  Flashcard,
  PracticeAttempt,
  Question,
  QuestionDifficulty,
  ReadinessCalculationResult,
  ReadinessConfidence,
} from '../types/models.ts';

export interface ReadinessInput {
  certification: Certification;
  domainScores: Record<string, DomainPerformance>;
  practiceAttempts: PracticeAttempt[];
  examAttempts: ExamAttempt[];
  flashcards: Flashcard[];
}

export function calculateReadinessScore(input: ReadinessInput): ReadinessCalculationResult {
  const { certification, domainScores, practiceAttempts, examAttempts, flashcards } = input;
  const domains = certification.domains || [];
  const totalWeight = domains.reduce((sum, d) => sum + d.weight, 0) || 100;

  let weightedSum = 0;
  let coveredDomains = 0;
  const domainPerfList: DomainPerformance[] = [];

  for (const domain of domains) {
    const perf = domainScores[domain.domainId] || {
      domainId: domain.domainId,
      domainName: domain.name,
      weight: domain.weight,
      accuracy: 0,
      attempted: 0,
      correct: 0,
    };
    domainPerfList.push({
      ...perf,
      domainName: domain.name,
      weight: domain.weight,
    });
    if (perf.attempted >= 3) {
      coveredDomains += 1;
    }
    weightedSum += (perf.accuracy / 100) * (domain.weight / totalWeight) * 100;
  }

  const weightedDomainScore = Math.round(weightedSum);

  // Recent full-length mock exam score (up to 3 most recent)
  const sortedMocks = [...examAttempts].sort((a, b) => {
    const ta = new Date(a.startedAt || 0).getTime();
    const tb = new Date(b.startedAt || 0).getTime();
    return tb - ta;
  });
  const recentMocks = sortedMocks.slice(0, 3);
  const recentMockExamScore =
    recentMocks.length > 0
      ? Math.round(recentMocks.reduce((sum, m) => sum + m.score, 0) / recentMocks.length)
      : Math.round(weightedDomainScore * 0.85);

  // Historical performance consistency (low variance across recent batches = higher score)
  let consistencyScore = 50;
  if (practiceAttempts.length >= 10) {
    const recent = practiceAttempts.slice(0, 30);
    const half = Math.floor(recent.length / 2);
    const firstAcc =
      recent.slice(0, half).filter((a) => a.isCorrect).length / Math.max(1, half);
    const secondAcc =
      recent.slice(half).filter((a) => a.isCorrect).length / Math.max(1, recent.length - half);
    const variance = Math.abs(firstAcc - secondAcc);
    const baseAcc = recent.filter((a) => a.isCorrect).length / recent.length;
    consistencyScore = Math.round(Math.max(0, Math.min(100, baseAcc * 100 - variance * 35)));
  } else if (practiceAttempts.length > 0) {
    const acc = practiceAttempts.filter((a) => a.isCorrect).length / practiceAttempts.length;
    consistencyScore = Math.round(acc * 75);
  }

  // Spaced-repetition retention mastery
  let retentionScore = 50;
  if (flashcards.length > 0) {
    const masteredOrReview = flashcards.filter(
      (f) => f.masteryStatus === 'mastered' || f.masteryStatus === 'review',
    ).length;
    const mastered = flashcards.filter((f) => f.masteryStatus === 'mastered').length;
    retentionScore = Math.round(
      ((mastered * 1.0 + (masteredOrReview - mastered) * 0.6) / flashcards.length) * 100,
    );
  } else if (practiceAttempts.length > 0) {
    retentionScore = Math.min(80, weightedDomainScore);
  }

  // Configurable initial model: 40% domain + 40% mock exam + 10% consistency + 10% retention
  const rawCompositeScore = Math.round(
    weightedDomainScore * 0.4 +
      recentMockExamScore * 0.4 +
      consistencyScore * 0.1 +
      retentionScore * 0.1,
  );

  // Evidence-quality adjustment when sample size or mock exams are insufficient
  const totalQuestionsAnswered =
    practiceAttempts.length +
    domainPerfList.reduce((sum, d) => sum + d.attempted, 0) / 2;
  let evidenceFactor = 1.0;
  let confidence: ReadinessConfidence = 'High';

  if (totalQuestionsAnswered < 12 || (examAttempts.length === 0 && totalQuestionsAnswered < 25)) {
    evidenceFactor = 0.84;
    confidence = 'Low';
  } else if (
    totalQuestionsAnswered < 40 ||
    examAttempts.length < 2 ||
    coveredDomains < domains.length
  ) {
    evidenceFactor = 0.93;
    confidence = 'Moderate';
  }

  const readinessScore = Math.max(
    0,
    Math.min(99, Math.round(rawCompositeScore * evidenceFactor)),
  );

  let statusLabel: ReadinessCalculationResult['statusLabel'] = 'Not Ready';
  if (readinessScore >= 85 && confidence !== 'Low' && examAttempts.length >= 2) {
    statusLabel = 'Exam Ready';
  } else if (readinessScore >= 75) {
    statusLabel = 'Strong Preparation';
  } else if (readinessScore >= 65) {
    statusLabel = 'Almost Ready';
  } else if (readinessScore >= 50) {
    statusLabel = 'Building Foundations';
  }

  const sortedByAccuracy = [...domainPerfList].sort((a, b) => {
    const scoreA = a.accuracy - a.weight * 0.15;
    const scoreB = b.accuracy - b.weight * 0.15;
    return scoreA - scoreB;
  });

  const weakestDomain = sortedByAccuracy[0] || null;
  const strongestDomain =
    [...domainPerfList].sort((a, b) => b.accuracy - a.accuracy)[0] || null;

  const passingThreshold = Math.max(certification.passingThreshold || 72, 80);
  const meetsScoreThreshold = readinessScore >= 85;
  const sufficientDomainCoverage = coveredDomains >= domains.length && domains.length > 0;
  const multipleMockExamsCompleted = examAttempts.length >= 2;
  const consistentRecentPerformance =
    recentMocks.length >= 2 &&
    recentMocks.slice(0, 2).every((m) => m.score >= (certification.passingThreshold || 72));

  const recommendBooking =
    meetsScoreThreshold &&
    sufficientDomainCoverage &&
    multipleMockExamsCompleted &&
    consistentRecentPerformance &&
    readinessScore >= passingThreshold;

  let nextRecommendedAction = 'Complete your initial adaptive knowledge assessment to calibrate your study plan.';
  if (totalQuestionsAnswered > 0) {
    if (weakestDomain && weakestDomain.accuracy < 70) {
      nextRecommendedAction = `Target ${weakestDomain.domainName} (${weakestDomain.accuracy}% accuracy, ${weakestDomain.weight}% exam weight) with a focused concept lesson and 10 practice questions.`;
    } else if (examAttempts.length < 2) {
      nextRecommendedAction = `Complete a full-length timed mock exam to build exam stamina and raise your readiness confidence from ${confidence} to High.`;
    } else if (!recommendBooking) {
      nextRecommendedAction = `Review overdue spaced-repetition flashcards and sharpen consistency across all ${domains.length} exam domains.`;
    } else {
      nextRecommendedAction = `Your evidence meets readiness thresholds. Schedule your official ${certification.examCode} examination while keeping daily flashcard reviews active.`;
    }
  }

  return {
    readinessScore,
    rawCompositeScore,
    weightedDomainScore,
    recentMockExamScore,
    consistencyScore,
    retentionScore,
    confidence,
    statusLabel,
    recommendBooking,
    bookingCriteria: {
      meetsScoreThreshold,
      sufficientDomainCoverage,
      multipleMockExamsCompleted,
      consistentRecentPerformance,
    },
    weakestDomain,
    strongestDomain,
    nextRecommendedAction,
    disclaimer:
      'Readiness scores are directional study estimates derived from configurable domain weights, mock exam scores, consistency, and flashcard retention — not a guaranteed probability of passing the official examination.',
  };
}

/**
 * Adjustable Spaced-Repetition Scheduler (SM-2 inspired)
 * Again: 10 minutes (0.01 days), Hard: 1 day, Good: 3+ days, Easy: 7+ days
 */
export function scheduleFlashcardReview(
  card: Pick<Flashcard, 'interval' | 'repetitions' | 'easeFactor' | 'masteryStatus'>,
  rating: 'again' | 'hard' | 'good' | 'easy',
): {
  interval: number;
  repetitions: number;
  easeFactor: number;
  nextReviewAt: string;
  masteryStatus: Flashcard['masteryStatus'];
} {
  let easeFactor = card.easeFactor ?? 2.5;
  let repetitions = card.repetitions ?? 0;
  let interval = card.interval ?? 0;
  const now = Date.now();

  if (rating === 'again') {
    repetitions = 0;
    interval = 0;
    easeFactor = Math.max(1.3, Number((easeFactor - 0.2).toFixed(2)));
    const nextReviewAt = new Date(now + 10 * 60 * 1000).toISOString(); // 10 min
    return {
      interval,
      repetitions,
      easeFactor,
      nextReviewAt,
      masteryStatus: 'learning',
    };
  }

  if (rating === 'hard') {
    repetitions = Math.max(1, repetitions);
    interval = interval <= 1 ? 1 : Math.max(1, Math.round(interval * 1.2));
    easeFactor = Math.max(1.3, Number((easeFactor - 0.15).toFixed(2)));
  } else if (rating === 'good') {
    repetitions += 1;
    if (repetitions === 1) interval = 3;
    else if (repetitions === 2) interval = 6;
    else interval = Math.round(interval * easeFactor);
  } else {
    // easy
    repetitions += 1;
    if (repetitions === 1) interval = 7;
    else if (repetitions === 2) interval = 14;
    else interval = Math.round(interval * easeFactor * 1.3);
    easeFactor = Math.min(3.5, Number((easeFactor + 0.15).toFixed(2)));
  }

  const nextReviewAt = new Date(now + interval * 24 * 60 * 60 * 1000).toISOString();
  let masteryStatus: Flashcard['masteryStatus'] = 'learning';
  if (repetitions >= 4 && interval >= 14) {
    masteryStatus = 'mastered';
  } else if (repetitions >= 2 && interval >= 3) {
    masteryStatus = 'review';
  }

  return {
    interval,
    repetitions,
    easeFactor,
    nextReviewAt,
    masteryStatus,
  };
}

/**
 * Adaptive Question Selection Engine
 * 1. Ensures every domain is covered first
 * 2. Allocates extra questions to weaker domains
 * 3. Adapts difficulty based on recent correctness
 */
export function selectNextAdaptiveQuestion(
  pool: Question[],
  answeredIds: Set<string>,
  domainStats: Record<string, { attempted: number; correct: number }>,
  domains: Certification['domains'],
  lastWasCorrect: boolean | null,
  lastDifficulty: QuestionDifficulty,
): Question | null {
  const remaining = pool.filter((q) => !answeredIds.has(q.questionId));
  if (remaining.length === 0) return null;

  // Target difficulty shift
  let targetDifficulty: QuestionDifficulty = 'Medium';
  if (lastWasCorrect === true) {
    targetDifficulty = lastDifficulty === 'Easy' ? 'Medium' : 'Hard';
  } else if (lastWasCorrect === false) {
    targetDifficulty = lastDifficulty === 'Hard' ? 'Medium' : 'Easy';
  }

  // Step 1: Prioritize any domain with fewer than 2 attempts so all domains get coverage
  const underSampledDomains = domains
    .filter((d) => (domainStats[d.domainId]?.attempted || 0) < 2)
    .sort((a, b) => (domainStats[a.domainId]?.attempted || 0) - (domainStats[b.domainId]?.attempted || 0));

  let candidateDomainId: string | null = null;
  if (underSampledDomains.length > 0) {
    candidateDomainId = underSampledDomains[0].domainId;
  } else {
    // Step 2: Focus on weakest domain weighted by exam importance
    const rankedDomains = [...domains].sort((a, b) => {
      const statA = domainStats[a.domainId] || { attempted: 0, correct: 0 };
      const statB = domainStats[b.domainId] || { attempted: 0, correct: 0 };
      const accA = statA.attempted > 0 ? statA.correct / statA.attempted : 0.5;
      const accB = statB.attempted > 0 ? statB.correct / statB.attempted : 0.5;
      // Avoid over-testing mastered domains (>85% accuracy with >=3 attempts)
      const penaltyA = statA.attempted >= 3 && accA >= 0.85 ? 0.5 : 0;
      const penaltyB = statB.attempted >= 3 && accB >= 0.85 ? 0.5 : 0;
      return accA + penaltyA - a.weight * 0.004 - (accB + penaltyB - b.weight * 0.004);
    });
    candidateDomainId =
      rankedDomains.find((d) => remaining.some((q) => q.domainId === d.domainId))?.domainId ||
      null;
  }

  const domainPool = candidateDomainId
    ? remaining.filter((q) => q.domainId === candidateDomainId)
    : remaining;

  const activePool = domainPool.length > 0 ? domainPool : remaining;
  const exactDiff = activePool.find((q) => q.difficulty === targetDifficulty);
  return exactDiff || activePool[0];
}
