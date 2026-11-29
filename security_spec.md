# CERTIFYAI Firestore Security Specification (Phase 0)

## 1. Data Invariants

1. **Identity & Privilege Isolation**: No user may self-assign `role: "admin"` or modify `suspended` on `/users/{userId}` during create or update. Admin privileges are strictly verified via `request.auth.token.email_verified == true` and either the bootstrapped admin email or `/admins/{uid}`.
2. **PII Isolation**: User documents (`/users/{userId}`) containing `email` are readable only by `userId == request.auth.uid` or an Admin. Public rankings are isolated in `/leaderboardEntries/{userId}` with zero PII fields and explicit `isPublic == true` opt-in enforcement.
3. **Strict Multi-Tenant Ownership**: Every learner record (`enrollments`, `assessments`, `studySessions`, `flashcards`, `practiceAttempts`, `examAttempts`, `readinessHistory`, `studyActivity`, `subscriptions`, `achievements`, `notifications`) requires `userId == request.auth.uid` on create, read, list, update, and delete (unless Admin).
4. **Terminal State Locking**: Completed `studySessions` (`completionStatus == 'completed'`) and immutable completed records (`assessments`, `practiceAttempts`, `examAttempts`, `readinessHistory`, `studyActivity`, `achievements`) cannot be altered by learners after completion.
5. **Temporal & Volumetric Integrity**: All `createdAt`, `updatedAt`, `completedAt`, `recordedAt`, `earnedAt` timestamps must match `request.time`. Every string and array enforces explicit `.size()` bounds; every single-doc path variable enforces `isValidId()`.
6. **Catalog Protection**: Only verified Admins can create, update, or delete `certifications`, `questions`, `mockExams`, and `pricingConfig`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Self-Assigned Admin on Signup**: Creating `/users/{uid}` with `role: "admin"`.
2. **Shadow Field Injection (Ghost Field)**: Updating `/users/{uid}` with extra undocumented key `isVerifiedAdmin: true`.
3. **Email Spoofing Without Verification**: Accessing admin routes with admin email when `email_verified: false`.
4. **Cross-User PII Read**: Authenticated user A executing `get(/users/userB)`.
5. **Cross-User List Scraping**: Authenticated user A querying `list(/flashcards)` without `where('userId', '==', uid)`.
6. **Ownership Transfer Attack**: Updating `/enrollments/{id}` to change `userId` from `userA` to `userB`.
7. **Terminal State Mutation**: Modifying a `studySessions/{id}` document whose `completionStatus` is already `'completed'`.
8. **ID Poisoning Attack**: Creating `/flashcards/{1500-char-invalid-id}` containing spaces or `..`.
9. **Client Timestamp Forgery**: Creating `/assessments/{id}` with backdated `completedAt` not equal to `request.time`.
10. **Unbounded Array Resource Exhaustion**: Writing `/questions/{id}` with 500 elements in `options` or `tags`.
11. **Non-Admin Catalog Tampering**: Learner attempting to update `/certifications/aws-saa-c03` or `/pricingConfig/pro_monthly`.
12. **PII Leak via Leaderboard**: Attempting to include an `email` field in `/leaderboardEntries/{uid}` or reading an entry where `isPublic == false` as another user.
