# PostgreSQL FairPlay Disputes and Appeals Adapter

**Status:** Implemented as an isolated adapter; not selected by the production runtime.

## Scope

This slice adds a storage-independent `ResultDisputeRepository` contract, validation and authorization service, and a PostgreSQL implementation over migrations `0004` and `0007`. It preserves the Firestore dispute lifecycle:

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

The shared service enforces request validation and verified-email/administrator access for decision operations. The route derives those access flags from the authenticated Firebase request; it does not trust client-supplied role claims. A future PostgreSQL route selection requires a separately approved cutover design and a complete PostgreSQL registration/participation model.

## Known parity boundary

The current PostgreSQL migrations do not yet model confirmed quiz registrations. Consequently, this adapter accepts submissions backed by an owned relational attempt or by the challenge creator; registration-only participant submissions continue through the authoritative Firestore route. Reward-category restrictions are checked against the relational challenge type. This is an explicit limitation, not a silent relaxation of the Firestore contract.

## Transaction guarantees

Submission locks the challenge and, for appeals, the parent dispute. The child appeal is inserted and the parent's one-time appeal pointer is set in the same transaction. Deterministic IDs make exact retries idempotent; content mismatches are rejected. Decision writes lock both the dispute and challenge, re-check reviewer conflicts and appeal linkage, update the case and append the immutable decision row in one transaction. SQL triggers remain the final integrity boundary.

## Verification

The backend test command includes service validation tests and an ephemeral PostgreSQL integration test. The integration test exercises submission retries, reviewer independence, appeal creation/retry, one-time appeal enforcement and the invariant that dispute outcomes do not create leaderboard changes.

## Not included / not authorized

No production database is provisioned, no production data is exported or imported, no dual writes are enabled, and no runtime storage switch is made. Firestore remains authoritative.
