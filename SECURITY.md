# QUIZARE — Security Architecture & Rules Verification

## 1. Zero-Trust Threat Model

QUIZARE handles competitive integrity, personally identifiable information (PII), and financial ledgers. Client applications are treated as **untrusted**. Firestore rules enforce the client boundary; sensitive quiz lifecycle operations are performed by the trusted Cloud Run API using the Firebase Admin SDK.

---

## 2. Core Security Controls

1. **Answer Key Isolation (`quizzes/{quizId}/answer_keys/{questionId}`):**
   - Correct answers (`correctOptionIndex`), explanations, and references are NEVER stored in the public `quizzes` or `questions` documents.
   - `answer_keys` are readable **only** by the quiz creator, the appointed independent reviewer, or a verified platform admin while a quiz is active.
2. **PII Split-Collection Strategy:**
   - Public profile data lives in `users/{userId}` (display name, handle, public stats).
   - Private PII (`email`, `phone`, payout details) is isolated in `users/{userId}/private/{docId}`, readable solely by the account owner or a verified admin.
3. **Immutable Role & Privilege Separation:**
   - Users cannot self-assign `admin`, `moderator`, or `reviewer` roles in `users/{userId}` or `user_roles/{userId}`.
   - Quiz creators cannot approve, publish, or moderate their own quizzes (`reviewerId != creatorId` and `moderatorId != creatorId`).
4. **Action-Based Updates & Terminal State Locking:**
   - Profile and participant-owned updates use `affectedKeys().hasOnly(...)` combined with validation helpers.
   - Quiz lifecycle writes are denied to all browser clients; the trusted API validates and applies explicit state transitions.
   - Terminal statuses (`COMPLETED`, `RESULTS_FINALIZED`) are not client-mutable.
5. **Financial & Payment Security:**
   - Transactions store integer minor currency units (`amountMinor`, `currency`) and idempotency keys.
   - Browser clients cannot mark `transactions.status = 'VERIFIED'` or authorize `payouts` in production; real-money settlement requires server-side webhook verification.
6. **FairPlay Privacy Stance:**
   - No webcam recording, microphone access, keystroke logging outside the answer interface, or intrusive device surveillance.
   - Browser visibility/focus changes are recorded transparently as advisory signals for human moderators—never used for automatic disqualification.

---

## 3. Security Rules Auditing

Run the official Firebase security rules linter after any edit to `firestore.rules`:

```bash
npm run lint:rules
```

See `/security_spec.md` for the 12 adversarial "Dirty Dozen" test payloads and `/firestore.rules.test.ts` for the rule verification suite.


## 4. Trusted Quiz Lifecycle Boundary

The following writes are **server-only** and denied by Firestore rules to browser clients, including authenticated creators and appointed staff:

- Quiz document creation and lifecycle updates.
- Question pool creation, edits and deletion.
- Correct answer-key creation, edits and deletion.
- Reviewer decision records.
- Moderator decision records.
- Private invitation secret creation and mutation.

The Cloud Run API verifies Firebase ID tokens (including revocation), derives the acting UID from the verified token, checks quiz role assignments, validates the full quiz/question payload, and writes related records using Firestore transactions or atomic batches. Answer keys are returned only to the creator and appointed reviewer through authenticated API routes.

The Firebase Admin SDK bypasses Firestore Security Rules. Therefore API validation, least-privilege Cloud Run IAM, token verification, route authorization, and audit logging are all mandatory—not optional substitutes for rules.
