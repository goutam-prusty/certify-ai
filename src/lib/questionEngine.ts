import type { Certification, Question, QuestionOption, QuestionType } from '../types/models';

export const SUPPORTED_QUESTION_TYPES: {
  value: QuestionType;
  label: string;
  description: string;
}[] = [
  { value: 'single_choice', label: 'Single Choice', description: 'Select one correct option.' },
  { value: 'multi_select', label: 'Multiple Select', description: 'Select all correct options.' },
  { value: 'true_false', label: 'True / False', description: 'Binary statement evaluation.' },
  { value: 'scenario', label: 'Architecture Scenario', description: 'Applied engineering scenario question.' },
  { value: 'troubleshooting', label: 'Troubleshooting', description: 'Root-cause and remediation analysis.' },
  { value: 'case_study', label: 'Case Study', description: 'Extended context with targeted exam question.' },
  { value: 'matching', label: 'Matching Pairs', description: 'Match each left prompt to its corresponding right value.' },
  { value: 'ordering', label: 'Sequence Ordering', description: 'Arrange procedural or architectural steps in exact order.' },
];

export function normalizeTextForFingerprint(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`'".,!?;:()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic 64-bit hex fingerprint usable across browser and server
 * without relying on crypto APIs in the browser.
 */
export function computeQuestionFingerprint(params: {
  certificationId: string;
  questionType: string;
  questionText: string;
  options?: QuestionOption[];
  matchingPairs?: { leftText: string; rightText: string }[];
  orderingItems?: { text: string }[];
}): string {
  const parts: string[] = [
    params.certificationId.toLowerCase().trim(),
    params.questionType.toLowerCase().trim(),
    normalizeTextForFingerprint(params.questionText),
  ];

  if (params.options && params.options.length > 0) {
    parts.push(
      params.options
        .map((o) => normalizeTextForFingerprint(o.text))
        .sort()
        .join('|'),
    );
  }
  if (params.matchingPairs && params.matchingPairs.length > 0) {
    parts.push(
      params.matchingPairs
        .map((p) => `${normalizeTextForFingerprint(p.leftText)}=${normalizeTextForFingerprint(p.rightText)}`)
        .sort()
        .join('|'),
    );
  }
  if (params.orderingItems && params.orderingItems.length > 0) {
    parts.push(params.orderingItems.map((i) => normalizeTextForFingerprint(i.text)).join('>'));
  }

  const canonical = parts.join('::');
  // Dual FNV-1a 32-bit hashes combined for a stable 16-char fingerprint
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const code = canonical.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fp_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function computeTextSimilarity(a: string, b: string): number {
  const setA = new Set(normalizeTextForFingerprint(a).split(' ').filter((w) => w.length > 2));
  const setB = new Set(normalizeTextForFingerprint(b).split(' ').filter((w) => w.length > 2));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Deterministic answer validator supporting all 8 question types.
 * - ordering: exact ordered array match
 * - matching: unordered set of "leftId=rightId" pairs (case-normalized)
 * - single_choice / true_false / multi_select / scenario / troubleshooting / case_study:
 *   exact set match on option IDs
 */
export function validateQuestionAnswer(
  question: Pick<Question, 'questionType' | 'correctAnswer'>,
  selectedAnswer: string[],
): boolean {
  const expected = (question.correctAnswer || []).map((v) => String(v).trim()).filter(Boolean);
  const actual = (selectedAnswer || []).map((v) => String(v).trim()).filter(Boolean);

  if (expected.length === 0 || actual.length !== expected.length) {
    return false;
  }

  if (question.questionType === 'ordering') {
    return expected.every((val, idx) => val.toLowerCase() === actual[idx].toLowerCase());
  }

  const sortedExpected = [...expected].map((v) => v.toLowerCase()).sort();
  const sortedActual = [...actual].map((v) => v.toLowerCase()).sort();
  return sortedExpected.every((val, idx) => val === sortedActual[idx]);
}

export function isVerifiedLibraryQuestion(q: Question): boolean {
  return q.status === 'published' && q.source !== 'ai_generated';
}

/**
 * Blueprint-weighted deterministic question selection:
 * 1. Prioritizes approved curated/imported library questions over unverified AI-generated ones.
 * 2. Allocates slots proportionally to official certification domain weights.
 * 3. Fills remaining slots cleanly if a domain has fewer questions than its target allocation.
 */
export function selectBlueprintWeightedQuestions(
  pool: Question[],
  certification: Certification,
  targetCount: number,
  options?: {
    prioritizeWeakestDomainIds?: string[];
    excludeQuestionIds?: Set<string>;
    preferVerifiedOnly?: boolean;
  },
): Question[] {
  const excluded = options?.excludeQuestionIds || new Set<string>();
  const eligible = pool.filter((q) => !excluded.has(q.questionId));
  if (eligible.length === 0) return [];

  const verified = eligible.filter(isVerifiedLibraryQuestion);
  const aiOnly = eligible.filter((q) => !isVerifiedLibraryQuestion(q));
  const primaryPool =
    options?.preferVerifiedOnly && verified.length > 0
      ? verified
      : verified.length >= targetCount
        ? verified
        : [...verified, ...aiOnly];

  const domains = certification.domains || [];
  if (domains.length === 0) {
    return shuffleList(primaryPool).slice(0, targetCount);
  }

  const weakSet = new Set(options?.prioritizeWeakestDomainIds || []);
  const byDomain = new Map<string, Question[]>();
  for (const q of primaryPool) {
    const bucket = byDomain.get(q.domainId) || [];
    bucket.push(q);
    byDomain.set(q.domainId, bucket);
  }

  // Shuffle within each domain, keeping verified items ahead of AI items
  for (const [domId, list] of byDomain.entries()) {
    const v = shuffleList(list.filter(isVerifiedLibraryQuestion));
    const a = shuffleList(list.filter((q) => !isVerifiedLibraryQuestion(q)));
    byDomain.set(domId, [...v, ...a]);
  }

  const totalWeight = domains.reduce(
    (sum, d) => sum + (weakSet.has(d.domainId) ? d.weight * 1.35 : d.weight),
    0,
  );

  const selected: Question[] = [];
  const usedIds = new Set<string>();

  for (const dom of domains) {
    const adjWeight = weakSet.has(dom.domainId) ? dom.weight * 1.35 : dom.weight;
    const quota = Math.max(1, Math.round((adjWeight / Math.max(1, totalWeight)) * targetCount));
    const bucket = byDomain.get(dom.domainId) || [];
    for (const q of bucket.slice(0, quota)) {
      if (selected.length < targetCount && !usedIds.has(q.questionId)) {
        selected.push(q);
        usedIds.add(q.questionId);
      }
    }
  }

  // Fill remaining slots from unused verified first, then unused AI
  if (selected.length < targetCount) {
    const leftovers = [
      ...shuffleList(verified.filter((q) => !usedIds.has(q.questionId))),
      ...shuffleList(aiOnly.filter((q) => !usedIds.has(q.questionId))),
    ];
    for (const q of leftovers) {
      if (selected.length >= targetCount) break;
      selected.push(q);
      usedIds.add(q.questionId);
    }
  }

  return selected;
}

function shuffleList<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
