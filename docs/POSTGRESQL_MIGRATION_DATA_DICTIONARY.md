# Quizare PostgreSQL Migration — Initial Data Dictionary and Inventory

**Status:** IN PROGRESS — source inventory with initial PostgreSQL slices versioned; no production schema or migration approved.  
**Baseline:** `main`, 16 December 2026.  
**Purpose:** establish a traceable starting point for the future dedicated VPS + PostgreSQL architecture without assuming Firestore can be replaced mechanically.

## Decision and safety boundary

The current test runtime remains Google AI Studio. PostgreSQL is the owner-preferred target for the future dedicated environment, but schema design and migration tooling must follow a complete source and data inventory. No production export, write, dual-write, schema conversion, database provisioning or cutover is authorized by this document.

The current source-derived Firestore rules census is maintained separately in [`PHASE12_FIRESTORE_COLLECTION_CENSUS.md`](./PHASE12_FIRESTORE_COLLECTION_CENSUS.md). It records 53 rules-declared root paths and known nested path patterns; it is not a live production collection census. Production enumeration remains owner-approval-gated.

Firebase Authentication is a separate decision. Retaining it while moving application data to PostgreSQL remains a candidate to evaluate; stable Firebase UIDs may be retained as external identity keys if role, suspension, revocation, deletion and lifecycle semantics are fully mapped.

## 1. Existing schema catalogue

The tracked `firebase-blueprint.json` currently defines **32 entity schemas** and **34 Firestore path patterns**. The table below is a source-derived index, not a complete production data dictionary: it does not prove that every runtime collection is represented, nor that the live database contains only these paths.

| Firestore path pattern | Blueprint entity | Declared fields | Required fields | Blueprint description |
|---|---|---|---|---|
| `/users/{userId}` | UserPublicProfile | uid, displayName, handle, bio, quizzesPlayed, quizzesWon, createdAt, updatedAt | uid, displayName, handle, quizzesPlayed, quizzesWon, createdAt, updatedAt | Public user profiles without PII. |
| `/users/{userId}/private/{docId}` | UserPrivateInfo | uid, email, phone, payoutBankSummary, createdAt, updatedAt | uid, email, createdAt, updatedAt | Owner-isolated user PII. |
| `/user_roles/{userId}` | UserRoleGrant | uid, roles, grantedBy, updatedAt | uid, roles, grantedBy, updatedAt | Admin-assigned platform roles. |
| `/categories/{categoryId}` | Category | id, name, description, isOfficial, moderationStatus, createdBy, createdAt | id, name, description, isOfficial, moderationStatus, createdBy, createdAt | Educational categories and moderated custom categories. |
| `/quizzes/{quizId}` | Quiz | id, title, description, categoryId, difficulty, visibility, status, creatorId, reviewerId, moderatorId, startTimeMs, registrationDeadlineMs, questionTimerSeconds, entryFeeMinor, currency, questionCount, registeredCount, createdAt, updatedAt | id, title, description, categoryId, difficulty, visibility, status, creatorId, reviewerId, moderatorId, startTimeMs, registrationDeadlineMs, questionTimerSeconds, entryFeeMinor, currency, questionCount, registeredCount, createdAt, updatedAt | Public/private competition definitions. |
| `/quizzes/{quizId}/questions/{questionId}` | QuizQuestion | id, quizId, prompt, options, difficulty, timerSeconds, orderIndex | id, quizId, prompt, options, difficulty, timerSeconds, orderIndex | Question prompts without answer keys. |
| `/quizzes/{quizId}/answer_keys/{questionId}` | QuizAnswerKey | questionId, quizId, correctOptionIndex, explanation, sourceReference | questionId, quizId, correctOptionIndex, explanation, sourceReference | Strictly isolated answer keys. |
| `/quiz_reviews/{reviewId}` | QuizReview | id, quizId, reviewerId, decision, summaryNote, updatedAt | id, quizId, reviewerId, decision, summaryNote, updatedAt | Independent reviewer audits. |
| `/quiz_moderation/{moderationId}` | QuizModeration | id, quizId, moderatorId, decision, notes, updatedAt | id, quizId, moderatorId, decision, notes, updatedAt | Moderator approvals and suspensions. |
| `/quiz_invitations/{inviteId}` | QuizInvitation | id, quizId, creatorId, inviteCode, createdAt | id, quizId, creatorId, inviteCode, createdAt | Private competition invitation records. |
| `/quiz_registrations/{registrationId}` | QuizRegistration | id, quizId, userId, paymentStatus, transactionId, createdAt | `quiz_registrations`: id, quiz_id, user_id, payment_status, transaction_id, registered_at_ms, source_payload, created_at, updated_at; unique (quiz_id,user_id) | Participant registrations. Only `FREE_CONFIRMED` and `VERIFIED_PAID` establish dispute participation; refunded/pending/failed/unknown statuses remain ineligible. Firestore remains the live write authority. |
| `/quiz_attempts/{attemptId}` | QuizAttempt | id, quizId, userId, status, questionOrder, currentQuestionIndex, questionStartedAtMs, startedAtMs, quizDurationSeconds, quizEndsAtMs, focusLossCount, updatedAt | id, quizId, userId, status, questionOrder, currentQuestionIndex, startedAtMs, quizDurationSeconds, quizEndsAtMs, focusLossCount, updatedAt | Live competition sessions, fixed timing and FairPlay signals. PostgreSQL migration `0012_attempt_lifecycle_timing.sql` adds nullable legacy-compatible `started_at_ms` and `quiz_duration_seconds` to official and preview attempt tables, with nonnegative/positive checks. New start/resume writes must populate both; historical rows require an explicit backfill before PostgreSQL becomes authoritative. |
| `/quiz_answers/{answerId}` | QuizAnswer | id, quizId, attemptId, questionId, userId, selectedOptionIndex, responseMs, submittedAt | id, quizId, attemptId, questionId, userId, selectedOptionIndex, responseMs, submittedAt | Immutable participant answer submissions. |
| `/quiz_results/{resultId}` | QuizResult | id, quizId, userId, score, completionStatus, finalized, createdAt | id, quizId, userId, score, completionStatus, finalized, createdAt | All result records, including disqualified participants; only verified results produce leaderboard entries. |
| `/leaderboards/{quizId}` | Leaderboard | quizId, status, entries, updatedAt | quizId, status, entries, updatedAt | Published competition leaderboards. |
| `/transactions/{txId}` | Transaction | id, quizId, userId, provider, idempotencyKey, amountMinor, currency, status, createdAt, updatedAt | id, quizId, userId, provider, idempotencyKey, amountMinor, currency, status, createdAt, updatedAt | Payment transactions in minor currency units. |
| `/prize_pools/{quizId}` | PrizePool | quizId, grossPoolMinor, platformFeeMinor, processingFeeMinor, netDistributableMinor, currency, updatedAt | quizId, grossPoolMinor, platformFeeMinor, processingFeeMinor, netDistributableMinor, currency, updatedAt | Prize pool financial summary. |
| `/prize_allocations/{allocationId}` | PrizeAllocation | id, quizId, userId, rank, amountMinor, currency, status, createdAt | id, quizId, userId, rank, amountMinor, currency, status, createdAt | Top-3 winner reward allocations. |
| `/payouts/{payoutId}` | Payout | id, allocationId, userId, amountMinor, currency, status, createdAt | id, allocationId, userId, amountMinor, currency, status, createdAt | Server-controlled payout records. |
| `/discussions/{discussionId}` | Discussion | id, scope, quizId, categoryId, title, authorId, isPinned, createdAt | id, scope, categoryId, title, authorId, isPinned, createdAt | Quiz and category community discussions. |
| `/discussion_comments/{commentId}` | DiscussionComment | id, discussionId, authorId, body, createdAt | id, discussionId, authorId, body, createdAt | Comments inside discussions. |
| `/reports/{reportId}` | Report | id, targetType, targetId, reporterId, reason, status, createdAt | id, targetType, targetId, reporterId, reason, status, createdAt | Moderation and FairPlay appeal reports. |
| `/achievements/{achievementId}` | Achievement | id, userId, code, title, awardedAt | id, userId, code, title, awardedAt | User achievement badges. |
| `/notifications/{notificationId}` | Notification | id, userId, title, body, read, createdAt | id, userId, title, body, read, createdAt | User notifications. |
| `/audit_logs/{logId}` | AuditLog | id, actorId, action, targetId, summary, createdAt | id, actorId, action, targetId, summary, createdAt | Append-only governance audit log. |
| `/progression_config/{configId}` | — | Not defined in entity catalog | — | Server-only global progression activation and active ruleset pointer. |
| `/progression_rulesets/{rulesetId}` | ProgressionRuleset | name, version, status, pointsByEvent, caps, levels, milestones, createdBy, createdAt | name, version, status, pointsByEvent, caps, levels, milestones, createdBy, createdAt | Administrator-managed versioned progression rulesets. |
| `/progression_accounts/{userId}` | ProgressionAccount | uid, totalPoints, quizzesCompleted, quizzesWon, level, updatedAt | uid, totalPoints, quizzesCompleted, quizzesWon, updatedAt | Server-derived participant progression account. |
| `/progression_ledger/{entryId}` | ProgressionLedgerEntry | uid, pointsDelta, event, sourceId, idempotencyKey, ruleVersion, reason, createdAt | uid, pointsDelta, event, sourceId, idempotencyKey, ruleVersion, createdAt | Append-only points ledger. |
| `/progression_milestones/{awardId}` | ProgressionMilestone | uid, milestoneId, title, description, event, threshold, earnedFromQuizId, rulesetVersion, earnedAt | uid, milestoneId, title, description, event, threshold, earnedFromQuizId, rulesetVersion, earnedAt | Earned milestone records. |
| `/progression_processed_events/{eventId}` | — | Not defined in entity catalog | — | Idempotency markers for finalized quiz progression processing. |
| `/progression_jobs/{quizId}` | ProgressionJob | quizId, rulesetId, rulesetVersion, createdAt, processingDayUtc | quizId, rulesetId, rulesetVersion, createdAt, processingDayUtc | Ruleset-pinned processing job for each finalized quiz. |
| `/progression_daily_totals/{uid_dayUtc}` | ProgressionDailyTotal | uid, dayUtc, pointsAwarded, updatedAt | uid, dayUtc, pointsAwarded, updatedAt | UTC daily points cap accounting. |
| `/assessment_periods/{periodId}` | AssessmentPeriod | id, name, startAtMs, endAtMs, timezone, status, standingsFormula, createdBy | id, name, startAtMs, endAtMs, timezone, status, createdBy | Draft and future active assessment periods. |

## 2. Additional collections observed in backend source

The following collection names were found in the inspected learning, practice, reward, attempt, registration and master-question routes/stores but are not represented as top-level path patterns in the blueprint catalogue above. Some are nested subcollections or feature-specific namespaces. Their exact full paths, fields, indexes, cardinality, sensitivity and lifecycle must be confirmed by inspecting every call site and the live schema before PostgreSQL DDL is approved.

| Observed collection name | Current purpose (source-derived) | Evidence / migration note |
|---|---|---|
| `learn_courses` | Not yet catalogued | — | — | Published/draft course definitions and module-to-lesson relationships. Backend routes: learn-content; not represented in blueprint path map. |
| `learn_lessons` | Not yet catalogued | — | — | Published/draft lesson content, slides, exercise, version/status. Backend routes: learn-content and learning; not represented in blueprint path map. |
| `learn_content_progress` | Not yet catalogued | — | — | Per-user progress for dynamic Learn content. Backend routes: learning; includes ownership/status/timestamps. |
| `upshift_learning_progress` | Not yet catalogued | — | — | Legacy/static learning path progress. LearningStore; migration must preserve compatibility and path version. |
| `learn_assets` | Not yet catalogued | — | — | Learning media metadata and object-storage references. Learn Studio asset lifecycle. |
| `learn_asset_uploads` | Not yet catalogued | — | — | Pending upload lifecycle and verification. Learn Studio upload workflow. |
| `learn_practice_sessions` | Not yet catalogued | — | — | User practice/mock sessions and answer progression. Learning practice route; transactional session state. |
| `learn_practice_mistakes` | Not yet catalogued | — | — | Per-user/topic mistake and revision records. Learning practice route; exact uniqueness and retention need audit. |
| `question_taxonomy` | Not yet catalogued | — | — | Subject/topic/subtopic hierarchy. Question taxonomy and practice routes; hierarchical parent relationships. |
| `master_questions` | Not yet catalogued | — | — | Canonical reviewed question content and publication state. Master question stores; includes nested versions and answer_keys. |
| `master_question_fingerprints` | Not yet catalogued | — | — | Duplicate-content registry. Master question store; unique fingerprint owner mapping. |
| `master_question_fingerprint_meta` | Not yet catalogued | — | — | Duplicate-registry backfill completion metadata. Master question store; singleton registry document. |
| `reward_funding` | Not yet catalogued | — | — | Reward challenge funding lifecycle records. Reward funding route; idempotency and financial invariants. |
| `reward_funding_idempotency` | Not yet catalogued | — | — | Funding request idempotency markers. Reward funding route. |
| `reward_disputes` | `result_disputes` / `result_dispute_decisions` | Migration 0007 and PostgresResultDisputeRepository | Shared dispute records and decisions; type discriminator covers RESULT, FAIRPLAY, REWARD_WINNER, PAYOUT, REFUND and CAMPAIGN. |
| `reward_payouts` | Not yet catalogued | — | — | Reward payout lifecycle. Reward governance/payout routes; distinct from legacy payouts path. |
| `reward_refunds` | Not yet catalogued | — | — | Reward refund lifecycle. Reward governance/refund routes. |
| `reward_challenge_claims` | Not yet catalogued | — | — | Winner claim, qualification and promotion state. Attempt/result/reward routes; transactional invariants. |
| `reward_payout_private` | Not yet catalogued | — | — | Restricted payout destination/details. Sensitive; exact field schema and retention must be reviewed before migration. |
| `fairplay_cases` | Not yet catalogued | — | — | FairPlay investigation and human decision records. Attempt/results routes; preserve evidence, actor and decision history. |

Additional top-level collection names found in route, rules or service references and not yet fully described in the blueprint inventory include:

| Collection / path | Source-observed purpose | Notes |
|---|---|---|
| admins | Administrator membership marker | Must preserve server-only authorization semantics. |
| role_assignments | Reviewer/moderator/admin assignments | Distinct from user_roles; inspect assignment lifecycle and actor audit. |
| user_handles | Handle reservation and uniqueness | Requires normalized unique constraint and transactional reservation. |
| account_security_states | Account restriction/security state | Sensitive security control data. |
| account_security_operations | Idempotent account security actions | Append-only or immutable operation history preferred. |
| category_proposals | Proposed category metadata and moderation | Must link proposer and moderator decision history. |
| quiz_preview_attempts | Administrator preview attempt state | Separate from official attempts; never contributes to official results. |
| quiz_preview_answers | Administrator preview answer records | Separate namespace from official participant answers. |
| result_finalization_jobs | Result finalization/idempotency state | Must be atomic with result/leaderboard publication. |
| progression_config | Global progression enablement and active ruleset pointer | Singleton document; server-only. |
| upshift_learning_feedback | Learner feedback on course/lesson content | User-owned feedback lifecycle and retention need confirmation. |
| question_bank | Curated question-bank records | Distinct from canonical master_questions; clarify lifecycle and overlap. |
| campaign_oversight_records (if present in deployed source) | Campaign-level oversight metadata | Confirm exact runtime path before creating a target table. |

Additional nested collection names observed include `versions`, `answer_keys`, `decisions`, `candidates`, `attempts`, `questions`, `rows`, `protected_answer_keys`, `reviews` and `entries`. These names are context-dependent and must be recorded with their parent document path; do not model them as global tables solely from their collection name.

## 3. Repository-wide source coverage and access patterns

The source audit covered all 22 API routers mounted by backend/src/app.ts, the backend repository classes, the backend operational/seed/bootstrap scripts, root operational scripts, Firestore rules/index declarations, the root AI Studio server and the browser service layer.

### API route-to-collection map

| API route module | Collections / aggregates referenced | Main access patterns and transactional behavior |
|---|---|---|
| admin | users, transactions, audit_logs, role_assignments, account_security_states, account_security_operations, categories, category_proposals, quizzes | Role-scoped listing, normalized-name lookups, audit feeds, account operations; transactions and batches. |
| attempts | quiz_results, quizzes, users, quiz_answers, answer_keys, reward_challenge_claims, candidates, audit_logs, fairplay_cases, quiz_registrations, questions, quiz_attempts | Answer submission now runs through a Firestore-backed repository/service boundary with a PostgreSQL adapter and integration test. Attempt start, timer lifecycle, result preparation/scoring and reward qualification still use Firestore directly. A PostgreSQL result-publication service/adapter and result-governance adapter are implemented on main and exercised against isolated PostgreSQL integration databases. The publication batch cursor processes every staged result, while verified leaderboard entries are a subset. Migration 0006 adds transactional moderator decisions, tie-break ordering, review-version concurrency and append-only governance events. These PostgreSQL adapters are not wired as a live runtime switch; the existing Firestore routes remain authoritative. |
| campaign-oversight | quizzes, reward_funding | Cursor-paged campaign and funding oversight. |
| discovery | quizzes | Public visibility/status/category/difficulty/featured filters; createdAtMs + document ID stable cursors. |
| learn-content | audit_logs, learn_assets, learn_asset_uploads, learn_courses, learn_lessons, nested versions | Status filters, updatedAtMs ordering, course/lesson version updates, batches and transactions. |
| learning-practice | question_taxonomy, master_questions, nested versions/answer_keys, learn_practice_sessions, learn_practice_mistakes | Published/review-state filters, topic filter, user-owned practice state, cursor pagination and transactional updates. |
| learning | learn_lessons, learn_content_progress, upshift_learning_progress, question_taxonomy, learn_courses, upshift_learning_feedback | User-owned progress, status and startedAtMs ordering, course/lesson sequence and transaction-backed progress. |
| master-questions | audit_logs, master_questions, nested reviews, question_taxonomy, nested versions | Search-token candidate query, active taxonomy and review-state ordering/cursors. |
| me | audit_logs, users, user_handles | Actor-scoped audit history, profile and handle updates; transaction-backed handle reservation. |
| progression | progression_config, progression_accounts, progression_ledger, progression_milestones, progression_rulesets, audit_logs, assessment_periods, quizzes, leaderboards, nested entries, progression_jobs, progression_processed_events, progression_daily_totals | UID-scoped ledger and totals, ruleset pointers, idempotency markers, assessment-period state; award processing now runs through a Firestore-backed repository/service boundary. Ruleset administration, manual adjustments/reversals and assessment-period CRUD still use Firestore directly. |
| question-bank | question_bank, users, categories, nested answer_key, audit_logs | Normalized prompt duplicate lookup, updatedAt ordering, protected answer-key writes, transaction/batch. |
| question-taxonomy | question_taxonomy and audit_logs through QuestionTaxonomyStore | Parent/child taxonomy validation and transactional create/update. |
| quizzes | learn_courses, learn_lessons, question_taxonomy, users, categories, role_assignments, quizzes, nested questions/answer_keys, quiz_invitations, audit_logs, quiz_reviews, quiz_attempts, notifications, quiz_registrations, quiz_moderation | Role-scoped workspaces, status/reviewer/moderator queries, orderIndex, cursor pages, atomic quiz/question/key/review/moderation/audit writes. |
| registrations | quiz_registrations, users | User-scoped registration reads and cursor paging. |
| results | transactions, quizzes, reward_challenge_claims, quiz_results, quiz_attempts, fairplay_cases, nested candidates, result_finalization_jobs, users, questions, quiz_answers, answer_keys, audit_logs, leaderboards, nested entries, prize_allocations | Quiz/user/status/completion filters, deterministic rank/order, cursor paging, finalization jobs, transactional result/leaderboard/financial/progression interactions. |
| reward-funding | quizzes, users, reward_funding_idempotency, reward_funding, nested attempts | Status lookup, idempotency marker and funding transaction. |
| reward-governance | quizzes, quiz_registrations, quiz_attempts, reward_disputes, nested decisions, audit_logs, reward_payouts, reward_refunds, reward_challenge_claims, reward_payout_private | Quiz/submitter/challenge filters, createdAt ordering, decision and payout/refund transactions. |
| reward-payouts | reward_payouts, reward_payout_private, quizzes, reward_challenge_claims, reward_funding, users, audit_logs | Challenge filters, cursor pages, payout and private destination transaction. |
| reward-reconciliation | quizzes, reward_funding, reward_challenge_claims, reward_refunds, reward_payouts | Challenge-scoped reconciliation reads and cursor pages. |
| reward-refunds | quizzes, reward_funding, reward_challenge_claims, reward_refunds, nested candidates, audit_logs | Challenge refund lifecycle, evidence/candidate lookups and transactional state changes. |
| users | role_assignments, users | Role membership filters and eligible-user lookup. |
| health | read-only _system/health point lookup | Runtime readiness probe only. |

### Repository and script coverage

- Persistence repositories inspected: LearningStore, MasterQuestionStore, MasterQuestionImportStore, MasterQuestionRevisionStore, MasterQuestionWorkflowStore, QuestionTaxonomyStore, attempt-answer, progression-award, result-dispute, result-publication, result-governance and quiz-registration repositories. Paired Firestore/PostgreSQL adapters exist for learning progress, progression awards, attempt-answer submission and result disputes. PostgreSQL-only engineering adapters also exist for result publication, result governance and quiz registrations; these are not wired as live runtime storage.
- Backend scripts inspected: fingerprint backfill, emulator recovery drill, category seed, question-taxonomy seed, question starter import, admin/reviewer bootstrap, PostgreSQL migration/staging tools and R2 storage smoke test. The taxonomy/import scripts call trusted APIs rather than writing Firestore directly. Bootstrap scripts mutate identity/role state and must not be used as migration tooling.
- Root operations scripts inspected: production smoke, production runtime inventory, production operations inventory, recovery drill and acceptance sweep. They are operational checks, not data migration code.
- Browser services inspected: Firebase client initialization performs Auth setup and a Firestore connectivity probe; QuizareContext and quizareApi, learningApi, learnStudioApi and learnAssetStorage call the trusted API for product data and media upload. No browser-side direct writes to application collections were found in the inspected service layer. Firebase Authentication remains client-side for sign-in, with server-side ID-token verification.

### Operational and seed-script data access

| Script | Accessed collections / systems | Migration implications |
|---|---|---|
| scripts/create-december-competitions.mjs | Trusted API: quiz workspaces, master-question admin detail, quiz creation | Uses authenticated API workflows; no direct Firestore SDK writes. |
| scripts/set-pharmacist-championship-timers.mjs | quizzes, nested questions, quiz_attempts, audit_logs | Direct Firestore transactional update to quiz timer configuration; production-target guard is explicit. |
| scripts/recovery-drill.sh and backend/scripts/recovery-drill.ts | Emulator/explicit configured Firestore: users, quizzes, quiz_attempts, quiz_answers, quiz_results, fairplay_cases, leaderboards/entries, result_finalization_jobs/entries, audit_logs | Creates, reads and cleans synthetic recovery fixtures; preserve cleanup/idempotency and ensure it remains isolated from production. |
| backend/scripts/backfill-master-question-fingerprints.ts | master_questions, master_question_fingerprints, master_question_fingerprint_meta | Direct Firestore backfill with fingerprint uniqueness and registry completion marker. |
| backend/scripts/bootstrap-admin.ts | Firebase Authentication custom claims | Identity/role migration concern; no Firestore document writes in this script. |
| backend/scripts/bootstrap-reviewer.ts | Firebase Authentication plus role_assignments | Direct role assignment write; preserve actor, idempotency and least-privilege semantics. |
| backend/scripts/seed-categories.ts | categories | Direct idempotent category seed; production-project guard. |
| backend/scripts/seed-master-question-taxonomy.ts | Trusted API: question taxonomy | Uses authenticated API; no direct Firestore writes. |
| backend/scripts/import-master-question-starter-batch.ts | Trusted API: master-question import preview/stage | Uses import API; staged import rows and protected answer keys require migration mapping. |
| backend/src/scripts/r2-smoke-test.ts | R2/object storage | No Firestore collection access; object metadata and lifecycle remain outside PostgreSQL. |
| scripts/inspect-production-runtime.sh and scripts/inspect-production-ops.sh | Read-only GCP/Firebase project, Firestore indexes/backups, Cloud Run inventory | Operational evidence only; no data writes. |
| scripts/production-smoke.sh | Trusted API health, CORS and authenticated profile | Uses a short-lived locally held token; no collection writes. |
| scripts/acceptance-sweep.sh | HTTP/API acceptance checks | No direct Firestore SDK writes. |

The master-question repository source also contains nested master_question_imports/{batchId}/rows/{rowId} and protected_answer_keys/{keyId}, master_questions/{questionId}/versions/{versionId}, answer_keys/{questionId}, and reviews/{reviewId}. Record full parent paths and version binding; do not collapse these names into unrelated global tables.

### Firestore rules path coverage

The rules file includes explicit access rules for: admins; user_roles; users and nested private documents; categories; quizzes and nested questions/answer_keys; quiz_reviews; quiz_moderation; quiz_invitations; quiz_registrations; transactions; quiz_attempts; quiz_answers; quiz_results; leaderboards and nested entries; result_finalization_jobs and nested entries; prize_pools; prize_allocations; payouts; question_bank and nested answer_key; question_taxonomy; master_question_imports and generic nested documents; learn_practice_mistakes; learn_practice_sessions; master_questions and generic nested documents; master_question_fingerprints; master_question_fingerprint_meta; achievements; notifications; reward_funding and generic nested documents; reward_funding_idempotency; reward_payout_private; reward_payouts; reward_refunds; reward_disputes and nested decisions; audit_logs; and the global default-deny catch-all. The rules do not yet provide a complete declarative schema for every collection referenced by the backend; route authorization and Firestore rules must be compared individually during the final access-control migration.

### Existing composite-index inventory

The current firestore.indexes.json declares 19 composite indexes:

- quiz_attempts: quizId + status.
- transactions: quizId + status.
- audit_logs: actorId + createdAt DESC.
- quiz_results: userId + completionStatus + finalized + completedAtMs DESC; userId + completedAtMs DESC; quizId + completionStatus; userId + quizId + completedAtMs DESC. SQL implementation adds quiz/status/id and user/time indexes.
- progression_ledger: uid + createdAt DESC.
- quizzes: visibility + status + createdAtMs DESC + document ID DESC; visibility + status + categoryId + createdAtMs DESC + document ID DESC; visibility + status + difficulty + createdAtMs DESC + document ID DESC; visibility + status + categoryId + difficulty + createdAtMs DESC + document ID DESC; visibility + featuredOnHome + status + createdAtMs DESC; status + visibility + createdAtMs DESC + document ID DESC.
- reward_disputes: quizId + submittedBy + createdAt DESC.
- fairplay_cases: quizId + status.
- master_questions: publicationState + reviewState + taxonomy.topicId.
- learn_content_progress and upshift_learning_progress: uid + status + startedAtMs DESC.

PostgreSQL equivalents must be derived from these actual filter/order combinations and the route source. Do not mechanically create one index per Firestore index; validate with EXPLAIN against representative query plans and data volumes.

### Remaining inventory closure items

The route/source scan is comprehensive for the current tree, but the following evidence is still needed before calling the inventory production-complete: a live Firestore collection-group/document-path census; representative redacted documents or emulator fixtures for each observed collection; all runtime-generated dynamic collection names and feature flags; actual production index build state and rules deployment revision; TTL policies; and reconciliation of any deployed-only or legacy collections. The guarded migration tool can produce a local snapshot and manifest, but production export remains separately approval-gated.

## 4. Cross-cutting data invariants to preserve

- **Identity:** preserve stable user IDs and ownership boundaries; determine whether Firebase UID remains the external principal key.
- **Privacy:** separate public profile data from private PII and payout data. Apply explicit access policies to every relational table and query.
- **Question security:** question prompts/options and correct answer keys remain separately protected; answer keys must not be exposed to participants during an active challenge.
- **Competition integrity:** preserve registration eligibility, one accepted answer per question, server-authoritative timing, idempotent answer replay, deterministic scoring/tie resolution and immutable result history.
- **Governance:** retain reviewer/moderator separation, decision history, appeals/disputes and append-only audit evidence.
- **Financial integrity:** keep integer minor currency units, idempotency keys, explicit lifecycle states, reconciliation and compensating entries. Financial paths remain disabled for real-money production until separately approved.
- **Progression:** preserve append-only ledger entries, ruleset version pinning, processing idempotency, daily caps and milestone award history.
- **Learning:** preserve course/module/lesson ordering, versioning, publish/archive lifecycle, per-user progress, resume position, prerequisite/sequence constraints and practice-session history.
- **Media:** keep binary objects outside the relational database and application VPS; relational rows should store provider/key, ownership, content metadata, checksums and lifecycle state as appropriate.
- **Time:** normalize timestamp semantics deliberately (UTC instants, created/updated times, event times, and deterministic ordering/tie-break keys).

## 5. PostgreSQL design work still required

Before selecting an ORM or writing migrations, produce for each entity/table:
1. canonical primary key and external ID mapping;
2. foreign keys and delete/update behavior;
3. uniqueness constraints and idempotency scopes;
4. nullability, enum/check constraints and validation ownership;
5. indexes matching observed query filters, ordering and pagination;
6. transaction boundaries and concurrency/locking requirements;
7. PII classification, encryption/access policy, retention and deletion behavior;
8. expected row counts, growth, write rate and hot-key/contention risks;
9. export/import mapping, reconciliation checks and rollback strategy.

Do not force every Firestore document into a one-table-per-collection design. Some nested collections may become relational child tables; some denormalized read models may be justified; JSONB should be used only for genuinely flexible payloads with a documented query/index strategy.

## 6. Recommended next implementation sequence

1. Complete a repository-wide collection/path/query inventory, including every route, repository, script, scheduled task and frontend data service.
2. Compare runtime collection references with `firebase-blueprint.json`, `firestore.rules`, `firestore.indexes.json` and any deployed-only collections; close schema drift.
3. Produce entity relationship diagrams and a relational data dictionary for the highest-risk bounded domains first: identity/roles, courses/learning progress, quizzes/questions/answer keys, registrations/attempts/answers/results, governance/audit and financial/reward ledgers.
4. Define repository interfaces and contract tests around transaction-heavy workflows before implementing a PostgreSQL adapter.
5. Choose the database driver/query layer only after schema, transaction and migration requirements are clear.
6. Build a repeatable offline dry-run migration utility with counts, checksums, referential-integrity validation, resumability and redacted reports. Test with synthetic/emulator data before any production data is considered.

## 7. Explicit non-goals

- No VPS provider or plan selection is made here.
- No final PostgreSQL schema, ORM, connection pool, hosting topology or domain is approved here.
- No Firebase Authentication replacement decision is made here.
- No Cloud Run activation or billing enablement is required for the AI Studio test runtime.
- No live data export, migration, dual-write, production deployment or cutover is performed.
- No production payment, payout, reward funding or refund activation is authorized.



## 8. Phase 12 adapter coverage update — 17 December 2026

The initial repository-coverage note above predates the latest Phase 12 engineering work. Current `main` contains nine ordered SQL migrations (`0001`–`0009`) and the following storage boundary status:

| Domain | Contract / service boundary | Firestore adapter | PostgreSQL adapter | Current authority / limitation |
|---|---|---|---|---|
| Learning progress | `LearningStore` | Yes | Yes | Firestore remains live authority; PostgreSQL integration-tested. |
| Progression awards | `ProgressionAwardService` | Yes | Yes | Firestore remains live authority; SQL ledger/cap/idempotency behavior integration-tested. |
| Attempt answer submission | `AttemptAnswerService` | Yes | Yes | Firestore remains live authority; PostgreSQL answer submission tested. Attempt start/finalization remains Firestore-coupled. |
| Result disputes and appeals | `ResultDisputeService` | Yes | Yes | Firestore routes remain authoritative; SQL submission, independent decisions and one-time appeals integration-tested. |
| Result publication | `ResultPublicationRepository` | Existing Firestore workflow remains in route/service path | Yes | PostgreSQL batch publication adapter exists; no production runtime switch or full Firestore/SQL parity cutover. |
| Result governance | `ResultGovernanceRepository` | Existing Firestore workflow remains in route/service path | Yes | PostgreSQL governance adapter exists; authoring/moderation and surrounding lifecycle remain Firestore-coupled. |
| Quiz registrations | `QuizRegistrationRepository` | Existing live registration route remains Firestore-backed | Yes | SQL lifecycle adapter is engineering/test-only; no live registration dual-write or cutover. |

### Acceptance coverage and remaining gaps

- PostgreSQL integration suites are present for attempt-answer submission, disputes, learning progress, progression awards, quiz registration, result governance and result publication. They run against ephemeral PostgreSQL in CI; the owner also confirmed the local registration and reconciliation acceptance runs described in the Phase 12 tracker.
- The registration reconciliation tooling compares Firestore emulator fixtures with isolated PostgreSQL snapshots and exercises clean, drift, missing-on-either-side, duplicate, transaction and timestamp discrepancy scenarios. It is not a production census or a migration importer.
- Remaining Firestore-coupled areas include quiz authoring/review/moderation, attempt start and finalization/scoring, manual progression adjustments/reversals, profile/audit side effects, reward provider verification, payout/private-destination/refund/reconciliation, and some operational/bootstrap scripts. Each requires a domain-specific contract, transaction design, parity tests and a separately reviewed migration plan before it can be called portable.
- The relational model and migration set remain engineering artifacts. No live Firestore data export, PostgreSQL production provisioning, dual-write, authority switch or cutover has occurred or is authorized.


## Phase 12 source-to-relational coverage: high-risk routes — 17 December 2026

The following mapping is derived from the current route source and migrations 0001–0011. “SQL present” means schema or adapter work exists in the repository; it does not imply that the live route uses PostgreSQL.

| Route source | Firestore aggregates referenced | Relational schema / adapter evidence | Classification |
|---|---|---|---|
| attempts.ts | quiz_attempts, quiz_answers, quiz_results, quizzes, users, questions, answer_keys, quiz_registrations, fairplay_cases, reward_challenge_claims, candidates, audit_logs | Migrations 0004–0007 model attempts, answers, results, governance and result disputes; paired adapter covers answer submission only. | Partially paired; start/finalization/scoring/FairPlay/reward qualification remain Firestore-only. |
| results.ts | transactions, quizzes, reward_challenge_claims, quiz_results, quiz_attempts, fairplay_cases, candidates, result_finalization_jobs, users, questions, quiz_answers, answer_keys, audit_logs, leaderboards/entries, prize_allocations | PostgreSQL publication/governance adapters and integration tests; migrations 0005–0007. | PostgreSQL engineering adapters exist; live orchestration remains Firestore-backed. |
| reward-funding.ts | quizzes, users, reward_funding_idempotency, reward_funding, nested payment attempts | Migrations 0010–0011 and PostgresRewardFundingRepository cover reservation, idempotency, checkout completion, exact provider-result verification, atomic funding lifecycle transitions, bounded reconciliation scans and expiring worker claims. | PostgreSQL-only engineering adapter and verification service; live route/provider integration remain Firestore-backed. |
| reward-payouts.ts | reward_payouts, reward_payout_private, quizzes, reward_challenge_claims, reward_funding, users, audit_logs | No matching payout/private-destination migration or PostgreSQL adapter. | Firestore-only. |
| reward-refunds.ts | quizzes, reward_funding, reward_challenge_claims, reward_refunds, nested candidates, audit_logs | No matching refund migration or PostgreSQL adapter. | Firestore-only. |
| reward-governance.ts | quizzes, reward_payouts, reward_refunds, reward_challenge_claims, reward_payout_private; reward_disputes via ResultDisputeService | Migration 0007 and PostgresResultDisputeRepository map the Firestore reward_disputes collection to SQL result_disputes; supported types include RESULT, FAIRPLAY, REWARD_WINNER, PAYOUT, REFUND and CAMPAIGN. | Dispute records are paired; payout/refund obligations and private destination workflows remain Firestore-backed. |
| reward-reconciliation.ts | quizzes, reward_funding, reward_challenge_claims, reward_refunds, reward_payouts | No reward reconciliation tables or PostgreSQL adapter. | Firestore-only. |

Important naming distinction: Firestore stores dispute records in reward_disputes; migration 0007 stores the same repository contract in SQL tables result_disputes and result_dispute_decisions. The SQL table supports all declared dispute types, including reward winner, payout and refund disputes. It does not itself migrate reward_funding, reward_payouts, reward_payout_private or reward_refunds financial obligations.


## Phase 12 reward-funding schema and repository coverage — 17 December 2026

Migration 0010 adds the reward-funding SQL aggregates; migration 0011 adds durable reconciliation worker leases:

- reward_funding: one current funding aggregate per quiz, with creator, provider, integer amount in NGN kobo, state and current attempt.
- reward_funding_attempts: immutable identity and merchant reference per checkout attempt, status, hosted checkout URL and provider reference.
- reward_funding_idempotency: unique SHA-256 idempotency-key hash scoped to the creator and quiz, linked to the reserved attempt.
- Migration 0011 adds a claim token and expiry timestamp to unresolved attempts, plus a partial index for efficient lease expiry/ordering.

PostgresRewardFundingRepository and RewardFundingVerificationService implement reservation, exact idempotent replay, hosted-checkout completion, unknown-outcome lockout, exact provider-result verification, atomic quiz funding-state transition and bounded reconciliation. Reconciliation claims are acquired with FOR UPDATE SKIP LOCKED, committed before provider I/O, and released after processing; five-minute leases expire after worker crashes. Provider I/O remains outside SQL transactions. These are PostgreSQL-only engineering components and are intentionally not wired into reward-funding.ts. No production payment activation is implied.

The shared dispute mapping is also explicit: the Firestore reward_disputes collection is represented by SQL result_disputes / result_dispute_decisions in migration 0007. The type discriminator preserves RESULT, FAIRPLAY, REWARD_WINNER, PAYOUT, REFUND and CAMPAIGN dispute categories. This does not replace the separate financial ledgers for funding, payout, private destination and refund records.



## Phase 12 source-to-schema reconciliation update — 18 December 2026

Migration inventory is now 0001–0016. Migration 0013 adds the following PostgreSQL-only engineering structures; none are production deployed or authoritative:

| SQL table(s) | Source/domain mapping | Purpose and current boundary |
|---|---|---|
| `attempt_start_events` | `quiz_attempts`, `quiz_preview_attempts`; `AttemptStartRepository` | Idempotent audit snapshot for server-issued attempt start, question order, fixed duration and end time. |
| `quiz_attempts.result_finalized_at_ms/score/correct_count`, matching preview timing/finalization columns; `quizzes.scoring_config` | `finalizeAttemptResult`, `AttemptResultFinalizationRepository` | Stores result-finalization marker and deterministic scoring configuration. PostgreSQL adapter persists one `quiz_results` row per submitted attempt. |
| `reward_payouts`, `reward_payout_attempts` | Firestore `reward_payouts`; reward finance domain | Payout obligation/current attempt and provider-attempt history with NGN minor units, status, provider reference and idempotency hash. Confirmed-winner/beneficiary authorization remains a caller responsibility and lacks a complete relational claim/private-destination model. |
| `reward_refunds`, `reward_refund_attempts` | Firestore `reward_refunds`; reward finance domain | Refund obligation/current attempt and provider-attempt history. Reservation verifies the current funding attempt/reference, amount and currency; completed refund marks the funding aggregate `REFUNDED`. |
| `reward_financial_events` | payout/refund provider lifecycle | Append-only deduplicated financial transition evidence; corrections require compensating events. |
| `reward_reconciliation_runs` | reward reconciliation operations | Durable aggregate run status and counters; no PII or provider secrets. |

New repository files: `PostgresAttemptStartRepository`, `PostgresAttemptResultFinalizationRepository`, `PostgresRewardSettlementRepository`, and `PostgresReconciliationObservabilityRepository`, with real-PostgreSQL integration tests registered in `backend/package.json`.

**Adapter classification:** attempt start, answer submission and score/result persistence now have PostgreSQL engineering adapters, but the complete Firestore finalization orchestration is not yet paired: reward qualifier/claim reservation, FairPlay case creation, member progression and audit side effects still require extraction and contract parity. Reward payout/refund ledgers now have PostgreSQL repositories but remain isolated; provider calls, signed webhooks, winner claim verification and private beneficiary/KYC storage remain Firestore or unimplemented. Existing Firestore routes remain live authority. This table is a source-code inventory, not evidence of a complete production Firestore census or a production data migration.



### Reconciliation operator tooling correction — 18 December 2026

The PostgreSQL reconciliation snapshot is available through `backend/scripts/postgres-reconciliation-report.ts` (`npm run ops:postgres-reconciliation`). It is a read-only, guarded CLI for test/staging/migration/sandbox database names. It reports aggregate counts and recent run outcomes without exposing provider credentials or beneficiary data. The route-level operational view remains Firestore-backed until a separately approved PostgreSQL runtime transition.


### Migration 0016 — payout beneficiary identity (19 December 2026)

Migration 0016 adds `reward_payouts.beneficiary_user_id`, backfills existing engineering rows from `winner_user_id`, requires the field, and enforces `beneficiary_user_id = winner_user_id` with a database CHECK constraint. The PostgreSQL payout repository requires both values, rejects a mismatch, and checks that idempotency replays retain the same confirmed-winner/beneficiary binding. This remains an isolated engineering adapter; Firestore is still the live authority and the migration has not been applied to a production database.

### Migrations 0017–0019 & Definitive Domain Parity Matrix (25 December 2026)

Migration inventory is now **0001–0019**. All migrations remain isolated engineering schema; Firestore remains the sole production authority.

- **Migration 0017 (`0017_quiz_sponsors.sql`):** Adds `quiz_sponsors` (unique display order `0..9`, HTTPS logo/website checks, R2 `sponsor-logos/...` path validation) paired with `PostgresQuizSponsorRepository`.
- **Migration 0018 (`0018_instant_competition_and_reward_settlement_parity.sql`):**
  - Adds `quizzes` instant-competition columns (`competition_mode`, `review_mode`, `winner_policy`, `instant_competition`) and `member_attempt_progress.quizzes_won`.
  - Adds immutable `quiz_competition_winners` (single winner per quiz via `PRIMARY KEY (quiz_id)` + `BEFORE UPDATE OR DELETE` trigger) and append-only `instant_competition_audit_events`.
  - Adds `reward_payout_private_destinations` mirroring Firestore `reward_payout_private/{quizId}` (opaque `TRANSACTPAY` recipient reference + SHA-256 fingerprint only; rejects raw bank account numbers).
  - Adds append-only `reward_provider_webhooks` (`signature_verified = true` check constraint + immutability trigger) and expands `reward_financial_events.subsystem` to include `FUNDING`, `PAYOUT` and `REFUND`.

#### Definitive Domain-by-Domain PostgreSQL Parity Matrix

| Domain | Firestore Collections | SQL Migrations | Repository / Service | Parity Classification |
|---|---|---|---|---|
| Migration staging | Raw JSONL snapshots | `0001` | `firestore-migration-staging.ts` | PostgreSQL-only staging harness |
| Learning progress (UpShift) | `upshift_learning_progress` | `0002` | `LearningStore` + Firestore/Postgres repos | **Paired adapter** (Firestore live) |
| Progression award processing | `progression_accounts`, `progression_ledger`, `progression_milestones`, `progression_processed_events`, `progression_daily_totals`, `progression_jobs` | `0003` | `ProgressionAwardService` + Firestore/Postgres repos | **Paired adapter** (Firestore live; ruleset CRUD/adjustments Firestore-only) |
| Attempt start & answers | `quiz_attempts`, `quiz_answers`, `quiz_preview_attempts`, `quiz_preview_answers` | `0004`, `0012`, `0013` | `AttemptStartRepository`, `AttemptAnswerService` + Firestore/Postgres repos | **Paired adapter** (Firestore live) |
| Attempt result finalization, FairPlay & instant winner | `quiz_results`, `fairplay_cases`, `audit_logs`, `reward_challenge_claims`, `quiz_competition_winners`, `users` | `0004`, `0005`, `0013`, `0014`, `0015`, `0018` | `AttemptResultFinalizationRepository` + `PostgresAttemptResultFinalizationRepository` | **PostgreSQL parity adapter** (rejects admin preview, atomic instant winner, FairPlay, progression & reward claims; Firestore live) |
| Result publication & governance | `leaderboards`, `result_finalization_jobs`, `prize_allocations` | `0005`, `0006` | `ResultPublicationService`, `ResultGovernanceService` + Postgres repos | **PostgreSQL engineering adapter** (Firestore live) |
| FairPlay disputes & appeals | `reward_disputes`, nested `decisions` | `0007` | `ResultDisputeService` + Firestore/Postgres repos | **Paired adapter** (Firestore live) |
| Quiz registrations | `quiz_registrations`, `quiz_invitations`, `audit_logs` | `0008`, `0009` | `QuizRegistrationService` + Postgres repo + reconciliation CLI | **PostgreSQL engineering adapter** (Firestore live) |
| Reward funding & reconciliation leases | `reward_funding`, `reward_funding_idempotency`, nested `attempts` | `0010`, `0011` | `RewardFundingVerificationService` + `PostgresRewardFundingRepository` | **PostgreSQL engineering adapter** (Firestore live; live money disabled) |
| Reward payouts, private destinations, refunds & webhooks | `reward_payouts`, `reward_payout_private`, `reward_refunds` | `0013`, `0016`, `0018` | `PostgresRewardSettlementRepository`, `PostgresReconciliationObservabilityRepository` | **PostgreSQL engineering adapter** (beneficiary binding, private ref isolation, fail-closed webhook dedupe; Firestore live; live money disabled) |
| Challenge sponsors | `quizzes.sponsors`, `sponsor_logo_uploads` | `0017` | `PostgresQuizSponsorRepository` | **PostgreSQL engineering adapter** (Firestore live; binaries in R2) |
| Identity, roles, categories, quiz authoring, Learn Studio, Master Question Library, notifications | `users`, `user_roles`, `role_assignments`, `user_handles`, `account_security_*`, `categories`, `quizzes`, `quiz_reviews`, `learn_*`, `master_questions*`, `question_*`, `notifications` | Not yet extracted | Firestore routes / stores | **Firestore-only** (extraction required before any full-app cutover) |


- **Migration 0019 (`0019_fix_competition_winner_qualification_reason.sql`):** forward-only correction of the `quiz_competition_winners.qualification_reason` CHECK constraint. Migration 0018 remains unchanged to preserve checksums on databases where it may already have been recorded. The corrected constraint accepts only `FIRST_PERFECT_COMPLETION`; a real-PostgreSQL integration test verifies the default insert and rejects the historical misspelling.
