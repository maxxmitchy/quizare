# Quizare PostgreSQL Migration — Initial Data Dictionary and Inventory

**Status:** IN PROGRESS — source inventory only; no PostgreSQL schema or migration approved.  
**Baseline:** `main`, 16 December 2026.  
**Purpose:** establish a traceable starting point for the future dedicated VPS + PostgreSQL architecture without assuming Firestore can be replaced mechanically.

## Decision and safety boundary

The current test runtime remains Google AI Studio. PostgreSQL is the owner-preferred target for the future dedicated environment, but schema design and migration tooling must follow a complete source and data inventory. No production export, write, dual-write, schema conversion, database provisioning or cutover is authorized by this document.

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
| `/quiz_registrations/{registrationId}` | QuizRegistration | id, quizId, userId, paymentStatus, transactionId, createdAt | id, quizId, userId, paymentStatus, createdAt | Participant registrations. |
| `/quiz_attempts/{attemptId}` | QuizAttempt | id, quizId, userId, status, focusLossCount, startedAt, updatedAt | id, quizId, userId, status, focusLossCount, startedAt, updatedAt | Live competition sessions and FairPlay signals. |
| `/quiz_answers/{answerId}` | QuizAnswer | id, quizId, attemptId, questionId, userId, selectedOptionIndex, responseMs, submittedAt | id, quizId, attemptId, questionId, userId, selectedOptionIndex, responseMs, submittedAt | Immutable participant answer submissions. |
| `/quiz_results/{resultId}` | QuizResult | id, quizId, userId, score, rank, finalized, createdAt | id, quizId, userId, score, rank, finalized, createdAt | Final verified participant scores. |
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
| `reward_disputes` | Not yet catalogued | — | — | Reward challenge disputes and review state. Reward governance route. |
| `reward_payouts` | Not yet catalogued | — | — | Reward payout lifecycle. Reward governance/payout routes; distinct from legacy payouts path. |
| `reward_refunds` | Not yet catalogued | — | — | Reward refund lifecycle. Reward governance/refund routes. |
| `reward_challenge_claims` | Not yet catalogued | — | — | Winner claim, qualification and promotion state. Attempt/result/reward routes; transactional invariants. |
| `reward_payout_private` | Not yet catalogued | — | — | Restricted payout destination/details. Sensitive; exact field schema and retention must be reviewed before migration. |
| `fairplay_cases` | Not yet catalogued | — | — | FairPlay investigation and human decision records. Attempt/results routes; preserve evidence, actor and decision history. |

Additional nested collection names observed include `versions`, `answer_keys`, `decisions`, `candidates`, `attempts` and `questions`. These names are context-dependent and must be recorded with their parent document path; do not model them as global tables solely from their collection name.

## 3. Cross-cutting data invariants to preserve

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

## 4. PostgreSQL design work still required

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

## 5. Recommended next implementation sequence

1. Complete a repository-wide collection/path/query inventory, including every route, repository, script, scheduled task and frontend data service.
2. Compare runtime collection references with `firebase-blueprint.json`, `firestore.rules`, `firestore.indexes.json` and any deployed-only collections; close schema drift.
3. Produce entity relationship diagrams and a relational data dictionary for the highest-risk bounded domains first: identity/roles, courses/learning progress, quizzes/questions/answer keys, registrations/attempts/answers/results, governance/audit and financial/reward ledgers.
4. Define repository interfaces and contract tests around transaction-heavy workflows before implementing a PostgreSQL adapter.
5. Choose the database driver/query layer only after schema, transaction and migration requirements are clear.
6. Build a repeatable offline dry-run migration utility with counts, checksums, referential-integrity validation, resumability and redacted reports. Test with synthetic/emulator data before any production data is considered.

## 6. Explicit non-goals

- No VPS provider or plan selection is made here.
- No final PostgreSQL schema, ORM, connection pool, hosting topology or domain is approved here.
- No Firebase Authentication replacement decision is made here.
- No Cloud Run activation or billing enablement is required for the AI Studio test runtime.
- No live data export, migration, dual-write, production deployment or cutover is performed.
- No production payment, payout, reward funding or refund activation is authorized.

