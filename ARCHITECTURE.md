# QUIZARE — Technical Architecture

## 1. Architectural Principles

1. **Strict Separation of Pure Domain Logic (`src/domain/`):**
   Validation, 24-hour registration deadlines, payment fee math, deterministic FairPlay shuffling/risk scoring, competition workflow state transitions, and tie-breaking live in pure TypeScript modules with zero React or Firebase dependencies.
2. **Configurable Product Layer (`src/config/brand.ts`):**
   Brand name, currency formatting, fee basis points, timer bounds (`5–10s`), and registration cutoff (`24h`) are centralized so the platform can be rebranded or tuned without architectural rewrites.
3. **Trusted-Server Boundary Readiness:**
   Operations that cannot be trusted to a browser client in production (real payment webhook verification, answer-key withholding during active rounds, authoritative question timestamps, and financial payout settlement) are cleanly isolated behind service interfaces.
4. **Trusted Cloud Run Runtime:**
   The production target is a dedicated Node.js/TypeScript API on Google Cloud Run using Firebase Admin SDK and Application Default Credentials. Browser clients authenticate with Firebase Auth and send ID tokens; the API verifies tokens and owns privileged Firestore operations. Local/demo state remains a development aid, never a production source of truth.

---

## 2. Directory Structure

```text
├── firebase-blueprint.json       # Intermediate schema representation for all Firestore collections
├── firestore.rules               # Hardened Zero-Trust Firestore Security Rules
├── security_spec.md              # Payload-first security specification ("Dirty Dozen")
├── DEVELOPMENT_PLAN.md           # Synchronized multi-phase roadmap
├── backend/                     # Trusted Node.js API deployed to Cloud Run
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


## 5. Production Runtime — Cloud Run

The first production delivery establishes `backend/` as the trusted API boundary.

- Runtime: Node.js 22, TypeScript, Express, Google Cloud Run.
- Identity: Firebase Authentication ID tokens verified by Firebase Admin SDK, including token revocation checks.
- Data authority: server-side Firestore repositories will be introduced in the next delivery; browser-side local/demo state is not production persistence.
- Runtime identity: dedicated Cloud Run service account with least-privilege IAM; Application Default Credentials, never a committed service-account key.
- Transport controls: Helmet, exact-origin CORS allowlist, bounded JSON bodies, API rate limiting, generic client errors, and liveness/readiness routes.
- Configuration: production startup requires `FIREBASE_PROJECT_ID` and `CORS_ORIGINS`.
- Payments: Paystack secrets and webhook verification will be added only in a later payment delivery, stored in Secret Manager.

The current API scaffold exposes `GET /health/live`, `GET /health/ready`, and authenticated `GET /v1/me`. Readiness currently verifies process configuration only; Firestore dependency probes are intentionally deferred until repository services are implemented. See [backend/README.md](./backend/README.md) for local and Cloud Run instructions.
