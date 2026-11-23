# QUIZARE — Testing & Verification Guide

## 1. Local Debian / WSL Test Environment

QUIZARE is fully testable locally without live Paystack/Flutterwave keys or production payment credentials.

### Test Layers
1. **Pure Domain Unit Tests (`src/domain/`):**
   - `domain.test.ts` (Node built-in `node:test` + `node:assert/strict` executed via `tsx`)
   - `domain.spec.ts` (Vitest test runner)
   Covers: quiz & question validation, 5–10s timer enforcement, 24-hour registration deadline cutoff, payment fee math & state transitions, deterministic scoring, tie-breaking, remainder-safe integer minor-unit prize allocation, FairPlay timing/shuffle/focus-loss logic, and independent review/moderation workflow transitions.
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
5. **End-to-End Browser Verification (Playwright):**
   - Desktop (`1440×900`) and Mobile (`390×844`) responsive audits
   - Discovery filtering -> Quiz Details -> Sandbox Registration -> Live Timed Competition -> Results Leaderboard
   - Creator Wizard -> persistent API quiz creation -> Reviewer/Moderator Approval
   - Discussions, Dashboards, Theme Switch, and Admin Console

---

## 2. Exact Commands

```bash
# 1. Install dependencies
npm install

# 2. TypeScript compiler check
npm run lint

# 3. Run unit tests (Node test runner via tsx)
npx tsx --test src/domain/domain.test.ts

# 4. Run unit tests (Vitest)
npm test

# 5. Audit Firestore security rules
npm run lint:rules

# 6. Build production bundle
npm run build
```


## 3. Trusted API Verification

```bash
cd backend
npm install
npm run typecheck
npm test
npm run build
```

To seed the approved subject catalog for local API integration, configure Firebase Application Default Credentials and run:

```bash
npm run seed:categories
```

For Firestore Security Rules regression tests, return to the repository root and run `npm run test:rules`. The emulator suite includes negative tests proving that browser clients cannot create or mutate quiz lifecycle documents, question pools, answer keys, review/moderation decisions, or invitation secrets.
