# QUIZARE — Master Development Roadmap

> **Working Product Name:** `QUIZARE` (configurable via `src/config/brand.ts`)  
> **Philosophy:** LEARN. CHALLENGE. COMPETE. DISCUSS. WIN.  
> **Target Environment:** React + TypeScript + Vite + Tailwind CSS + Firebase Spark Plan (Auth + Firestore)

---

## Status Legend

- `NOT STARTED` — Planned, no implementation started
- `IN PROGRESS` — Active engineering or verification underway
- `BLOCKED` — Waiting on external infrastructure, paid tier, or third-party credentials
- `COMPLETED` — Implemented in codebase and integrated
- `VERIFIED` — Implemented, compiled, unit-tested, and runtime-verified

---

## 1. Product Vision & Scope

QUIZARE is a competitive knowledge arena where anyone can host verified quizzes, invite public or private participants, configure transparent entry fees and prize splits, compete under 5–10 second timed FairPlay conditions, and reward the top three performers after independent question review and competition moderation.

## 2. Product Requirements & Core Invariants

1. **Configurable Brand & Rules:** App identity, currency (`NGN` in minor `kobo` units), fee basis points, 5–10s question timer bounds, and 24-hour registration cutoff are centralized in `src/config/brand.ts`.
2. **Independent Governance:** Every competitive quiz separates **Creator**, **Independent Reviewer**, and **Moderator**. Creators cannot self-approve or bypass review.
3. **24-Hour Registration Lockout:** Registration closes automatically 24 hours prior to scheduled quiz start (`startTime - 24h`).
4. **Answer Key Isolation:** Correct answer keys are stored outside publicly readable quiz documents (`quizzes/{quizId}/answer_keys/{questionId}`).
5. **Financial Integrity:** All monetary values use integer minor currency units (`kobo` / `cents`). Real-money payment verification and payouts require a trusted server boundary and remain disabled on the Spark free tier.
6. **Proportionate FairPlay:** Randomization, server-authoritative timestamps, timing anomaly analysis, and focus-loss logging assist human moderators without invasive surveillance or punitive tab-switch auto-bans.

---

## 3. Technical Architecture (Summary)

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4 (dark & light modes), `lucide-react`, `motion`.
- **Domain Layer (`src/domain/`):** Pure TypeScript modules for validation, registration deadlines, payment abstraction, deterministic scoring/tie-breaking, FairPlay analysis, and review/moderation workflow. Zero UI/Firebase coupling.
- **Data Access (`src/services/`):** Firebase Auth + Cloud Firestore SDK (`firebase-applet-config.json`), explicit `OperationType` error handling, plus deterministic local/demo state adapter for unauthenticated browsing and local verification.
- **Database & Security:** `firebase-blueprint.json` + Zero-Trust `firestore.rules` linted with `@firebase/eslint-plugin-security-rules`.

*(See `ARCHITECTURE.md`, `FIREBASE_SETUP.md`, `SECURITY.md`, and `TESTING.md` for deep-dive specifications covering sections 4–22.)*

---

## Numbered Implementation Phases

### Phase 1 — Product Foundation & Design System
**Status:** `VERIFIED`  
**Objective:** Establish project scaffolding, configurable brand tokens, dual-theme minimalist UI design system, and core documentation.

- [x] Inspect workspace and provision Firebase project (`cryptic-ward-440ks`)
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
- [x] Build Homepage with Featured Competition, Upcoming, Closing Soon, Popular, Recently Published, Category Tabs, and Community Preview
- [x] Implement multi-facet filters (Category, Difficulty, Free/Paid, Public/Private, Status, Search)
- [x] Display accurate host, schedule, 24h registration cutoff, verified participant count, expected prize pool, question count, timer, and review status

**Dependencies:** Phase 1  
**Acceptance Criteria:** Zero misleading counts or prize pools; clean empty/loading/error states.  
**Tests Required:** Filter accuracy and discovery journey checks.

---

### Phase 4 — Quiz Creation, Question Editor & Governance Workflow
**Status:** `VERIFIED`  
**Objective:** Enable any authenticated user to create public/private quizzes, manage question pools, and submit for independent review and moderation.

- [x] Build Quiz Creation Wizard (title, description, category/custom category, difficulty, cover image, public/private visibility + invite link/code, schedule + auto-24h registration deadline, entry fee, question timer 5–10s, scoring rules, 1st/2nd/3rd prize split, appointed reviewer & moderator)
- [x] Build Question Editor (4 default configurable options, single correct answer, explanation, difficulty label, image attachment URL, source/reference, category, ordering, question pool toggle)
- [x] Implement `src/domain/validation.ts` and `src/domain/workflow.ts` enforcing `reviewerId !== creatorId` and `moderatorId !== creatorId`
- [x] Build separate Reviewer Interface (flag individual questions, suggest edits, verify sources, approve question set)
- [x] Build separate Moderator Interface (verify configuration, fee/prize math, eligibility, conflict-of-interest, approve/reject/suspend/escalate, auditable activity log)

**Dependencies:** Phase 2  
**Acceptance Criteria:** Quiz cannot transition to `REGISTRATION_OPEN` without both Reviewer and Moderator approvals.  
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

### Phase 6 — Live Competition Arena, FairPlay & Scoring Engine
**Status:** `VERIFIED`  
**Objective:** Build the distraction-free timed competition interface, FairPlay integrity framework, scoring calculator, tie-breaker, and verified leaderboard.

- [x] Build distraction-free `LiveArenaView` (5–10s prominent countdown, progress bar, lock-on-submit, 0s auto-lock & missed state, no back-navigation, no pause, offline/reconnect queue)
- [x] Implement `src/domain/fairplay.ts` (deterministic per-session question/option shuffling, response timing telemetry, repeated focus-loss recorder without auto-disqualification, duplicate session detection, post-competition risk score for moderator review + appeal support)
- [x] Implement `src/domain/scoring.ts` (consistent scoring, tie-breaking rules, unresolved tie escalation, remainder-safe 50/30/20 minor-unit allocation)
- [x] Build `ResultsLeaderboardView` with 1st/2nd/3rd podium, verified standings, and post-quiz question explanations

**Dependencies:** Phase 5  
**Acceptance Criteria:** Submitted answers lock immediately; expired timers reject answers; FairPlay never conducts webcam/mic surveillance.  
**Tests Required:** `domain.test.ts` (`node:test`), `domain.spec.ts` (Vitest).

---

### Phase 7 — Discussions, User/Creator Dashboards & Admin Console
**Status:** `VERIFIED`  
**Objective:** Complete community discussions, user & creator workspaces, and least-privilege administration.

- [x] Build per-quiz discussions (pre-quiz, announcements, post-quiz, pinned posts, reporting, host moderation) ensuring live answer keys are never exposed
- [x] Build category-based community channels
- [x] Build User Dashboard (next action priority, upcoming quizzes, invitations, results, earnings, achievements, history)
- [x] Build Creator Dashboard (drafts, status pipeline, registration stats, reviewer/moderator feedback, prize pool overview)
- [x] Build Admin Console (role assignment/revocation, category moderation, reported content, flagged FairPlay competitions, disputes, transactions, audit logs)

**Dependencies:** Phase 2, Phase 6  
**Acceptance Criteria:** Every navigation link and button works end-to-end; least-privilege RBAC enforced.

---

### Phase 8 — Automated Testing, Security Audit & Performance Verification
**Status:** `VERIFIED`  
**Objective:** Verify domain logic, Firestore rules, TypeScript compilation, build output, and headless Chromium E2E journeys.

- [x] Run `npx tsx --test src/domain/domain.test.ts firestore.rules.test.ts`
- [x] Run `npm test` (`vitest run`)
- [x] Run `npm run lint:rules` (`eslint firestore.rules`)
- [x] Run `npm run lint` and `npm run build`
- [x] Execute Playwright headless Chromium verification across Desktop (1440×900) and Mobile (390×844)

---

### Phase 9 — Trusted Server Boundary & Production Payment Settlement (Future)
**Status:** `NOT STARTED`  
**Objective:** Move sensitive competition authority, payment webhooks, and prize custody onto a trusted server backend (Firebase Blaze Cloud Functions or dedicated Node/Express API server).

- [ ] Server-side Paystack & Flutterwave webhook verification (HMAC SHA-512 / Verif-Hash)
- [ ] Server-authoritative question delivery (sending 1 question at a time without answer keys) & server-side answer grading
- [ ] Escrow custody, KYC/bank-account verification, and automated prize disbursement
- [ ] Server-side scheduled Cloud Scheduler / cron job for 24h registration closing and competition state transitions
- [ ] Push / email notifications via transactional email provider

---

### Phase 10 — Production Launch & Continuous Reliability (Future)
**Status:** `NOT STARTED`  
**Objective:** Harden observability, load testing, accessibility audit, and public launch readiness.

- [ ] Firebase App Check enforcement
- [ ] Load testing concurrent live competition rooms
- [ ] WCAG 2.1 AA external accessibility audit
- [ ] Legal terms, gaming/skill-competition compliance review, and dispute SLA

---

## Session Change Log

- **2026-11-22 (Initial Foundation):** Provisioned Firebase (`cryptic-ward-440ks`), established `BRAND_CONFIG`, typography & dual-theme design tokens, generated domain photography assets, and authored architectural & security specifications.
- **2026-11-22 (Phase 1 Functional Skeleton & Verification):** Implemented domain engine (`validation`, `registration`, `payments`, `scoring`, `fairplay`, `workflow`), hardened and deployed `firestore.rules`, built all 9 primary application views, passed `node:test`, `vitest`, `eslint firestore.rules`, `tsc --noEmit`, `vite build`, and verified desktop/mobile E2E journeys in headless Chromium (Round 1 critique fixes applied for default sandbox persona, honorific name formatting, mobile hero metadata wrapping, self-host registration button state, and distraction-free arena toast clearing).
