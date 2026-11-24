# QUIZARE — Professional Quiz & Assessment Platform

**LEARN. PARTICIPATE. IMPROVE.**

QUIZARE is a modern, mobile-first quiz and assessment platform with an engaging, interactive participation experience where users can host verified competitions, invite public or private participants, configure transparent entry fees and prize splits, compete in timed 5–10 second FairPlay timed quizzes, and reward the top three performers.

---

## Features Implemented in Phase 1 Skeleton

- **Configurable Platform Identity (`src/config/brand.ts`):** Product name (`QUIZARE`), currency (`NGN` in minor `kobo` units), fee basis points, timer limits (5–10s), and 24-hour registration cutoff.
- **Discovery & 13 Educational Categories:** Filter by category, difficulty, fee type (free/paid), visibility (public/private), registration availability, and status.
- **Quiz Creation & Question Editor:** Multi-step creator wizard with custom categories, public/private invite codes, 24h deadline enforcement, configurable scoring & prize split (50/30/20 default), and a full question editor (4+ options, single answer key, explanations, sources, difficulty, timer, pool toggle).
- **Independent Review & Moderation:** Separate Reviewer Workbench (question accuracy, source verification, flagging) and Moderator Workbench (config & conflict-of-interest checks, FairPlay flag resolution, audit logs).
- **Registration & Payment Abstraction:** 24-hour automatic cutoff logic, explicit fee disclosure, and a modular `PaymentProviderAdapter` with a clearly labeled **Sandbox Adapter** for local testing alongside Paystack/Flutterwave interfaces.
- **Live Quiz experience:** Distraction-free focus interface with 5–10s countdown timer, lock-on-submit, automatic 0s missed-question handling, keyboard shortcuts (`1–4`), and network reconnection resilience.
- **FAIRPLAY Anti-Cheating Framework:** Deterministic seeded question/option randomization, timing anomaly detection, proportionate focus-loss telemetry, and human moderator review/appeal workflow.
- **Scoring, Tie-Breaking & Prize Ledger:** Server-parity scoring math, tie-breaking rules, and remainder-safe integer minor-unit prize distribution.
- **Progress & recognition foundation:** Trusted append-only points ledger, versioned rulesets, deterministic level calculations, idempotent finalized-quiz processing, milestone awards, participant progress display and administrator controls. Awards remain disabled until approved rules are activated.
- **Discussions, User Dashboard, Creator Dashboard & Admin Console:** Scoped quiz discussions, category channels, user next-action dashboard, creator pipeline, and role-based admin controls.
- **Dual Theme:** Minimalist Light and Dark themes (`@custom-variant dark`).

---

## Local Development (Debian / WSL / Linux)

### 1. Prerequisites
- Node.js `>= 22.x`
- npm `>= 10.x`

### 2. Install Dependencies
```bash
npm ci
```

### 3. Configure Environment
Copy `.env.example` to `.env.local` and set your Firebase Web SDK variables (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_APP_ID`). Leave `VITE_QUIZARE_API_URL` blank to use the same-origin `/v1/*` API served by `server.ts`.
Production builds fail automatically if any required `VITE_FIREBASE_*` variable is missing or left as a placeholder. Never commit `.env` or `.env.local`. See `FIREBASE_SETUP.md` for full frontend, backend, and Firebase Console setup.

### 4. Run Development Server
```bash
npm run dev
```
Open `http://localhost:3000`.

### 5. Run Verification & Tests
```bash
# TypeScript type check
npm run lint

# Domain unit tests (Node test runner via tsx)
npx tsx --test src/domain/domain.test.ts

# Domain unit tests (Vitest)
npm test

# Audit Firestore security rules with ESLint
npm run lint:rules

# Production build
npm run build

# Browser and responsive tests (Java 21+ required for Firebase emulators)
npm run test:e2e:install
npm run test:e2e:browser
npm run test:e2e
```

---

## Project Documentation

- [`DEVELOPMENT_PLAN.md`](./DEVELOPMENT_PLAN.md) — Permanent phased development roadmap and live status log
- [`docs/GAME_EXPERIENCE_BLUEPRINT.md`](./docs/GAME_EXPERIENCE_BLUEPRINT.md) — Product-wide product experience principles and visual direction
- [`docs/SCREEN_DESIGN_SPEC.md`](./docs/SCREEN_DESIGN_SPEC.md) — Professional screen-by-screen experience specification
- [`docs/ROUTE_ACCESS_POLICY.md`](./docs/ROUTE_ACCESS_POLICY.md) — Route access, role/assignment authorization and sign-out policy
- [`docs/GAME_SYSTEMS_SPEC.md`](./docs/GAME_SYSTEMS_SPEC.md) — Points ledger, progress levels, milestones, assessment periods and ranking boundaries
- [`docs/PROGRESSION_IMPLEMENTATION_SPEC.md`](./docs/PROGRESSION_IMPLEMENTATION_SPEC.md) — Backend-authoritative progression architecture and activation gates
- [`docs/MASTER_QUESTION_LIBRARY_BLUEPRINT.md`](./docs/MASTER_QUESTION_LIBRARY_BLUEPRINT.md) — Future searchable, reviewed master question library
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — System architecture, data boundaries, and Spark free-tier boundaries
- [`FIREBASE_SETUP.md`](./FIREBASE_SETUP.md) — Firebase Auth, Firestore collections, indexes, and Spark limits
- [`SECURITY.md`](./SECURITY.md) — Security model, Zero-Trust Firestore rules, and anti-cheat privacy stance
- [`TESTING.md`](./TESTING.md) — Unit, security rules, and Playwright E2E testing instructions
- [`backend/README.md`](./backend/README.md) — Trusted API local setup, environment, quality gates, and Cloud Run deployment
