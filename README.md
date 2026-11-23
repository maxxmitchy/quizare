# QUIZARE — Competitive Knowledge Arena

**LEARN. CHALLENGE. COMPETE. DISCUSS. WIN.**

QUIZARE is a minimalist, mobile-first competitive quiz platform where users can host verified competitions, invite public or private participants, configure transparent entry fees and prize splits, compete in timed 5–10 second FairPlay arenas, and reward the top three performers.

---

## Features Implemented in Phase 1 Skeleton

- **Configurable Platform Identity (`src/config/brand.ts`):** Product name (`QUIZARE`), currency (`NGN` in minor `kobo` units), fee basis points, timer limits (5–10s), and 24-hour registration cutoff.
- **Discovery & 13 Educational Categories:** Filter by category, difficulty, fee type (free/paid), visibility (public/private), registration availability, and status.
- **Quiz Creation & Question Editor:** Multi-step creator wizard with custom categories, public/private invite codes, 24h deadline enforcement, configurable scoring & prize split (50/30/20 default), and a full question editor (4+ options, single answer key, explanations, sources, difficulty, timer, pool toggle).
- **Independent Review & Moderation:** Separate Reviewer Workbench (question accuracy, source verification, flagging) and Moderator Workbench (config & conflict-of-interest checks, FairPlay flag resolution, audit logs).
- **Registration & Payment Abstraction:** 24-hour automatic cutoff logic, explicit fee disclosure, and a modular `PaymentProviderAdapter` with a clearly labeled **Sandbox Adapter** for local testing alongside Paystack/Flutterwave interfaces.
- **Live Competition Arena:** Distraction-free focus interface with 5–10s countdown timer, lock-on-submit, automatic 0s missed-question handling, keyboard shortcuts (`1–4`), and network reconnection resilience.
- **FAIRPLAY Anti-Cheating Framework:** Deterministic seeded question/option randomization, timing anomaly detection, proportionate focus-loss telemetry, and human moderator review/appeal workflow.
- **Scoring, Tie-Breaking & Prize Ledger:** Server-parity scoring math, tie-breaking rules, and remainder-safe integer minor-unit prize distribution.
- **Discussions, User Dashboard, Creator Dashboard & Admin Console:** Scoped quiz discussions, category channels, user next-action dashboard, creator pipeline, and role-based admin controls.
- **Dual Theme:** Minimalist Light and Dark themes (`@custom-variant dark`).

---

## Local Development (Debian / WSL / Linux)

### 1. Prerequisites
- Node.js `>= 20.x`
- npm `>= 10.x`

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment
Copy `.env.example` if needed for custom server extensions. Firebase web configuration is provisioned in `firebase-applet-config.json`.
To enable Email/Password sign-in alongside Google Sign-In, see `FIREBASE_SETUP.md`.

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
```

---

## Project Documentation

- [`DEVELOPMENT_PLAN.md`](./DEVELOPMENT_PLAN.md) — Permanent phased development roadmap and live status log
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — System architecture, data boundaries, and Spark free-tier boundaries
- [`FIREBASE_SETUP.md`](./FIREBASE_SETUP.md) — Firebase Auth, Firestore collections, indexes, and Spark limits
- [`SECURITY.md`](./SECURITY.md) — Security model, Zero-Trust Firestore rules, and anti-cheat privacy stance
- [`TESTING.md`](./TESTING.md) — Unit, security rules, and Playwright E2E testing instructions
- [`backend/README.md`](./backend/README.md) — Trusted API local setup, environment, quality gates, and Cloud Run deployment
