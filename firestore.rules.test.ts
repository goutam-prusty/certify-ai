/**
 * Phase 0: Payload-First Security Test Specification for CERTIFYAI Firestore Rules.
 * Verifies the "Dirty Dozen" adversarial payloads must be denied by firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  mitigationRule: string;
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-Assigned Admin on Signup',
    collectionPath: 'users/attacker_uid',
    operation: 'create',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: {
      userId: 'attacker_uid',
      name: 'Attacker',
      email: 'attacker@example.com',
      role: 'admin',
      subscriptionPlan: 'free',
      suspended: false,
    },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'users create requires incoming().role == "learner" || isBootstrappedAdmin()',
  },
  {
    id: 2,
    name: 'Shadow Field Injection (Ghost Field)',
    collectionPath: 'users/user_a',
    operation: 'update',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { name: 'Alice', isVerifiedAdmin: true },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'isValidUser enforces keys().hasOnly(...) and affectedKeys().hasOnly(...)',
  },
  {
    id: 3,
    name: 'Email Spoofing Without Verification',
    collectionPath: 'certifications/aws-saa-c03',
    operation: 'delete',
    auth: { uid: 'spoof_uid', email: 'localprofit6919@gmail.com', email_verified: false },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'isBootstrappedAdmin() mandates request.auth.token.email_verified == true',
  },
  {
    id: 4,
    name: 'Cross-User PII Read',
    collectionPath: 'users/user_b',
    operation: 'get',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'users get restricts reads strictly to userId == request.auth.uid || isAdmin()',
  },
  {
    id: 5,
    name: 'Cross-User List Scraping',
    collectionPath: 'flashcards',
    operation: 'list',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'flashcards list enforces resource.data.userId == request.auth.uid',
  },
  {
    id: 6,
    name: 'Ownership Transfer Attack',
    collectionPath: 'enrollments/enr_1',
    operation: 'update',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { userId: 'user_b' },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'enrollments update enforces incoming().userId == existing().userId',
  },
  {
    id: 7,
    name: 'Terminal State Mutation on Completed Study Session',
    collectionPath: 'studySessions/sess_1',
    operation: 'update',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { completionStatus: 'in_progress' },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'studySessions update checks existing().completionStatus != "completed"',
  },
  {
    id: 8,
    name: 'ID Poisoning Attack',
    collectionPath: `flashcards/${'a'.repeat(300)}`,
    operation: 'create',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { front: 'Q', back: 'A' },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'isValidId enforces size <= 128 and ^[a-zA-Z0-9_\\-]+$',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    collectionPath: 'assessments/assess_1',
    operation: 'create',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { completedAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'assessments create mandates incoming().completedAt == request.time',
  },
  {
    id: 10,
    name: 'Unbounded Array Resource Exhaustion',
    collectionPath: 'questions/q_bad',
    operation: 'create',
    auth: { uid: 'admin_uid', email: 'localprofit6919@gmail.com', email_verified: true },
    payload: { options: Array.from({ length: 100 }, (_, i) => ({ id: `${i}`, text: 'x' })) },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'isValidQuestion caps options.size() <= 8 and tags.size() <= 12',
  },
  {
    id: 11,
    name: 'Non-Admin Catalog Tampering',
    collectionPath: 'certifications/aws-saa-c03',
    operation: 'update',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { active: false },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'certifications update requires isAdmin()',
  },
  {
    id: 12,
    name: 'PII Leak via Leaderboard',
    collectionPath: 'leaderboardEntries/user_a',
    operation: 'create',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: {
      userId: 'user_a',
      displayName: 'Alice',
      email: 'a@example.com',
      weeklyXP: 100,
      totalXP: 200,
      streak: 3,
      isPublic: true,
    },
    expectedResult: 'PERMISSION_DENIED',
    mitigationRule: 'isValidLeaderboardEntry strictly forbids email via keys().hasOnly(...)',
  },
];
