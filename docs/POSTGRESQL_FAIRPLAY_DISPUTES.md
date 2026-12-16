# PostgreSQL FairPlay Disputes and Appeals Adapter

**Status:** Implemented as an isolated adapter; not selected by the production runtime.

## Scope

This slice adds a storage-independent `ResultDisputeRepository` contract, validation and authorization service, and a PostgreSQL implementation over migrations `0004`, `0007` and `0008`. It preserves the Firestore dispute lifecycle:

- One deterministic dispute identity per participant, challenge, category and attempt (or one initial no-attempt scope).
- Opaque evidence references only; at most five references and no arbitrary URLs or file bytes.
- Immutable submitted reason, evidence and parent linkage.
- One decision per case, with a meaningful rationale and an independent reviewer.
- One appeal by the original submitter after the parent case is decided; the attempt relationship is carried forward.
- Deterministic decision identity and exact-content retries return the persisted result.
- Parent row locking, transaction boundaries, database triggers and unique constraints serialize appeal creation and decision writes.
- Appeals remain governance records. They do not rewrite quiz results, finalized leaderboards or prize allocations.

## API and production authority

The existing `/v1/quizzes/:quizId/disputes`, `/v1/quizzes/:quizId/disputes/mine`, `/v1/admin/disputes` and `/v1/admin/disputes/:disputeId/decision` endpoints now delegate through `ResultDisputeService` to `FirestoreResultDisputeRepository`. Firebase authentication, verified-email checks, administrator checks, participation checks, audit writes, and the established Firestore transaction lifecycle remain in place. The PostgreSQL adapter is not selected by the route: Firestore remains the production authority and the public API response contract is preserved.

The shared service enforces request validation and verified-email/administrator access for decision operations. The route derives those access flags from the authenticated Firebase request; it does not trust client-supplied role claims. A future PostgreSQL route selection still requires separately approved registration-service wiring, an audited Firestore-to-PostgreSQL migration, parity reconciliation and an explicit cutover design.

## Registration and participation parity

Migration `0008_quiz_registrations.sql` adds the relational `quiz_registrations` table with the Firestore-compatible `reg_{quizId}_{userId}` identity, unique `(quiz_id, user_id)` membership, payment status, transaction reference, registration timestamp and bounded source metadata. The PostgreSQL dispute adapter locks the matching registration row while checking eligibility. It treats only `FREE_CONFIRMED` and `VERIFIED_PAID` as confirmed participation; `REFUNDED`, pending, failed and unrecognized states are not eligible. A participant may also qualify through an attempt that belongs to them and the same challenge, while the challenge creator retains the existing creator eligibility. An explicitly supplied but foreign/mismatched attempt is rejected even if another eligibility path exists.

The real-PostgreSQL integration suite covers both accepted registration states, ineligible payment states, creator eligibility, duplicate membership and the existing attempt-backed path. This completes the PostgreSQL dispute adapter's registration-only participation parity. It does not implement or activate PostgreSQL registration writes: `/v1/quizzes/:quizId/register` and `/v1/registrations/mine` remain Firestore-backed, and there is no dual-write or live registration import.

## Transaction guarantees

Submission locks the challenge and, for appeals, the parent dispute. The child appeal is inserted and the parent's one-time appeal pointer is set in the same transaction. Deterministic IDs make exact retries idempotent; content mismatches are rejected. Decision writes lock both the dispute and challenge, re-check reviewer conflicts and appeal linkage, update the case and append the immutable decision row in one transaction. SQL triggers remain the final integrity boundary.

## Verification

The backend test command includes service validation tests and an ephemeral PostgreSQL integration test. The integration tests exercise registration eligibility, submission retries, reviewer independence, appeal creation/retry, one-time appeal enforcement and the invariant that dispute outcomes do not create leaderboard changes.

## Not included / not authorized

No production database is provisioned, no production data is exported or imported, no dual writes are enabled, and no runtime storage switch is made. Firestore remains authoritative.
