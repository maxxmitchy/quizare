# QUIZARE — Technical Architecture

## 1. Architectural Principles

1. **Strict Separation of Pure Domain Logic (`src/domain/`):**
   Validation, 24-hour registration deadlines, payment fee math, deterministic FairPlay shuffling/risk scoring, competition workflow state transitions, and tie-breaking live in pure TypeScript modules with zero React or Firebase dependencies.
2. **Configurable Product Layer (`src/config/brand.ts`):**
   Brand name, currency formatting, fee basis points, timer bounds (`5–10s`), and registration cutoff (`24h`) are centralized so the platform can be rebranded or tuned without architectural rewrites.
3. **Trusted-Server Boundary Readiness:**
   Operations that cannot be trusted to a browser client in production (real payment webhook verification, answer-key withholding during active rounds, authoritative question timestamps, and financial payout settlement) are cleanly isolated behind service interfaces.
4. **Trusted API boundary, portable runtime:**
   The current interim test deployment is Google AI Studio full-stack: the Node.js server mounts the React application and trusted `/v1` API on one origin. Browser clients authenticate with Firebase Auth and send ID tokens; the API verifies tokens and owns privileged Firestore operations. The owner’s future target is dedicated hosting on a VPS with a dedicated domain and PostgreSQL, subject to a Quizare-first architecture and migration assessment. Cloud Run is a deferred alternative, not the current runtime. Local/demo state remains a development aid, never a production source of truth.

---

## 2. Directory Structure

```text
├── firebase-blueprint.json       # Intermediate schema representation for all Firestore collections
├── firestore.rules               # Hardened Zero-Trust Firestore Security Rules
├── security_spec.md              # Payload-first security specification ("Dirty Dozen")
├── DEVELOPMENT_PLAN.md           # Synchronized multi-phase roadmap
├── backend/                     # Trusted Node.js API mounted by AI Studio today; portable deployment target
│   ├── Dockerfile
│   ├── package.json
│   ├── README.md
│   └── src/
│       ├── app.ts                # Express app, security middleware and routes
│       ├── firebase.ts           # Firebase Admin SDK (ADC)
│       ├── middleware/           # Firebase ID-token verification
│       └── routes/               # Health and authenticated identity routes
├── src/
│   ├── config/brand.ts           # Product identity, currency, and platform constants
│   ├── types/domain.ts           # Strict TypeScript domain models & enums
│   ├── domain/                   # Pure business logic + unit tests
│   │   ├── validation.ts
│   │   ├── registration.ts
│   │   ├── payments.ts
│   │   ├── scoring.ts
│   │   ├── fairplay.ts
│   │   ├── workflow.ts
│   │   ├── domain.test.ts        # node:test suite (npx tsx --test)
│   │   └── domain.spec.ts        # Vitest suite (npm test)
│   ├── services/
│   │   ├── firebase.ts           # Firebase SDK init, connection probe, structured error handler
│   │   └── dataService.ts        # Firestore + resilient demo/local state synchronization
│   ├── data/
│   │   └── seedData.ts           # 13 categories, realistic competitions, questions, discussions
│   └── components/               # Modular UI views & accessible controls
```

---

## 3. Capability Matrix (Free Tier vs. Future Trusted Backend)

| Capability | Current Skeleton Status | Production Boundary Requirement |
| :--- | :--- | :--- |
| Quiz Discovery & 13 Categories | **Working** (Firestore + Seed fallback) | Firestore composite indexes |
| Quiz Creation & Question Editor | **Working** (Strict validation + key split) | Firestore rules + storage upload rules |
| Independent Review & Moderation | **Working** (Creator != Reviewer != Moderator) | Server-enforced role claims / admin docs |
| 24h Registration Deadline | **Working** (Deterministic time guard) | Cloud Scheduler / server timestamp check |
| Payment Checkout | **Sandbox Adapter** (Mocked verification) | Server webhook (`Paystack`/`Flutterwave`) |
| Live Timed Arena (5–10s) | **Working Prototype** (Client + FairPlay signals) | Server-sent 1-question-at-a-time API / WS |
| Scoring & Tie-Breaking | **Working** (Deterministic pure module) | Server-side grading from `answer_keys` |
| Prize Custody & Payouts | **UI & Ledger Ready** (Disabled in prod) | Licensed escrow / server payout worker |
| Community Discussions & Reports | **Working** (Thread + report queue) | Automated spam/profanity moderation |

---

## 4. Firestore Collection Map

- `users/{userId}` — Public profile (`displayName`, `handle`, `avatarUrl`, `stats`, `achievements`)
- `users/{userId}/private/{docId}` — Isolated PII (`email`, `phone`, `payoutBankSummary`)
- `user_roles/{userId}` — Platform role grants (`reviewer`, `moderator`, `admin`)
- `admins/{userId}` — Fast existence check for admin privileges
- `categories/{categoryId}` — Official & moderated custom categories
- `quizzes/{quizId}` — Public competition metadata (NO answer keys)
- `quizzes/{quizId}/questions/{questionId}` — Question prompt, options, timer, difficulty (NO correct option index)
- `quizzes/{quizId}/answer_keys/{questionId}` — Isolated correct option index, explanation, and source (Creator/Reviewer/Admin only until quiz finalized)
- `quiz_reviews/{reviewId}` — Independent reviewer audits and per-question flags
- `quiz_moderation/{moderationId}` — Moderator decisions and conflict-of-interest checks
- `quiz_invitations/{inviteId}` — Private quiz invitation codes & invitees
- `quiz_registrations/{registrationId}` — Participant registrations & eligibility records
- `quiz_attempts/{attemptId}` — Live session state & FairPlay telemetry
- `quiz_answers/{answerId}` — Immutable single-submission answer records
- `quiz_results/{resultId}` — Final computed scores & rank
- `leaderboards/{quizId}` — Published top-3 & ranked standings
- `transactions/{txId}` — Payment attempts, currency, minor units, idempotency keys
- `prize_pools/{quizId}` — Gross pool, fees, net distributable pool
- `prize_allocations/{allocationId}` — Computed 1st/2nd/3rd reward allocations
- `payouts/{payoutId}` — Payout settlement tracking (requires trusted server)
- `discussions/{discussionId}` & `discussion_comments/{commentId}` — Quiz & category community threads
- `reports/{reportId}` — User content & FairPlay reports
- `achievements/{achievementId}` — Earned badges
- `notifications/{notificationId}` — User notifications
- `audit_logs/{logId}` — Append-only governance & moderation audit trail


## 5. Runtime topology and dedicated-infrastructure direction

### Current interim test runtime — Google AI Studio

The owner has confirmed that Quizare is currently deployed directly through Google AI Studio. The root `server.ts` full-stack Node.js server mounts the React frontend and trusted Express API on the same origin.

- Runtime: Node.js, TypeScript, Express and Vite/static frontend serving.
- Identity: Firebase Authentication ID tokens verified by Firebase Admin SDK; revocation-aware verification is part of the trusted API boundary.
- Data authority: server-side Firestore access through Firebase Admin SDK. Sensitive competition, answer-key, attempt, result and governance operations must remain server-authoritative.
- Credentials: Firebase Admin credentials are server-only; never place service-account material in the browser build, repository or chat.
- Transport controls: Helmet, same-origin or exact-origin CORS, bounded JSON bodies, API rate limiting, generic client errors, and liveness/readiness routes.
- This is the controlled test environment, not an assertion that the final dedicated production environment is ready.

### Future dedicated environment — target under assessment

The owner intends to move Quizare to a dedicated VPS, dedicated domain and PostgreSQL when infrastructure is affordable. This target is not yet provisioned or approved for cutover.

- Keep the existing React frontend and trusted Node.js/TypeScript API where they remain fit for purpose; avoid an unnecessary rewrite.
- Evaluate PostgreSQL against the actual Firestore data model, query patterns, transaction boundaries, authorization requirements and operational cost. PostgreSQL is not a drop-in replacement for Firestore.
- Evaluate retaining Firebase Authentication independently from the database decision. The API may continue verifying Firebase ID tokens and use the stable Firebase UID as an external identity key, subject to a documented roles, suspension, revocation and account-lifecycle design.
- Use object storage for media rather than relying on the VPS filesystem. Review the existing R2-oriented learning-asset integration and its signed URL, access and lifecycle behavior.
- Start with a modular monolith and clear domain/repository boundaries. Introduce Redis or separately deployed services only when measured workload or operational requirements justify them.
- Require Docker-based reproducible deployment, automated CI/CD, TLS, hardened SSH/firewall, server-side secret management, monitoring, alert delivery, encrypted off-host backups, tested restore and documented rollback.

### Data-access migration status

The current backend is still materially Firestore-coupled. Some persistence adapters exist (including learning and master-question stores), but route handlers and other persistence paths also use Firestore Admin SDK types and operations directly. Firestore document/subcollection structure, collection-group queries, document-ID cursors, array filters, batches, transactions and timestamp semantics must be mapped deliberately before PostgreSQL implementation.

The recommended migration sequence is: inventory collections and access patterns; define the relational data dictionary and constraints; establish repository interfaces and contract tests; implement PostgreSQL adapters incrementally; build a repeatable dry-run export/import and reconciliation tool; rehearse cutover and rollback in isolated staging. Do not introduce dual writes before consistency, idempotency and recovery semantics are proven.

Cloud Run remains a prepared/deferred option and is not the current AI Studio runtime. Do not enable Cloud Run APIs, link billing or deploy it as a workaround for current runtime inspection.

The API exposes `GET /health/live`, `GET /health/ready` and authenticated `GET /v1/me`, alongside the product routes described in [backend/README.md](./backend/README.md). A passing build or emulator test does not establish live runtime, backup, monitoring or production acceptance evidence.
