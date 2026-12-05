# UPSHIFT Account Data Lifecycle — Inventory and Implementation Specification

**Document ID:** UPSHIFT-DATA-001  
**Status:** Engineering specification; retention periods and legally retained records require privacy/legal review before production activation  
**Date:** 2 December 2026  
**Repository:** maxxmitchy/quizare  
**Baseline:** `b8aacba1be4e2945c88be508158da6df901aa04f`

## 1. Purpose and non-negotiable principles

This document defines how UPSHIFT and the existing QUIZARE account platform should export, delete, retain and protect account data. It is an implementation specification, not a legal opinion or a claim of compliance.

Principles:

1. **User control:** an authenticated account holder can request a portable export and request account deletion without contacting support for an ordinary case.
2. **No false promise of instant erasure:** deletion is a durable, observable workflow across Firebase Authentication, Firestore, and any future object storage or connected processors.
3. **Fail closed:** once a deletion request is accepted, block new sign-in/session use and private writes while the deletion operation is pending. A failed cross-system step must remain visible and retryable.
4. **Preserve platform integrity:** do not delete or rewrite shared competition records, another user's data, official financial ledgers, dispute evidence, moderation decisions or audit records merely because one participant requests deletion.
5. **Minimise retained identity:** where a record must remain for a documented legal, financial, security, fraud-prevention or competition-integrity purpose, retain the minimum fields and pseudonymise the account reference where possible.
6. **Export is not a database dump:** never expose other users' information, answer keys, private bank details, provider credentials, internal security metadata or privileged moderation material.
7. **No arbitrary retention durations:** every category needs a stated purpose, owner, legal basis/contractual requirement, retention trigger and approved duration. Do not invent a number of years in code.
8. **Provenance and auditability:** export and deletion operations have stable IDs, timestamps, state transitions, idempotency and minimal operational audit records.
9. **Backups:** logical deletion does not instantly erase immutable backups. Backup expiry, restoration safeguards and post-restore deletion replay must be documented and tested before claiming full erasure.
10. **No production rollout until review:** legal/privacy review, processor inventory, retention schedule and operational runbook are release gates.

## 2. Verified current architecture and data inventory

The inventory below was derived from the current `main` branch after PR #8 merge. It is an engineering inventory, not yet a complete data-processing register. New code must extend it when new collections, processors or file stores are added.

### 2.1 Identity, profile and access control

| Data location | Current purpose / likely personal data | Export | Deletion treatment |
|---|---|---|---|
| `users/{uid}` | Public/member profile, email/phone and profile fields; includes operational counters and possible suspension fields | Export user-visible profile fields; exclude internal security fields | Delete or anonymise after dependencies are handled; preserve no unnecessary public profile |
| `users/{uid}/private/*` | Private profile subcollection permitted by Firestore rules | Export owner-visible records | Recursively enumerate and delete |
| `user_handles/{handle}` | Handle-to-UID reservation | Include handle in profile export, not internal mapping metadata | Delete only if mapping still points to the deleting UID |
| `user_roles/{uid}`, `admins/{uid}`, `role_assignments/{uid}` | Privileged access/role assignments | Export non-sensitive role history only where appropriate | Require administrator-role transfer/revocation workflow; never allow self-service deletion to strand the last administrator |
| `account_security_states/{uid}`, `account_security_operations/{operationId}` | Suspension/reinstatement state and cross-system operation history | Do not expose operational internals in ordinary export | Preserve minimal security/audit record for approved period; remove account-linked operational data when no longer required |

### 2.2 UPSHIFT Advancement

| Collection | Ownership key / contents | Export | Deletion |
|---|---|---|---|
| `advancement_profiles/{uid}` | UID-keyed private professional profile, skills, interests, ambitions and preferences | Include complete owner record | Delete |
| `advancement_goals` | Owner-scoped goal records | Include owner's records | Delete by owner UID |
| `advancement_plans` | Owner-scoped plans and approval state | Include owner's records | Delete by owner UID |
| `advancement_actions` | Owner-scoped actions and evidence references | Include owner's records and provenance | Delete records; separately handle referenced files if/when a file store is added |
| `advancement_milestones` | Owner-scoped milestone records | Include owner's records | Delete by owner UID |

The repository currently stores these five collections in `backend/src/repositories/advancement-store.ts`. Deletion must use owner filters and must not infer ownership from document IDs alone.

### 2.3 QUIZARE participation and learning history

| Collection / record | Ownership and sensitivity | Export / deletion treatment |
|---|---|---|
| `quiz_registrations` | `userId` identifies participant; includes payment/registration state | Export the user's own registration details with payment references appropriately masked; retain only legally/financially required ledger fields, otherwise delete/anonymise |
| `quiz_attempts` | `userId` identifies participant; includes timing, status and focus-loss metadata | Export own attempt history, subject to integrity restrictions; preserve official competition outcomes only in minimised/pseudonymised form where required |
| `quiz_answers` | Linked to attempts and participant; contains submitted answers | Export own submissions where allowed; delete or irreversibly anonymise after any required appeal/integrity window |
| `quiz_results` | `userId` identifies participant; completion, verification and score | Export own results; do not erase official contest accounting or alter other participants' ranks. Use a documented anonymisation/pseudonymisation path where retention is justified |
| `fairplay_cases` | Participant/attempt-linked integrity case | Export only the user's own statement/status where appropriate; retain restricted evidence/decision only for documented integrity/dispute period, then delete or anonymise |
| `notifications` | `userId` identifies recipient | Export user-visible notification history where useful; delete |
| `achievements` | User-linked achievement records; exact ownership schema needs confirmation | Include only verified owner records; delete or anonymise according to competition-history policy |
| `progression_accounts`, `progression_ledger`, `progression_milestones` | UID-keyed totals, award ledger and milestones | Export personal progression history; preserve competition accounting integrity using pseudonymous references where required |
| `progression_daily_totals`, `progression_processed_events` | Some document IDs encode UID and event identity | Identify by authoritative fields and deterministic ID rules; delete or anonymise after reconciliation, never rely only on a string-prefix guess |
| `leaderboards`, `prize_allocations` | Shared/aggregated competition results and winner allocation | Do not delete the shared document because one user requests deletion. Retain the minimum official record; anonymise the public identity where policy permits and preserve award/payable obligations |

### 2.4 Creator, contributor and governance records

| Collection / records | Treatment |
|---|---|
| `quizzes/{quizId}` and its `questions` / `answer_keys` subcollections | A quiz can be shared, published, attempted or relied on by other users. Do not cascade-delete a quiz solely because its creator deletes their account. Transfer ownership to an authorised custodian or unpublish/archive it under a reviewed policy. Never expose answer keys in export. |
| `quiz_reviews`, `quiz_moderation`, `quiz_invitations` | Shared workflow records. Preserve moderation/competition history; remove or pseudonymise the account's personal attribution only where permitted and safe. |
| `question_bank` and nested `answer_key` | Contributor-authored educational content may be reused by the platform and other learners. Determine licence/consent at submission; preserve canonical content only under that licence, and remove profile attribution or delete content if no valid licence exists. Never include protected answer-key material in a general account export. |
| `master_questions` and nested `reviews` / `versions`; `master_question_imports`; fingerprints and taxonomy | Shared question-governance data, not automatically user-owned. Preserve approved question-bank integrity; remove unnecessary submitter identity or retain restricted provenance only under the approved governance policy. |
| `categories`, `category_proposals` | Category proposals may contain `proposedBy`. Export the user's proposal text/status; preserve adopted shared categories; delete or pseudonymise unadopted proposal attribution according to policy. |
| `reward_disputes` and nested `decisions` | User-submitted dispute statements and appeal history. Export the user's own submissions/decisions, excluding reviewer private notes and third-party personal data. Keep open disputes and required evidence under restricted access until resolved and any approved retention period expires. |
| `audit_logs` | Actor/action/target operational history. Not a user-owned document store. Do not expose internal security logs wholesale. Preserve minimum audit evidence for an approved period; pseudonymise actor references when feasible. |

### 2.5 Financial and payout records

Collections include `transactions`, `reward_funding` and nested `attempts`, `reward_funding_idempotency`, `reward_challenge_claims` and nested `candidates`, `reward_payout_private`, `reward_payouts`, `reward_refunds`, `prize_allocations`, and legacy `payouts` / `prize_pools`.

These records may be required to reconcile payments, refunds, chargebacks, tax/accounting, fraud, disputes and outstanding payout obligations. They must not be indiscriminately deleted by a generic account cascade.

- Export the account holder's own payment and reward history, with full bank account numbers, secrets, provider payloads and other sensitive fields excluded or masked.
- A winner's unpaid or disputed reward, pending refund, chargeback, payout or other unresolved financial obligation blocks final account deletion until the obligation is resolved or a reviewed process transfers the obligation and records the decision.
- Remove raw beneficiary/bank details as soon as no longer necessary under provider, legal and operational requirements. Keep only masked references and the minimum ledger/audit evidence required.
- Keep authoritative financial amounts, provider references, state transitions and idempotency evidence for the approved financial retention period. Pseudonymise personal identifiers where legally permissible.
- Do not make an export endpoint a way to retrieve another participant's funding, payout or bank data.

### 2.6 Storage and external processors

The repository now configures Firebase Storage rules with a default-deny browser boundary and implements a provider-neutral private object storage layer with Firebase Admin and Cloudflare R2 adapters. Authenticated UPSHIFT attachment routes persist `upshift_artifact_files` metadata and proxy bounded upload/download/delete operations through the trusted API. This is a first-party file store foundation; production provider credentials, private-bucket/IAM verification, malware-scanning policy, orphan reconciliation and full live-provider validation remain release gates.

Before adding uploads or AI/connected processors, record:
- provider and region;
- data categories and purpose;
- controller/processor role and contract;
- access and encryption controls;
- export mechanism;
- deletion API and deletion confirmation;
- provider backup/retention behaviour;
- subprocessors and cross-border transfers;
- failure/retry and evidence of completion.

Do not assume deleting a Firestore reference deletes an external object or processor copy.

### 2.7 Platform-wide, preview and operational collections

The following collections also exist in the Firestore rules and/or backend route code. They are not automatically part of an individual user's export or deletion cascade:

| Collection | Classification | Account lifecycle handling |
|---|---|---|
| `admins`, `user_roles`, `role_assignments` | Privileged identity/role state | Treat as access-control dependencies; transfer/revoke through controlled admin workflow |
| `categories`, `question_taxonomy` | Shared reference data | Never delete because one proposer/account is deleted |
| `quiz_preview_attempts`, `quiz_preview_answers` | Privileged preview/testing records | Exclude from ordinary participant export; inspect ownership and operational need before cleanup |
| `quiz_reviews`, `quiz_moderation`, `quiz_invitations` | Shared competition workflow | Preserve official decisions/invitations as required; remove or pseudonymise account attribution only under an approved policy |
| `leaderboards`, `prize_pools`, `payouts` | Shared competition and financial outputs | Preserve authoritative records; never delete whole documents as a side effect of one account request |
| `master_question_fingerprints`, `master_question_fingerprint_meta` | Deduplication/index metadata | Shared system data; no direct user export; remove only through canonical content-governance cleanup |
| `progression_config`, `progression_rulesets`, `progression_jobs`, `assessment_periods` | Global configuration and operational processing | Exclude from user export; preserve system history and configuration provenance |
| `progression_daily_totals`, `progression_processed_events` | User-linked aggregate/idempotency data | Export only meaningful user-facing aggregates; delete or anonymise by verified UID field after reconciliation |
| `reward_funding_idempotency` | Payment idempotency/anti-duplicate control | Exclude from export; retain only for the approved payment reconciliation/duplicate-prevention period |
| `account_security_states`, `account_security_operations` | Security operation state | Exclude from ordinary export; preserve minimal restricted audit state for approved period |
| `audit_logs` | Cross-account operational/security audit | Not a user-owned collection; do not bulk-export or cascade-delete |

Collection names are not enough to establish ownership. For every query and nested collection, implementation must verify the document's authoritative UID field and its relationship to the account. In particular, preview collections, invitations, achievements, transaction records, reward claims, nested payment attempts and payout documents need schema-level review before being included in a destructive operation.

## 3. Account export contract

### 3.1 User experience

- Authenticated user requests an export from account/privacy controls.
- Require recent authentication for sensitive export retrieval.
- Create a durable export job with a random opaque ID and a bounded, short-lived download capability.
- Show queued, processing, ready, expired and failed states.
- Notify the user when ready; do not email the archive as an attachment.
- Expire the download capability and delete the generated archive after a configured short operational window.
- Rate-limit requests and prevent concurrent unbounded exports.

### 3.2 Archive format

Use a versioned ZIP containing:
- `manifest.json`: export schema version, generated timestamp, account reference, included categories, exclusions and known limitations.
- One JSON file per domain/category (profile, advancement, quiz participation, progression, disputes, notifications, achievements, payment history).
- Human-readable CSV only where it materially improves portability; JSON remains the lossless source.
- A README explaining field names, timestamps, provenance and excluded records.

Export only records whose owner relationship has been verified server-side. Never export:
- other users' records or personal information;
- quiz answer keys, unpublished question-bank secrets or moderation-only content;
- provider credentials, authentication tokens, internal security state or raw bank details;
- internal audit trails that reveal other actors or security controls;
- data that the account holder has no right to access.

Use explicit per-domain serializers and allowlists. Never serialise raw Firestore documents directly into a downloadable archive.

### 3.3 Snapshot consistency and scale

- Use bounded, paginated reads and record export job start/end times.
- Include per-domain record counts and report partial failure; do not label an incomplete archive complete.
- Where a consistent point-in-time snapshot is not supported, document that the export is a best-effort snapshot across the stated interval.
- Do not use an unbounded query or a single Firestore batch for an account with large history.
- Do not include data created after deletion has been accepted unless the deletion workflow explicitly requires it for reconciliation.

## 4. Account deletion contract

### 4.1 States

Recommended durable state machine:

`REQUESTED → BLOCKING_ACCESS → BLOCKED → RECONCILING_DEPENDENCIES → DELETING_DATA → DELETING_AUTH_IDENTITY → COMPLETED`

Failure states are explicit and retryable: `BLOCK_FAILED`, `DEPENDENCY_REVIEW_REQUIRED`, `DATA_DELETE_FAILED`, `AUTH_DELETE_FAILED`, `RECONCILIATION_REQUIRED`.

- Every operation has a random operation ID, actor UID, timestamps, idempotency key, progress cursor and bounded error classification.
- The account is disabled and refresh tokens revoked before destructive work begins. New private writes and sessions remain blocked.
- Use a durable tombstone/operation record outside the account's own profile so progress survives profile deletion.
- Do not delete the tombstone until the approved operational/audit period expires.
- Repeated requests resume the same pending operation; they must not create duplicate deletion jobs.
- Cross-system work is a saga, not a pretend atomic Firestore/Auth transaction.

### 4.2 Preflight blockers

Before deleting data:
- Confirm the requester owns the authenticated account and has recently reauthenticated.
- Prevent self-service deletion of the last administrator; require a separate role-transfer/revocation process.
- Detect creator-owned published quizzes, assigned reviewer/moderator roles, active attempts, open disputes/appeals, pending refunds, chargebacks, unpaid rewards and pending payouts.
- For each dependency, apply a documented action: transfer, close, settle, preserve with pseudonymised attribution, or require manual review.
- Do not silently delete or transfer a quiz, question set, reward, payment or dispute.
- Provide the user a clear list of blockers and the action required before the request can proceed.

### 4.3 Deletion phases

1. Create a durable deletion operation and place the account into a fail-closed deletion-pending state.
2. Disable Firebase Auth account and revoke refresh tokens; invalidate private API access.
3. Resolve or transfer shared responsibilities and financial obligations.
4. Export data if the user explicitly requested it before deletion; never make export a hidden prerequisite.
5. Delete direct owner-scoped private data in bounded, resumable pages, including nested subcollections using recursive deletion where appropriate.
6. Remove user handle mappings only when they still belong to the UID.
7. Remove or anonymise personal identifiers in shared records according to category-specific policy; preserve official competition/financial integrity.
8. Delete external objects and instruct connected processors to erase data where supported; record confirmations or outstanding limitations.
9. Delete the Firebase Auth identity after data and dependencies are reconciled.
10. Verify absence of in-scope personal records using an independent post-delete audit query.
11. Mark the operation complete and provide a completion summary, including any categories retained under an approved exception and their scheduled review/expiry.

### 4.4 Data integrity rules

- Do not delete a quiz because its creator deletes their account; transfer/archive/unpublish through a controlled workflow.
- Do not erase financial records required to substantiate a payment, refund, chargeback or payout.
- Do not remove another user's attempt, answer, dispute, profile or audit record.
- Do not alter official scoring or leaderboard outcomes as a side effect of deletion.
- Do not retain full identity in an audit log merely because the UID is convenient. Use a separate pseudonymous subject reference where feasible.
- Never use a broad collection wipe or query without a verified owner field and explicit allowlisted collection contract.

## 5. Retention policy framework

Retention periods must be approved by privacy/legal review against the Nigeria Data Protection Act 2023, applicable tax/accounting/payment-provider terms, contractual dispute windows, fraud/security needs and any other relevant jurisdiction where users are served.

| Category | Purpose | Retention trigger | Required policy decision |
|---|---|---|---|
| Profile and Advancement private records | Deliver requested service | Account deletion completion | Delete promptly after completed request, subject to legal hold |
| Drafts and user-generated private artifacts | User work and export | Account deletion or user deletion | Delete promptly; external copies need provider confirmation |
| Quiz answers and attempt telemetry | Scoring, fairness, appeals | Competition close/finalisation | Define appeal/integrity period; then delete or anonymise |
| Verified results and leaderboard entries | Competition history and prize integrity | Final result / award settlement | Define minimum public/official record and anonymisation approach |
| Payments, refunds, payouts and bank beneficiary data | Financial reconciliation, legal/accounting obligations | Transaction settlement and statutory/contractual trigger | Legal/finance must set separate periods for ledgers vs raw bank data |
| Disputes and fair-play evidence | Resolve disputes and prevent abuse | Case closure / appeal end | Define case retention and evidence access controls |
| Security and audit logs | Security, incident investigation and accountability | Event creation / incident closure | Define limited retention; pseudonymise subject references |
| Export archives | User portability | Archive generation | Short expiry; delete archive and revoke download capability |
| Deletion tombstones | Prevent resurrection and prove completion | Deletion completion | Retain minimal pseudonymous operation evidence for approved period |
| Backups | Disaster recovery | Backup creation | Define expiry and post-restore deletion replay |

No exact duration should be hardcoded until the policy register has approved values and owners. Build retention configuration so category-specific periods can be changed without code rewrites.

## 6. Security and operational controls

- Reuse the canonical Firebase Auth UID; never accept a client-supplied UID as the subject.
- Use recent-authentication checks for export download and deletion confirmation.
- Require CSRF/origin controls already applied by the API and apply rate limits to job creation/status/download endpoints.
- Store exports outside public hosting, encrypted at rest, with owner-bound access and short-lived signed downloads.
- Avoid logging exported content, bank data, tokens, raw provider payloads or full deletion error payloads.
- Use least-privilege service identities for Auth, Firestore and any future object storage.
- Record only minimal operation metadata in audit logs.
- A deletion-pending account must not be able to create new private data or resume a session.
- Make workers idempotent, page-bounded and observable; use leases/heartbeats so abandoned jobs can be recovered.
- On backup restore, replay deletion tombstones before restoring user-facing access.

## 7. Test plan and release gates

### Domain tests
- Every state transition, invalid transition and retry.
- Same idempotency key resumes the same operation.
- Failure at each cross-system boundary leaves account blocked and operation recoverable.
- Export allowlists exclude secrets, answer keys, third-party personal data and raw bank details.
- Deletion blockers cover admin role, creator-owned quiz, open dispute, pending payout/refund and active attempt.
- Pseudonymisation never changes official amounts, score calculations or winner identity needed to settle an obligation.

### Emulator/integration tests
- Owner-only export across every user-owned collection.
- Cross-user records never enter another user's export.
- Recursive subcollection deletion and pagination beyond one batch/page.
- Handle deletion does not remove another user's mapping.
- A deleted account cannot write private data or access protected routes.
- Retry after Auth disable, Firestore delete, or Auth identity delete failure.
- Shared quiz, results, prize allocation and financial ledger remain intact when a participant is deleted.
- Backup restore replays deletion tombstones before access is restored.

### Release gates
1. Complete collection/field inventory and identify every external processor.
2. Approve retention schedule and legal-hold exceptions.
3. Implement export serializers and tests.
4. Implement deletion preflight, durable saga and recursive owner-scoped deletion.
5. Implement anonymisation/transfer for shared records and settlement blockers for financial records.
6. Implement retention workers and backup-restore replay.
7. Complete privacy/security review and operational runbook.
8. Run full CI, rules, authz, recovery and browser suites on the release head.
9. Enable for a small controlled cohort before general availability.

## 8. Known gaps requiring resolution before code is declared complete

- Confirm exact ownership fields and query/index strategy for `achievements`, `quiz_answers`, `fairplay_cases`, `transactions`, `reward_challenge_claims`, `reward_funding` nested attempts, `prize_allocations`, `progression_daily_totals` and `progression_processed_events`.
- Determine all profile fields and sensitive fields in `users/{uid}` and private subcollections.
- Decide the legal/contractual retention periods and legal-hold workflow.
- Define contributor licences and account-deletion treatment for authored quizzes and question-bank content.
- Confirm whether any production bucket, third-party file store, analytics provider, email provider or AI processor exists outside this repository's visible configuration.
- Define public leaderboard identity handling after account deletion.
- Decide whether an unresolved financial obligation blocks deletion or is transferred under a documented process.
- Confirm last-administrator and role-holder transfer procedure.

Until these are resolved, the system must not advertise complete account erasure or a fixed retention schedule.


## 11.1 Export projection implementation boundary

The first implementation slice adds a pure, version-1 allowlisted projection in `backend/src/domain/account-data-export.ts`, with focused privacy tests. It independently checks each record's authoritative owner field before including it. The projection covers the user profile, Advancement records, quiz registrations/attempts/answers/results, progression account/ledger/milestones, actor-scoped account activity, and dispute submissions.

The projection intentionally excludes role/admin claims, private profile subcollections, provider transaction identifiers, answer keys/correct-option indices, moderation/FairPlay internals, reviewer decision notes, evidence-storage references, raw payout beneficiary data, provider payloads, and unknown object fields. Firestore timestamps are normalised to ISO strings. Known Advancement nested structures are projected field-by-field rather than copied wholesale.

This is a serializer/projection only: no endpoint, job runner, archive storage, download URL, or account export operation is activated yet. Before enabling an endpoint, the integration must wire complete paginated UID-scoped reads, reconcile any additional user-owned collections (including any private profile data that is legally exportable), test real Firestore document shapes, and provide a durable delivery/expiry mechanism. A projection test passing is not proof that the repository's entire personal-data inventory has been exported.


## 11.2 Bounded Firestore export loader implementation

The current loader is implemented in `backend/src/repositories/account-data-export-store.ts`. It accepts the canonical authenticated UID and identity supplied by its trusted caller, uses an injected reader boundary, and returns the source consumed by the version-1 allowlisted projection.

The adapter reads `users/{uid}`, `advancement_profiles/{uid}` and `progression_accounts/{uid}` by document ID. It queries these collections using the listed owner field and document-ID ordering:

| Collection | Owner field |
|---|---|
| `advancement_goals`, `advancement_plans`, `advancement_actions`, `advancement_milestones` | `uid` |
| `quiz_registrations`, `quiz_attempts`, `quiz_answers`, `quiz_results` | `userId` |
| `progression_ledger`, `progression_milestones` | `uid` |
| `audit_logs` | `actorId` |
| `reward_disputes` | `submittedBy` |
| `notifications` | `userId` |

Default page size is 250 (maximum 500); default page limit is 100 per collection (maximum 1,000). The reader uses a document-ID cursor and the store follows every continuation. A full final page is followed by an empty probe, avoiding ambiguity when the total record count is an exact multiple of the page size. Invalid pages/cursors, duplicate IDs, owner mismatches, read errors and page-limit exhaustion fail the whole load; no partial source is returned.

The loader does not query FairPlay cases, quiz-preview records, quiz/question content, answer keys, role/security collections, private payout data, provider payloads or shared/platform-wide records. Notifications are now included through an owner-scoped `userId` query and a field allowlist; notification delivery metadata and unrelated recipient records are excluded. Other exclusions remain intentional pending privacy, ownership, licensing and financial reconciliation.

**Consistency limitation:** each collection is paginated independently. Firestore reads across these collections are not a single transaction or point-in-time snapshot. Concurrent writes during a long export can therefore cause the resulting source to represent slightly different collection moments. The current loader must not be described as snapshot-consistent or a complete export. A future archive job should record generation metadata and decide whether a quiescence/versioning strategy is required for the product's portability guarantees.

## 11.3 Deletion preflight domain implementation boundary

The pure evaluator in `backend/src/domain/account-deletion-preflight.ts` converts trusted evidence into `READY`, `BLOCKED` or `REVIEW_REQUIRED`. It treats unknown or invalid counts as review requirements, blocks unauthenticated or non-recently-reauthenticated requests, protects the last administrator, requires governance-role transfer review, preserves creator-owned shared content for review, blocks active attempts/open disputes and unresolved financial obligations, and requires complete private-data/external-processor/legal-hold evidence.

This evaluator performs no Firestore reads and no mutations. A read-only Firestore/Auth evidence adapter is now implemented in `backend/src/repositories/account-deletion-preflight-store.ts`; it is described in section 11.4. The evaluator and adapter must distinguish a verified zero from a failed/incomplete query. They must never map query errors, missing indexes, truncated result sets or unknown statuses to zero. The evaluator's `READY` branch is not permission to delete unless every evidence field came from a trusted, complete assessment tied to the same authenticated UID and current account state.

No account blocking, deletion saga, recursive deletion, Firebase Auth deletion, shared-content transfer, archive generation or retention worker is enabled. The adapter deliberately reports incomplete private-data/external-processor/legal-hold evidence and unknown financial counts, so it does not establish deletion readiness. Cross-system deletion remains non-atomic and must be implemented only with durable operation persistence, idempotent phases, leases/heartbeats, classified retry and recovery, and a verified backup-restore/tombstone strategy.


## 11.4 Read-only Firestore/Auth deletion-preflight evidence adapter

The current implementation is `backend/src/repositories/account-deletion-preflight-store.ts`. It accepts the canonical UID and trusted requester-authentication/re-authentication evidence supplied by its caller. It uses an injected `AccountDeletionPreflightReader`, with a Firebase Admin Firestore/Auth implementation and bounded pagination.

The adapter reads `role_assignments/{uid}` directly and queries these owner-scoped collections:

| Collection | Owner field | Evidence derived |
|---|---|---|
| `quizzes` | `creatorId` | Published quiz count and creator-owned shared-content review count |
| `quiz_attempts` | `userId` | Active participant attempt count |
| `reward_disputes` | `submittedBy` | Open dispute count |

It enumerates Firebase Auth users through `listUsers` pagination to determine whether the current user is the last administrator. The current user's managed roles from Auth custom claims are normalised and compared with `role_assignments/{uid}.roles`. A missing current Auth user, malformed role assignment, or mismatch leaves the governance-role count unknown. A complete Auth scan is required; Auth page-limit exhaustion fails the load rather than assuming there is no other administrator.

Firestore queries filter by the authoritative owner field, order by document ID and use document-ID continuation cursors. Defaults are 250 documents per page (maximum 500), 100 pages per collection (maximum 1,000), 1,000 Auth users per page (maximum 1,000) and 100 Auth pages (maximum 1,000). Full pages are followed by an empty probe when necessary. Invalid pages/cursors, duplicate IDs, owner mismatches, read failures and page-limit exhaustion fail closed.

Known quiz statuses are classified explicitly. Creator-owned quizzes remain shared content requiring review regardless of draft/published state; published statuses are counted separately. Attempt statuses are restricted to the known lifecycle set. Records with `isAdminPreview === true` are excluded from active participant counts because privileged preview sessions are not real participant sessions. Dispute statuses are restricted to `OPEN` and `DECIDED`. Unknown or missing status values produce unknown counts rather than a false zero.

The adapter deliberately returns the following unresolved evidence:

- `inventory.complete`, `privateDataEnumerationComplete` and `externalProcessorsReviewed` remain false.
- `legalHoldStatus` remains `UNKNOWN`.
- Pending refunds, chargebacks, unpaid rewards and pending payouts remain null. The repository's user-scoped financial ledgers and nested provider-attempt outcomes have not yet been fully reconciled.
- The adapter is read-only, has no API route and does not block access or mutate Firestore/Auth.

The pure evaluator preserves a hard blocker for any known positive financial obligation even if another financial inventory is unknown; the unknown inventory also produces a review issue. Consequently, known obligations cannot be hidden by an unrelated missing financial count.

Tests use an injected fake reader to cover owner filtering, pagination, last-administrator detection across Auth pages, role-claim reconciliation, unknown statuses, preview-attempt exclusion, duplicate records, owner mismatches, read errors and page exhaustion. These are adapter/domain tests, not yet Firestore-emulator integration tests. Emulator-backed coverage against real document shapes and indexes remains a required next step.

**Safety boundary:** this adapter is not a deletion workflow and cannot currently establish readiness. Do not expose or enable account deletion until financial schemas, private-data inventory, external processors, legal holds, shared-content transfer, durable operation persistence, access blocking, retry/recovery and retention controls are complete.


## 11.5 Reward Challenge financial ownership and settlement schema findings

A source review of the Reward Challenge financial domain and routes confirms that financial evidence is distributed across parent ledgers, nested checkout attempts, winner claims, private beneficiary records and the quiz's denormalised reward state. A deletion preflight must reconcile these records; querying only one parent status is insufficient.

| Record | Persisted location | Verified owner/identity fields | Status and interpretation |
|---|---|---|---|
| Funding parent | `reward_funding/{quizId}` | `creatorId`, `quizId` | `PENDING`, `VERIFIED`, `FAILED`, `REFUND_PENDING`, `REFUNDED`, `RECONCILIATION_REQUIRED`; parent also stores current/last failed attempt references |
| Funding checkout attempts | `reward_funding/{quizId}/attempts/{attemptId}` | `creatorId`, `quizId`, `id` | `CREATED`, `CHECKOUT_CREATED`, `AWAITING_PAYMENT`, `VERIFIED`, `FAILED`, `RECONCILIATION_REQUIRED`; an ambiguous provider outcome is explicitly retained for reconciliation |
| Funding idempotency | `reward_funding_idempotency/{idempotencyId}` | `userId`, `quizId`, `attemptId` | Idempotency/duplicate-prevention record, not a settled-money ledger by itself; preserve until the approved operational retention window |
| Refund ledger | `reward_refunds/{quizId}` | `creatorId`, `quizId`, `requestedBy` | `PENDING`, `REFUND_PENDING`, `RECONCILIATION_REQUIRED`, `REFUNDED`; acknowledgement is not settlement; confirmed refund requires independent administrator evidence |
| Payout ledger | `reward_payouts/reward_payout_{quizId}` | `winnerUserId`, `quizId`, `claimId` | `PENDING`, `PROCESSING`, `PAID`, `FAILED`, `REVERSED`, `RECONCILIATION_REQUIRED`; provider acknowledgement is not payment; only exact provider reconciliation marks the claim settled |
| Private payout beneficiary | `reward_payout_private/{quizId}` | `userId`, `quizId` | Stores verified bank beneficiary data including account number, bank code and account name; never export raw values; deletion/retention requires a separate restricted-data policy |
| Winner claim | `reward_challenge_claims/{quizId}` | `confirmedWinnerUserId`, `provisionalWinnerUserId`, `quizId` | `OPEN`, `RESERVED`, `AWAITING_REVIEW`, `CONFIRMED`, `DISQUALIFIED`, `SETTLED`; reconcile confirmed winner identity against payout and quiz reward state |
| Quiz reward state | `quizzes/{quizId}.rewardChallenge` | Parent quiz `creatorId`; nested reward stores funding/challenge status | Denormalised cross-check, not a substitute for the funding/refund/payout ledgers |

The route implementation confirms these ownership relationships at write time: the funding parent and each nested attempt store `creatorId`; idempotency records store `userId`; refund intents store `creatorId`; payout records store `winnerUserId`; and private beneficiary records store `userId`. The creator-owned quiz remains shared competition content and must not be deleted as a side effect of account erasure.

**Preflight implications:**

- Creator deletion must reconcile the funding parent and every nested checkout attempt. `CREATED`, `CHECKOUT_CREATED`, `AWAITING_PAYMENT` and `RECONCILIATION_REQUIRED` attempts are not safe to ignore: an open or ambiguous checkout may still resolve externally. `VERIFIED` funding remains tied to the challenge's prize/refund lifecycle and must be reconciled with challenge, claim, refund and payout state.
- A refund in `PENDING`, `REFUND_PENDING` or `RECONCILIATION_REQUIRED` is unresolved. A `REFUNDED` refund is settled only when the funding parent and quiz reward state also agree.
- A winner's payout in `PENDING`, `PROCESSING` or `RECONCILIATION_REQUIRED` is unresolved. `FAILED` and `REVERSED` must not be silently counted as paid; they require explicit policy/reconciliation because the claim is only marked `SETTLED` when exact provider requery confirms `PAID`.
- The confirmed winner claim must be checked even if a payout document is missing. Conversely, a payout document without a matching confirmed winner or claim amount/currency agreement is a reconciliation issue.
- Private beneficiary data is not itself proof of an unpaid reward, but it is restricted personal/financial data that needs a controlled deletion or retention outcome after payout settlement.
- The idempotency record is not a money obligation by itself, but it must not be indiscriminately removed while a provider request or retry/reconciliation window remains open.
- The reviewed Reward Challenge routes use these specific collections. No general user-scoped `transactions` or `chargebacks` ledger was confirmed by this source review; that must remain unknown until the wider repository and provider integration inventory is completed.

The read-only preflight adapter now performs bounded, owner-scoped reads for creator funding parents and nested attempts, refunds, payout ledgers, confirmed and provisional winner claims, funding idempotency records and private payout beneficiaries. It cross-checks quiz reward state, claim identity, payout amount/currency, refund references and the creator's funding parent. Provisional claims in `RESERVED` or `AWAITING_REVIEW` are counted separately as unresolved winner claims and block deletion until moderator review resolves them. Idempotency and private beneficiary records are inventoried but are not themselves counted as money obligations.

The adapter rejects or marks evidence unknown when owner fields, document IDs, references, lifecycle statuses or cross-ledger values disagree. For every provisional or confirmed winner claim it also reads the canonical quiz and funding parent, verifies that the funding owner matches the quiz creator, checks exact amount/currency and verified funding state, and checks that the provisional/confirmed winner attempt belongs to the requesting account and quiz. Provisional candidates must still be in the submitted state; a moderator-confirmed winner must have a verified attempt. The denormalised quiz reward status must agree with the claim lifecycle (`WINNER_PENDING_VERIFICATION`, `AWARDED` or `PAID`). A confirmed winner with no payout record remains an unpaid payout obligation; a paid payout without a matching settled claim remains unknown. A refund is counted once at the refund-intent level, not again as a second funding obligation. The idempotency record must reference an existing owner-scoped funding parent and nested attempt; a beneficiary record must match the confirmed winner claim. The adapter does not return or export raw beneficiary fields.

The current implementation records counts for the owner's reward-funding idempotency and private payout-beneficiary documents, while the global private-data inventory remains explicitly incomplete. General transaction/chargeback inventories, other payment providers, legacy payment records, external processor records and all historical production document shapes are not yet confirmed.

**Source review boundary:** these findings are based on the current Reward Challenge domain and route write/read paths. They do not establish a complete inventory of legacy payments, other payment providers, chargebacks, external processor records, or all historical production documents. Firestore/Auth emulator-backed tests and production-shape verification remain required.

## 11.6 Reward financial preflight implementation and emulator verification

The implementation extends `AccountDeletionPreflightReader` with owner-scoped reads for `reward_funding_idempotency` (`userId`), `reward_payout_private` (`userId`) and provisional winner claims (`provisionalWinnerUserId`), in addition to confirmed winner claims (`confirmedWinnerUserId`). The two winner-claim queries are deduplicated by canonical quiz document ID and must agree if they return the same document.

The preflight evidence now exposes:
- `finance.unresolvedWinnerClaimCount` for provisional claims in `RESERVED` or `AWAITING_REVIEW`; a positive count is a deletion blocker, and unknown claim state requires review.
- `inventory.rewardFundingIdempotencyRecordCount` and `inventory.payoutBeneficiaryRecordCount` as inventory counts only. They do not imply that these records are safe to erase; private-data completeness remains false until all personal-data sources and retention decisions are reviewed.

A new `backend/src/account-deletion-preflight.emulator.test.ts` seeds real Auth and Firestore emulator records for funding, nested checkout attempts, idempotency, refund, confirmed payout, private beneficiary, provisional winner, creator quiz, participant attempt and dispute. It includes a second account's records to verify owner isolation and changes a claim to an unrecognised future status to verify fail-closed classification. The test is added to `npm run test:authz`.

**Current boundary:** this is still read-only preflight evidence. It does not implement export delivery, deletion-operation persistence, session/access blocking, legal holds, settlement, shared-content transfer, recursive deletion or retention jobs. The new emulator test must pass on the exact PR head before this increment is considered verified.

## 11.7 Notification ownership and export projection

A route-source review confirmed that quiz question-set revisions create documents in `notifications` with the fields `id`, `userId`, `title`, `body`, `read` and `createdAt`. The recipient is the authoritative owner. The account export loader now reads this collection with `where("userId", "==", authenticatedUid)` and the version-1 projection includes only `id`, `title`, `body`, `read` and `createdAt`. Foreign recipients are excluded and unrecognised fields are not projected.

The notification projection is covered by tests for owner isolation and the allowlist. This adds the thirteenth owner-scoped collection to the export loader. It does not make the export complete: FairPlay cases, quiz-preview records, role/security collections, private payout data, provider payloads, quiz/question content and shared/platform-wide records remain excluded pending separate ownership and privacy decisions. The loader is still a read-only source builder with no endpoint, durable archive, download delivery or expiry worker.


## 11.8 Legacy transaction export and adjacent ownership findings

A source review of the Firestore rules confirmed the legacy `transactions` collection requires `userId` as its participant owner field. The current rules constrain the persisted transaction shape to `id`, `quizId`, `userId`, `provider`, `idempotencyKey`, `amountMinor`, `currency`, `status`, `createdAt` and `updatedAt`. The accepted provider values are `SANDBOX`, `PAYSTACK` and `FLUTTERWAVE`; known statuses are `INITIATED`, `PENDING_VERIFICATION`, `SANDBOX_VERIFIED`, `VERIFIED`, `FAILED` and `REFUNDED`.

The expanded version-2 export source performs a bounded `where("userId", "==", uid)` read of `transactions`. Version 1 remains the historical projection; adding a payments section is a schema change and therefore increments the export schema version. The projection returns the transaction document ID, quiz ID, provider, amount in minor units, currency, status and creation/update timestamps. It deliberately excludes the idempotency key and any unrecognised fields. The current rules do not define a gateway transaction reference or provider payload in this legacy document shape. The frontend `PaymentTransaction` model in `src/types/domain.ts` and adapters in `src/domain/payments.ts` use a different, richer shape (fee components, a reference and millisecond timestamps); no active backend writer for this legacy collection was found in the inspected route set. Therefore the rule-level schema is a verified query/projection contract, not proof of the production documents' actual shape. Verify real documents and the active payment write path before exposing the export. This addition must not be treated as a complete inventory of provider-side payment data, chargebacks, refunds or Reward Challenge financial records. Reward Challenge ledgers remain separately reconciled in the deletion preflight.

The same source review identified adjacent lifecycle records that are deliberately not added to the general export in this slice:

- `users/{uid}/private/{docId}` is an owner-readable private profile subcollection. Its rule-level schema permits `email`, `phone` and `payoutBankSummary` alongside UID and timestamps. The payout summary is potentially sensitive financial data and its exact production shape and masking policy have not been verified. The export must not recursively copy this subcollection until a field-level projection and restricted-data decision are approved.
- `fairplay_cases` records are written with `userId`, attempt/quiz references, risk score, signal descriptions and review status. Risk signals and review evidence are restricted integrity data; the user-facing export treatment must be decided separately. Do not expose raw risk signals, reviewer notes or internal decision evidence through the ordinary export.
- `quiz_invitations` is creator-owned by `creatorId` under the Firestore rules. Invitation records are shared workflow state and may contain invitation secrets. They are not participant-owned export records and are not included in this projection.
- The rules and currently inspected route paths do not establish a complete standalone chargeback collection or a complete external-processor data inventory. Keep chargeback counts and processor review unknown until the relevant schemas, provider dashboards/APIs and production records are reconciled.

The source loader has since expanded beyond the original fourteen confirmed owner-scoped top-level collections. This remains a bounded increment, not a declaration of complete account portability. Private profile subcollections, FairPlay integrity records, invitation workflow, legacy and provider-side financial history, and external processor records remain explicit inventory/review work.


## 11.9 Private profile, FairPlay and invitation inventory extension

The read-only deletion preflight now performs bounded owner-scoped inventory reads for three repository-known sources in addition to the existing Reward Challenge financial records:

- users/{uid}/private/{docId} through the user's private subcollection, filtered by the document's uid. The adapter retains only a count. It does not return email, phone or payoutBankSummary values; payout summaries remain excluded from export pending a field-level policy.
- fairplay_cases filtered by userId. The adapter retains only a count. Risk scores, signal descriptions, reviewer notes and internal evidence remain restricted and are not projected into ordinary account data.
- quiz_invitations filtered by creatorId. The adapter retains only a count. Invitation secrets and shared workflow payloads are not returned or exported as participant-owned records.

The emulator test seeds real Auth/Firestore records for each collection and verifies the count-only result. A further emulator test verifies fail-closed behaviour on actual Firestore pagination exhaustion and a Firestore query failure. Existing repository unit tests continue to cover owner mismatch, duplicate record IDs, invalid cursors, injected read failures and Auth inventory page exhaustion.

**Important boundary:** the global privateDataEnumerationComplete and externalProcessorsReviewed flags remain false. A repository-known collection count is not proof that every historical production document, payment processor copy, chargeback, support system, backup or legal retention obligation has been inventoried. The chargeback count remains unknown. Production-record sampling, processor dashboards/APIs, retention/legal decisions, shared-record transfer and backup-restore controls remain outstanding. Account deletion remains disabled; export delivery is not enabled.


## 11.10 Independent artifact review lifecycle extension

The Build workflow now persists two additional private collections:

- `upshift_peer_review_assignments`: one owner-authorized invitation to a distinct reviewer for one opportunity artifact. The record carries `ownerUid`, `reviewerUid`, `opportunityId`, `artifactId`, bounded expiry, explicit limited-access consent, lifecycle status and a snapshot of the exact artifact version shared. The snapshot is private server-side data; normal list responses omit it.
- `upshift_peer_review_submissions`: the assigned reviewer's bounded assessment, with server-derived `ownerUid`, `reviewerUid`, `assignmentId`, `artifactId`, submission timestamp and `independent_reviewer` provenance. A reviewer cannot supply or override these identity and provenance fields.

The trusted API derives the acting UID from Firebase Authentication. Reviewers can see only their own invitations and can retrieve the artifact snapshot only after accepting an unexpired invitation. The owner can revoke an invitation or accepted assignment. The owner can retrieve submissions only for their own opportunity. Browser Firestore access is explicitly denied for both collections; the browser uses the authenticated API.

Account export schema version 3 now includes assignments and submissions for both participant roles, with field-level allowlists. The artifact snapshot is included only in the participant's own export projection. Deletion preflight counts assignment and submission records where the account is the owner or reviewer and deduplicates record IDs across those roles. Unknown counts prevent deletion readiness.

This extension does not enable account deletion. The current deletion preflight remains review-required because full private-data enumeration, external processor reconciliation, legal-hold resolution and an executable deletion workflow remain incomplete. The new records are inventoried, but their actual deletion, audit retention and backup-retention handling must be implemented and tested before account deletion can be enabled.


## 11.11 Private artifact attachment policy and storage boundary

The initial private attachment policy is defined in backend/src/domain/artifact-file.ts. It permits only PDF, JPEG, PNG, WebP, plain text, CSV, DOCX and XLSX; enforces a 20 MiB maximum; sanitises display filenames; rejects client-supplied system fields; and defines upload_pending, available, deleting, deleted and rejected states. Object paths are namespaced beneath upshift/private/{ownerUid}/{opportunityId}/{artifactId}/{fileId}.

Firebase Storage rules are registered in firebase.json and deny all browser SDK reads and writes, including every object under the UPSHIFT private prefix. Access must be mediated by the authenticated trusted API. No public object URLs or browser write permissions are part of this design.

The policy module and its unit tests are committed, but the attachment lifecycle is not yet operational. The following remain mandatory before any upload/download UI is enabled: server-side upload authorisation; immutable owner and artifact binding; post-upload verification of object path, byte size, declared and detected content type, and checksum; durable metadata persistence; owner-authorised short-lived download access; idempotent deletion and reconciliation of orphaned objects; rate and quota limits; Storage emulator tests; authenticated API tests; browser tests; production service-account IAM verification; and deployment of the default-deny Storage rules.

Attachments remain private to their owner. The independent peer-review snapshot does not include file attachments. Sharing an attachment with a reviewer requires a separate explicit consent and narrowly scoped access design. Account export and deletion preflight must inventory attachment metadata and object retention before account deletion can be considered.


## 11.12 Provider-neutral private object storage and Cloudflare R2

The attachment storage boundary is provider-neutral. The trusted backend uses the contract in backend/src/storage/object-storage.ts for private object write, read, metadata lookup and deletion. Domain records retain provider-neutral object identity and owner-scoped object paths; provider credentials and bucket URLs are not part of client-visible records.

Provider selection is server-side through UPSHIFT_STORAGE_PROVIDER. Firebase Storage remains the default for the existing QUIZARE project. Cloudflare R2 is an explicitly supported target configuration using its account-scoped S3-compatible endpoint, region auto and a private bucket. Startup validation requires an account ID, bucket, access key ID and secret access key, and rejects endpoint overrides that do not match the account-scoped R2 endpoint.

R2 credentials must be bucket-scoped and stored only in server-side secrets. The bucket must not be public; no public custom domain is used for private artifact delivery. API-mediated uploads/downloads preserve the same authentication, owner checks, file policy, checksum verification, metadata persistence, deletion and reconciliation regardless of provider.

Changing UPSHIFT_STORAGE_PROVIDER does not migrate existing objects. Any future provider migration must copy objects, verify byte size and SHA-256, update provider metadata transactionally, retain rollback/reconciliation capability, and only then retire the source object. Account export and deletion inventory must include both object metadata and provider-side objects/retention state.

This increment defines the provider contract and validates configuration; provider adapters, object lifecycle routes, integration tests, bucket policies, IAM/credential verification and production rollout remain outstanding. Account deletion remains disabled.


### 11.13 Firebase Admin private object storage adapter

The backend Firebase adapter implements the provider-neutral private object interface using server-side Firebase Admin bucket operations. It validates the owner-scoped object key on every read, write, metadata lookup and delete; streams writes and reads; stores content type and server-supplied metadata; checks persisted byte length, content type and checksum metadata after write; removes an object when persisted metadata does not match; and treats missing-object deletion as idempotent.

The API remains responsible for computing the content SHA-256 digest while enforcing the upload byte limit, persisting file lifecycle metadata, authorising the owner, and exposing only authenticated streaming endpoints. A checksum value supplied by a client must never be trusted as proof of content integrity. No browser upload/download grant or public object URL is created by this adapter.

Cloudflare R2 remains a configured provider option only; its adapter and parity tests are not complete. No production provider switch or object migration is authorised by this implementation.


### 11.14 Cloudflare R2 adapter and provider selection

The private object storage factory selects either the Firebase Admin adapter or Cloudflare R2 adapter from validated server-side configuration. The R2 adapter signs S3-compatible requests with AWS Signature Version 4 using the account-scoped endpoint and region `auto`; R2 credentials remain server-only. Both adapters enforce the same owner-scoped private object key format, expose streaming reads/writes, return object metadata, and make deletion idempotent.

The storage adapter accepts a SHA-256 digest computed by the trusted API. The API must compute the digest from the actual stream, not trust a client-provided digest, and must compare persisted object size, content type and checksum metadata before marking a file available. R2 tests use an injected transport and test credentials only; no real bucket is accessed in CI.

The adapters do not yet provide authenticated upload intent/finalize/download/delete routes or persisted artifact-file lifecycle records. Those remain required before attachment functionality is exposed. The R2 bucket must be private with least-privilege bucket-scoped credentials. No provider switch or object migration is implied.


### 11.15 Authenticated private artifact file lifecycle

The `upshift_artifact_files` collection stores server-authoritative attachment metadata, keyed by an opaque file ID and owned by `ownerUid`. Each record binds one file to one owner-owned opportunity and one owner-owned sample artifact. The provider object key is derived by the backend and remains private; it is excluded from account export projections.

The authenticated API supports:
- Listing the owner's attachment metadata for an exact opportunity/artifact pair.
- Uploading raw bytes with a 20 MiB request ceiling, MIME allowlist, filename sanitisation, binary signature or UTF-8 text validation, and server-computed SHA-256.
- Creating an `upload_pending` record before storage write, then marking it `available` only after persisted provider metadata matches actual byte length, declared content type and server-computed checksum.
- Marking failed uploads rejected and attempting cleanup. If cleanup cannot be confirmed, retain the rejected record for reconciliation rather than pretending the object was removed.
- Owner-only downloads with a fresh provider metadata check and attachment-only response disposition, `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.
- Deletion through a `deleting` tombstone, idempotent provider deletion and final `deleted` state. A failed provider deletion leaves the tombstone available for retry.

Browser Firestore read/write access to `upshift_artifact_files` is denied; all metadata and object operations are API-mediated. Account export schema version 4 includes allowlisted file metadata (not provider object paths or credentials). Deletion preflight counts records by authoritative `ownerUid`. Actual account deletion remains disabled and must later reconcile both Firestore metadata and provider objects, including backup and orphan-object behaviour.

No attachment access is implicitly granted to peer reviewers. The current upload endpoint uses a bounded in-memory body; do not increase the request ceiling without a streaming/resumable design and matching resource controls. Malware scanning, operational orphan reconciliation, production bucket/IAM checks, UI journeys and live provider verification remain release gates.


### 11.16 Interrupted artifact upload and deletion reconciliation

The backend provides a dry-run-first operator command (`npm run reconcile:artifact-files`). It uses indexed, bounded oldest-first queries for each eligible lifecycle state and processes only records older than a validated age threshold in `upload_pending`, `rejected` or `deleting` states. The default is dry-run; mutation requires the explicit `--apply` flag. Each invocation is bounded to at most 500 candidates.

A pending object is recoverable only when provider HEAD metadata matches the stored byte count and content type, contains a canonical base64 SHA-256 digest representing 32 bytes, and carries exact custom metadata for owner UID, opportunity ID, artifact ID and file ID. Only then may the metadata record transition to `available`. Missing or mismatched objects are moved to `deleting`, removed idempotently, and finalized as `deleted`. Rejected and interrupted deleting records use the same retry path. Available and deleted records are never selected for cleanup.

The inventory queries use a dedicated composite Firestore index and are bounded by the configured per-invocation candidate limit. It does not imply complete object-store enumeration, orphan discovery for objects with no Firestore record, automated scheduling, alerting or a malware scanner. Signature validation is not antivirus scanning. Account deletion remains disabled; this reconciler is limited to the artifact-file lifecycle.


### 11.17 Malware scanning gate for new artifact uploads

New private artifact uploads are scanned by the trusted API using ClamAV `clamd` INSTREAM before a pending Firestore record is created or bytes are written to object storage. Only a clean scanner response proceeds. An infected response is rejected; missing configuration, connection errors, timeout, malformed or unknown scanner responses fail closed and return service unavailable. No file is marked available without a completed clean scan.

The scanner endpoint is configured only through server-side `UPSHIFT_MALWARE_SCANNER_HOST`, `UPSHIFT_MALWARE_SCANNER_PORT` (default 3310) and `UPSHIFT_MALWARE_SCANNER_TIMEOUT_MS` (default 10000, bounded 500–30000). The endpoint must be private and reachable only from the trusted API. The ClamAV service must not be exposed to the public internet.

Unit tests validate INSTREAM framing and clean, infected and unavailable responses. Production release remains blocked on deployment of a pinned, maintained ClamAV service, signature updates, health monitoring, private network controls, resource limits, live non-production EICAR verification and alerting. Previously stored objects are not retroactively scanned by this new-upload gate. Account deletion remains disabled.


### 11.18 Unified professional profile sharing and export schema 5

Professional profile sharing preferences are stored within the authenticated owner's `advancement_profiles/{uid}` document. The default policy is `visibility: private` and every field toggle is false. Owners may choose `public` visibility and independently allow professional identity, self-reported skills, interests, ambitions, completed work, verified capabilities and independent reviews. The API strictly validates the setting allowlist; unknown fields, account identifiers and private profile properties cannot be supplied as sharing options.

The anonymous public projection is generated server-side from the handle registry and authoritative owner records. It includes only selected sections. It excludes email, phone, UID, available time, constraints, communication preferences, goals, plans, private files, reviewer identity and raw evidence resource IDs. Completed work includes only completed actions. Public verified-capability evidence is filtered to `system_recorded` or `independently_verified`; `user_reported` claims are never represented as verified capabilities. Independent review projections omit reviewer account identifiers and private reviewer notes.

Public visibility is checked on every request; private or suspended accounts return the same not-found response. Responses are non-cacheable (`private, no-store`) so a visibility revocation applies on the next request. The profile settings are included in account export schema version 5 through an explicit nested field allowlist. No new collection is introduced, so the deletion-preflight inventory does not gain a separate collection count. Account deletion execution remains disabled.

The public profile is a presentation of selected owner-provided and platform-recorded information, not a professional licence, qualification, regulated standing, external credential verification or accredited CPD record. Custom/unlisted links, external credential checks, endorsements and capability appeals remain outside this increment. CI #1590 and Quality Gate #2062 passed on `85cc250dbf8411ae968d43560e910378600fc4f5`, including emulator privacy/revocation tests and the public-profile browser journey across desktop, tablet and mobile.


### 11.19 Learner feedback lifecycle and account export schema 6

Lesson feedback is stored as a nested field on the authenticated owner's existing `upshift_learning_progress/{uid}_{lessonId}` record. It is accepted only after the same owner has completed that exact lesson. The API validates rating (1–5), usefulness, confidence change, next-support preference and optional comment (maximum 1,200 characters). Unknown fields and client-supplied identity/timestamps are rejected. The learner may revise their feedback; the server preserves `createdAtMs` and updates `updatedAtMs`.

Feedback is not included in the public learning path or other learner-facing progress projections. GET/POST endpoints require Firebase authentication and the record is addressed only through the authenticated UID and exact lesson ID. Because feedback is embedded in the existing progress document, current progress deletion inventory also covers it; no new collection or composite index is introduced.

Account export schema version 6 includes an explicit nested allowlist for rating, usefulness, confidence change, next-support preference, comment and timestamps. UID and arbitrary fields are excluded. Account deletion remains disabled pending the wider deletion execution and retention controls.

Recommendations are computed from the owner's published-course progress, profile interests/ambitions and latest lesson follow-up preference. They return a small list of published course IDs, authored reasons and signals. They do not alter course access, progress, profile data or user plans. Editorial feedback aggregation is not enabled; lesson feedback remains private to the learner until a separately governed editor reporting capability is implemented.


### 11.20 Editorial content authoring and immutable review snapshots — implementation foundation

The editorial domain establishes a strict course/lesson schema, requires at least one dated HTTPS source per lesson, validates course-module-lesson ownership, and calculates a SHA-256 content digest from a canonical serialization. Editorial snapshots carry an author, monotonically increasing course version and content digest. The workflow separates draft, in-review, changes-requested, approved and published states. A reviewer cannot approve their own work; approval is tied to the exact submitted version; publishing requires a third identity distinct from both author and reviewer. Changes requested must be resubmitted as a new version. This domain foundation does not itself enable authoring or publishing endpoints. Firestore persistence, immutable-write enforcement, role-gated routes, editor/reviewer interfaces, version-aware learner delivery, export/deletion inventory and emulator/browser verification remain release blockers. No content is newly published by this increment.


### 11.21 Editorial workflow persistence, feedback reporting and export schema 7

Editorial workflows are stored in `upshift_editorial_workflows`, immutable content snapshots in `upshift_editorial_versions`, the current published-version pointer and learner-delivery snapshot in `upshift_published_courses`, and append-only activity events in `upshift_editorial_events`. All collections are server-only; Firestore client rules remain default-deny. The API requires verified Firebase authentication, editor ownership for draft changes, REVIEWER/ADMIN claims for independent review and ADMIN for publishing. Reviewer queue projections omit editor identity. A reviewer cannot approve their own work, and publishing requires an identity distinct from both author and reviewer.

The content digest is checked before review and publishing. A version's content and hash are never replaced through the API; only lifecycle metadata is updated. The published pointer is written atomically with the publication state. The learner resolver and version-pinned progress migration remain separate release gates and must be completed before claiming published content is learner-visible.

Editorial workflows, authored/reviewed versions and actor audit events are included in account export schema version 7 using explicit nested allowlists. Account deletion preflight now inventories editor-owned workflows, authored/reviewed/published versions and editorial events; records requiring transfer or retention review block deletion readiness. Published course snapshots are platform content and are retained under the platform content-retention policy. Editorial feedback reporting is reviewer/admin-only, aggregates only lesson-level values, suppresses cohorts below ten, never returns free-text comments or learner IDs, and fails closed above its bounded live-query limit.


### 11.22 Learner progress pins immutable editorial content versions — account export schema 8

When a learner starts an editorial lesson, the owner-scoped progress record stores the course ID, exact content version and content hash. Subsequent lesson reads, slide updates, completion and feedback resolve the original immutable version rather than silently switching the learner to a newer publication. The published-course pointer may advance only after a new version passes independent review and separate publication. Existing lesson IDs cannot be removed from a published course revision, preserving historical progress addressability. The version-pinning fields are included in account export schema version 8. Static built-in courses retain their existing progress representation.


### 11.23 AI Workforce work-item lifecycle — account export schema 9

AI work items are stored in upshift_ai_work_items, scoped by ownerUid. The record contains the bounded task type/objective/source material, explicitly selected context categories, lifecycle status, provider/model metadata, token usage, generated output, error classification and the owner's approval/dismissal decision. Idempotency hashes are internal implementation metadata and are not exported. The account export projection includes only the allowlisted user-owned task fields; no provider credentials or internal idempotency hash is exposed. Deletion preflight enumerates the collection by ownerUid and requires a known count. Work-item acceptance records the user's decision only; it does not authorise an external action. Account deletion execution remains disabled.

### 11.24 Community discussions, moderation and account export schema 10

Community data is stored in four server-only collections:

- upshift_community_posts — authored discussions and private drafts, owned by ownerUid.
- upshift_community_comments — authored replies, owned by ownerUid.
- upshift_community_reports — reports filed by reporterUid.
- upshift_community_moderation_events — moderation actions authored by actorUid.

Member-visible posts and replies require moderation before publication. Private drafts are visible only to their owner. The member feed and comment projections exclude owner UIDs and moderator-private decision fields. Moderators can approve, hide and restore content; resolving a report as action-taken hides the reported target in the same Firestore transaction that resolves the report. Owners can withdraw their own discussions and replies.

Account export schema 10 includes authored posts/replies, reports filed and moderation events authored through explicit field allowlists. Moderator UIDs are not copied into another member's export projection. Deletion preflight enumerates all four collections with the authoritative owner field. Published member-visible posts and replies contribute to the unresolved shared-content review count; reports and moderation events are still inventoried so they cannot be silently omitted. Account deletion execution remains disabled pending retention, legal-hold, processor and full saga gates.


### 11.25 Persistent Personal Coach conversations — account export schema 11

Coach conversations are stored in `upshift_coach_conversations`, with the authenticated account as `ownerUid`. Each record has a bounded title, timestamps, last-used mode and at most 40 messages (20 user/Coach turns). A turn is appended transactionally against the conversation's last-updated timestamp; stale concurrent writes are rejected rather than silently overwriting history. Members can list, reopen and explicitly delete only their own conversations.

Only the latest ten prior messages are supplied as conversational history for a new model request. Workspace context is separately re-read from the authenticated account's Advancement, Learning and Build stores for each message. Context categories are off by default and consent applies to that message only; prior consent is not carried forward and live workspace snapshots are not copied into the conversation. Coach remains read-only and cannot execute domain actions.

Account export schema 11 includes owner-scoped conversation titles, message text, modes and timestamps through an explicit projection. Internal owner IDs and schema implementation fields are excluded. Deletion preflight inventories the collection by `ownerUid` and requires a known count. A member may delete an individual conversation in the Coach interface. Account deletion execution remains disabled pending the wider retention, legal-hold, processor and deletion-saga gates.
