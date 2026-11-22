# QUIZARE — Payload-First Security Specification (`security_spec.md`)

## 1. Data Invariants

1. **PII Isolation:** `users/{uid}/private/{docId}` can only be read or modified by `uid` or a verified admin.
2. **Answer Key Isolation:** `quizzes/{quizId}/answer_keys/{questionId}` can never be read by ordinary participants; only the quiz creator, appointed reviewer, or verified admin may read it.
3. **Separation of Governance:** A quiz creator cannot self-approve (`reviewerId != creatorId`, `moderatorId != creatorId`) and cannot set `status` directly to `APPROVED` or `REGISTRATION_OPEN`.
4. **Immutable Answer Submissions:** Once a `quiz_answers` document is written for `(attemptId, questionId)`, it cannot be updated or deleted by the participant.
5. **Financial Integrity:** Clients cannot set `transactions.status = 'VERIFIED'`, modify `prize_pools`, create `prize_allocations`, or authorize `payouts`.
6. **Temporal Integrity:** `createdAt` and `updatedAt` must equal `request.time`; `createdAt` and ownership fields (`uid`, `userId`, `creatorId`) are immutable after creation.

---

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Class | Target Path | Malicious Payload / Action | Expected Rule Result |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Shadow Update (Privilege Escalation)** | `users/{uid}` | `{ ..., role: "admin", isVerified: true }` | `PERMISSION_DENIED` (blocked by `hasOnly` allowlist) |
| 2 | **Email Spoofing** | `admins` / admin action | Unverified JWT with `email: "maduemeziachinedu6@gmail.com"`, `email_verified: false` | `PERMISSION_DENIED` (`email_verified == true` enforced) |
| 3 | **PII Blanket Read** | `users/otherUid/private/info` | `get` by authenticated non-owner | `PERMISSION_DENIED` |
| 4 | **Answer Key Snooping** | `quizzes/{quizId}/answer_keys/q1` | `get` or `list` by registered participant | `PERMISSION_DENIED` |
| 5 | **Self-Approval State Shortcut** | `quizzes/{quizId}` | Creator updates `status` from `DRAFT` directly to `REGISTRATION_OPEN` | `PERMISSION_DENIED` |
| 6 | **Conflict of Interest** | `quizzes/{quizId}` | Creator sets `reviewerId == request.auth.uid` or `moderatorId == request.auth.uid` | `PERMISSION_DENIED` |
| 7 | **ID Poisoning (Resource Exhaustion)** | `quizzes/{1500_char_id}` | `create` with 1.5KB document ID or special chars | `PERMISSION_DENIED` (`isValidId` fails) |
| 8 | **Answer Tampering** | `quiz_answers/{answerId}` | Participant attempts `update` or `delete` after submission | `PERMISSION_DENIED` |
| 9 | **Client Payment Forgery** | `transactions/{txId}` | Participant creates transaction with `status: "VERIFIED"` | `PERMISSION_DENIED` |
| 10 | **Payout / Prize Spoofing** | `payouts/{payoutId}` | Non-admin user creates payout `{ amountMinor: 5000000, status: "SETTLED" }` | `PERMISSION_DENIED` |
| 11 | **Query Trust Bypass** | `quiz_registrations` | Non-admin executes unfiltered `list` query across all users | `PERMISSION_DENIED` (`resource.data.userId == request.auth.uid` enforced) |
| 12 | **Audit Log Tampering** | `audit_logs/{logId}` | Any non-admin attempts `update` or `delete` on audit trail | `PERMISSION_DENIED` |
