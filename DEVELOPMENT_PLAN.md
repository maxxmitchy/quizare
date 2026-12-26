# QUIZARE — Master Development Roadmap

> **Working Product Name:** `QUIZARE` (configurable via `src/config/brand.ts`)  
> **Philosophy:** LEARN. PARTICIPATE. IMPROVE.  
> **Current test environment:** Google AI Studio full-stack (React + TypeScript + Vite + trusted Node.js/Express API, Firebase Authentication and Firestore). **Future dedicated target under assessment:** VPS + dedicated domain + PostgreSQL, with Firebase Authentication retention evaluated separately. Cloud Run is deferred and is not the current runtime.

---

## Status Legend

- `NOT STARTED` — Planned, no implementation started
- `IN PROGRESS` — Active engineering or verification underway
- `BLOCKED` — Waiting on external infrastructure, paid tier, or third-party credentials
- `COMPLETED` — Implemented in codebase and integrated
- `VERIFIED` — Implemented, compiled, unit-tested, and runtime-verified

---

## 1. Product Vision & Scope

QUIZARE is a professional quiz and assessment platform where anyone can host verified quizzes, invite public or private participants, configure transparent entry fees and prize splits, compete under 5–10 second timed FairPlay conditions, and reward the top three performers after independent question review and competition moderation.

## 2. Product Requirements & Core Invariants

1. **Configurable Brand & Rules:** App identity, currency (`NGN` in minor `kobo` units), fee basis points, 5–10s question timer bounds, and 24-hour registration cutoff are centralized in `src/config/brand.ts`.
2. **Independent Publishing:** Every competitive quiz separates **Creator** and **Independent Reviewer**. The creator cannot self-approve or bypass review; the assigned reviewer is the sole ordinary publishing approver. Platform-wide **Moderator** and **Admin** powers remain separate for safety, FairPlay, appeals, security and financial governance, and are not a per-competition publishing hand-off.
3. **24-Hour Registration Lockout:** Registration closes automatically 24 hours prior to scheduled quiz start (`startTime - 24h`).
4. **Answer Key Isolation:** Correct answer keys are stored outside publicly readable quiz documents (`quizzes/{quizId}/answer_keys/{questionId}`).
5. **Financial Integrity:** All monetary values use integer minor currency units (`kobo` / `cents`). Real-money payment verification and payouts require a trusted server boundary and remain disabled on the Spark free tier.
6. **Proportionate FairPlay:** Randomization, server-authoritative timestamps, timing anomaly analysis, and focus-loss logging assist human moderators without invasive surveillance or punitive tab-switch auto-bans.

---

## 3. Technical Architecture (Summary)

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4 (dark & light modes), `lucide-react`, `motion`.
- **Domain Layer (`src/domain/`):** Pure TypeScript modules for validation, registration deadlines, payment abstraction, deterministic scoring/tie-breaking, FairPlay analysis, and review/moderation workflow. Zero UI/Firebase coupling.
- **Data Access (`src/services/`):** Firebase Auth + Cloud Firestore SDK (configured via validated `VITE_FIREBASE_*` environment variables in `src/config/firebaseEnv.ts`) and trusted API persistence. Production runtime state starts empty and hydrates only from authoritative Firebase/API records. Demo fixtures are not imported by production services; built-in quiz categories are isolated as product taxonomy configuration.
- **Database & Security:** `firebase-blueprint.json` + Zero-Trust `firestore.rules` linted with `@firebase/eslint-plugin-security-rules`.

*(See `ARCHITECTURE.md`, `FIREBASE_SETUP.md`, `SECURITY.md`, and `TESTING.md` for deep-dive specifications covering sections 4–22.)*
- **Experience quality standard:** [`DESIGN_QUALITY_STANDARD.md`](./DESIGN_QUALITY_STANDARD.md) is mandatory for every user-facing feature and release; it defines premium UX principles, end-to-end journey reviews, accessibility/responsive checks, and the continuous improvement loop.


---

## Numbered Implementation Phases

### Phase 1 — Product Foundation & Design System
**Status:** `VERIFIED`  
**Objective:** Establish project scaffolding, configurable brand tokens, dual-theme minimalist UI design system, and core documentation.

- [x] Inspect workspace and provision the initial AI Studio sandbox Firebase project (`cryptic-ward-440ks`). This is retained as historical context only; the authoritative production project is now `quizare-prod`.
- [x] Configure `BRAND_CONFIG` (`src/config/brand.ts`) and `metadata.json`
- [x] Configure typography (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`) and Tailwind v4 `@custom-variant dark`
- [x] Author mandatory documentation (`DEVELOPMENT_PLAN.md`, `README.md`, `ARCHITECTURE.md`, `FIREBASE_SETUP.md`, `SECURITY.md`, `TESTING.md`)
- [x] Verify dual-theme contrast and responsive 1440px / 390px layout in Chromium

**Dependencies:** None  
**Acceptance Criteria:** Clean 3-zone top bar, zero static metadata pills, light/dark parity, zero build/lint errors.  
**Tests Required:** TypeScript check (`npm run lint`), build (`npm run build`), visual verification.

---

### Phase 2 — Database Schema, Security Rules & Authentication
**Status:** `VERIFIED`  
**Objective:** Define all 23+ Firestore collections, implement `firebase-blueprint.json`, write hardened `firestore.rules`, and integrate Firebase Auth.

- [x] Author `firebase-blueprint.json` covering all entities and collections
- [x] Author `security_spec.md` and `firestore.rules` following the Eight Pillars
- [x] Pass `@firebase/eslint-plugin-security-rules` with zero errors
- [x] Deploy production `firestore.rules` via `DeployRules` RPC
- [x] Integrate Firebase Auth (Google Sign-In + Email/Password UI + recovery instructions + local demo persona switcher for offline/testability)
- [x] Implement `testConnection()` startup probe and `handleFirestoreError` boundary

**Dependencies:** Phase 1  
**Acceptance Criteria:** Answer keys isolated from participant reads; PII isolated in `users/{uid}/private`; rules pass ESLint security plugin.  
**Tests Required:** `firestore.rules.test.ts` payload specifications + ESLint security audit.  
**Known Free-Tier Limitation:** Spark plan does not run Cloud Functions or Firebase Admin SDK IAM operations on Google-hosted projects; Email/Password provider requires manual enablement in Firebase Console.

---

### Phase 3 — Educational Categories & Quiz Discovery
**Status:** `VERIFIED`  
**Objective:** Support all 13 educational categories (including custom categories), rich filtering, and transparent quiz listings.

- [x] Seed 13 categories with subcategories, tags, and collections
- [x] Build Homepage with Featured Competition, Upcoming, Closing Soon, Popular, Recently Published, Category Tabs, and quiz-first challenge previews
- [x] Implement multi-facet filters (Category, Difficulty, Free/Paid, Public/Private, Status, Search)
- [x] Display accurate host, schedule, 24h registration cutoff, verified participant count, expected prize pool, question count, timer, and review status

**Dependencies:** Phase 1  
**Acceptance Criteria:** Zero misleading counts or prize pools; clean empty/loading/error states.  
**Tests Required:** Filter accuracy and discovery journey checks.

---

### Phase 4 — Quiz Creation, Question Editor & Governance Workflow
**Status:** `VERIFIED`  
**Objective:** Enable any authenticated user to create public/private quizzes, manage question pools, and submit to one independent reviewer. Platform safety oversight remains a separate global governance capability.

- [x] Build Quiz Creation Wizard (title, description, category/custom category, difficulty, cover image, public/private visibility + invite link/code, schedule + auto-24h registration deadline, entry fee, question timer 5–10s, scoring rules, 1st/2nd/3rd prize split, one assigned independent reviewer; no per-competition moderator appointment)
- [x] Build Question Editor (4 default configurable options, single correct answer, explanation, difficulty label, image attachment URL, source/reference, category, ordering, question pool toggle)
- [x] Implement domain validation and lifecycle enforcement requiring an assigned reviewer distinct from the creator; routine publication has no per-competition moderator requirement
- [x] Build separate Reviewer Interface (flag individual questions, suggest edits, verify sources, approve question set)
- [x] Retain separate platform Moderator/Admin oversight for safety suspension, escalation, FairPlay, appeals and audit actions; these roles do not approve ordinary competition publication

**Dependencies:** Phase 2  
**Acceptance Criteria:** A quiz transitions from `DRAFT` → `SUBMITTED_FOR_REVIEW` → `REGISTRATION_OPEN` (or `REGISTRATION_CLOSED` when the cutoff has passed) through creator submission and the assigned independent reviewer's approval alone. `CHANGES_REQUESTED` returns it to the creator. No per-competition moderator assignment or approval is required. Reward funding remains a separate activation gate.  
**Tests Required:** `domain.test.ts` (`node:test`), `domain.spec.ts` (Vitest).

---

### Phase 5 — Registration, Payment Abstraction & Prize Pool Ledger
**Status:** `VERIFIED`  
**Objective:** Enforce 24-hour registration deadlines, explicit fee disclosure, payment provider abstraction, and integer minor-unit prize pool math.

- [x] Implement `src/domain/registration.ts` (`startTime - 24h` automatic cutoff)
- [x] Implement `src/domain/payments.ts` (`PaymentProviderAdapter` interface + `SandboxPaymentAdapter` + `Paystack`/`Flutterwave` provider stubs)
- [x] Display explicit entry fee, processor fee, platform fee, and net prize pool contribution before checkout
- [x] Maintain prize pool ledger, winner allocations, payout records, dispute/refund records in integer minor units (`kobo`)
- [x] Build Quiz Details registration & sandbox checkout flow with idempotent transaction references

**Dependencies:** Phase 4  
**Acceptance Criteria:** Late registrations rejected; client cannot mark payments verified in production; integer arithmetic prevents floating-point drift.  
**Tests Required:** `domain.test.ts` (`node:test`), `domain.spec.ts` (Vitest).  
**Known Free-Tier Limitation:** Real Paystack/Flutterwave webhook signature verification and automated prize payouts require a trusted server backend (Phase 9).

---

### Phase 6 — Live Competition Discover, FairPlay & Scoring Engine
**Status:** `VERIFIED`  
**Objective:** Build the distraction-free timed competition interface, FairPlay integrity framework, scoring calculator, tie-breaker, and verified leaderboard.

- [x] Build distraction-free `LiveDiscoverView` (5–10s prominent countdown, progress bar, lock-on-submit, 0s auto-lock & missed state, no back-navigation, no pause, offline/reconnect queue)
- [x] Implement `src/domain/fairplay.ts` (deterministic per-session question/option shuffling, response timing telemetry, repeated focus-loss recorder without auto-disqualification, duplicate session detection, post-competition risk score for moderator review + appeal support)
- [x] Implement `src/domain/scoring.ts` (consistent scoring, tie-breaking rules, unresolved tie escalation, remainder-safe 50/30/20 minor-unit allocation)
- [x] Build `ResultsLeaderboardView` with 1st/2nd/3rd podium, verified standings, and post-quiz question explanations

**Dependencies:** Phase 5  
**Acceptance Criteria:** Submitted answers lock immediately; expired timers reject answers; FairPlay never conducts webcam/mic surveillance.  
**Tests Required:** `domain.test.ts` (`node:test`), `domain.spec.ts` (Vitest).

---

### Phase 7 — Quiz Workspaces & Administration
**Status:** `IN PROGRESS`  
**Objective:** Keep the product focused on quiz discovery, creation, independent review, competition delivery, the moderated Question Store and trusted administration.

- [x] Build User Dashboard (next action priority, upcoming quizzes, invitations, results, achievements and history)
- [x] Build Creator Studio (drafts, two-actor creator/reviewer status pipeline, registration stats, reviewer feedback and prize overview; platform safety actions remain separate)
- [x] Build Admin Console (role assignment/revocation, category moderation, transactions, progression controls and audit history)
- [x] Remove the Community navigation, discussion view, reply/follow workflows, report queue, frontend context actions and community API mount
- [x] Add the trusted Question Store API, searchable approved library, contribution workflow, protected answer keys, moderator review decisions, duplicate-prompt guard and quiz-builder import
- [x] Preserve source question IDs when approved library questions are copied into a quiz snapshot
- [x] Add edit-and-resubmit flow for questions returned for changes
- [ ] Add robust pagination and richer repository search for large question libraries
- [ ] Run local frontend, backend, Firestore rules and browser verification

**Dependencies:** Phase 2, Phase 6  
**Acceptance Criteria:** Quiz workflows remain authoritative; question-bank answer keys remain inaccessible to browser Firestore clients; repository approval is independent of quiz approval.

---

### Phase 8 — Automated Testing, Security Audit & Performance Verification
**Status:** `IN PROGRESS`  
**Objective:** Establish repeatable unit, security, emulator integration, and real-browser responsive verification. Browser coverage is not complete until the suite is executed successfully in CI and locally.

- [x] Maintain frontend unit tests, TypeScript checks, Firestore rules lint and emulator tests
- [x] Add explicit frontend/backend E2E mode guards that only permit the isolated `demo-quizare` Firebase project
- [x] Add Playwright Chromium configuration, homepage/discovery navigation checks, and responsive overflow checks at 320, 360, 390, 768, 1024, 1280 and 1440 CSS pixels
- [x] Add GitHub Actions workflow for frontend/backend checks, Firebase emulator suites, production build and Playwright diagnostics
- [ ] Regenerate and commit the package lockfile after promoting Playwright to a permanent devDependency
- [ ] Run the new Playwright suite successfully in CI and locally; fix all observed browser failures
- [ ] Expand authenticated browser journeys with deterministic user/role/quiz fixtures

---

### Phase 9 — Trusted Server Boundary & Production Payment Settlement
**Status:** `IN PROGRESS`  
**Objective:** Move sensitive competition authority, answer submission, result calculation and future financial workflows behind a trusted Node.js/TypeScript API. The current interim deployment is Google AI Studio full-stack/same-origin; the future dedicated target is a VPS, dedicated domain and PostgreSQL. Firebase Authentication remains a separate retention/replacement decision. Cloud Run is deferred, not the current runtime.

- [x] Establish the portable trusted API scaffold: Node.js 22, TypeScript, Express, Dockerfile, health endpoints, Firebase Admin initialization, Firebase ID-token verification, exact-origin CORS, Helmet, bounded JSON, rate limiting and generic error responses.
- [x] Implement trusted Firestore-backed quiz lifecycle endpoints: atomic quiz/question/answer-key creation, private invitation secret, creator and assigned-reviewer workspaces, submit-for-review, reviewer decision and direct registration opening; retain separate global platform-oversight endpoints
- [x] Integrate authenticated frontend creator/reviewer publishing actions and separate platform moderator/admin oversight actions with the trusted API client; the API is currently mounted same-origin by AI Studio. Retain local-only demo persona flows.
- [x] Add authenticated eligible-member directory for independent reviewer selection; platform-wide privileged roles are managed separately by administrators
- [x] Deny all browser writes to quiz documents, question pools, answer keys, review decisions, moderation decisions and invitation secrets; add emulator regression tests
- [x] Add trusted Firestore-backed member profile provisioning and editing, transactional username registry, and custom-claim-only role response; remove browser writes to public profile documents
- [x] Move free competition registration, private invite validation, registration counts, and member registration history to atomic trusted API workflows; deny browser registration writes
- [x] Move authenticated competition attempts to the trusted API: start/resume, randomized question order, server-owned timers, one-answer acceptance, server-side scoring, pending result records, focus-loss telemetry and completion audit
- [x] Finalize verified leaderboards, rank/tie resolution, moderator review and prize calculations from persisted attempts; create non-disbursing prize allocations only from verified transaction contributions
- [x] Add trusted admin APIs for custom-claim role assignment/revocation, account suspension/reinstatement, category proposals/moderation, and backend audit history
- [x] Enforce backend account suspension checks on authenticated API requests; revoke refresh tokens on suspension
- [x] Separate global moderator authority from assigned independent reviewer authority; retain reviewer assignment checks
- [x] Remove email-based Firestore administrator fallback; use verified Firebase custom claims only
- [x] Connect remaining account activity, custom-category proposal submission, and administration data screens (members, category moderation, reports, transactions, and audit history) to trusted API repositories
- [x] Add a Firebase Auth + Firestore Emulator integration suite covering administrator, moderator, reviewer, assigned reviewer/moderator, and participant permission boundaries; custom-claim promotion/revocation, stale-token rejection, suspension/reinstatement, and private answer-key isolation (local emulator run pending)
- [ ] Implement Paystack initialization and signed webhook verification (HMAC SHA-512), idempotent reconciliation, and payment state transitions
- [x] Implement server-authoritative question delivery (one question at a time, no answer keys) and server-side answer grading
- [ ] Implement financial ledger, approved custody arrangement, KYC/bank-account verification, refunds, and payout disbursement
- [ ] Add Cloud Scheduler jobs for 24h registration closing and competition state transitions
- [ ] Add transactional email and push notifications

---

### Phase 10 — Production Launch & Continuous Reliability
**Status:** `NOT STARTED`  
**Objective:** Harden observability, load testing, accessibility audit, and public launch readiness.

- [ ] Firebase App Check enforcement
- [ ] Load testing concurrent live competition rooms
- [ ] WCAG 2.1 AA external accessibility audit
- [ ] Legal terms, gaming/skill-competition compliance review, and dispute SLA

---

## Authorization Matrix — Phase 9

The backend is the authorization authority. Firebase custom claims are the source of global privileged roles; quiz documents supply the explicitly assigned independent reviewer relationship. Legacy `moderatorId` fields are read-only compatibility metadata for older records and do not gate new publishing. Email verification is required for competition and administration workflows. Account suspension is enforced by Firebase Auth account disablement/token revocation and the trusted API profile check.

| Capability | Participant | Reviewer claim | Moderator claim | Admin claim | Assigned reviewer |
|---|---:|---:|---:|---:|---:|
| Submit a category proposal | Yes | Yes | Yes | Yes | Yes |
| View moderation proposal queue / decide categories | No | No | Yes | Yes | No, unless also moderator |
| View admin users, ledger and audit history | No | No | No | Yes | No |
| View global report queue / resolve reports | No | No | No | Yes | No |
| Review assigned quiz questions | No | No | No | No, unless assigned | Yes |
| Suspend or escalate a competition for platform safety | No | No | Yes, global | Yes, global | No |
| Review competition results / resolve FairPlay cases | No | No | Yes, global | Yes, global | No |
| Read private quiz metadata | No | No | Yes, global | Yes | Yes, when assigned |
| Read private quiz question set / answer keys | No | No | No, unless also creator/reviewer | Yes | Yes, when assigned |

Important separation: a global REVIEWER claim does not grant access to every quiz; review authority is assignment-specific. A global MODERATOR claim grants platform-wide moderation authority and access to private quiz metadata needed for that work, but never to question sets or answer keys. Competition-level moderator appointment is not part of the publishing or governance model. Reviewers do not gain FairPlay, result-finalization, platform safety, or financial-governance authority. Administrators can inspect protected quiz material but do not replace the independent reviewer decision.

## Session Change Log

- **2026-12-12 (Two-actor publishing contract reconciliation):** Reconciled the master roadmap with the current competition publishing contract. New competitions require a creator and one independent reviewer only; reviewer approval opens registration directly, subject to the enforced registration deadline and separate Reward Challenge funding gate. Legacy per-competition moderator fields remain read-only compatibility metadata. Platform-wide moderator/admin safety, FairPlay, appeals and financial governance remain separate and are not transferred to reviewers.

- **2026-11-23 (Authorization matrix and Auth Emulator integration):** Hardened role updates so removal remains possible for suspended accounts, unrelated custom claims are preserved, prior claims are restored if the Firestore assignment/audit batch fails, and an administrator account cannot be suspended without transferring administrator access. Added an Auth + Firestore Emulator integration suite for global and assignment-specific permissions, private quiz answer-key visibility, custom-claim promotion/revocation, stale-token rejection, suspension/reinstatement, and protected administrator operations. Added a moderator-only workspace for category proposal decisions while keeping member management, reports, ledger and audit records administrator-only. The quiz workbench now gives global moderators their moderation queue, keeps question review assignment-only, loads FairPlay evidence from trusted result workspaces, and records FairPlay decisions through the trusted API. Global moderators can inspect private quiz metadata required for moderation but cannot read question sets or answer keys. The dashboard and footer expose the correct governance entry point by role. Added the Auth Emulator port and npm run test:authz command. **The new suite has not yet been run locally; do not mark this milestone verified until it passes.**
- **2026-11-23 (Trusted administration and account activity integration):** Migrated the Admin Console report queue and decisions to the trusted community API; added an administrator-only persistent transaction read endpoint and API adapter, replacing local demo ledger data in the Admin Console. Connected Creator Studio custom-category proposals to the persistent proposal API. Added an authenticated personal activity endpoint backed by actor-filtered audit history and surfaced those records in the member dashboard. Authenticated dashboards no longer present local sandbox transactions as real account payments. Added the Firestore composite index for personal activity history and unauthenticated route regression coverage. **Local verification of this change set is pending; payment settlement and disbursement remain disabled.**

- **2026-11-23 (Trusted community and reporting foundation):** Added an authenticated, verified-email community API for discussion creation, replies, per-user follow state, report submission, and administrator report review. Discussion creation and report decisions produce audit events. Authenticated frontend community actions now use the API; demo personas retain isolated local behavior. Firestore browser writes to discussions, comments, and reports are denied, with regression coverage added. **Not yet locally compiled or runtime-tested; API deployment remains blocked until billing/deployment is intentionally enabled.** GitHub Actions is intentionally not part of the current verification plan.

## Session Change Log

- **2026-11-23 (Trusted results and leaderboard lifecycle):** Added moderator-only competition closure, abandoned-session expiry, persisted advisory FairPlay cases and participant appeals, per-attempt human verification/disqualification, explicit moderator tie ordering, deterministic standings/prize allocation from verified transaction contributions, immutable final publication state, authenticated public leaderboard reads, member result hydration and a dedicated results/moderation interface. Browser clients retain read-only access to finalized standings. No payout is initiated; payment settlement and disbursement remain separate blocked work. Local builds and runtime verification still pending.
- **2026-11-23 (Trusted competition participation):** Added atomic free registration and registration history, server-side attempt creation/resume, randomized question order, one-question-at-a-time delivery, server-owned timers, deadline-enforced answer acceptance, deterministic server scoring, pending result records, focus-loss telemetry, and completion audit. Authenticated users now enter a separate premium arena backed by the API; demo personas retain their local prototype. Firestore rules deny browser writes to registrations, attempts and answers, and participants cannot bulk-read live question documents. Verified leaderboards and tie/moderation finalization remain outstanding. Added a GitHub Actions quality gate for frontend, Firestore emulator, and backend checks; workflow results still need to be inspected.
- **2026-11-23 (Trusted profile and free-registration delivery):** Added transactional profile provisioning and editing with a private username registry, account email verification resend, persistent profile editing, atomic free-registration API with private invite-code validation and server-maintained counts, member registration history, and removed the client-side sandbox checkout/registration write path. Firestore rules now deny browser profile and registration writes. Paid registration remains disabled until verified Paystack processing is implemented. Automated/local verification pending.
- **2026-11-23 (Persistent member profile foundation):** Added authenticated API profile provisioning/editing, transactional username ownership, profile validation tests, email verification resend, and a persistent profile editor. Browser clients can no longer create or edit public profile documents; Firebase custom claims remain the only source of privileged roles. Local verification pending.
- **2026-11-23 (Persistent quiz lifecycle delivery):** Added Cloud Run API endpoints for atomic quiz creation with protected answer keys, creator and assigned-reviewer workspaces, reviewer decisions and direct registration opening; platform moderation remains separate. Added authenticated member directory, frontend API adapter, Firestore official-category seed command, backend domain tests, and tightened Firestore rules so browser clients cannot write quiz lifecycle records, question pools, answer keys, review/moderation decisions or invitation secrets. Local backend/frontend/emulator verification pending.
- **2026-11-23 (Security baseline verified):** Firestore Emulator authorization suite passed 15/15 tests; rules lint, TypeScript, 4 domain tests, and production build passed. Replaced the previous timestamp helper with native `request.time.toMillis()` and corrected the emulator query import.
- **2026-11-23 (Premium Discovery implementation):** Replaced the previous dense competition directory with a quiz-first experience: editorial hero, live listing pulse, Discover/Create/Discuss actions, searchable and filterable public quizzes and competitions, invite-only private challenge area, and community discussion preview. TypeScript, domain tests, and production build passed locally.
- **2026-11-23 (Production API foundation):** Selected Cloud Run, Paystack-first, controlled beta. Added the isolated backend service, Dockerfile, Firebase Admin initialization, revocation-aware Firebase ID-token middleware, health and identity routes, API security middleware, tests, and deployment documentation. Local backend verification and Cloud Run deployment are pending.
- **2026-11-23 (Guided Creator Studio implementation):** Replaced the former three-screen creator form with six stages—Basics, Competition, Questions, Rewards, People, and Publish—while preserving domain validation, independent review/moderation, private invite codes, prize split, and draft/submission actions. Committed to `main`; local verification and end-to-end testing pending.

- **2026-11-22 (Initial Foundation):** Provisioned the initial AI Studio sandbox Firebase project (`cryptic-ward-440ks`), established `BRAND_CONFIG`, typography & dual-theme design tokens, generated domain photography assets, and authored architectural & security specifications. The production target was subsequently established as `quizare-prod`.
- **2026-11-22 (Phase 1 Functional Skeleton & Verification):** Implemented domain engine (`validation`, `registration`, `payments`, `scoring`, `fairplay`, `workflow`), hardened and deployed `firestore.rules`, built all 9 primary application views, passed `node:test`, `vitest`, `eslint firestore.rules`, `tsc --noEmit`, `vite build`, and verified desktop/mobile E2E journeys in headless Chromium (Round 1 critique fixes applied for default sandbox persona, honorific name formatting, mobile hero metadata wrapping, self-host registration button state, and distraction-free arena toast clearing).

---

### Production delivery decisions — 23 November 2026

- **Current interim runtime:** Google AI Studio full-stack/same-origin, serving the React frontend and trusted Node.js API.
- **Future dedicated target:** VPS + dedicated domain + PostgreSQL, subject to cost, security and migration acceptance.
- **Identity candidate:** retain Firebase Authentication while moving application data to PostgreSQL, subject to a separate lifecycle/roles assessment.
- **Current data authority:** Firestore `(default)` in the intended `quizare-prod` project; PostgreSQL is not authoritative.
- **Payment provider:** Paystack first; Flutterwave remains a later provider option.
- **Launch strategy:** Controlled beta before public launch.
- **Production branch:** `main`; do not create feature branches or PRs unless explicitly requested.

### First trusted API delivery — portable service foundation (Cloud Run deferred)

**Status:** `IN PROGRESS — IMPLEMENTED, LOCAL VERIFICATION PENDING`

- [x] Add isolated `backend/` Node.js 22 / TypeScript service with Express.
- [x] Add Docker multi-stage build for portable deployment; Cloud Run remains a deferred alternative.
- [x] Add Firebase Admin SDK initialization using Application Default Credentials (no committed service-account key).
- [x] Add Firebase ID-token middleware with revocation checking and authenticated `GET /v1/me`.
- [x] Add liveness and readiness endpoints.
- [x] Add Helmet, exact-origin CORS allowlist, bounded JSON body parsing, API rate limiting, and generic error responses.
- [x] Add environment template and deferred Cloud Run deployment guide.
- [x] Add initial API tests for health, authentication rejection, verified identity and 404 behavior.
- [ ] Install backend dependencies and generate a committed lockfile.
- [ ] Run backend typecheck, tests and production build locally.
- [ ] Review runtime identity/secret permissions and select the dedicated hosting region after confirming Firestore and PostgreSQL location requirements.
- [ ] Deploy a non-production dedicated staging runtime only after hosting approval; verify health/authentication end-to-end.
- [ ] Implement Firestore repositories and migrate the first persisted user/quiz workflows.

**Important boundary:** This is a portable API foundation, not a dedicated production deployment. The current interim runtime is AI Studio; Cloud Run is deferred. No VPS, PostgreSQL production database, dedicated domain, billing change, live Paystack credential, payment flow or real-money settlement has been provisioned.

## Active Release — Security Baseline & Premium Product Experience

**Overall Status:** `IN PROGRESS`  
**Production Branch:** `main` (all QUIZARE implementation commits are made directly to `main`; do not create feature branches or route work through PRs unless explicitly requested).

### Security Baseline

- [x] Restrict question reads to appointed quiz staff/admins or registered participants after the quiz is live.
- [x] Prevent clients from asserting `SANDBOX_VERIFIED`, `VERIFIED`, or paid-registration states.
- [x] Restrict client registration creation to free quizzes while registration is open and enforce deterministic registration IDs.
- [x] Require an eligible registration and live quiz before attempt creation.
- [x] Bind answer submissions to the authenticated participant's own active attempt and question; enforce one deterministic answer document per question.
- [x] Make audit-log writes backend-only.
- [x] Add Firestore Emulator configuration and an authorization regression suite.
- [x] Run the Firestore Emulator suite locally: 15 authorization regression tests passed.
- [x] Re-run unit tests (4 passed), TypeScript, rules lint, and production build after emulator verification.
- [ ] Provision a UID/custom-claim administrator before removing the temporary email bootstrap.
- [ ] Implement trusted backend payment verification, authoritative scoring, result finalization, and prize settlement before enabling real-money competitions.

**Verification note:** The security baseline is `VERIFIED` against the current emulator regression suite (15/15), TypeScript check, rules lint, domain tests (4/4), and production build. The current React context still contains local/demo state flows; Firestore rules alone do not make client-side payment or scoring authoritative.

### Premium Product Experience

**Product direction:** Quiz-first, exceptionally simple to understand, and premium in execution—taking inspiration from the restraint and clarity of Google/Apple products and the agreed Stalkr.ai-inspired minimalist technology aesthetic, while keeping QUIZARE's own identity.

**Experience principles**
- Quiz discovery is the primary product experience; avoid turning the homepage into a generic analytics dashboard.
- The first actions are **Discover**, **Create**, and **Join**.
- Separate **Public Quiz or Competitions** from **Private Challenges** so users immediately understand the difference.
- Maintain the dual light/dark themes, Plus Jakarta Sans / DM Sans / JetBrains Mono typography, generous whitespace, restrained hairlines, clear hierarchy, and mobile-first behavior.
- Keep the primary navigation concise and consistent across desktop and mobile.
- Support quizzes across multiple education and professional fields, not only pharmacy or healthcare.
- Anyone eligible should be able to host a quiz and invite friends, subject to the independent review and moderation workflow.

**Guided quiz creation flow**
1. Basics
2. Questions
3. Competition
4. Rewards
5. People
6. Publish

**Core competition rules to preserve**
- 5–10 second per-question timers.
- Registration closes 24 hours before the scheduled start.
- Top three reward positions with transparent prize allocation.
- One independent reviewer; creator cannot approve their own quiz. Platform moderation is global and separate.
- Public quizzes and competitions and private invite-only challenges.
- Question Store remain useful to learning and competition, without exposing live answer keys.

**Implementation sequence**
1. Finish and runtime-verify the security baseline.
2. [IN PROGRESS] Rework Discovery into a premium quiz-first home with clear Public Quiz or Competitions / Private Challenges lanes and strong Discover / Create actions. Initial implementation is committed; local type/build and responsive journey verification are pending.
3. [IN PROGRESS] Replace the dense creator form/workspace with the six-step guided creation flow. Initial implementation is committed; local type/build and full creation-journey verification are pending.
4. Refine quiz detail, transparent checkout, registration states, and invitation handling.
5. Polish the live arena, results, leaderboard, and answer explanations.
6. Unify reviewer, moderator, Question Store, dashboard, and admin experiences.
7. Complete responsive, accessibility, interaction, and Playwright regression coverage.

**Release quality gate:** A feature is not `VERIFIED` on compilation alone. Verify the intended user journey, role boundaries, failure/empty/loading states, responsive behavior, and relevant automated tests.



### Responsive pass — November 2026

- [x] Add global viewport, intrinsic sizing, text wrapping, touch-target, and mobile form-control safeguards.
- [x] Convert the six-step Creator Studio progress navigation into a horizontally scrollable mobile stepper while retaining the desktop sidebar.
- [x] Stack the prize breakdown on narrow screens and make reviewer/admin tab strips horizontally scrollable.
- [x] Improve live arena wrapping and answer-option sizing on narrow screens.
- [x] Reduce Discovery's three-up stat strip to a single-column mobile layout.
- [ ] Run local TypeScript, unit, rules, and production-build checks after pulling the responsive changes.
- [ ] Verify 320px, 375px, 390px, 768px, and desktop layouts across Discovery, Creator Studio, quiz details, live arena, review, discussions, dashboard, and admin.
- [ ] Add/execute Playwright viewport regression checks and resolve any remaining screen-specific overflow.

**Status:** Responsive implementation pass committed to `main`; **not yet verified** in a local browser or test run. Do not mark the app fully mobile-responsive until the viewport matrix and journey checks pass.


### Discovery redesign and overflow correction — November 2026

- [x] Replace the generic welcome hero with an editorial QUIZARE front cover: distinctive positioning, live arena signals, and a real featured challenge noticeboard.
- [x] Add a subject-discovery rail that lets visitors choose a discipline and jump directly into matching quizzes and competitions.
- [x] Correct the private-challenge panel's mobile intrinsic sizing: `min-w-0`, `max-w-full`, responsive type, contained overflow, and stacked action controls.
- [x] Constrain the application shell and root viewport so oversized descendants cannot widen the page.
- [ ] Verify the reported 362px viewport and 320px/375px/390px widths in a real browser.
- [ ] Run TypeScript, tests, rules tests, and production build after pulling.
- [ ] Complete visual QA of the new Discovery experience in both themes and desktop/tablet/mobile breakpoints.

**Status:** New homepage direction and targeted overflow fixes committed; local compilation and browser verification remain pending.


## Production Runtime Data Integrity (Launch Gate)

- [x] Remove seeded users, quizzes, questions, registrations, transactions, leaderboards, retired community data, achievements, and audit entries from production runtime initialization.
- [x] Remove sandbox persona switching and the unauthenticated client-side quiz arena/results paths.
- [x] Require trusted API persistence for quiz creation, registration, review, moderation, Question Store and quiz workflows.
- [x] Discover public quizzes from the public Firestore query after Firebase Auth initialization, including for signed-out visitors.
- [x] Keep the built-in category taxonomy separate from development/demo fixtures.
- [ ] Verify locally on a clean browser profile and empty Firebase project: no invented users, quizzes, activity, standings, or reports appear.
- [ ] Verify that API/Firestore failures show errors or empty states and never fall back to fabricated records.

**Release rule:** Demo fixtures may be used by automated tests only. Never seed or display fabricated participants, attempts, rankings, transactions, discussions, or moderation history in a production-facing session.


### Cloud Run readiness hardening — 24 November 2026

- [x] Keep billing disabled; confirmed `quizare-prod` reports `billingEnabled: false` and no linked billing account. Cloud Run deployment remains blocked by the owner's explicit no-billing decision.
- [x] Separate liveness from readiness: `/health/live` confirms the HTTP process is serving; `/health/ready` now performs a read-only Firestore document lookup through Firebase Admin.
- [x] Return HTTP 503 with a generic dependency error when Firestore readiness fails; do not expose IAM, credential, or provider details.
- [x] Add injectable readiness probes and tests for both healthy and unavailable dependency outcomes.
- [x] Pull the latest `main` and run backend typecheck, tests, and build locally (29/29 backend tests passed; zero npm audit vulnerabilities).
- [ ] If Cloud Run is ever selected as a separate alternative, obtain explicit billing approval, provision least-privilege identity and verify the live readiness probe. This is not required for the AI Studio test runtime.

**Status:** Readiness implementation and tests are committed. AI Studio runtime identity/secret binding and live readiness still require platform-level evidence. Cloud Run remains deferred; no billing account was linked, no APIs were enabled and no Cloud Run resources were created.


### Firebase environment and discovery hardening — 24 November 2026

- [x] Remove the obsolete committed `firebase-applet-config.json`; the validated Vite environment is the single frontend Firebase configuration source.
- [x] Enforce the authoritative `quizare-prod` project ID at frontend initialization and reuse the existing default Firebase app safely during hot reload.
- [x] Share one validated API base URL between Firebase configuration and the trusted API adapter; report network/CORS/service reachability failures with actionable guidance.
- [x] Skip startup calls to the trusted API while its URL is intentionally unset; authenticated users retain a clearly limited preview instead of generating repeated expected network warnings.
- [x] Make public Firestore discovery permission failures diagnostic (project, database, auth verification state) without throwing an uncaught error or exposing API keys/member email addresses.
- [x] Add Firestore Emulator tests proving public quiz discovery works for signed-out and unverified users while private quiz reads remain denied.
- [x] Document AI Studio/local/GitHub Actions environment configuration and the production rules deployment check.
- [ ] Pull this commit and run frontend TypeScript, unit tests, Firestore rules lint/emulator tests, and production build locally.
- [ ] Confirm the AI Studio preview logs `quizare-prod/(default)` and can list public quizzes after the matching Firestore rules are deployed.
- [ ] Verify the email verification action link separately; frontend environment changes do not repair a malformed server-generated Firebase email action link.
- [ ] Keep Cloud Run deployment and billing disabled until separately approved.

**Historical status at the time:** Code and regression coverage were committed to `main`; live Firebase/AI Studio confirmation was pending. The owner subsequently confirmed AI Studio as the interim full-stack test runtime. No production Firestore rules deployment, Hosting deployment, Cloud Run deployment or billing change was performed.

### Verified-member profile navigation — 24 November 2026

- [x] Make the signed-in account control in desktop and mobile navigation open the member dashboard/profile instead of reopening the authentication modal.
- [x] Add a direct **View Profile** action to the authenticated account/session panel.
- [x] Hide sign-in, registration, Google sign-in, and password-recovery controls while a member is already authenticated.
- [x] After the member refreshes Firebase verification status successfully, close the account panel and navigate to the member dashboard.
- [ ] Pull the changes and run frontend TypeScript, unit tests, and production build.
- [ ] Verify the full browser journey: verify email, return to QUIZARE, refresh verification status if needed, and confirm the profile/dashboard opens.

**Status:** UX correction committed directly to `main`; browser verification remains separate. Profile editing and other trusted API-backed features use the trusted API, currently mounted by AI Studio; dedicated runtime cutover remains deferred.

### Cloud Run deployment preparation — 24 November 2026

- [x] Reconfirm data target: `quizare-prod`, Firestore `(default)`. The current runtime is AI Studio; Cloud Run service `quizare-api` is a deferred alternative, not evidence of deployment.
- [x] Harden the multi-stage backend image to use the committed npm lockfile with `npm ci` in build and runtime stages.
- [x] Document least-privilege trusted API identity and Firestore/Firebase Authentication permission requirements; a future VPS runtime still needs its own final identity design.
- [x] Preserve scale-to-zero configuration (`min 0`, bounded maximum instances) in the deployment runbook.
- [ ] Build the container locally and run it with production-shaped environment variables and local ADC; verify root, liveness, and readiness endpoints.
- [ ] Confirm the final production frontend origin and the API's exact CORS allowlist.
- [ ] Obtain separate owner approval before linking a billing account or enabling billable Google Cloud APIs.
- [ ] After billing approval, create the runtime identity, deploy the service, capture its actual HTTPS URL, and verify Firestore readiness.
- [ ] Set `VITE_QUIZARE_API_URL` to the deployed URL, rebuild/deploy Hosting, and run production acceptance journeys.

**Status:** Portable deployment preparation is committed. The owner has selected AI Studio for the interim test period and VPS/domain/PostgreSQL as the future target under assessment. No Cloud Run service or dedicated infrastructure has been provisioned.


---

## Phase 10 — Game Experience Transformation & Access Hardening
**Status:** IN PROGRESS  
**Objective:** Transform QUIZARE from a conventional website layout into a coherent competitive arena experience while preserving every existing product capability.

- [x] Define the game experience blueprint, visual language, navigation principles and functional invariants in docs/GAME_EXPERIENCE_BLUEPRINT.md.
- [x] Specify the complete screen journey in docs/SCREEN_DESIGN_SPEC.md.
- [x] Define route-level access policy, role/assignment rules and sign-out requirements in docs/ROUTE_ACCESS_POLICY.md.
- [x] Add a centralized protected-view access policy and unit tests.
- [x] Block anonymous access to creator, member, live-arena and governance views through centralized navigation policy.
- [x] Require verified email before entering the quiz creation wizard.
- [x] Clear private in-memory workspace state and return to Discover on Firebase sign-out.
- [x] Expose Sign out in desktop and mobile navigation.
- [x] Add a creator-wizard access fallback and access-aware desktop/mobile navigation; assigned reviewer/moderator visibility is based on global role or known quiz assignment.
- [x] Begin Discover redesign: competitive-first hero, quiz or competition language, and remove the duplicate discipline-chip strip so discipline selection appears once.
- [ ] Redesign quiz or competition details as a focused Details without changing registration behavior.
- [ ] Redesign Live Discover, Results, Dashboard and Rankings as one coherent game journey.
- [ ] Redesign Creator and Governance workspaces while preserving their existing workflows.
- [ ] Run full typecheck, build, unit, security and browser regression suites at desktop and mobile breakpoints.

**Acceptance criteria:** No protected view flashes for anonymous users; every sensitive operation remains backend-authorized; sign-out is obvious and clears private state; no duplicated subject controls; all existing functions remain available to the correct users.


---

## Phase 10 — Competitive Game Experience Transformation
**Status:** DESIGN SPECIFIED / IMPLEMENTATION IN PROGRESS  
**Product direction:** Competitive quiz game with assessment periods, levels, Points, achievements, participant profiles, quizzes and competitions and leaderboards.

### Approved design documents
- [x] `docs/GAME_EXPERIENCE_BLUEPRINT.md` — overall competitive game identity, participant loop, visual direction and delivery stages.
- [x] `docs/SCREEN_DESIGN_SPEC.md` — Discover, Details, Live Quiz, Results, Rankings, Dashboard, Profile, Assessment period, Creator and Governance screens.
- [x] `docs/GAME_SYSTEMS_SPEC.md` — assessment period model, Points ledger, level curve, achievements, profile privacy and leaderboard separation.
- [x] `docs/ROUTE_ACCESS_POLICY.md` — route/view access, role/assignment policy and sign-out behavior.

### Implementation stages
- [x] Add a render-boundary access check for protected views and live-match registration, in addition to navigation-time checks. End-to-end browser verification remains open.
- [ ] B. Complete the Discover discovery hub redesign and verify responsive states (initial competitive-first layout and duplicate discipline strip removal are committed).
- [ ] C. Redesign Quiz or Competition Details, Live Discover and Results as one match journey.
- [ ] D. Redesign quiz or competition and assessment period Rankings with clear score/Points separation.
- [ ] E. Build Dashboard and persistent Profile experience.
- [ ] F. Implement assessment period, Points, level and achievement backend systems only after the balancing decisions below are approved.
- [ ] G. Redesign Creator Studio, Reviewer, Moderator, Admin and Community surfaces without changing their existing capabilities.
- [ ] H. Run full desktop/mobile visual, accessibility, authorization, security and regression verification.

### Game-system decisions required before backend activation
- [ ] Assessment period cadence, dates and naming.
- [ ] Assessment period points aggregation formula and tie-breaks.
- [ ] Points award events, values, caps and anti-farming controls.
- [ ] Progress level thresholds and level titles.
- [ ] Milestone catalog and exact criteria.
- [ ] Streak decision and qualifying-day rules.
- [ ] Participant profile public/private visibility defaults.
- [ ] All-time leaderboard metric or decision to omit it.

**Non-negotiable invariants:** Quiz or Competition score/rank remains based on the trusted competition scoring engine. Points/level/achievements never change match outcomes. Assessment period standings use a separately approved formula over eligible finalized results. All progression writes are backend-authoritative, idempotent and auditable. No fake progression data or invented assessment period state.


### Implementation checkpoint — 24 November 2026

- [x] `src/App.tsx`: enforce protected-view policy again at the render boundary so changing `activeView` through a non-navigation path cannot expose a protected workspace. Live Discover also requires a registration matching the selected quiz and signed-in member.
- [x] `src/components/Navbar.tsx`: add a Rankings destination and rename the member destination to My Dashboard; preserve role-aware Creator, Review and Governance navigation and desktop/mobile sign-out.
- [x] `src/components/DiscoveryView.tsx`: shift the Discover hero toward quiz or competition participation and remove the duplicate top-level discipline selector; the quiz or competition list retains one discipline selector.
- [ ] Local typecheck, frontend tests, backend tests, Firestore/Auth emulator suites and production build after pulling these commits.
- [ ] Browser verification of anonymous, participant, creator, reviewer, moderator and administrator view-entry journeys.
- [ ] Complete Discover cards, Details, match, results, rankings and participant hub/profile visual redesign.

**Checkpoint status:** First implementation slice committed directly to `main`; verification is pending. No Points, assessment period points, levels or achievements have been fabricated or activated.

### Core match journey implementation — 24 November 2026

- [x] **Quiz or Competition Details:** introduce a clear pre-match identity and preparation message; strengthen match briefing and registration panels without removing invite-code handling, eligibility checks, registration actions, fee transparency or discussion threads.
- [x] **Live Discover:** apply the premium QUIZARE match visual language; emphasize question progress, server-synchronized timer, accessible answer cards and FairPlay/session status. Preserve server-authoritative attempt creation, answer submission, timeout behavior, reconnect recovery and focus-loss telemetry.
- [x] **Quiz completion:** present the server-returned score and answer summary with an explicit pending-verification message; provide direct paths to results and back to the Discover. Do not imply final rank or progression awards.
- [x] **Results and quiz or competition rankings:** clarify official standings and finality, improve podium rank distinction and score legibility, and preserve moderator review, tie resolution, FairPlay appeals and server-finalization actions.
- [ ] Pull the implementation and run frontend TypeScript, frontend unit tests, backend tests, Firestore rules/emulator tests, Auth+Firestore authorization tests and production build.
- [ ] Verify Details → free registration → Live Discover → submitted result → pending/official standings with real configured API data.
- [ ] Verify 320px, 375px, 390px, tablet and desktop layouts, keyboard navigation, focus visibility and reduced-motion behavior.

**Status:** The core visual implementation is committed directly to `main`. Compilation, automated regression and browser journey verification remain pending. No scoring rules, result authority, assessment period formula, Points, levels, achievements, paid entry or prize settlement were changed or activated.

### Dashboard and Profile implementation — 24 November 2026

- [x] **My Dashboard:** restyle the signed-in dashboard as the participant's home, with next-action priority, registered competitions, verified results, account activity and creator/governance entry points retained.
- [x] **Lifecycle-aware competition actions:** registered events open their Details before the match and enter Live Discover only when the competition is actually LIVE.
- [x] **Profile:** add a dedicated authenticated profile screen with persistent display name, handle and bio editing through the existing trusted profile API; show account-backed play/win counts and only server-published verified quiz history.
- [x] **Milestones and progression honesty:** display only persisted achievement records. Clearly explain that Points, levels and assessment periods are not active yet rather than fabricating progress.
- [x] **Route protection:** add `profile` to the centralized protected-view policy and render-boundary guard; add policy tests for anonymous denial and authenticated participant access.
- [x] **Documentation:** update screen design and route access specifications. The current profile is private to its owner; public profile discovery is intentionally not implemented.
- [ ] Pull and run lint, frontend tests, backend tests, Firestore rules tests, authz tests and production build.
- [ ] Verify profile fetch/edit/reload persistence with a real authenticated account and verify profile access is blocked after sign-out.
- [ ] Verify verified quiz history and achievements render only from authoritative records; check empty states and responsive layouts.

**Status:** My Dashboard and the private Profile experience are committed to `main`. Automated and authenticated runtime verification remain pending. No Points ledger, level curve, assessment period aggregation, public profile directory, achievements evaluator, payment or prize functionality has been activated.


## Product Direction Update — Professional Quiz Platform with a Strong Gaming Experience

QUIZARE combines professional quiz and assessment credibility with a deliberately engaging competitive game experience. The game loop is a core part of the product: discovery, challenges, timed play, satisfying results, points, levels, achievements, streaks when approved, rankings and participant identity. Professional governance, fair play, trusted scoring and transparent rules protect the integrity of that experience. Use clear participant-facing language such as Discover, My Dashboard, Quiz Details, Live Quiz, Quiz Results, Rankings, Profile, Points, Progress and Milestones; game mechanics should be visible and rewarding without making the interface confusing or childish. Internal API/domain identifiers may remain unchanged to avoid breaking contracts.

## Next Major Phase — Progression Foundation

**Status: BACKEND FOUNDATION VERIFIED LOCALLY — participant dashboard integration in progress**

Build a trusted, backend-authoritative progression foundation with an append-only points ledger, idempotent source-event processing, reversals, versioned level thresholds, milestone definitions/evaluation, assessment-period records and auditable administrative controls. Do not activate awards, levels or assessment-period standings until the product owner approves the exact rules and balancing table. Quiz scoring and official placements remain separate and unchanged.

## Future Major Capability — Master Question Library

**Status: PLANNED — product direction captured**

Create a centrally managed, searchable library of reviewed, publication-ready questions. Quiz creators should search/filter by subject, topic, difficulty, question type and other approved metadata, preview each question and add selected questions to a quiz in batches rather than authoring each item manually. Admins manage the library over time, with an initial long-term target of approximately 5,000 quality-controlled questions across multiple topics. The library needs editorial workflow, source/provenance, versioning, duplicate detection, taxonomy, review status, rights/licensing controls, quality checks, usage analytics and safe updates that do not silently alter questions in already published quizzes. This is a future phase, not part of the current progression work.


### Progression foundation — 24 November 2026

- [x] Add pure backend validation for versioned progression rulesets, point event values, sequential level thresholds and milestone definitions.
- [x] Add deterministic level calculation and stable award identifiers.
- [x] Add trusted participant progression endpoint for points, levels, milestones and recent ledger history.
- [x] Add administrator controls for draft rulesets, explicit activation/re-enable/disable, participant ledger inspection and reasoned idempotent adjustments.
- [x] Add finalized-quiz processing for verified leaderboard entries, with transactional participant counters, append-only points ledger entries, milestone evaluation and per-quiz idempotency.
- [x] Enforce configurable per-quiz and UTC daily award caps; pin the ruleset version and UTC accounting date to each quiz processing job so retries cannot change policy mid-run.
- [x] Attempt progression processing after official result finalization; failures do not alter official result finality and can be retried from Administration → Progression.
- [x] Add draft assessment-period records without inventing standings formulas.
- [x] Connect private Profile progress display and Administration → Progression controls to trusted API data.
- [x] Add a trusted progression snapshot to My Dashboard, including points, level progress, verified completion/win counts and milestones; remove reliance on local achievement state for the dashboard's milestone display.
- [x] Add domain tests and Auth/Firestore emulator coverage for role enforcement, award processing and duplicate retries.
- [x] Pull and run all local verification commands; frontend typecheck, 17 frontend tests, backend typecheck, 46 backend tests, 19 Firestore emulator tests, 14 rules checks, Auth/Firestore authorization emulator test and production build all passed on the user's Debian/WSL environment for commit `339191c`.
- [ ] Run the same frontend typecheck, unit tests and production build after the new Dashboard progression snapshot commits.
- [ ] Verify administrator ruleset drafting/activation, participant progress display, finalized quiz processing and safe retries with emulator accounts.
- [ ] Approve exact point values, level thresholds, milestone catalogue, anti-farming caps/cooldowns and assessment-period formula before activating real progression.
- [x] Implement an audited, idempotent compensating reversal for eligible progression awards; local Auth/Firestore emulator authorization coverage passed.

**Status:** The backend progression foundation, audited reversal workflow and profile/admin integration are committed to `main`. The user verified the progression backend and existing UI locally on 24 November 2026: frontend TypeScript, 17 frontend tests, backend typecheck, 46 backend tests, Firestore rules emulator/static checks (19 + 14), authorization emulator test and production build all passed. The newer dashboard progression snapshot still requires a fresh local frontend verification. Progression remains disabled by default; no ruleset or award values are active. Assessment periods remain draft-only and have no standings formula. Existing quiz scores and official rankings remain authoritative and separate.



### Participant experience correction — 24 November 2026

The prior dashboard-oriented styling did not meet the agreed gaming experience: screens remained too verbose and information-heavy. The participant interface is being corrected around a concise challenge-lobby and competitive game loop.

- [x] **Discover:** replace the editorial/marketing hero and promotional sections with a compact challenge lobby, featured live/open challenge, discipline chips, search, filters and scannable challenge cards.
- [x] **Challenge Details:** prioritize title, discipline, format, start time, entry and one primary action; move detailed governance/rules and prize/fee breakdowns behind disclosures; collapse discussion by default.
- [x] **My Dashboard:** remove payment ledger and account audit activity from the primary participant home; focus on the next challenge, compact progression, upcoming challenges and recent finishes.
- [x] **Live Quiz:** use a focused dark game arena, dominant countdown, high-contrast answer cards and concise completion feedback while retaining server-timed attempts and FairPlay behavior.
- [x] **Results:** introduce a visual top-three podium while preserving server-verified placements and the full participant ranking.
- [x] **Design rules:** participant screens should use short copy, strong visual hierarchy and one primary action; secondary operational detail belongs behind disclosures or in governance workspaces.
- [ ] Pull and run frontend typecheck, unit tests and production build.
- [ ] Browser-check the full participant loop at 320px, 375px, 390px, tablet and desktop; verify keyboard/focus behavior and reduced motion.
- [ ] Review with actual authenticated data to confirm challenge status, entry, participant totals, scores and podium remain authoritative.

**Status:** UX correction is committed directly to `main`; automated and browser verification are pending. No scoring, payment, prize settlement, eligibility, review, moderation, or progression activation rules were changed.


### Public gaming homepage — 24 November 2026

- [x] Fix the missing `Award` icon import reported by the local TypeScript lint run.
- [x] Introduce a dedicated public `home` route as the initial application view; keep `discover` as the challenge lobby.
- [x] Build an immersive, responsive landing experience with a competitive hero, live/featured match panel, challenge cards, game-loop explanation, discipline discovery, verified leaderboard highlights and clear entry points.
- [x] Derive live/open challenge counts, featured match details, categories and leaderboard highlights from current QUIZARE data; show explicit empty states when no authoritative records exist.
- [x] Keep registration, scores and rankings sourced from the existing application data; do not fabricate player counts, prizes, scores or activity.
- [x] Add distinct Home and Discover navigation on desktop and mobile.
- [ ] Pull and run frontend typecheck, unit tests and production build after the homepage changes.
- [ ] Browser-check the homepage at narrow mobile, tablet and desktop widths, including empty/loading data, navigation and reduced-motion behavior.

**Status:** Homepage implementation committed directly to `main`. Local verification and browser review remain pending.


### Achievement collection and participant progression feedback — 24 November 2026

- [x] Extend the trusted participant progression response with the active ruleset's approved milestone catalogue, each milestone's authoritative counter, progress percentage, earned state and earned timestamp.
- [x] Add deterministic backend milestone-progress calculation and unit coverage for locked, earned and capped progress.
- [x] Replace the profile's duplicate earned-milestone lists with a compact achievement collection showing unlocked and locked milestones with actual progress.
- [x] Extend the participant dashboard's progression strip with the nearest configured milestone and latest trusted points-ledger change.
- [x] Keep the collection empty/inactive when progression is disabled; do not invent badge definitions, point values, level thresholds or unlocks.
- [ ] Run frontend typecheck, frontend tests, backend typecheck/tests and production build.
- [ ] Verify with an approved active ruleset and emulator account that locked milestones advance, earned milestones stay unlocked, and timestamps come from persisted records.

**Status:** Implementation committed to `main`; progression remains disabled unless an administrator has explicitly activated an approved ruleset. Assessment-period standings remain draft-only.


### Competitive Discover lobby redesign — 24 November 2026

- [x] Replace the directory-style Discover header with a compact challenge-lobby identity and concise supporting copy.
- [x] Add a featured competition panel sourced only from an actual public live competition or an approved registration-open competition; show a useful no-featured state when neither exists.
- [x] Redesign challenge cards as responsive visual competition tiles with actual cover art/fallback artwork, category, difficulty, status, question count, timer, participant count, entry fee and derived prize pool where available.
- [x] Preserve existing quiz-detail navigation, create-quiz navigation, public/private visibility rules and invite-only access.
- [x] Retain search, category, difficulty and entry-fee filters; add a direct Live now status filter and ensure Completed includes completed and finalized competitions.
- [x] Improve filter reset and empty states, including the case where the only available competition is already featured.
- [x] Keep all competition data authoritative; do not seed or invent competitions, player counts, fees, prize pools or statuses.
- [ ] Run frontend typecheck, unit tests and production build.
- [ ] Browser-check authenticated and signed-out states, no-data, one-featured-only, multiple challenges, search/filter combinations and mobile/tablet/desktop layouts.

**Status:** Discover lobby redesign committed directly to `main`; local and browser verification pending. No quiz lifecycle, eligibility, payment, prize settlement, scoring or registration rules were changed.


### Quiz-first and Question Store scope — 24 November 2026

The active product direction is quiz-first. Discussion/community surfaces and their API mount have been removed from the application. The unused discussion collections are not queried by the frontend. Existing historical Firestore documents are not automatically deleted.

The Question Store is a reusable, centrally moderated repository:
- Contributions are persisted as `PENDING_REVIEW` and require moderator approval before general discovery.
- Only approved questions appear in the shared library; contributors can inspect their own submissions.
- Four distinct options, a single correct option, a source reference, explanation, discipline, topic and difficulty are required.
- The correct option is stored in a protected nested answer-key document and is returned only through an authenticated trusted API action for quiz creation.
- Approved questions are copied into the quiz as independent snapshots. A source-bank ID is retained for provenance; later repository edits do not silently mutate existing quizzes.
- Repository approval does not bypass the separate quiz reviewer and moderator lifecycle.
- Duplicate prompt checks prevent obvious repeated submissions; this is a guard, not a semantic duplicate-detection system.
- The library currently returns a bounded recent result set; cursor pagination and full-text indexing remain future work.

**Implementation status:** Backend and frontend changes are committed directly to `main`. Local typecheck, backend tests, Firestore emulator rules tests and browser verification are still required before this phase can be called verified.

### Question Store 2.0 — paginated discovery and batch moderation — 24 November 2026

- [x] Replace the fixed recent-300 / first-100 response with stable cursor pagination, 25 results per page, ordered by update timestamp and document ID.
- [x] Preserve approved-library, contributor-owned submission and moderator review-queue visibility boundaries while paging.
- [x] Preserve discipline, difficulty, status and text filtering across page requests.
- [x] Add an opaque continuation cursor with malformed-cursor validation.
- [x] Add moderator batch review for up to 50 selected questions, with one shared reasoned decision.
- [x] Make bulk moderation atomic: every selected record must still exist and be awaiting review or the complete operation is rejected.
- [x] Write an individual audit event for each question changed by a bulk decision.
- [x] Add Question Store UI pagination and selected-question moderation controls.
- [x] Add Auth/Firestore emulator coverage for participant denial, atomic conflict behavior, moderator approval, per-question audit records, cursor continuation and malformed cursors.
- [ ] Pull and run frontend typecheck/tests, backend typecheck/tests, Auth/Firestore authorization emulator tests, Firestore rules tests, production build and Playwright.
- [ ] Verify browsing and moderation with real moderator/contributor accounts, including filter changes between pages and stale selected records.
- [ ] Design and implement a dedicated search index/tokenization strategy before the library grows toward the 5,000-question target; current text search remains a bounded-page scan and is not semantic search.
- [ ] Add bulk import/export with a reviewed schema, preview, row-level validation, duplicate reporting and safe failure handling.
- [ ] Add editorial version history and usage analytics without mutating already-published quiz snapshots.

**Status:** Cursor pagination, batch moderation, UI controls and emulator test coverage are committed to `main`. The implementation has not yet been verified by a fresh local test run. The existing protected answer-key subcollection and independent quiz snapshot/review lifecycle remain unchanged.

### Competitive Experience 2.0 — official participant record — 24 November 2026

- [x] Align the results workspace's moderator visibility with backend authorization by recognizing the persistent MODERATOR role as well as administrators and the appointed competition moderator.
- [x] Identify the signed-in participant directly on the official podium and full standings.
- [x] Add a dedicated personal-placement summary sourced only from the finalized verified leaderboard.
- [x] Add a trusted personal-history endpoint that returns only the authenticated user's finalized VERIFIED results, newest first, capped at 100 records.
- [x] Add a Firestore composite index for the verified personal-history query.
- [x] Replace profile history derived from in-memory leaderboard context with the trusted verified-history endpoint.
- [x] Add transparent profile analytics for average score, aggregate answer accuracy and personal best, calculated only from the latest 100 verified finishes.
- [x] Add emulator coverage proving the personal-history endpoint excludes pending/unfinalized results and other participants' records.
- [ ] Pull and run frontend typecheck, frontend tests, backend typecheck/tests, Auth/Firestore authorization tests, Firestore rules tests and production build.
- [ ] Deploy the new Firestore composite index before using the verified-history endpoint in production.
- [ ] Verify the profile and results screens with authenticated accounts that have no results, pending results, verified results and placements outside the podium.

**Status:** Implementation is committed to `main`. Automated verification and production index deployment are pending. The analytics are descriptive summaries of the latest 100 verified finishes, not a new ranking or progression system. Existing scoring, official placement, FairPlay review, prizes and progression activation rules are unchanged.

### Live Arena 2.0 — answer and connection feedback — 24 November 2026

- [x] Visually distinguish the participant's selected answer while the trusted API confirms submission.
- [x] Keep all answer choices locked during server confirmation and show which response is being recorded.
- [x] Make timed-out submissions explicit rather than implying a selected option.
- [x] Replace the static secure-session indicator with live online/offline device connectivity state.
- [x] Warn participants that the authoritative server timer continues while their device is offline.
- [x] Expose the remaining-time bar as an accessible progress indicator.
- [ ] Run frontend typecheck/tests, production build and Playwright after this change.
- [ ] Verify reconnect behavior with a real authenticated test account under temporary network interruption; the current E2E suite does not cover authenticated gameplay.
- [ ] Add authenticated end-to-end coverage for answer acceptance, timeout, reconnect/resume, duplicate submission and final result delivery.

**Status:** UI changes are committed to `main`; verification and authenticated gameplay testing are pending. The server remains authoritative for question deadlines, answer acceptance, scoring and result finalization. No client-side offline answer queue or timer authority has been introduced.



### Master Question Library — canonical schema foundation — 26 November 2026

- [x] Define stable canonical question identity and positive integer versioning.
- [x] Define stable option IDs and question formats: single choice, multiple choice and true/false.
- [x] Define subject, topic and subtopic taxonomy nodes with explicit hierarchy shape.
- [x] Define difficulty, bounded editorial tags, source/provenance and rights/licence metadata.
- [x] Separate review state from publication state and model reviewer decisions against an exact question version.
- [x] Define immutable question-version snapshots and version-bound protected answer-key records.
- [x] Add pure validators for question drafts, taxonomy hierarchy shape, answer-key references and publication eligibility.
- [x] Add the schema test suite to the backend test command.
- [ ] Run backend typecheck, backend tests and production build locally.
- [ ] Implement the trusted persistence adapter and migration plan; do not rewrite existing Question Store records until compatibility tests pass.
- [ ] Implement admin taxonomy/authoring UI, staged import validation, independent review and indexed discovery.

Status: Domain contract and automated test coverage committed to main. Existing Firestore documents and current Question Store API remain unchanged; local execution of the new tests is pending.

**15 December 2026 — Phase 10 browser CI follow-up:** Run `49464351038` passed the non-browser quality job and isolated the Playwright timeout to the moderator result-closure action's accessible-name mismatch. The current UI label is `Close challenge`; the E2E assertion expected `Close competition`. Align the selector only. Preserve persisted moderation-state assertions, independent reviewer assignment and expected-revision conflict coverage. Phase 10 remains open pending a full passing browser run and visual review of the requested responsive/theme screenshots.

### Final Engineering Completion, Hardening & Release-Readiness Implementation — 26 December 2026

- [x] **Workstream A (CI & Playwright Reliability):** Locked `@playwright/test@1.56.1` in root `devDependencies`; removed the fragile `npm pack`/`tar` Playwright CI workaround; split `.github/workflows/ci.yml` browser acceptance into a parallel non-cancelling matrix (`chromium-desktop`, `chromium-tablet`, `chromium-mobile`, `fail-fast: false`, `cancel-in-progress: false`, 30m per viewport); fixed `e2e/admin-instant-competition-e2e.spec.ts` confirmation step (`arena-start-button`) and multi-context viewport/cleanup leaks across `admin-preview.spec.ts` and `admin-instant-competition-e2e.spec.ts`; expanded `e2e/responsive.spec.ts` to include `430px`.
- [x] **Workstream C (FairPlay Second-Stage Post-Disqualification Appeal Workflow):** Added `backend/src/domain/fairplay-appeals.ts` + unit tests, 4 trusted endpoints in `backend/src/routes/results.ts` (`POST /v1/results/attempts/:attemptId/disqualification-appeal`, `GET /v1/results/fairplay-appeals/mine`, `GET /v1/results/fairplay-appeals`, `POST /v1/results/fairplay-appeals/:appealId/decide`), strict `firestore.rules` for `fairplay_appeals` (server-only) and `user_notifications` (owner read-only, server write-only), participant/moderator UI in `TrustedResultsLeaderboardView.tsx`, 7-day appeal window, validated opaque evidence references, strict conflict-of-interest enforcement, immutable terminal decisions, participant notifications, and explicit non-mutating manual correction procedure (never alters finalized results or financial ledgers silently).
- [x] **Workstream D (Sponsor Management Completion):** Fixed cross-origin `PUT` CORS omission in `backend/src/app.ts`; added server-side duplicate sponsor rejection (`400 DUPLICATE_SPONSOR`); hardened public sponsor serialization (`https://` only, capped at 10); added `src/domain/sponsors.ts` + tests; upgraded `SponsorManagerPanel.tsx` (async quiz sync, inline editing, duplicate validation, mobile layout, unused upload cleanup, broken-logo fallback, authoritative save confirmation) and `QuizDetailsView.tsx` (state-driven broken-logo unmounting, `https://` filter, long-name truncation, `data-testid="public-challenge-sponsors"`), plus `e2e/sponsor-management.spec.ts`.
- [x] **Workstreams E & F (PostgreSQL Engineering Parity — Zero Dual Writes):** Added migration `0020_fairplay_appeals_notifications_and_identity.sql` (`fairplay_disqualification_appeals` with conflict-of-interest CHECK & immutability trigger, `user_notifications`, `identity_role_assignments`, append-only `identity_audit_events`), repository interfaces and engineering-only PostgreSQL adapters (`PostgresFairPlayAppealRepository`, `PostgresIdentityAdminRepository`), and expanded `postgres-parity-contracts.test.ts` covering migrations `0001`–`0020`, attempt finality, reward settlement, FairPlay appeals, and identity/audit parity. Firestore remains the sole production datastore.
- [x] **Workstream G (Operational Diagnostics):** Added read-only, role-restricted (`ADMIN` / `MODERATOR`), PII/financial-redacted `GET /v1/admin/operations/diagnostics` covering all 10 operational signals with unit tests (`operations-diagnostics.test.ts`) and an Operations Health panel in `AdminConsoleView.tsx`.
- [x] **Workstream H (Real Screenshot-Led Visual & Interactive Browser Audit):** Executed headless Chromium Playwright tests across 7 viewports (`320, 360, 390, 430, 768, 1024, 1440px`) in Light and Dark themes (`e2e/ui-ux-visual-audit.spec.ts`), visually inspected saved PNG screenshots in `test-results/ui-audit/`, fixed three real UI defects (`Navbar.tsx` desktop `"Workspaces"` button overflow, `HomeView.tsx` 320px hero spacing and `"Focused participation"` badge overlap, and `QuizDetailsView.tsx` broken sponsor logo unmount fallback), and re-verified 27/27 desktop + 20/20 tablet/mobile Playwright checks.
- [ ] **Operator/Owner Gates (Still Open):** Run CI workflows on `main` (ephemeral PostgreSQL 16 integration tests + Firebase Auth/Firestore Emulator suites + full emulator Playwright matrix), deploy reviewed `firestore.rules`/`firestore.indexes.json`, run production smoke & runtime console inspection, configure approved backups/restore & monitoring alerts, obtain Nigerian legal/NDPA sign-off, and execute the 4-account free-entry pilot rehearsal. **Production / Pilot Decision: NO-GO until owner gates close.**

