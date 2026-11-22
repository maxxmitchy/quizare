# QUIZARE — Security Architecture & Rules Verification

## 1. Zero-Trust Threat Model

QUIZARE handles competitive integrity, personally identifiable information (PII), and financial ledgers. Client applications are treated as **untrusted**. All invariants are enforced independently in `firestore.rules` and planned trusted server endpoints.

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
   - Every `allow update` rule uses `affectedKeys().hasOnly(...)` combined with `isValid[Entity](incoming())` helpers.
   - Terminal statuses (`COMPLETED`, `SETTLED`, `APPROVED`) are locked against further user mutation.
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
