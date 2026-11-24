# QUIZARE — Testing & Verification Guide

## 1. Local Debian / WSL Test Environment

QUIZARE is fully testable locally without live Paystack/Flutterwave keys or production payment credentials.

### Test Layers
1. **Pure Domain Unit Tests (`src/domain/`):**
   - `domain.test.ts` (Node built-in `node:test` + `node:assert/strict` executed via `tsx`)
   - `domain.spec.ts` (Vitest test runner)
   Covers: quiz & question validation, 5–10s timer enforcement, 24-hour registration deadline cutoff, payment fee math & state transitions, deterministic scoring, tie-breaking, remainder-safe integer minor-unit prize allocation, server-side result ranking, moderator tie resolution, FairPlay timing/shuffle/focus-loss logic, and independent review/moderation workflow transitions.
2. **Firestore Security Rules Audit & Spec (`security_spec.md`, `firestore.rules.test.ts`):**
   - ESLint security rules check via `@firebase/eslint-plugin-security-rules`.
   - Adversarial payload suite covering unauthorized reads, cross-user writes, shadow field injection, answer-key snooping, and late/duplicate answers.
3. **TypeScript & Production Bundle Verification:**
   - `npm run lint` (`tsc --noEmit`)
   - `npm run build` (`vite build`)
4. **Trusted API Verification (`backend/`):**
   - Node.js 22 + TypeScript compile check.
   - API authentication and health-route tests.
   - Quiz payload, protected answer-key separation, independent governance, and registration cutoff domain tests.
5. **Firebase Auth + Firestore Authorization Integration (`npm run test:authz`):**
   - Starts the local Auth Emulator (port 9099) and Firestore Emulator (port 8080) under the isolated `demo-quizare` project.
   - Exercises administrator-only and moderator-only endpoints, assigned reviewer/moderator permissions, private quiz metadata and answer-key boundaries, custom-claim promotion/revocation, stale-token rejection, suspension/reinstatement, and email-verification enforcement.
   - Creates and removes isolated test users and Firestore fixtures. Does not connect to or mutate `quizare-prod`.
6. **Production Runtime Data Integrity:**
   - Start with a clean browser profile and an empty test Firebase project.
   - Confirm discovery contains no fabricated quizzes, users, or participant counts; empty states are shown until real public quiz documents exist.
   - Confirm signed-out visitors can read only published public quizzes permitted by Firestore rules.
   - Confirm sign-in does not introduce sample users, seeded registrations, synthetic leaderboard rows, fabricated FairPlay cases, discussions, reports, or audit entries.
   - Confirm live attempts and results use only the trusted API; no client-generated competitor or leaderboard data is displayed.
   - Confirm API/Firestore failures never fall back to demo records.
7. **End-to-End Browser Verification (Playwright):**
   - Desktop (`1440×900`) and Mobile (`390×844`) responsive audits
   - Discovery filtering -> authenticated free registration -> server-timed competition -> moderator verification -> published leaderboard
   - Creator Wizard -> persistent API quiz creation -> Reviewer/Moderator Approval
   - Discussions, Dashboards, Theme Switch, and Admin Console

---

## 2. Exact Commands

Run these from the repository root after pulling `main`. Node.js 22 or newer is required.

```bash
# Install the locked frontend dependencies
npm ci

# Frontend TypeScript check and unit tests
npm run lint
npm test

# Firestore rules lint and emulator authorization suite
npm run lint:rules
npm run test:rules

# Production frontend bundle (requires VITE_FIREBASE_* in .env.local or build environment)
npm run build

# Trusted backend checks
cd backend
npm ci --no-audit --no-fund
npm run typecheck
npm test
npm run build
cd ..

# Full trusted-role / claims / suspension integration against local emulators
npm run test:authz
```

The Firestore and Auth emulator tests require the Firebase CLI and a working local Java runtime. These commands do not deploy rules, indexes, or the API to production and do not enable billing.

## 3. Trusted API Verification

```bash
cd backend
npm ci --no-audit --no-fund
npm run typecheck
npm test
npm run build
```

To seed the approved subject catalog for local API integration, configure Firebase Application Default Credentials and run:

```bash
npm run seed:categories
```

For Firestore Security Rules regression tests, return to the repository root and run `npm run test:rules`. For the backend role matrix and Firebase custom-claim lifecycle, run `npm run test:authz` from the repository root; this starts both local emulators and uses the isolated `demo-quizare` project. Neither command deploys rules, indexes, or the API to production.
