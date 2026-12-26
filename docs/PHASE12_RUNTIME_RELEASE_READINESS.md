# QUIZARE Phase 12 — Runtime, observability, recovery and release readiness

**Status:** IN PROGRESS — production and external-pilot decision remains **NO-GO**.  
**Started:** 16 December 2026  
**Scope:** Verify the deployed service and operational controls using dated evidence. Source declarations, emulator tests and prior owner-reported smoke checks are not substitutes for live infrastructure evidence.

## Exit standard

Phase 12 is complete only when the seven gates below have dated evidence, the evidence has been reviewed by the appropriate owner, unresolved product/legal/security risks are explicitly dispositioned, and the owner authorizes the bounded free-entry pilot. Completion of this phase does not authorize payments or live prize disbursement.

## Initial source audit and evidence boundary

### 1. Production topology, Firebase identity, domains and CORS

**Known from repository configuration/runbooks**
- Intended Google Cloud project: `quizare-prod` (project number `162299343645`).
- Intended Firestore database: `(default)`, region `europe-west3`.
- **Current interim test runtime is confirmed by the owner as Google AI Studio full-stack/same-origin (Option A).** The application serves the React frontend and trusted `/v1` API from the AI Studio Node.js server. The owner confirmed this is suitable for the current controlled test period, not the final dedicated production destination. Cloud Run service `quizare-api` in `europe-west3` is a deferred alternative, not the current runtime; its API is disabled and project billing is not enabled. Do not enable either to make Cloud Run inventory pass. The 512 MiB / 1 CPU / scale-to-zero / max-three / 60-second envelope applies only to that deferred Cloud Run option.
- Backend production configuration enforces the `quizare-prod` project/database and requires either explicit trusted CORS origins or the deliberate same-origin mode.
- The production acceptance record names `https://quizare.ai.studio` as the origin exercised. The Cloud Run example previously named `https://quizare-prod.web.app`. These must be reconciled against the actual deployed frontend and hosting configuration before deployment.
- Firebase Admin uses ADC only when `FIREBASE_USE_ADC=true` in production (or a project-matched service-account secret is supplied). The deployment command omitted the explicit ADC flag; this was corrected in `CLOUD_RUN_DEPLOYMENT.md`. No service-account private key should be placed in the image, repository, browser build or chat.

**Not yet evidenced**
- Actual AI Studio deployment URL, server runtime identity, server-only Firebase Admin secret binding, same-origin mode and live API revision must be inspected in the AI Studio operator console; owner confirmation establishes the topology, not these runtime details.
- Exact preview/production domain mapping, authorized Firebase Auth domains and allowed-origin behavior must be captured before the dedicated deployment.
- For deferred option B only: Cloud Run remains unprovisioned/unavailable until separately approved; current operator inventory showed billing disabled and Cloud Run Admin API disabled. These are not blockers for the confirmed AI Studio test topology.
- Current live root/liveness/readiness and authenticated API checks for this release candidate. The production acceptance record contains prior owner-reported root 200, liveness 200, readiness 200, authenticated profile 200 and CORS preflight 204; these are historical evidence and must be repeated against the current revision.

**Read-only actions:** for the current test topology, inspect the AI Studio deployment configuration and server-side secret binding without exposing secret values; verify the server startup reports the intended Firebase project and credential mode; repeat root/liveness/readiness and authenticated profile checks against the current AI Studio URL. Inspect Firebase project/database/location and Auth authorized domains. Use Cloud Run inventory only if the owner later selects and approves that separate runtime. Run `npm run smoke:production` only with a fresh short-lived token held locally; never paste or log it.

### 1A. Dedicated-infrastructure migration-readiness audit — source findings

**Owner-confirmed direction:** keep Google AI Studio as the interim test runtime; prepare for a future dedicated VPS, dedicated domain and PostgreSQL deployment. The working target is approximately two weeks from 16 December 2026, but this is a planning horizon—not a guaranteed launch date, production approval or authorization to purchase/provision infrastructure. The dedicated environment must pass staging, security, recovery and product acceptance before cutover. Keep AI Studio available as the test environment until the owner approves migration and cutover.

**Source-backed architecture findings from the current `main` tree:**

- The frontend is React/TypeScript/Vite and uses Firebase Authentication. The trusted API is Node.js 22+, TypeScript and Express, currently mounted alongside the frontend by the root `server.ts` AI Studio full-stack server. The backend uses Firebase Admin SDK for Auth and Firestore.
- The current backend is **not yet datastore-agnostic**. Firestore SDK types and operations are visible in route handlers and persistence classes. Some persistence boundaries exist (for example `LearningStore`, `MasterQuestionStore`, question taxonomy and revision stores), but major API areas also access `adminDb` directly. A PostgreSQL migration is therefore an application refactor, not a connection-string or ORM swap.
- Firestore-specific behavior includes collection/document addressing, nested subcollections, collection-group queries, document-ID cursors, array queries, batched reads/writes, Firestore transactions and timestamp/field-value semantics. These behaviors need explicit relational equivalents, indexes, constraints, transaction boundaries and concurrency tests.
- The current data model spans member profiles and private profile data, role grants/admin records, categories and taxonomy, courses/modules/lessons and learner progress, quizzes/questions/protected answer keys, reviews/moderation/invitations, registrations, attempts/answers/results/leaderboards, FairPlay reports/cases, progression ledgers, reward funding/claims/payouts/refunds/reconciliation, notifications, audit records and learning media metadata. The complete authoritative inventory must be reconciled against `firebase-blueprint.json`, Firestore rules/indexes and every backend route before schema approval.

- The current `firebase-blueprint.json` defines 32 entity schemas and a Firestore path map, but it is not a complete inventory of all collections used by the current backend. A source check of the learning, practice, reward, attempt, registration and master-question paths found additional live collection names including `learn_assets`, `learn_asset_uploads`, `learn_courses`, `learn_lessons`, `learn_practice_sessions`, `learn_practice_mistakes`, `question_taxonomy`, `master_questions`, `master_question_fingerprints`, `master_question_fingerprint_meta`, `reward_funding_idempotency`, `reward_funding`, `reward_disputes`, `reward_payouts`, `reward_refunds`, `reward_challenge_claims`, `reward_payout_private`, and nested/versioned collections such as `versions`, `answer_keys`, `decisions`, `candidates`, `attempts`, and `questions`. Some may be subcollections or feature-specific stores; their exact paths and schemas must be normalized before migration. Treat blueprint-vs-runtime schema drift as a blocking data-inventory task, not as permission to infer missing fields.
- The backend has reusable pure domain modules and Firestore persistence stores, but direct Firestore access remains in several routes. Tested Firestore/PostgreSQL repository-service boundaries now cover learning progress, progression award processing and attempt-answer submission. Attempt start/finalization/scoring, quiz authoring/governance, manual progression adjustments/reversals, registrations and reward/financial workflows remain Firestore-coupled. Extend the same pattern incrementally; do not mechanically replace Firestore calls with SQL calls.
- Firebase Authentication can remain a candidate identity provider while PostgreSQL becomes the application database: the API can continue verifying Firebase ID tokens and use the stable Firebase UID as an external identity key. This is a candidate, not a final decision; role claims, account deletion, suspension, token revocation and user lifecycle must be assessed before approval.
- Learning media already has an R2-oriented storage abstraction in the backend. File/object storage should remain outside the application VPS; verify current bucket configuration, signed URL behavior, object lifecycle and backup/restore separately.
- Pure domain modules provide a useful migration seam. Preserve business rules and API contracts while replacing storage adapters; do not rewrite domain logic merely to change persistence technology.

**Migration risks that must be designed, not guessed:**

1. Data mapping and referential integrity across Firestore collections/subcollections, including stable IDs and historical records.
2. Atomicity and idempotency for quiz lifecycle, answer submission, attempt finalization, result publication, progression ledgers and reward-finance workflows.
3. Query behavior for discovery filters, role-scoped workspaces, cursor pagination, dashboards, reporting and collection-group access.
4. Authorization parity: Firestore rules currently default-deny browser access to sensitive records; the replacement must preserve server-side authorization and private-data boundaries rather than relying on frontend checks.
5. Time and ordering semantics, including server timestamps, document-ID tie-breakers and stable cursor pagination.
6. Cutover and rollback: repeatable export/import, row/document reconciliation, dual-read or freeze-window strategy, backup snapshots and a tested return path. Do not run dual writes until consistency and idempotency are formally designed.
7. Cost and operations: VPS sizing, object storage, managed/off-host backups, monitoring, alerting, patching, TLS, firewall, secrets, restore capacity and expected traffic all belong in total cost—not only monthly server price.

**Migration artifacts:** [`docs/POSTGRESQL_MIGRATION_DATA_DICTIONARY.md`](./POSTGRESQL_MIGRATION_DATA_DICTIONARY.md) records the source-derived collection, route, rules and index inventory, including schema drift. [`docs/POSTGRESQL_RELATIONAL_MODEL.md`](./POSTGRESQL_RELATIONAL_MODEL.md) records the proposed relational table catalogue, keys, constraints and transaction boundaries. Initial Firestore/PostgreSQL repository adapters now exist for learning progress, progression award processing and attempt-answer submission, with real PostgreSQL integration tests. Attempt start/finalization, quiz governance and financial workflows still require repository extraction. These artifacts do not constitute a live production census or approval to migrate. The [PostgreSQL cutover runbook](./POSTGRESQL_CUTOVER_RUNBOOK.md) defines the future maintenance-window, backup, reconciliation and rollback gates.

**Recommended engineering sequence (no production mutation):**

- First produce a complete collection-to-relational data dictionary and route/query inventory, including read/write/transaction patterns and sensitivity classification.
- Then define PostgreSQL entities, keys, foreign keys, uniqueness constraints, indexes, JSONB boundaries (only where justified), deletion/retention behavior and transaction boundaries. Validate with representative query plans and workload assumptions.
- Introduce repository interfaces incrementally around existing Firestore implementations, beginning with high-value bounded domains; add contract tests that both Firestore and future PostgreSQL adapters must satisfy.
- Select and validate a PostgreSQL driver/query layer only after schema and transaction needs are understood. Keep the modular-monolith deployment model unless measured requirements justify service separation.
- Build an offline, repeatable migration tool with dry-run, counts, checksums, referential-integrity checks, retry/resume and redacted reporting. Test against synthetic/emulator exports first.
- Keep Firebase Auth as the leading option to evaluate for continuity, not an irreversible decision. Do not migrate authentication and data storage simultaneously without a demonstrated need.

**No migration has been executed.** No PostgreSQL schema, VPS, domain, production data export, dual-write path or cutover has been approved by this audit.

### 2. Firestore rules, indexes, deployment and rollback

- `firestore.rules` and `firestore.indexes.json` are version-controlled.
- The owner previously confirmed a production index deployment on 14 December 2026. That is not yet a fresh comparison of production index state with the current `main` definitions.
- Cursor-pagination work added document-ID ordering and was designed not to require new composite indexes.
- The latest Firestore rules deployment revision, deployed rules hash, index build states, TTL policies, rollback procedure and operator permissions remain to be captured.

**Read-only actions:** inspect production composite indexes and database location; compare with the repository definitions; inspect recent Firebase/GCP deployment history and current rules release metadata. Do not deploy rules or indexes as part of inspection.

### 3. Backup and isolated restore

- `ops/backup` declares a daily Firestore backup with 14-day retention.
- The Terraform module is explicitly **not applied**; creating scheduled backups incurs billing/storage/restore costs.
- `scripts/inspect-production-ops.sh` is a read-only inspection of schedules, READY backups, uptime checks, alert policies and notification channels. It verifies the active gcloud project and does not switch it.
- `scripts/recovery-drill.sh` is an emulator-only export/import test. It is not production backup/restore evidence.
- No production schedule, READY backup, isolated restore, restored-data validation or measured RPO/RTO is currently evidenced.

**Gate:** first obtain explicit billing/cost approval; then identify a READY backup and restore it to a unique non-default database, isolated from production traffic. Verify rules, IAM, indexes and TTL separately; validate core record relationships; test Firebase Auth recovery independently. Never restore over `(default)`.

### 4. Health checks, monitoring and alert delivery

- The API exposes `/health/live` (process liveness) and `/health/ready` (read-only Firestore dependency probe).
- `.github/workflows/production-health.yml` checks the public homepage, API liveness and readiness every five minutes and can be manually dispatched.
- `ops/monitoring` declares 60-second homepage and readiness uptime checks plus alert policies. The Terraform requires at least one supplied notification-channel ID.
- The production acceptance record says no Terraform apply, Cloud Monitoring uptime-check creation, notification-channel test, budget alert or on-call assignment has been evidenced.

**Gate:** verify GitHub monitor history and Cloud Monitoring resources; establish an operator-owned notification channel; review the plan/cost; apply only after explicit approval; send a test notification and record receipt; configure backup-failure and budget alerts; assign primary/secondary responders.

### 5. Scheduler identity, incident and support operations

- Reward Challenge expiry processing is currently described as administrator-triggered; scheduled processing and exception monitoring are not deployed.
- Any scheduler must use a dedicated workload identity, least-privilege invocation, authenticated endpoint/task, bounded batches, idempotency and visible failure alerts. Do not expose an unauthenticated cron endpoint or grant broad administrator credentials to a scheduler.
- Named primary/backup responders, severity definitions, provider escalation contacts, incident communication, support intake, data-breach triage and recovery runbooks remain unassigned or unverified in the production acceptance record.

**Gate:** decide which scheduled work is required for the free-entry pilot; document owner and cadence; provision nothing until identity and cost are approved; rehearse failure/retry and escalation without mutating financial records.

### 6. Legal, privacy and participant safeguards

- `docs/PRODUCTION_ACCEPTANCE_AND_LEGAL_REVIEW.md` is an engineering checklist, not legal advice or approval.
- Counsel must assess the actual legal entity, Nigerian Data Protection Act/GAID applicability, data-controller/processor obligations, cross-border processing (Firestore is documented in `europe-west3`), notices, lawful bases, retention, data-subject rights, breach response, vendor DPAs and transfer safeguards.
- Until counsel approves an age/consent model and product safeguards, the proposed pilot must be adults-only; a checkbox is not sufficient age verification.
- FairPlay must remain advisory with reasoned human review. The currently documented participant explanation is not a separate post-disqualification appeal process; do not claim that it is.
- Terms, competition rules, privacy notice, retention schedule, complaint/support contacts, copyright/licensing and incident/breach templates require review and approval.

**Gate:** obtain dated written sign-off from qualified Nigerian privacy/legal counsel and the business owner. Engineering cannot self-certify legal compliance.

### 7. Controlled free-entry pilot rehearsal

- Rehearse with four separate accounts and distinct roles: creator, reviewer/moderator and participants, covering publication approval, free registration, start/answer/reconnect/timeout, FairPlay explanation and human decision, tie resolution, official result publication and refresh/idempotency.
- Keep entry fees, payment collection, reward funding, payouts and refunds disabled. Reward Challenge production activation remains separately NO-GO.
- Record sanitized evidence, UTC timestamps, operator, reviewer, discrepancies, rollback/stop criteria and participant-support path. Never retain credentials or personal data in CI artifacts.

## Phase 12 execution order

1. **Source/runbook correctness and migration audit:** align documentation with confirmed AI Studio test topology; complete Firestore/Auth/storage dependency and data-access inventory; define the future PostgreSQL migration seam without changing production data.
2. **Read-only runtime evidence:** inspect the AI Studio server runtime, secret binding, Firebase project/database, domains/Auth authorized domains and same-origin API behavior. Use Cloud Run inventory only if the owner later selects and approves option B.
3. **Safe runtime acceptance:** repeat root/liveness/readiness and authenticated profile smoke checks with a fresh short-lived token held locally; witness real sign-in and session invalidation.
4. **Dedicated infrastructure design:** produce a costed VPS/domain/TLS/object-storage/backup/monitoring plan and PostgreSQL schema/migration proposal; no provisioning or migration without owner approval.
5. **Backup/restore approval and rehearsal:** do not proceed to billable schedule creation or restore until explicit cost approval.
6. **Monitoring, scheduler, legal and operational sign-off:** approve costs/recipients/identity; prove alert delivery and safe retry; obtain counsel/business/operations approvals and define adult-only eligibility, support and incident arrangements.
7. **Free-entry pilot rehearsal:** run the witnessed lifecycle and record a formal GO/NO-GO review. No payment or live-money activation is included.

## Initial gate register

| Gate | Initial status | Evidence needed to close |
|---|---|---|
| Production topology / identity / CORS | PARTIAL — owner confirmed AI Studio same-origin as the interim test runtime; live server identity, secret binding, exact host and smoke evidence remain unverified | AI Studio runtime/secret inspection, Firebase identity and domain/Auth/CORS acceptance evidence |
| Dedicated infrastructure / PostgreSQL migration | PARTIAL — static source inventory, relational model, eleven versioned SQL migrations (0001–0011), four paired Firestore/PostgreSQL repository slices (learning progress, progression awards, attempt-answer submission and result disputes), additional PostgreSQL adapters for registrations, result publication and result governance, real PostgreSQL integration/CI tests and guarded staging/backup/restore tooling are committed; live census, remaining domain adapters and real restore rehearsal are outstanding | Owner-approved live Firestore census; completed domain repository coverage; costed VPS/domain plan; encrypted backup/restore rehearsal; signed reconciliation and rollback evidence |
| Rules / indexes / rollback | PARTIAL — source definitions exist; prior index deployment was owner-confirmed | Production-vs-repository comparison, deployed rules/index state and rollback record |
| Managed backup / restore | BLOCKED — module not applied; billing approval absent | Approved schedule, READY backup, isolated restore and validation/RPO/RTO report |
| Monitoring / alert delivery | BLOCKED — Terraform prepared, no apply or receipt evidence | Approved plan, deployed checks/policies, operator-owned channel and received test alert |
| Scheduler / incident / support | OPEN — expiry remains admin-triggered; ownership not assigned | Approved scheduler identity/runbook, named responders and rehearsed escalation |
| Legal / privacy / safeguards | BLOCKED — checklist only; no counsel sign-off | Written counsel/business approvals and final participant-facing policies |
| Free-entry pilot rehearsal | NOT RUN | Four-account witnessed rehearsal and signed decision record |

## Safety and approval boundaries

- No billing enablement, paid service activation, Terraform apply, backup schedule creation, managed restore, production deployment, IAM change, rules/index deployment, scheduler creation, or production data mutation without the required explicit owner approval.
- Never request or store service-account private keys, ID tokens, passwords, reset links, verification codes or provider secrets in chat, commits or CI logs.
- Keep production Reward Challenges and all live-money paths disabled. A free-entry pilot does not imply authorization for financial features.
- Any failed or unproven mandatory gate keeps the external pilot at **NO-GO**.

## Operator inventory evidence — 16 December 2026

The owner executed `npm run ops:inspect-runtime` from an authenticated operator workstation against the explicitly targeted `quizare-prod` project. Sanitized findings:

- Project access succeeded; project ID `quizare-prod`, project number `162299343645`, lifecycle `ACTIVE`.
- Billing inspection succeeded and returned `billingEnabled: false` with an empty billing account name.
- The Cloud Run inspection then failed with `SERVICE_DISABLED`: the Cloud Run Admin API (`run.googleapis.com`) has not been used in this project or is disabled.
- The corrected script did not offer an interactive enablement prompt and did not enable the API. It stopped at the unavailable Cloud Run API as designed.
- The operator's active gcloud project remained `conv-studio-prod-26`; the inspection explicitly targeted `quizare-prod` without changing global configuration.

**Interpretation:** The owner subsequently confirmed option A (AI Studio full-stack/same-origin) as the current interim test runtime. Cloud Run option B remains disabled and deferred; this does not prove the live AI Studio runtime identity, server-only Firebase Admin secret binding or current deployed revision. Do not enable Cloud Run or attach billing as an inspection workaround. Inspect the AI Studio runtime in its operator console. Any future Cloud Run selection, API enablement or billing requires separate explicit owner approval.

## Runtime inventory tooling added

The repository now includes `scripts/inspect-production-runtime.sh`, exposed as `npm run ops:inspect-runtime` and syntax-checked by the CI workflow.

The script is deliberately read-only and applies to **runtime option B (standalone Cloud Run) only**. All gcloud prompts are disabled for the duration of the script; disabled APIs cause a safe failure instead of an enablement prompt. It is not an AI Studio runtime inspector; a missing Cloud Run service does not disprove option A. The owner has confirmed AI Studio as the current test runtime. Cloud Run inventory is relevant only if option B is later selected and separately approved. It:
- Reports the active gcloud project without changing it; every resource command explicitly targets `quizare-prod` (or the explicitly configured `QUIZARE_GCP_PROJECT_ID`).
- Reports the active gcloud identity, project lifecycle and billing linkage.
- Inspects the Cloud Run service URL, ready revision, conditions, resource envelope and runtime service account without printing environment-variable values.
- Lists Cloud Run revisions and reports only environment-variable names and Secret Manager reference names/versions.
- Inspects project-level role bindings granted to the runtime service account (not inherited organization/folder or every resource-level grant), Firestore database identity/location, composite indexes and Cloud Run domain mappings.
- Lists Firebase Hosting site IDs when the Firebase CLI is installed.
- Disables interactive gcloud prompts and uses quiet mode so an unavailable API cannot trigger an enablement prompt. An unavailable API is reported as an inspection failure; the script does not enable APIs/billing, alter IAM, expose secret values, or mutate production data.

Run it from an authenticated operator workstation:

```bash
npm run ops:inspect-runtime
```

Then run the existing backup/monitoring inventory separately:

```bash
npm run ops:inspect-production
```

Capture the sanitized output with the UTC timestamp, operator identity and reviewed project ID. Review before sharing; remove personal email addresses if the evidence is being circulated beyond the operational owners. Do not paste tokens, credentials, private keys or secret values.

**Evidence boundary:** the new script has been added to source control and CI shell-syntax validation. It has not been executed against `quizare-prod` in this environment because no authenticated Google Cloud CLI session is available here. Its output is required only if option B is selected; option A requires a separate AI Studio runtime inspection. The AI Studio topology is owner-confirmed, but its platform-level runtime identity and secret binding are not yet evidenced here. The command reports Hosting site IDs, not proof of custom-domain ownership, DNS or TLS; verify those separately in Firebase Hosting and the authoritative DNS provider.



## Phase 12 engineering progress — 17 December 2026

This is a dated progress update to the original seven-gate register above; it does not replace the exit standard or authorize production operations.

### Engineering evidence added

- The PostgreSQL migration set now contains nine versioned migrations (`0001`–`0009`), including result governance, FairPlay disputes and quiz registration lifecycle tables. The schema and migration work remains non-production and is exercised against isolated test databases.
- Four repository domains now have both Firestore and PostgreSQL adapters: learning progress, progression award processing, attempt-answer submission and result disputes. PostgreSQL implementations also exist for quiz registrations, result publication and result governance. This is incremental migration-seam work; it is not complete datastore portability. Quiz start/finalization/scoring, quiz authoring/governance paths and reward/financial workflows still contain Firestore-coupled behavior and require domain-by-domain extraction and contract coverage.
- Registration lifecycle and reconciliation acceptance now cover atomic registration/count/audit writes, idempotency, lifecycle restrictions, user-scoped cursor pagination, rollback on audit-write failure, and seven cross-store discrepancy fixtures. CI uses demo Firebase emulators and a dedicated isolated PostgreSQL reconciliation database. The owner previously confirmed the same seven-scenario matrix passed locally against loopback `quizare_test`; no production Firestore access was used.
- Result-dispute repository work adds submission, evidence references, independent reviewer decisions and one-time appeals on the PostgreSQL adapter. These capabilities remain subject to the existing domain and integration tests; they do not authorize a live datastore switch.
- Dashboard follow-ups committed as `3f7ce13` and `ea80ae5` reduce repeated catalogue reads and provide a direct path to the complete cursor-paginated verified history. These are supporting data-efficiency and discoverability improvements made during Phase 12, not a return to Phase 8.

### Current CI evidence on main

- Quality Gate [50075946242](https://github.com/maxxmitchy/quizare/actions/runs/50075946242) passed on `ea80ae5`. Its backend/frontend lint, type checks, unit/integration tests, Firestore rules and authorization checks, recovery drill, migrations, reconciliation emulator acceptance and production builds passed.
- Full CI [50075946204](https://github.com/maxxmitchy/quizare/actions/runs/50075946204) completed on `ea80ae5`: the TypeScript, unit, security and build job passed; Playwright recorded 37 passed, 14 skipped and 3 failed. All three failures are the same creator/reviewer role-acceptance scenario across desktop, tablet and mobile, timing out after reload while waiting for the admin-only `Preview as participant` button. This is the already-known role-hydration failure category, not a new failure area; assertions remain intact.
- The next documentation/inventory commit `23acc89` triggered Quality Gate [50081130748](https://github.com/maxxmitchy/quizare/actions/runs/50081130748) and Full CI [50081130776](https://github.com/maxxmitchy/quizare/actions/runs/50081130776). Both were still in progress at the time of this update; these runs may be superseded by the next audit-only correction.

### Updated gate position

| Gate | Current position | Remaining evidence / action |
|---|---|---|
| Production topology / identity / CORS | PARTIAL — owner-confirmed interim AI Studio same-origin test runtime; repository smoke and health-check tooling exists | Operator must inspect the actual AI Studio deployment URL, server runtime identity and server-only Firebase Admin secret binding; verify Firebase project/database, Auth domains, same-origin behavior and repeat root/liveness/readiness plus authenticated profile checks against the current deployed revision. |
| Dedicated infrastructure / PostgreSQL migration | PARTIAL — eleven migrations and the repository slices listed above are implemented and tested in isolated environments | Complete the live Firestore census and source-to-relational mapping; extract remaining Firestore-coupled domains; add contract/integration coverage for each; cost and approve the future VPS/domain/object-storage plan; rehearse encrypted backup/restore and reconciliation. No provisioning or cutover is authorized. |
| Rules / indexes / rollback | PARTIAL | Compare deployed production rules/index state and rollback evidence with current source definitions; read-only inspection only until approved. |
| Managed backup / restore | BLOCKED — no billing/cost approval or production restore evidence | Requires explicit cost approval, a READY backup and an isolated restore rehearsal with measured RPO/RTO. |
| Monitoring / alert delivery | BLOCKED — Terraform is prepared, but no approved apply or test-alert receipt is evidenced | Requires approved cost and operator-owned notification channel, deployed checks/policies, and a witnessed test notification. |
| Scheduler / incident / support | OPEN | Decide pilot-required scheduled work; assign named responders and rehearse least-privilege scheduler failure/retry and escalation. |
| Legal / privacy / safeguards | BLOCKED | Obtain dated written Nigerian legal/privacy counsel and business-owner sign-off; finalize adult-only eligibility, notices, retention, support and incident processes. |
| Free-entry pilot rehearsal | NOT RUN | Conduct the witnessed four-account lifecycle rehearsal and record a signed GO/NO-GO decision. |

### Next Phase 12 engineering slice

Continue the non-production migration-readiness work: reconcile every Firestore collection/path and backend read/write/transaction against the relational data dictionary and proposed table catalogue; mark each domain as (a) Firestore-only, (b) paired adapter with contract tests, (c) PostgreSQL-only engineering adapter, or (d) not yet modeled. Do not provision infrastructure, export production data, enable billing, deploy production rules/indexes, create backup schedules, activate payments or change Firestore authority. Runtime-console and production evidence gates remain operator-owned and must be recorded only after the actual checks are performed.


### Inventory correction

The route-to-collection map in `POSTGRESQL_MIGRATION_DATA_DICTIONARY.md` now reflects that the PostgreSQL result-publication and result-governance adapters are on `main`, not on an isolated feature branch. Both remain engineering-only adapters; the Firestore routes are still authoritative. The data dictionary also now records the full current adapter matrix and the eleven migrations.


### Phase 12 execution update — 17 December 2026

- The current route-source audit now distinguishes the paired answer-submission adapter from the still-Firestore-coupled attempt start/finalization/scoring workflow.
- Reward-finance source mapping is now explicit. Migration 0010 and a PostgreSQL-only engineering repository cover checkout reservation, idempotency, checkout completion and unknown-outcome locking. The live route remains Firestore-backed; provider verification, payout, private payout destinations, refunds and reconciliation still need extraction. The Firestore reward_disputes collection maps to SQL result_disputes through the shared dispute repository.
- The relational model now records the existing paired result-dispute service/adapters correctly and no longer says that adapter is absent.
- A targeted Playwright synchronization change reconfirms the admin-only navigation after a full reload before asserting the admin preview action. It does not remove or weaken the authorization assertion. The next CI run will determine whether it resolves the browser failure.

### Next engineering slice

Continue the isolated PostgreSQL reward-funding boundary with provider-adapter contract coverage, operational reconciliation observability and lease-expiry/retry acceptance. Migrations 0010–0011 and the verification service now cover checkout reservation, idempotency, exact provider verification, atomic funding transitions, late/duplicate lookup protection and expiring concurrent-worker claims. Keep provider I/O outside SQL transactions, preserve integer minor units, use synthetic tests only, and do not enable paid production flows. In parallel, retain the separate attempt-finalization/FairPlay orchestration gap; do not claim the answer-submission adapter covers it.


### Phase 12 reward-funding checkout slice — 17 December 2026

- Added migration 0010 for reward_funding, reward_funding_attempts and reward_funding_idempotency. The migration uses NGN integer minor units, unique merchant references, hashed idempotency keys, one-active-attempt uniqueness and a current-attempt foreign key.
- Added RewardFundingRepository and PostgresRewardFundingRepository for atomic checkout reservation, exact idempotent replay, completion with a hosted checkout URL, and unknown-outcome locking. Provider network calls remain outside repository transactions.
- Added real-PostgreSQL integration tests for idempotent reservation/completion and unknown-outcome lockout. The tests use synthetic quiz fixtures and the existing isolated test database.
- This remains a PostgreSQL-only engineering adapter. Migrations 0010–0011 and the verification service now support exact provider-result verification, atomic quiz funding-state transitions, bounded reconciliation and expiring worker claims. The live reward-funding route still uses Firestore; no concrete provider wiring, route wiring, dual-write, payment activation or production cutover occurred.
- Initial CI on commit 340cc1c exposed three strict TypeScript errors in the new adapter/test (the integration-test discriminant narrowing and two possibly-undefined RETURNING rows). These were corrected in commit e62bae8. The e62bae8 runs were superseded by the documentation/source-mapping correction in 561f3b3 before completion. Quality Gate [50085058100](https://github.com/maxxmitchy/quizare/actions/runs/50085058100) is queued on 561f3b3; Full CI [50085057989](https://github.com/maxxmitchy/quizare/actions/runs/50085057989) has started, with backend container initialization in progress. No pass is claimed for the reward-funding slice yet.


### Phase 12 reconciliation concurrency and session restoration update — 17 December 2026

- Migration 0011 adds expiring claim-token/expiry fields and a partial index for unresolved reward-funding attempts.
- The PostgreSQL repository atomically claims bounded reconciliation candidates with row-level SKIP LOCKED semantics. Provider network calls happen after the claim statement commits; no SQL lock is held across provider I/O.
- The verification service uses a per-worker UUID claim token and bounded five-minute lease. It releases claims after provider success/failure handling; if a worker exits unexpectedly, another worker can reclaim the attempt after lease expiry. The existing verifyFunding transaction remains the final authority for exact provider identity, amount/currency, current-attempt identity and idempotent state transitions.
- Service tests cover claim/release ordering and deferred provider failures. Real PostgreSQL integration tests cover competing workers, non-owner release rejection, explicit release and lease expiry.
- The responsive browser acceptance test now waits for the restored authenticated state before checking role navigation. Initial persisted-session hydration uses the already-signed ID-token claims, while subsequent auth transitions force-refresh claims so newly provisioned roles are picked up at sign-in. The privileged navigation assertion remains intact.
- Quality Gate [50142708875](https://github.com/maxxmitchy/quizare/actions/runs/50142708875) passed on commit `1b912ad5`, including backend typecheck/tests, real PostgreSQL integration, migration application, frontend/rules/authz checks and production builds. Full CI [50142709039](https://github.com/maxxmitchy/quizare/actions/runs/50142709039) was queued at the time of this update; responsive Playwright verification is not yet claimed.
- These remain engineering-only PostgreSQL components. Firestore remains the live authority; no provider wiring, dual-write, payment activation, infrastructure provisioning or cutover occurred.

### Next Phase 12 engineering slice

Add provider contract tests for the concrete TransactPay adapter when that adapter is selected and credentials/test environment are explicitly available; add reconciliation metrics and operator-visible deferred/expired-lease reporting without exposing payment secrets. In parallel, continue the remaining Firestore-to-PostgreSQL repository extractions for attempt start/finalization/scoring and reward payout/refund ledgers. Do not wire the isolated adapter into live routes or enable payments as part of this work.



### Phase 12 execution update — attempt lifecycle, reward settlement and reconciliation telemetry (18 December 2026)

This update extends the engineering inventory; it does not change the seven external release gates or authorize production operations.

- Migration 0013 adds isolated PostgreSQL attempt-start event persistence, result-finalization markers, payout/refund aggregates and attempts, idempotency hashes, append-only financial events and reconciliation run summaries.
- `PostgresAttemptStartRepository` implements the existing start contract with quiz-row locking, live/reward eligibility checks, fixed timing persistence and conflict-safe retries.
- `PostgresAttemptResultFinalizationRepository` uses the shared deterministic scorer, protected answer-key rows and one-result-per-attempt uniqueness. Its transaction is idempotent. It does not yet reproduce Firestore reward-claim, FairPlay, progression and audit side effects; full orchestration parity remains open.
- `PostgresRewardSettlementRepository` implements payout/refund reservation and transitions with idempotency, current-attempt checks, NGN integer minor units, verified-funding linkage for refunds, cross-ledger exclusion and append-only event keys. Payout eligibility still depends on a caller-supplied confirmed winner and independently verified beneficiary; those relational aggregates and provider workflows remain open.
- `PostgresReconciliationObservabilityRepository` provides aggregate-only snapshots and durable run lifecycle counters for pending finalization, funding leases, payout/refund backlog, unknown attempts and deferred events. The adapter is not mounted as a live PostgreSQL admin endpoint. Existing Firestore operations remain authoritative.
- Real-PostgreSQL integration tests were added for attempt start, attempt scoring/finalization, payout/refund settlement and reconciliation observability. The backend test script now includes them. They require the isolated `QUIZARE_TEST_DATABASE_URL`; no production database is used.

**Safety:** Firestore remains production authority. No PostgreSQL adapter was wired into live routes; no dual writes, production export/backfill, infrastructure provisioning, payment activation, billing change, production migration or cutover occurred. All real-money flows remain disabled.

**Acceptance still required:** execute the latest CI end-to-end; confirm the PostgreSQL test database applies migrations 0001–0013 in order and all integration tests actually execute (not skip); run emulator authorization and responsive Playwright; fix every new failure without weakening assertions. Then finish the remaining side-effect orchestration parity, winner/beneficiary relational verification, provider contract/webhook/reversal coverage, production operator alert delivery and complete collection census. The external runtime, backup, monitoring, legal and pilot gates remain independently open as recorded above.



### PostgreSQL reconciliation report — 18 December 2026

The aggregate-only reconciliation snapshot now has a read-only operator entry point: from `backend/`, run `npm run ops:postgres-reconciliation` with `QUIZARE_TEST_DATABASE_URL` or `DATABASE_URL` pointing to a database explicitly named test, staging, migration or sandbox. The command refuses production-like names, reports a 24-hour backlog/run snapshot and does not mutate financial records. This is isolated engineering visibility, not a production PostgreSQL endpoint; Firestore remains the live operations authority.



### Phase 12 attempt-finalization parity and reward-claim integration coverage — 19 December 2026

- Migration 0014 adds isolated PostgreSQL persistence for attempt audit events, FairPlay cases, member attempt progression, reward claims and reward candidates. Migration 0015 expands the result completion-status constraint to include `UNDER_REVIEW`.
- PostgreSQL finalization now writes the audit event, focus-loss FairPlay case, member progression and reward candidate/claim changes in the same transaction as the result. Replay returns the committed result before side effects, preventing duplicate writes.
- Reward-claim integration coverage now exercises competing perfect-score candidates, accepted-ordinal winner selection, claim freezing at `AWAITING_REVIEW`, retained candidate history and exactly-once counters across concurrent finalization replays. It uses synthetic records and the isolated `QUIZARE_TEST_DATABASE_URL` only.
- The test suite runs against ephemeral PostgreSQL in CI. Quality Gate [50499721521](https://github.com/maxxmitchy/quizare/actions/runs/50499721521) passed on `990229ae27efdaf7e8726cdbb7535aeb85b30a6d`, including the trusted API typecheck/tests/build and frontend/rules/browser-domain checks. Full CI [50499721456](https://github.com/maxxmitchy/quizare/actions/runs/50499721456) is still running; responsive Playwright and the full TypeScript/unit/security/build job have not yet completed, so Full CI acceptance is not claimed.
- A separate Playwright failure on the preceding commit was diagnosed from its captured browser artifact: the shared sign-in helper unconditionally expected the authentication dialog to close, but the test's final step intentionally signs in a suspended participant and expects the dialog to remain open with an account-restriction alert. The helper now recognizes either successful dialog closure or the explicit suspended/disabled outcome. It does not weaken the suspension assertion or change application authentication behavior. The fix is commit `990229ae27efdaf7e8726cdbb7535aeb85b30a6d`.

**Safety and authority:** These are PostgreSQL-only engineering adapters and tests. Firestore remains production authority. No live route switch, dual-write, production database migration, provider activation, payment processing or infrastructure cutover occurred.


### Phase 12 execution update — payout beneficiary identity and challenge sponsors (19 December 2026)

- Migration 0016 adds a durable `beneficiary_user_id` to the isolated PostgreSQL payout aggregate, backfills existing engineering rows from `winner_user_id`, makes the field non-null, and adds a database CHECK constraint requiring the beneficiary to equal the confirmed winner.
- `ReserveSettlementCommand` now requires both winner and beneficiary identities for payouts; the repository rejects missing or mismatched identities before opening a transaction. Idempotency replay also verifies the original winner/beneficiary binding, and integration assertions cover mismatched, missing and replay-substituted identities plus direct database constraint enforcement.
- Firestore remains the production authority. The PostgreSQL payout/refund adapter remains isolated; no production settlement route, provider webhook, live payout or payment flow is activated by this change. The new integration case requires the isolated `QUIZARE_TEST_DATABASE_URL` and must execute in CI rather than skip.
- Challenge sponsors are now an optional per-challenge field. The creator's People step accepts up to ten sponsor names with optional HTTPS website URLs; trusted server validation rejects malformed names, non-HTTPS links and excessive entries; the canonical quiz document stores the normalized list; public discovery and direct challenge lookup already return the safe challenge document fields; the shared challenge details view renders the sponsor list for both public and invitation-authorized challenge views. Legacy challenges without sponsors remain valid and do not show an empty panel.
- Sandbox verification: root TypeScript check passed; frontend unit suite passed (9 files, 69 tests); backend TypeScript check passed; focused lifecycle tests passed (30 passed). PostgreSQL integration tests were skipped locally because this sandbox has no `QUIZARE_TEST_DATABASE_URL`; CI's ephemeral PostgreSQL job must provide the authoritative integration result.
- The broader attempt-finalization orchestration, complete Firestore collection census, provider webhook/reversal contracts, operator alert delivery, live runtime identity, backups/restore, legal/privacy sign-off and free-entry pilot remain open. No infrastructure, billing, production database or Firestore authority changes were made.


### Phase 12 engineering completion & ownership matrix — 25 December 2026

**Decision boundary:** Engineering workstreams 1–3 are complete in repository source (`0001`–`0019`), while production runtime, live Firestore census, backup/restore, alerting, legal sign-off and free-entry pilot rehearsal remain Operator/Owner-owned external gates. Production pilot and live-money activation remain **NO-GO**.

#### Completed code-owned engineering deliverables

1. **Administrator preview restoration & isolation:** Restored across drafts, scheduled, live and finalized challenges with reload/back-navigation recovery and strict Firestore + PostgreSQL isolation from official attempts, answers, results, leaderboards, FairPlay, progression and audit ledgers.
2. **Admin-only Instant-Publish Competition Mode (`ADMIN_INSTANT_COMPETITION`):** Server-enforced admin-only publishing with zero-moderator-review acknowledgement, UTC schedule windows, immediate shareable link (`/quizzes/:quizId`), atomic first-perfect-completion winner finality (`quiz_competition_winners/{quizId}`), public winner UI and explicit `firestore.rules` default-deny coverage. Ordinary creator publishing remains unchanged and live-money payments/payouts remain disabled.
3. **PostgreSQL isolated engineering parity (`0001`–`0019`):**
   - Closed attempt-finalization parity gaps: `PostgresAttemptResultFinalizationRepository` now strictly rejects `is_admin_preview` attempts (`ADMIN_PREVIEW_ISOLATED`) and implements atomic `ADMIN_INSTANT_COMPETITION` first-perfect winner finality (`quiz_competition_winners` immutability trigger, `quizzes` status finalization, `member_attempt_progress.quizzes_won` and `instant_competition_audit_events`).
   - Closed reward settlement adapter gaps: `PostgresRewardSettlementRepository` now implements `recordPrivateBeneficiaryDestination` (`reward_payout_private_destinations`, opaque provider refs + SHA-256 fingerprints, raw bank account numbers rejected) and fail-closed `ingestVerifiedProviderWebhook` (`reward_provider_webhooks`, `signature_verified = true` check constraint, event-ID deduplication, payload-digest conflict rejection and automatic `RECONCILIATION_REQUIRED` routing on amount/currency/reference mismatch). Zero provider network I/O occurs inside SQL transactions.
   - Wired `admin-instant-competition.test.ts`, `postgres-reward-claim.integration.test.ts` and `postgres-parity-contracts.test.ts` into `backend/package.json`.

#### Explicit separation: Gemini / Code-Owned vs Operator / Owner-Owned

| Gate / Workstream | Owner | Current Status | Blocking Action |
|---|---|---|---|
| Admin preview isolation & Admin Instant Competition | Gemini / Code | **Implemented & unit/browser-tested** | Run CI emulator + Playwright suites on `main` |
| Isolated PostgreSQL schema (`0001`–`0019`) & parity adapters | Gemini / Code | **Implemented & contract-tested** | Run CI ephemeral PostgreSQL 16 integration suite (`QUIZARE_TEST_DATABASE_URL`) |
| Production topology, AI Studio runtime identity & secret binding | Operator / Owner | **OPEN** | Inspect AI Studio operator console and repeat `npm run smoke:production` with a fresh local token |
| Deployed `firestore.rules` / `firestore.indexes.json` verification | Operator / Owner | **OPEN** | Compare live `quizare-prod` rules/indexes against repo; deploy updated `firestore.rules` after review |
| Live read-only production Firestore collection census | Operator / Owner | **OPEN** | Run approved read-only Admin SDK inventory against `quizare-prod` |
| Managed backup schedule & isolated restore drill | Operator / Owner | **BLOCKED** | Approve billing/cost, enable schedule, restore READY backup into non-default DB |
| Monitoring, alert delivery & scheduler identity | Operator / Owner | **BLOCKED** | Approve channel/cost, apply `ops/monitoring`, verify test alert delivery |
| Legal / privacy / Nigerian NDPA & GAID sign-off | Operator / Counsel | **BLOCKED** | Obtain dated written counsel + business sign-off |
| 4-account witnessed free-entry pilot rehearsal | Operator / Owner | **NOT RUN** | Execute 4-role pilot and sign GO/NO-GO decision record |
| Dedicated VPS + PostgreSQL cutover | Operator / Owner | **NOT AUTHORIZED** | Complete remaining Firestore-coupled domain adapters, live census, costed VPS plan and staged cutover rehearsal |

### Final engineering hardening update — 26 December 2026

- **Code-owned deliverables completed & verified in sandbox:**
  - FairPlay second-stage independent post-disqualification appeal workflow (`fairplay_appeals`, `user_notifications`, 7-day deadline, conflict-of-interest checks, immutable decisions, non-mutating manual correction procedure).
  - End-to-end sponsor workflow hardening (`PUT` CORS fix, duplicate detection, broken-logo unmount fallback, mobile safety, Playwright coverage).
  - Read-only, PII-redacted operational diagnostics (`GET /v1/admin/operations/diagnostics` + Admin Console panel) covering all 10 required reliability signals.
  - Engineering-only PostgreSQL migration `0020_fairplay_appeals_notifications_and_identity.sql`, `PostgresFairPlayAppealRepository`, `PostgresIdentityAdminRepository`, and expanded parity contract tests (`0001`–`0020`). Zero dual writes; Firestore remains sole production datastore.
  - Parallel non-cancelling Playwright CI matrix (`chromium-desktop`, `chromium-tablet`, `chromium-mobile`) and screenshot-led visual audit across `320px–1440px` in Light and Dark themes (`docs/UI_UX_AUDIT.md`).
- **New Firestore root namespaces to include in rules deployment & future live census:** `fairplay_appeals` (server-only, client read/write denied) and `user_notifications` (owner-only client read, server-only write).
- **Operator/owner decision:** Production release, external free-entry pilot, Reward Challenge activation, live money movement, and PostgreSQL cutover all remain **NO-GO** until owner-owned CI, rules deployment, live runtime inspection, backup/restore, alerting, legal/NDPA sign-off, and 4-account pilot rehearsal gates are completed and signed.


