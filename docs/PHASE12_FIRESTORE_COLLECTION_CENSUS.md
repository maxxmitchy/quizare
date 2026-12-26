# Phase 12 — Firestore Collection Census (Source-Derived)

**Snapshot:** 20 December 2026  
**Branch:** `main` at `e66cc6a3ba5898bf691c72a51e64c3329d8b8bcf`  
**Status:** source-derived census only — **not** a live Firestore export or production collection-group census.

## Scope and safety

This inventory is generated from the checked-in `firestore.rules` top-level path declarations and cross-checked against repository route/store references. It records the source tree's declared root namespaces; it does not prove that every path exists in `quizare-prod`, that no legacy/deployed-only collection exists, or that no dynamic path is generated at runtime.

Firestore remains the production authority. This work does not read or export production documents, change Firestore rules/indexes, provision PostgreSQL, run a production migration, enable dual writes, or authorize cutover.

## 1. Root collection paths declared in Firestore rules

The rules file declares **58 top-level collection path patterns** (excluding the global default-deny catch-all and nested subcollections).

| Domain | Root collection paths | Migration disposition |
|---|---|---|
| Identity and access | `admins`, `user_roles`, `users`, `role_assignments`, `user_handles` | Identity/authorization boundary. Preserve Firebase UID and role-claim semantics; separate public profile, private profile, role assignment, handle reservation and admin state. |
| Quiz authoring and discovery | `categories`, `quizzes`, `quiz_reviews`, `quiz_moderation`, `quiz_invitations` | Core challenge aggregate plus independently auditable review/moderation and invitation records. Sponsor metadata is an optional quiz field; uploaded logo bytes remain in R2. |
| Registration and attempts | `quiz_registrations`, `transactions`, `quiz_attempts`, `quiz_answers`, `quiz_results`, `result_finalization_jobs` | Paired PostgreSQL engineering adapters exist for selected answer, attempt and result lifecycle slices. Full orchestration parity and historical reconciliation remain open. |
| Results and financial legacy model | `leaderboards`, `prize_pools`, `prize_allocations`, `payouts` | Legacy results/prize model. Do not conflate with newer `reward_*` namespaces. Financial paths remain disabled for live-money release. |
| Question content and taxonomy | `question_bank`, `question_taxonomy`, `master_question_imports`, `master_questions`, `master_question_fingerprints`, `master_question_fingerprint_meta` | Separate curated question bank, canonical reviewed content, import staging, taxonomy and duplicate-detection state. Nested answer keys/reviews/versions require parent-qualified mapping. |
| Learning content and learner state | `learn_practice_mistakes`, `learn_practice_sessions`, `learn_asset_uploads`, `learn_assets`, `learn_content_progress`, `learn_courses`, `learn_lessons`, `upshift_learning_feedback`, `upshift_learning_progress` | Learning content, media metadata, upload lifecycle, learner progress and legacy Upshift state. Binary media remains in object storage, not PostgreSQL. |
| Progression | `progression_accounts`, `progression_config`, `progression_daily_totals`, `progression_jobs`, `progression_ledger`, `progression_milestones`, `progression_processed_events`, `progression_rulesets` | PostgreSQL progression adapter covers selected award-processing boundaries; ruleset administration, manual adjustments/reversals and full historical reconciliation remain Firestore-backed. |
| Rewards and finance | `reward_funding`, `reward_funding_idempotency`, `reward_payout_private`, `reward_payouts`, `reward_refunds`, `reward_disputes`, `reward_challenge_claims` | PostgreSQL funding/settlement/dispute/claim adapters are engineering-only. Keep private beneficiary data segregated. Provider webhooks, reversals, complete winner/beneficiary verification and operator workflows remain open. |
| Governance and security | `achievements`, `notifications`, `audit_logs`, `account_security_operations`, `account_security_states`, `assessment_periods`, `category_proposals`, `fairplay_cases` | Preserve append-only audit and security evidence, role boundaries, notification ownership and FairPlay review history. |
| Other | `question_taxonomy` is listed above; no additional root namespace is inferred from nested collection names. | Confirm source and deployed usage before creating any new target entity. |

## 2. Nested collection path patterns declared in rules

These are **parent-qualified paths**, not additional root collections. They must not be treated as globally unique collection names without their parent identity.

| Parent path | Nested path pattern | Notes |
|---|---|---|
| `/users/{userId}` | `/private/{docId}` | Private PII and payout-related profile details; stricter access and retention review. |
| `/quizzes/{quizId}` | `/questions/{questionId}` | Challenge question records. |
| `/quizzes/{quizId}` | `/answer_keys/{questionId}` | Protected answer keys; never expose during an active challenge. |
| `/leaderboards/{quizId}` | `/entries/{entryId}` | Published leaderboard entries; preserve stable rank/order and result linkage. |
| `/result_finalization_jobs/{quizId}` | `/entries/{entryId}` | Finalization job staging/idempotency rows. |
| `/master_question_imports/{batchId}` | `/{nestedCollection}/{nestedDocument}` | Dynamic import child namespaces; enumerate actual child names from call sites and fixtures. |
| `/master_questions/{questionId}` | `/{nestedCollection}/{nestedDocument}` | Dynamic canonical-question children; known source names include versions, answer keys and reviews. |
| `/reward_funding/{quizId}` | `/{nestedCollection}/{nestedDocument}` | Funding attempt children; preserve parent quiz and current-attempt identity. |
| `/reward_disputes/{disputeId}` | `/decisions/{decisionId}` | Decision history; append-only semantics. |
| `/learn_courses/{courseId}` | `/{nestedCollection}/{nestedDocument}` | Dynamic course modules/lessons/versions; source call-site enumeration still required. |
| `/learn_lessons/{lessonId}` | `/{nestedCollection}/{nestedDocument}` | Dynamic lesson versions/content children; source call-site enumeration still required. |
| `/reward_challenge_claims/{quizId}` | `/{nestedCollection}/{nestedDocument}` | Candidate/claim state; preserve accepted ordinal, freeze and exactly-once counters. |

## 3. Source references requiring parent-path confirmation

The repository scan also finds collection names used as nested paths or generated/test namespaces. The following names are not independent top-level collections merely because they occur in a `collection(...)` call:

- Nested challenge/result content: `questions`, `answer_keys`, `entries`, `candidates`, `attempts`.
- Nested governance/content history: `decisions`, `reviews`, `versions`, `rows`, `protected_answer_keys`, `answer_key`.
- Test/fixture and operational references must be distinguished from production runtime writes before adding any migration target.

The call-site review and `firestore.rules` hardening confirm four additional **server-side root namespaces** written/read through the Firebase Admin SDK and now explicitly protected by top-level client default-deny (`allow read, write: if false;`) rules in `firestore.rules`:

| Source-confirmed root | Exact source evidence | Disposition |
|---|---|---|
| `sponsor_logo_uploads` | `backend/src/routes/quizzes.ts` creates pending upload tickets, reads them during completion, deletes/discards them and resolves tickets while replacing/removing sponsors. | Server-only temporary upload-ticket metadata for R2 sponsor logos. Explicit deny rule added in `firestore.rules`; do not expose browser reads/writes. |
| `quiz_preview_attempts` | `backend/src/domain/admin-preview.ts`, `backend/src/repositories/firestore-attempt-start.repository.ts`, and `backend/src/routes/attempts.ts` select a separate collection for administrator preview attempt IDs. | Server-only preview attempts. Explicit deny rule added in `firestore.rules`; strictly isolated from official contestant attempts, results, rankings and rewards. |
| `quiz_preview_answers` | `backend/src/repositories/firestore-attempt-answer.repository.ts` selects this namespace for administrator preview submissions. | Server-only preview answers. Explicit deny rule added in `firestore.rules`; strictly isolated from official answer submissions and scoring. |
| `quiz_competition_winners` | `backend/src/services/attempt-result-finalization.service.ts` atomically creates `quiz_competition_winners/{quizId}` via `tx.create` for `ADMIN_INSTANT_COMPETITION` first-perfect-completion winners; mirrored in PostgreSQL migration `0018` (`quiz_competition_winners` with immutability trigger). | Server-only authoritative single-winner lock record. Explicit deny rule added in `firestore.rules`; public winner projection is returned through trusted API responses only. |

These four roots bring the **source-confirmed root namespace count to 62** (all 62 now explicitly declared in `firestore.rules`, plus the global default-deny catch-all). This is still not a live production census: dynamic names, deployed-only/legacy paths and collection-group contents remain unverified. Other source literals such as `attempts`, `candidates`, `decisions`, `entries`, `questions`, `reviews`, `rows`, `versions`, `protected_answer_keys` and `answer_key` are nested child names whose full paths must retain their parent identity. A source literal alone is not proof that a production collection currently contains documents.

## 4. Migration readiness classification

| Classification | Meaning | Current examples / state |
|---|---|---|
| Firestore production authority with paired engineering adapter | Same domain has a PostgreSQL adapter/test, but production route still reads/writes Firestore. | Learning progress (`LearningStore`), progression award processing (`ProgressionAwardService`), quiz answer submission (`AttemptAnswerService`), attempt start (`AttemptStartRepository`), result disputes & appeals (`ResultDisputeService`), attempt result finalization including FairPlay/progression/reward-claim/instant-winner parity (`PostgresAttemptResultFinalizationRepository`), reward funding/settlement/private beneficiary refs/signed webhook deduplication (`PostgresRewardFundingRepository`, `PostgresRewardSettlementRepository`), reconciliation observability (`PostgresReconciliationObservabilityRepository`), quiz sponsors (`PostgresQuizSponsorRepository`), result publication/governance and quiz registrations. |
| Firestore-only or partially extracted | Production implementation remains Firestore-backed; no complete equivalent contract/orchestration is established. | Identity/role grants/account security, categories/taxonomy, quiz authoring/review/moderation/invitations, manual progression adjustments/rulesets, learning content & R2 asset lifecycle, master-question library & bulk import, notifications and legacy `prize_pools`/`payouts` namespaces. |
| PostgreSQL-only engineering schema/adapter | Exists for migration preparation (`0001`–`0018`) but is not a production authority. | SQL migrations `0001`–`0018` and repositories under `backend/migrations` and `backend/src/repositories`; isolated unit and ephemeral CI integration tests only. |
| Unverified live production path | Confirmed in source or dynamic path construction, but live `quizare-prod` counts/shapes are not yet inspected. | Requires explicit owner-approved read-only live census before any production migration planning. |

This classification is deliberately conservative. An adapter existing in the repository does not establish production parity, and a passing synthetic integration test does not establish historical-data completeness.

## 5. Remaining evidence required to close the census

1. Obtain explicit owner approval for a **read-only** production Firestore inventory. Record project/database identity and timestamp, but never include credentials or document PII in the report.
2. Enumerate actual root collections and collection groups, including nested paths, using an approved Admin SDK inventory process. Respect Firestore's collection/document visibility semantics; a collection listing is not a substitute for a recursive collection-group census.
3. For each observed path, record count, earliest/latest timestamps where safely available, representative redacted shape, dynamic child names, owner/PII classification, retention/TTL, writer/reader call sites, and security-rule or Admin-SDK access path.
4. Reconcile the live census against the 62 rules-declared roots, source-literal scan, `firebase-blueprint.json`, `firestore.indexes.json`, backend routes/repositories/scripts and existing PostgreSQL migrations (`0001`–`0018`). Explain every source-only, deployed-only and legacy-only path.
5. Record actual deployed Firestore rules/index revision and index build state. Do not infer deployment from repository contents.
6. Map every confirmed path to the relational data dictionary with stable ID mapping, foreign keys, uniqueness/idempotency, transactional boundaries, access policy, retention/deletion behavior and reconciliation query.
7. Produce a redacted, checksummed report and owner review. Any unexplained path or count mismatch is a migration NO-GO.

## 6. Explicit non-actions

No production Firestore documents were enumerated or exported in this source-only pass. No data was copied to PostgreSQL. No production Firestore rules/indexes were deployed automatically (local `firestore.rules` updates await operator review and deployment). No production database, paid service, backup schedule, payment flow, dual-write or cutover was enabled. Firestore remains authoritative and the migration/pilot status remains **NO-GO** until all external release gates are independently evidenced and approved.
