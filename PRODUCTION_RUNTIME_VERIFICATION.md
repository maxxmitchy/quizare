# QUIZARE Production Runtime Verification & Go-Live Gate

**Current decision: NO-GO until live evidence is attached.** Source configuration is not proof of the active production deployment.

## 1. What the repository currently establishes

| Item | Source-backed intended configuration | Live status |
|---|---|---|
| Firebase project | `quizare-prod`, project number `162299343645` | Must verify in Console/CLI |
| Firestore | `(default)`, region `europe-west3` | Must verify live |
| Web Auth domain | `quizare-prod.firebaseapp.com` | Must verify authorized domains |
| Hosting origin | Initial Firebase Hosting origin `https://quizare-prod.web.app` | Must verify actual domain/DNS |
| Auth providers | Email/Password and Google | Must test on final domain |
| API | AI Studio full-stack, same-origin `/v1` | Confirmed by owner as current test runtime; not the future dedicated-server architecture |
| Cloud Run | Project `quizare-prod`, region `europe-west3`, Node 22, port 8080 | Deployment blocked pending separate billing approval |
| Admin identity | AI Studio server-side service-account secret or Cloud Run ADC/runtime service account | Must verify active runtime identity and project |
| CORS | Same-origin mode for AI Studio; explicit `CORS_ORIGINS` for standalone API | Must verify exact origin behavior |

Do not infer an actual production runtime from `server.ts`, `firebase.json`, documentation or a successful local build.

## 1A. Confirmed interim and target deployment direction — 16 December 2026

The owner has confirmed that the current test deployment is hosted directly through Google AI Studio. Treat this as **Option A (interim test runtime)**. The Cloud Run service is not the current application runtime, and the read-only Cloud Run inventory failure (Cloud Run Admin API disabled; billing not enabled) is expected for this topology. Do not enable the API, link billing, or deploy Cloud Run to make the inventory command succeed.

The owner intends to move Quizare to dedicated infrastructure when a VPS is affordable, using a dedicated domain and PostgreSQL. The working planning horizon is approximately two weeks from 16 December 2026; this is a target for readiness planning, not a guaranteed launch date or authorization to deploy. Until the owner confirms the VPS, domain, database and migration choices, all exact provider, region, hostname, sizing, cost and cutover details remain undecided.

**Interim operating rule:** continue controlled testing on AI Studio. Do not treat the AI Studio test deployment as approval for public production traffic, and do not make production data changes merely to complete this checklist.

**Dedicated-infrastructure preparation workstream:** before cutover, produce and review:
- a target architecture and costed VPS specification (CPU, RAM, disk, bandwidth, backups and recovery headroom);
- a dedicated domain/DNS/TLS plan, including canonical host, redirects, email/action-link domains and environment separation;
- a PostgreSQL data model and explicit migration plan from the currently deployed persistence layer, including data mapping, IDs, constraints, indexes, transactions, rollback and reconciliation;
- a decision on whether Firebase Authentication remains the identity provider or is replaced, with session/token validation and role/claims migration specified;
- server-side secret management, least-privilege service identities, firewall/SSH hardening, patching and deployment access;
- automated CI/CD, health/readiness checks, structured logs, monitoring, alert delivery and an incident owner;
- encrypted automated backups, retention, off-host copies and a tested restore rehearsal;
- staging acceptance, production smoke tests, a low-risk cutover plan, rollback criteria and an explicit owner go/no-go.

Do not assume PostgreSQL is a drop-in replacement for Firestore. The migration requires an application/data-access review; no schema conversion or data migration is authorized by this planning note. Keep AI Studio available as the test environment until the dedicated environment has passed acceptance and the owner approves cutover.

## 1B. Architecture decision principles — Quizare-first

All infrastructure and architecture decisions for Quizare must be evaluated in the best long-term interests of the product, its learners, creators, operators and business—not merely for short-term implementation convenience. The target is a system that can grow safely and economically without premature complexity or avoidable vendor lock-in.

Use these principles when comparing options and recording architecture decisions:

1. **Scalability:** support growth in learners, courses, lessons, quizzes, competitions and concurrent exam traffic. Identify bottlenecks and provide a credible path to scale.
2. **Data integrity:** preserve correctness and consistency for accounts, course progress, lesson completion, quiz attempts, scores, competition entries, rewards and moderation/audit records. Use transactions and constraints where the chosen datastore supports them.
3. **Security and privacy:** protect learner information, credentials, administrative privileges and competition integrity. Apply least privilege, secure secret handling, appropriate data retention and privacy-by-design.
4. **Performance:** keep navigation, learning flows, quiz delivery and result processing responsive under both normal and peak loads. Measure before optimizing.
5. **Maintainability:** prefer clear modules, explicit service boundaries, documented contracts, automated tests and code that the team can confidently operate.
6. **Cost efficiency:** compare total operating cost—including backups, bandwidth, monitoring, storage, support and recovery capacity—without sacrificing essential reliability or security.
7. **Portability:** avoid unnecessary provider-specific coupling. Keep deployment, data access and integrations replaceable where doing so is practical and does not create needless abstraction.
8. **Recoverability:** require automated backups, off-host copies, tested restoration, monitoring, alert delivery, incident ownership and documented rollback procedures.

### Initial target architecture to evaluate

These are preferred directions for investigation, not final technology approvals:

| Area | Initial direction | Decision guardrail |
|---|---|---|
| Hosting | Dedicated VPS initially | Size from measured workload and provide a credible scale-out path; do not assume one VPS is sufficient indefinitely. |
| Database | PostgreSQL candidate | Validate the real data model, query patterns, consistency needs and migration effort. PostgreSQL is not a drop-in replacement for Firestore. |
| Backend | Structured API with clear service boundaries | Prefer a well-structured modular monolith initially unless measured scale or independent deployment needs justify services. |
| Frontend | Retain the existing frontend where technically sound | Avoid a rewrite without evidence that the current frontend blocks product goals. |
| Authentication | Evaluate retaining Firebase Authentication | Compare security, operational burden, portability and migration complexity before deciding to replace it. |
| File storage | Dedicated object storage | Keep uploads/media separate from the VPS filesystem; define access control, lifecycle and backup policies. |
| Cache and queues | Evaluate Redis where justified | Introduce only for concrete caching, rate-limiting, background-job or coordination needs. |
| Deployment | Docker-based deployment and automated CI/CD | Reproducible builds, environment separation, rollback and controlled secrets are mandatory. |
| Monitoring | Centralized logs, uptime/health checks and error monitoring | Include actionable alerts, ownership and a tested response path. |

### Architecture decision process

For each material decision, document:
- the user and product problem being solved;
- realistic options, including keeping the current approach;
- impact on reliability, security, performance, scalability, portability and total cost;
- migration and operational complexity, including data compatibility and rollback;
- evidence from the existing codebase, workload, tests or measured usage;
- the chosen option, why it best serves Quizare, known trade-offs and conditions that would trigger reconsideration.

Do not choose microservices, Redis, a particular VPS provider, or an authentication replacement simply because they are common technologies. Equally, do not retain Firestore or Firebase Auth solely to avoid migration work if evidence shows another option better serves Quizare. Make the decision from product requirements and verified trade-offs.

**Guiding principle:** Build Quizare for where it is going, not merely where it is today—while keeping the architecture as simple as the product can responsibly operate.

## 2. Required owner decision

**Current confirmed test topology:** Option A. The owner has confirmed the AI Studio deployment. Option B below remains a deferred alternative, not the current runtime. The future dedicated VPS + dedicated domain + PostgreSQL target is a separate migration workstream described above; it is not yet fully specified or authorized. For any future deployment, record the final architecture and owner approval before execution. The following options document the current AI Studio setup and the previously prepared Cloud Run alternative:

- **A — AI Studio full-stack:** one HTTPS origin serves the React app and trusted API; configure the server-side Firebase Admin service-account secret for `quizare-prod`; leave `VITE_QUIZARE_API_URL` empty; verify `QUIZARE_SAME_ORIGIN_MODE` is active through the server bootstrap. If the hosted process runs with `NODE_ENV` other than `production`, production Firebase access remains blocked unless the owner deliberately sets `QUIZARE_ALLOW_PRODUCTION_FIREBASE=true` in the server-only environment. AI Studio runtime detection does not grant this permission automatically.
- **B — Firebase Hosting + standalone Cloud Run API:** owner separately approves billing; Cloud Run uses a dedicated least-privilege runtime service account and `FIREBASE_PROJECT_ID=quizare-prod`, `FIRESTORE_DATABASE_ID=(default)`; configure exact `CORS_ORIGINS`; set `VITE_QUIZARE_API_URL` to the exact deployed Cloud Run URL; rebuild and deploy Hosting.

Do not combine A and B in a partially configured hybrid. Do not enable billing or deploy Cloud Run without explicit approval.

## 3. Read-only environment inspection

Run from an authenticated operator terminal. These commands inspect; they do not deploy or modify configuration.

```bash
gcloud auth list
gcloud config get-value project
gcloud projects describe quizare-prod --format='value(projectId,projectNumber)'
gcloud beta billing projects describe quizare-prod
firebase projects:list
firebase use
```

For Cloud Run only, after confirming the target project:

```bash
gcloud run services describe quizare-api --project quizare-prod --region europe-west3 --format='yaml(metadata.name,status.url,spec.template.spec.serviceAccountName,spec.template.spec.containers[0].env)'
```

If the service does not exist, do not treat that as a failure of the AI Studio option. If billing is disabled, stop; do not enable it.

Never paste service-account JSON, private keys, access tokens, API keys or full environment dumps into chat or commit them.

## 4. Firebase identity checks

- Confirm the frontend Firebase project is `quizare-prod`; the Web API key and App ID are public client configuration, not Admin credentials.
- Confirm backend Admin startup reports project ID `quizare-prod` and the expected credential mode (`service_account` for AI Studio secret or `adc` for Cloud Run).
- For Cloud Run, verify the attached service account is the intended dedicated runtime identity and has only reviewed Firestore and Firebase Auth permissions.
- For AI Studio, verify the secret's `project_id` is `quizare-prod`, its service account is the intended server identity, and the secret is available only to the server process.
- If AI Studio runs with `NODE_ENV` other than `production`, require the owner's explicit server-only `QUIZARE_ALLOW_PRODUCTION_FIREBASE=true` opt-in. The bootstrap must never infer permission to access production data merely from AI Studio runtime detection.
- Confirm Firestore database ID `(default)`; do not use the legacy project/database.
- Confirm deployed Firestore rules and indexes correspond to this repository revision. Inspect first; deploy only after the owner approves the exact project and change window.

## 5. Authentication and domain acceptance

In Firebase Console → Authentication → Settings → Authorized domains, verify the exact final HTTPS hostname and any required action-link domains. No wildcard domains.

On the final domain, use dedicated test accounts and verify:

1. Email/password registration and sign-in.
2. Email verification delivery and completion.
3. Google sign-in popup/redirect.
4. Password reset delivery and completion.
5. Sign-out and access denial for private routes/API.
6. Unverified users cannot use protected competition workflows.
7. Suspended users are denied after token refresh/revocation.
8. Reviewer, moderator and administrator claims are server-issued and correctly scoped.

Record date, tested domain, browser, test account role (not email), result and evidence. Emulator acceptance is not a substitute.

## 6. CORS/API acceptance

- Same-origin runtime: browser API calls resolve to the same HTTPS origin; no external API URL is configured.
- Split runtime: the API allows only the exact frontend origin(s), including scheme and hostname; preflight allows only required methods and headers.
- An untrusted Origin must be rejected.
- `GET /health/live` returns 200.
- `GET /health/ready` returns 200 only when the backend can read Firestore with its runtime identity.
- An unauthenticated protected API request is denied.
- An authenticated, verified smoke identity can read its own `/v1/me` profile.

## 7. Smoke test

From a machine with `curl` installed:

```bash
QUIZARE_BASE_URL=https://YOUR-VERIFIED-HOST bash scripts/production-smoke.sh
```

For an authenticated smoke check, supply a short-lived Firebase ID token through the environment (do not put it in shell history):

```bash
QUIZARE_BASE_URL=https://YOUR-VERIFIED-HOST \
QUIZARE_SMOKE_ID_TOKEN="$FIREBASE_ID_TOKEN" \
bash scripts/production-smoke.sh
```

For a split frontend/API deployment, also set `QUIZARE_SMOKE_ORIGIN` to the exact frontend origin to test CORS preflight. The script performs read-only requests only. It does not create accounts, quizzes, registrations, attempts or results.

After the read-only smoke test, a human operator must separately execute the approved live acceptance script with dedicated test accounts, a free test competition and explicit cleanup/retention instructions. Never use a real participant's account for destructive tests.

## 8. Go/no-go evidence packet

Attach all of the following before an external invitation:

- Owner's written runtime selection (A or B) and exact production URL/domain.
- Project ID, project number, database ID and region verified from the live console.
- Backend runtime identity and credential mode verified without exposing credentials.
- Auth provider, authorized-domain and action-link acceptance record.
- CORS allow/deny evidence and smoke-test output.
- Deployed rules/indexes revision and successful live authorization checks.
- Full free competition live acceptance across creator, reviewer, moderator and participant accounts.
- Backup configuration and isolated restore rehearsal sign-off.
- Monitoring/alert delivery test, incident owner and support process.
- Approved privacy/terms/minor participation/FairPlay policies.
- Explicit owner go/no-go decision.

A green CI run, local emulator suite, or HTTP liveness check alone does not close this gate.
