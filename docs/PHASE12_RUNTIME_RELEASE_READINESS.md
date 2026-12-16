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
- **Production runtime choice is not yet confirmed.** `PRODUCTION_RUNTIME_VERIFICATION.md` documents AI Studio full-stack/same-origin as option A and standalone Cloud Run as option B. The repository's `.env.example` leaves `VITE_QUIZARE_API_URL` empty by default for same-origin API requests. Cloud Run service `quizare-api` in `europe-west3` is a prepared alternative, not evidence of the deployed runtime; its deployment runbook says billing is not authorized. The 512 MiB / 1 CPU / scale-to-zero / max-three / 60-second envelope applies only to that Cloud Run option.
- Backend production configuration enforces the `quizare-prod` project/database and requires either explicit trusted CORS origins or the deliberate same-origin mode.
- The production acceptance record names `https://quizare.ai.studio` as the origin exercised. The Cloud Run example previously named `https://quizare-prod.web.app`. These must be reconciled against the actual deployed frontend and hosting configuration before deployment.
- Firebase Admin uses ADC only when `FIREBASE_USE_ADC=true` in production (or a project-matched service-account secret is supplied). The deployment command omitted the explicit ADC flag; this was corrected in `CLOUD_RUN_DEPLOYMENT.md`. No service-account private key should be placed in the image, repository, browser build or chat.

**Not yet evidenced**
- Which runtime option (A or B) the owner has selected, and whether the live frontend/API topology matches it.
- Actual frontend hosting provider, custom-domain mapping, API base URL and complete allowed-origin list.
- For option B only: whether Cloud Run is deployed and serving the current revision, plus its effective service account, IAM bindings, secret references, revision environment and ingress/invoker settings. For option A: the actual AI Studio server runtime identity, server-only Firebase Admin secret binding and same-origin mode must be inspected in that platform.
- Billing status. The deployment runbook explicitly says billing is not authorized/enabled and deployment is blocked pending owner approval.
- Current live root/liveness/readiness and authenticated API checks for this release candidate. The production acceptance record contains prior owner-reported root 200, liveness 200, readiness 200, authenticated profile 200 and CORS preflight 204; these are historical evidence and must be repeated against the current revision.

**Read-only actions:** verify active gcloud project, billing status, Cloud Run service/revisions, service account, IAM policy, service environment variable *names* (never values), Firebase project/database/location, Hosting domains and DNS/TLS. Run `npm run smoke:production` only with a fresh short-lived token held locally; never paste or log it.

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

1. **Source/runbook correctness:** keep deployment instructions aligned with production initialization requirements; validate Terraform formatting/plan without applying.
2. **Read-only production inventory:** capture the owner-selected runtime option (A/B), project, billing, actual host/runtime identity, Firebase database/location, hosting domains/CORS, indexes/rules metadata, backups and monitoring. Use Cloud Run inventory only for option B.
3. **Safe runtime acceptance:** repeat root/liveness/readiness/CORS and authenticated profile smoke checks with a fresh short-lived token held locally; witness real sign-in and session invalidation.
4. **Backup/restore approval and rehearsal:** do not proceed to billable schedule creation or restore until explicit cost approval.
5. **Monitoring and scheduler:** review plans, approve costs/recipients/identity, deploy only with explicit approval, and prove alert delivery and safe retry.
6. **Legal and operational sign-off:** counsel, business owner and operations owner approve the documents, adult-only eligibility, support and incident arrangements.
7. **Free-entry pilot rehearsal:** run the witnessed lifecycle and record a formal GO/NO-GO review. No payment or live-money activation is included.

## Initial gate register

| Gate | Initial status | Evidence needed to close |
|---|---|---|
| Production topology / identity / CORS | BLOCKING DECISION — runtime option A (AI Studio same-origin) vs B (Cloud Run) not yet confirmed; live identity and exact origins unverified | Owner's written A/B selection, matching host/runtime identity inventory, domain/CORS and live smoke evidence |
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

**Interpretation:** Cloud Run option B cannot currently be inspected through this project while its API is disabled. This is not proof that Quizare's live application is unavailable and does not distinguish option A (AI Studio same-origin) from option B (Cloud Run). Do not enable the API or attach billing as an inspection workaround. The runtime owner must confirm the deployed topology; if option A is selected, inspect its AI Studio server runtime and server-side Firebase Admin identity in that platform. If option B is selected, enabling Cloud Run and any required billing/services requires separate explicit owner approval.

## Runtime inventory tooling added

The repository now includes `scripts/inspect-production-runtime.sh`, exposed as `npm run ops:inspect-runtime` and syntax-checked by the CI workflow.

The script is deliberately read-only and applies to **runtime option B (standalone Cloud Run) only**. All gcloud prompts are disabled for the duration of the script; disabled APIs cause a safe failure instead of an enablement prompt. It is not an AI Studio runtime inspector; a missing Cloud Run service does not disprove option A. The owner must select A or B in `PRODUCTION_RUNTIME_VERIFICATION.md` before using its output as release evidence. It:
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

**Evidence boundary:** the new script has been added to source control and CI shell-syntax validation. It has not been executed against `quizare-prod` in this environment because no authenticated Google Cloud CLI session is available here. Its output is required only if option B is selected; option A requires a separate AI Studio runtime inspection. Neither path is currently evidenced here. The command reports Hosting site IDs, not proof of custom-domain ownership, DNS or TLS; verify those separately in Firebase Hosting and the authoritative DNS provider.

