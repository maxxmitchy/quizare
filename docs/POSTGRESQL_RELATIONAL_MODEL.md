# Quizare PostgreSQL Relational Model — Draft v0.1

**Status:** DESIGN BASELINE — not an approved production schema.  
**Date:** 16 December 2026  
**Authority:** Source-derived from main, Firestore rules, index declarations and the initial migration inventory.

## Design decisions

1. Preserve existing Firestore document IDs as stable text primary keys during migration. Do not regenerate IDs on import.
2. Keep Firebase Authentication as the current identity provider candidate. Store its UID as users.firebase_uid; do not copy Firebase credentials or tokens into PostgreSQL.
3. Normalize entities that are joined, authorized, filtered, ordered or transacted together. Use child tables for repeatable relationships (questions, answers, lesson modules, ledger entries).
4. Use JSONB only for bounded editorial payloads or forward-compatible metadata, not as a substitute for relational keys, uniqueness, authorization or frequently filtered columns.
5. Represent money as integer minor units plus ISO currency code. Never use floating-point monetary values.
6. Store event instants as timestamptz in UTC; preserve original millisecond values in import metadata where exact historical comparison is required.
7. Keep append-only history for audit, answers, progression ledger and financial events. Correct errors with compensating records, not destructive rewrites.
8. Keep media binaries in object storage (existing R2 direction); PostgreSQL stores object keys, ownership, checksums and lifecycle metadata.
9. Every query must scope by authenticated identity or an explicit privileged role. Database access policies and service authorization remain server-side.

## Proposed relational table catalogue

| Domain | Tables | Key relationships / constraints |
|---|---|---|
| Identity and access | users, user_private_profiles, user_role_grants, role_assignments, admins, user_handles, account_security_states, account_security_operations | Firebase UID stable unique key; private profile separate; unique normalized handle; role grants actor/audit references; security operations idempotent. |
| Taxonomy and authoring | categories, category_proposals, question_taxonomy, question_bank, question_bank_answer_keys | Taxonomy parent self-FK with hierarchy checks; category slug/normalized name uniqueness; answer keys isolated from participant-readable question rows. |
| Master question library | master_questions, master_question_versions, master_question_answer_keys, master_question_reviews, master_question_fingerprints, master_question_imports, master_question_import_rows, master_question_import_answer_keys | Question ID stable; question/version unique; protected key version-bound; exact fingerprint unique; import row number unique per batch; review decision tied to exact version. |
| Courses and learning | learn_courses, learn_course_versions, learn_modules, learn_lessons, learning_progress, learn_content_progress, learn_practice_sessions, learn_practice_mistakes, upshift_learning_feedback, learn_assets, learn_asset_uploads | Course/module/lesson order explicit; course and lesson versions immutable; progress unique per learner/content-version; session/mistake ownership; object-storage keys unique. |
| Quiz lifecycle | quizzes, quiz_questions, quiz_answer_keys, quiz_reviews, quiz_moderation, quiz_invitations, quiz_registrations | Creator/reviewer/moderator distinct; question order unique per quiz; answer key one per question/version; registration unique per quiz/user; entry fees integer minor units. |
| Attempts and results | quiz_attempts, quiz_answers, quiz_results, result_finalization_jobs, leaderboards, leaderboard_entries, result_disputes, result_dispute_decisions, fairplay_cases, fairplay_candidates | One accepted answer per attempt/question; result unique per attempt; deterministic rank per published leaderboard; resumable finalization state; fair-play decisions and candidate evidence retained. Prize allocations are recorded separately and are not payouts. |
| Progression | progression_config, progression_rulesets, progression_accounts, progression_ledger, progression_milestones, progression_processed_events, progression_jobs, progression_daily_totals, assessment_periods | Ruleset version pinned per job; ledger append-only; idempotency event unique; per-user daily totals; account balance reconciled to ledger; period status and boundaries validated. |
| Finance and rewards | transactions, prize_pools, prize_allocations, reward_funding, reward_funding_idempotency, reward_challenge_claims, reward_payouts, reward_payout_private, reward_refunds, reward_reconciliation_entries, payouts | Provider reference and idempotency key unique; amount/currency checks; payout destination isolated; immutable funding/payout/refund history; explicit reconciliation and compensating events. Real-money workflows remain disabled until separately approved. |
| Community and operations | discussions, discussion_comments, reports, achievements, notifications, audit_logs, campaign_oversight_records | Owner and parent FKs; report status and reviewer decision history; notification delivery idempotency; append-only audit event. |
| Migration control | migration_staging_documents, migration_staging_runs, schema_migrations | Source document path unique; row payload hash verified; per-run manifest and counts; migration version recorded transactionally. |

## High-risk transaction boundaries

### Quiz publication
A single transaction must persist the quiz state transition, reviewer/moderator decision, question set/version references, protected answer-key references, invitation state (if applicable) and audit event. Enforce creator/reviewer/moderator separation in the service and database constraints where feasible.

### Registration
Lock the quiz row while checking publication state, registration deadline, capacity and existing registration. Insert registration and any free-entry/payment intent atomically. Never infer verified payment from a client callback.

### Answer submission
Lock the attempt row; validate the active question, server timestamp/deadline and prior answer; insert the immutable answer under a unique (attempt_id, question_id) constraint; update attempt progress in the same transaction. Return the prior accepted result on a valid idempotent retry.

The initial attempt schema is migration `0004_quiz_attempts.sql`. Migration `0012_attempt_lifecycle_timing.sql` adds `started_at_ms` and `quiz_duration_seconds` to both official and administrator-preview attempts, with timestamp and duration checks. The columns remain nullable only to preserve legacy rows; any PostgreSQL attempt-start adapter must write both values atomically with the question order and fixed quiz deadline. A historical backfill and parity reconciliation are required before this slice can become authoritative.

### Result finalization
Migration `0006_result_governance.sql` extends the initial result-publication slice with relational moderator review and tie-break history. It adds a monotonically increasing review version to quizzes, moderator decision metadata to results, the disqualified attempt status, and append-only `result_governance_events`. `ResultGovernanceService` validates commands; `PostgresResultGovernanceRepository` serializes decisions against the quiz and finalization job, rejects stale review versions and finalized results, validates complete verified tie groups, and records state changes plus their event in one transaction. It remains an isolated adapter and does not wire the live Firestore routes.\n\nThe first relational publication slice is migration `0005_results_publication.sql`. It adds `quiz_results`, one `result_finalization_jobs` row per quiz, one `leaderboards` row per published quiz, unique ranked `leaderboard_entries`, and non-disbursing `prize_allocations`. `ResultPublicationService` validates bounded batches with separate `processedAttemptIds` and verified `entries`: the processing cursor counts every staged result, including disqualified rows, while leaderboard ranks are emitted only for verified participants. The PostgreSQL adapter locks the job and quiz rows, validates the moderator snapshot and result contents, finalizes every result in the page, writes only verified standings, and creates the board/allocation rows atomically on the terminal page. Exact partial-batch replays and completed-job retries are validated against persisted rows. This slice deliberately does not implement Firestore cutover, the moderation/FairPlay preparation workflow, profile win counters, audit outbox or reward-money movement. Those remain explicit follow-up boundaries; the existing Firestore route remains authoritative.

### FairPlay disputes and appeals

Migration `0007_fairplay_disputes.sql` adds `result_disputes` and `result_dispute_decisions`, matching the current Firestore reward-dispute contract. Migration `0008_quiz_registrations.sql` adds the normalized `quiz_registrations` table with stable Firestore-compatible IDs, a unique quiz/member pair, payment-state retention, registration timestamps and bounded import metadata. Only `FREE_CONFIRMED` and `VERIFIED_PAID` count as confirmed participation; refunded, pending, failed or unknown states do not establish eligibility. A participant may submit one appeal against their own decided case; the appeal is a separate child record linked to the parent, with the original attempt, quiz and category preserved. Database triggers enforce parent eligibility and one-time linkage, immutable submitted reason/evidence, immutable decisions, and reviewer independence from the submitter, quiz creator, assigned reviewer, assigned moderator and original decision-maker. Evidence is limited to opaque references. Appeal outcomes remain governance records and do not rewrite `quiz_results`, finalized leaderboards or prize allocations. The real-PostgreSQL integration test covers these invariants. A ResultDisputeService with Firestore and PostgreSQL adapters is now implemented and covered by a real-PostgreSQL integration suite. The existing Firestore route remains authoritative; the PostgreSQL adapter is not wired into the live route and no runtime switch or cutover has occurred.

### Progression
Append a unique ledger event, update the derived account and daily cap totals in one transaction. Pin the exact ruleset version. Corrections use compensating ledger rows. A periodic reconciliation must compare account totals to the ledger.

### Reward funding, payout and refund
Use row locks on the challenge/funding aggregate and provider idempotency keys. Keep private payout destination data in a separately authorized table. Store provider request/response references with secrets redacted. Refunds and payout reversals must be explicit compensating records and must never silently rewrite historical state.

### Learning progress
The learning-progress boundary is implemented for upshift_learning_progress, mapped to learning_progress. Per-user advisory transaction locking in PostgreSQL serializes prerequisite checks. Existing Firestore behavior remains the default through the Firestore adapter.

## Implemented adapter slices and limits

| Slice | Storage-independent service | Firestore adapter | PostgreSQL adapter | Transaction guarantees covered in CI |
|---|---|---|---|---|
| Learning progress | LearningStore | FirestoreLearningProgressRepository | PostgresLearningProgressRepository | Per-user serialization, prerequisite checks, unique learner/lesson record, slide updates and completion idempotency. |
| Progression awards | ProgressionAwardService | FirestoreProgressionAwardRepository | PostgresProgressionAwardRepository | Per-user serialization, ruleset-pinned idempotency, per-quiz/daily caps, append-only ledger, account totals and milestone creation. |
| Attempt answer submission | AttemptAnswerService | FirestoreAttemptAnswerRepository | PostgresAttemptAnswerRepository | Attempt/quiz row locking, server timer validation, one answer per attempt/question, duplicate retry behavior, late-answer rollback and reward acceptance ordinal idempotency. |
| Result disputes and appeals | ResultDisputeService | FirestoreResultDisputeRepository | PostgresResultDisputeRepository | Deterministic submission/decision identities, exact-content retry handling, independent reviewer checks, locked one-time appeal creation and immutable decisions. |

PostgreSQL-only engineering adapters also exist for result publication, result governance and quiz registration; these do not yet have equivalent live runtime wiring. These adapters are deliberately not wired as a global PostgreSQL runtime switch. The current application remains Firestore-authoritative; switching only these slices would create mixed stores for the same aggregate because attempt start/finalization, quiz governance, manual progression changes and finance still use Firestore. The PostgreSQL adapters are exercised through direct integration tests against ephemeral PostgreSQL 16 in CI.

## Query and index translation rules

- Translate every Firestore equality/range filter and sort order into a named PostgreSQL index.
- For stable cursor pagination, append a unique key to every order (e.g. completed_at_ms DESC, attempt_id DESC).
- Use partial indexes for active/published states only when the predicate is stable and supported by observed query patterns.
- Use GIN indexes only for justified JSONB/array search patterns; do not replicate Firestore array-contains-any blindly.
- Replace collection-group queries with explicit relational joins and indexes over parent/owner keys.
- Use EXPLAIN (ANALYZE, BUFFERS) with representative staging data before accepting an index plan.

## Migration order and cutover invariants

1. Identity, roles and taxonomy.
2. Courses, lessons, assets and learner progress.
3. Quiz definitions, questions, protected answer keys, reviews and invitations.
4. Registrations, attempts, immutable answers and result finalization.
5. Progression ledger and assessment periods.
6. Financial/reward records and reconciliation.
7. Community, notifications and operational/audit history.

A domain is cutover-ready only after counts, stable IDs, per-record hashes, parent/child references, sensitive-field boundaries and domain invariants reconcile. Prefer a write freeze and final delta export for the first migration. Do not enable dual writes until a separate design proves ordering, conflict handling, retries and repair. Rollback means routing reads/writes back to the untouched Firestore source before PostgreSQL accepts authoritative writes; after PostgreSQL writes begin, rollback requires a reconciled reverse path or a controlled maintenance window.

See [POSTGRESQL_CUTOVER_RUNBOOK.md](./POSTGRESQL_CUTOVER_RUNBOOK.md) for the staged migration, backup/restore, cutover and rollback procedure.

## Implemented versus proposed

- **Implemented:** SQL staging ledger; learning_progress, progression, quiz-attempt, result-publication, result-governance and dispute/appeal and quiz-registration relational tables; Firestore and PostgreSQL adapters for learning progress, progression award processing, attempt-answer submission and disputes/appeals; storage-independent services for those workflows; deterministic contract tests; real PostgreSQL 16 integration tests for implemented PostgreSQL adapters and dispute/appeal lifecycle invariants in CI.
- **Proposed, not yet implemented:** repository ports/adapters for quiz authoring/review/moderation, attempt start and final result preparation, profile statistics and audit/outbox side effects, manual progression adjustments/reversals, reward claims, payout/private-destination/refund ledgers, full cross-ledger reconciliation and community operations; PostgreSQL registration-backed dispute participation parity, Firestore publication adapter parity, domain importers, dual-run parity and cutover orchestration. Reward-funding checkout/verification has an isolated PostgreSQL-only engineering adapter; it is not yet paired with the live Firestore route.
- **Not authorized:** production data export/import, live dual-write, database cutover, payment/reward activation or production infrastructure provisioning.


### FairPlay dispute and appeal repository status

The isolated `ResultDisputeRepository` contract, `ResultDisputeService` and `PostgresResultDisputeRepository` are now implemented and covered by service tests plus an ephemeral PostgreSQL integration test. The adapter supports deterministic submission/decision identities, exact-content retry handling, locked one-time appeal creation, immutable decision writes, reviewer independence and stable dispute listing. The existing Firestore governance routes remain authoritative and now delegate through the shared service to `FirestoreResultDisputeRepository`; their public response contract and Firestore persistence behaviour are preserved. The relational adapter accepts a submitter with an owned relational attempt, a confirmed `FREE_CONFIRMED`/`VERIFIED_PAID` registration, or the challenge creator. The registration schema and dispute-eligibility read path are implemented; live registration writes and Firestore-to-PostgreSQL import remain deferred to an explicitly approved migration/cutover phase. See [POSTGRESQL_FAIRPLAY_DISPUTES.md](./POSTGRESQL_FAIRPLAY_DISPUTES.md).


## Phase 12 source coverage: attempts and reward finance — 17 December 2026

This section records the remaining Firestore-coupled high-risk workflows from the current route source. It is a coverage inventory, not authorization to activate financial features.

### Attempt and result workflow

| Source module | Firestore paths / aggregates directly referenced | PostgreSQL coverage on main | Remaining gap |
|---|---|---|---|
| backend/src/routes/attempts.ts | quiz_attempts, quiz_answers, quiz_results, quizzes, users, questions, answer_keys, quiz_registrations, fairplay_cases, reward_challenge_claims, nested candidates, audit_logs | Answer submission has paired Firestore/PostgreSQL repository/service; migrations 0004–0007 model attempts, answers, results and result-dispute governance. | Attempt creation/start, server timer lifecycle, submission finalization/scoring, profile side effects, FairPlay case orchestration and reward qualification still execute through Firestore transactions. The answer adapter alone is not an attempt lifecycle adapter. |
| backend/src/routes/results.ts | transactions, quizzes, reward_challenge_claims, quiz_results, quiz_attempts, fairplay_cases, nested candidates, result_finalization_jobs, users, questions, quiz_answers, answer_keys, audit_logs, leaderboards / nested entries, prize_allocations | PostgreSQL result-publication and result-governance adapters with integration suites; migrations 0005–0007 model publication, governance events and result disputes. | Live route remains Firestore-backed. FairPlay preparation/decision orchestration, profile/audit outbox, reward winner confirmation/promotion, prize allocations and money movement are not one portable transaction boundary yet. |

### Reward-finance workflow

| Source module | Firestore paths / aggregates directly referenced | Current SQL migration status | Current behavior / boundary |
|---|---|---|---|
| backend/src/routes/reward-funding.ts | quizzes, users, reward_funding_idempotency, reward_funding, nested payment attempts | Migrations 0010–0011 and the PostgreSQL repository/service cover checkout reservation, idempotency, provider verification, atomic funding transitions and leased reconciliation; the live route remains Firestore-backed. | Checkout reservation, idempotency, provider outcome and funding state transitions in the live route still use Firestore transactions. Provider is explicitly sandbox-gated. |
| backend/src/routes/reward-payouts.ts | reward_payouts, reward_payout_private, quizzes, reward_challenge_claims, reward_funding, users, audit_logs | No payout or private-destination tables in migrations 0001–0011. | Preparation, provider status, private destination access, payout state and reconciliation are Firestore-transactional. |
| backend/src/routes/reward-refunds.ts | quizzes, reward_funding, reward_challenge_claims, reward_refunds, nested candidates, audit_logs | No refund tables in migrations 0001–0011. | Refund intent, provider outcomes, claim disposition and audit history use Firestore transactions. |
| backend/src/routes/reward-governance.ts | quizzes, reward_payouts, reward_refunds, reward_challenge_claims, reward_payout_private; result disputes use result_disputes service boundary | Migration 0007 maps Firestore reward_disputes to SQL result_disputes / result_dispute_decisions and supports reward-related dispute types. | Result-dispute records are paired through the shared adapter; the underlying funding, payout/refund obligations and private-destination workflows remain Firestore-coupled. Do not conflate dispute decisions with settlement of the corresponding financial obligation. |
| backend/src/routes/reward-reconciliation.ts | quizzes, reward_funding, reward_challenge_claims, reward_refunds, reward_payouts | No cross-ledger reward-reconciliation ledger or adapter exists in migrations 0001–0011; funding-attempt reconciliation leases are implemented separately in migration 0011. | Read-only cross-ledger control is Firestore-backed; no PostgreSQL reconciliation adapter or migration parity yet. |

The relational model's Finance and rewards catalogue remains partly proposed. Migrations 0010–0011 create reward_funding, reward_funding_attempts and reward_funding_idempotency, add expiring reconciliation-worker claims, and provide a PostgreSQL-only checkout/verification/reconciliation repository and service. reward_challenge_claims, reward_payouts, reward_payout_private, reward_refunds and a reward-reconciliation ledger still lack corresponding SQL migrations/adapters. Migration 0007's result_disputes is the SQL mapping for the Firestore reward_disputes collection and supports payout/refund dispute categories; it is not the funding, payout or refund ledger itself.

### Required extraction sequence

1. Freeze and test the domain state-transition contracts for funding, payout and refund, including unknown provider outcomes, retries, reversals and reconciliation; keep all provider calls outside database transactions.
2. Define storage-independent repositories and transaction contracts for funding idempotency, reward claims, payout-private data, refunds, audit/outbox events and reconciliation evidence.
3. Design and migrate each SQL aggregate with integer minor currency units, explicit NGN currency, provider idempotency uniqueness, append-only events, encrypted/private destination boundaries, compensating entries and concurrency controls.
4. Add real-PostgreSQL integration and Firestore/PostgreSQL contract tests using synthetic fixtures only. Cover timeout/unknown provider outcomes, duplicate webhooks, retry idempotency, payout/refund races, claim eligibility and ledger reconciliation.
5. Only after independent approval, consider route wiring and a separately reviewed migration/cutover plan. Until then, Firestore remains live authority and paid/real-money paths remain disabled.


### Reward-funding checkout adapter status — 17 December 2026

Migrations 0010–0011 and PostgresRewardFundingRepository implement an isolated checkout and verification boundary: creator/challenge/funding-state validation under a quiz row lock, hashed idempotency-key uniqueness, one active checkout attempt, exact idempotent replay, hosted checkout URL persistence, unknown-outcome lockout, exact provider identity/amount/currency checks, atomic funding/quiz lifecycle transitions, and expiring reconciliation-worker claims acquired with FOR UPDATE SKIP LOCKED. Provider I/O occurs outside transactions. Real-PostgreSQL integration tests cover reservation/replay/completion, unknown-outcome lockout, exact verification, idempotency, stale responses and concurrent worker claims.

This adapter is PostgreSQL-only engineering code, not a paired route implementation. The live reward-funding route remains Firestore-backed. The verification service now supports exact provider-result checks, atomic funding transitions, bounded candidate reconciliation and expiring worker leases; provider calls remain outside transactions. A concrete live TransactPay adapter, cross-store contract tests and operator observability remain outstanding. Do not route any live payment path through this adapter until the full lifecycle and cross-store contract tests are complete.



### Phase 12 settlement and attempt-lifecycle schema update — 18 December 2026

Migration 0013 extends the design baseline with:

- Attempt start audit snapshots and finalization marker/scoring columns for official and preview attempt rows.
- `reward_payouts` / `reward_payout_attempts` and `reward_refunds` / `reward_refund_attempts`, using NGN integer minor units, hashed idempotency keys, unique provider references and explicit state constraints.
- `reward_financial_events` as append-only idempotent transition evidence.
- `reward_reconciliation_runs` for aggregate-only operational run metrics.
- Refund completion moves the current funding aggregate from VERIFIED to REFUNDED. Cross-ledger guards prevent a new payout while refund obligations are unresolved/settled and prevent refunds where payout obligations are active or paid.

The attempt repositories now cover PostgreSQL start, answer acceptance and deterministic result scoring persistence. The result-finalization adapter does not yet include Firestore's reward candidate/claim reservation, FairPlay case, member progression and audit side effects; those must be extracted into explicit transactional/outbox contracts before claiming complete behavioural parity.

The payout repository does not independently establish confirmed-winner eligibility or beneficiary verification because the corresponding relational claim/private-destination model is not complete. Provider I/O, signed callback verification, reversal handling and private destination/KYC remain outside this slice. These adapters are not wired into live routes. Firestore remains authoritative; no production migration, dual-write or payment activation is authorized.


### Phase 12 parity completion update — migrations 0014–0019 (25 December 2026)

Migrations `0014`–`0019` close the attempt-finalization orchestration, sponsor, instant-competition winner, private payout destination and signed webhook deduplication gaps in the isolated PostgreSQL model:

- **Attempt finalization & side-effect parity (`0014`, `0015`, `0018`):** `PostgresAttemptResultFinalizationRepository` now rejects `is_admin_preview` attempts (`403 ADMIN_PREVIEW_ISOLATED`) before any writes, persists `quiz_results` (`PENDING_VERIFICATION` / `UNDER_REVIEW`), `attempt_audit_events`, focus-loss `fairplay_cases`, `member_attempt_progress` (`quizzes_played` and `quizzes_won`), `reward_challenge_claims` / `reward_challenge_candidates`, and atomic `ADMIN_INSTANT_COMPETITION` single-winner finality (`quiz_competition_winners` with `PRIMARY KEY (quiz_id)` + immutability trigger, `quizzes.status = 'RESULTS_FINALIZED'` and append-only `instant_competition_audit_events`) inside one serializable transaction.
- **Challenge sponsors (`0017`):** `quiz_sponsors` models up to ten ordered sponsors per challenge with HTTPS URL and R2 `sponsor-logos/` path constraints.
- **Reward settlement & webhook parity (`0016`, `0018`):**
  - `reward_payouts.beneficiary_user_id` enforces `beneficiary_user_id = winner_user_id` at both repository and database CHECK level.
  - `reward_payout_private_destinations` isolates opaque `TRANSACTPAY` recipient references and SHA-256 fingerprints (`recordPrivateBeneficiaryDestination` rejects raw numeric bank account numbers and non-winner beneficiaries).
  - `reward_provider_webhooks` provides an append-only, fail-closed webhook ledger (`signature_verified = true` constraint, immutability trigger, event-ID deduplication, payload-digest conflict rejection and automatic `RECONCILIATION_REQUIRED` routing on amount/currency/reference mismatches) with zero provider network I/O inside SQL transactions.

All PostgreSQL adapters (`0001`–`0019`) remain isolated engineering code. Firestore remains the live production authority, and all real-money payment/payout paths remain disabled.


- **Migration 0019:** repairs the competition winner qualification-reason constraint with a forward-only migration, preserving the checksum of migration 0018. The canonical stored value is `FIRST_PERFECT_COMPLETION`; a real-PostgreSQL regression test checks default insertion and rejection of invalid values.
