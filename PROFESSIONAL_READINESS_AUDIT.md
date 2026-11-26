# QUIZARE professional readiness audit

**Repository baseline:** `main` at `be06e644de890492bee0bd43999da11f59b3b0b8`  
**Audit type:** source-based readiness review for a controlled pilot, not a production certification.

## Executive assessment

QUIZARE has a meaningful security and backend foundation: browser clients cannot write core competition records, answer keys are isolated, trusted API routes enforce authenticated workflows, master questions are published as immutable versions, and attempt scoring/results are server-authoritative.

The supplied local verification for this baseline reports:
- Frontend TypeScript lint: passed.
- Frontend production build plus backend TypeScript build: passed.
- Frontend unit tests: 27 passed.
- Backend unit/API tests: 108 passed.

These are useful engineering checks. They do **not** establish that the deployed Firebase rules, production IAM, email flows, API hosting, backups, payment settlement, or end-to-end competition lifecycle have been verified in a live environment.

**Recommendation:** prepare an invite-only, free-entry pilot after the P0 items below are closed. Do not open public registration or collect/disburse real money yet.

## P0 — required before inviting pilot users

### 1. Finish the draft question-set editing workflow

**Finding:** the trusted backend now has `PATCH /v1/quizzes/:quizId/questions`, revision conflict protection, creator/status checks, server-side master-question snapshot resolution, transactional question/key replacement, and an audit event. The frontend API helper exists, but the creator UI is not yet wired to load an existing draft into an edit flow and call this endpoint. The current creator pipeline exposes “Open challenge”; the wizard submission path still calls the create endpoint.

**Required closure:**
- Add a creator action for DRAFT and CHANGES_REQUESTED quizzes to edit the question set.
- Load the draft's current question and protected answer-key workspace from the trusted API.
- Carry `questionSetRevision` through the workspace model and submit it as `expectedRevision`.
- Preserve stable question IDs and canonical master-question source ID/version.
- Handle HTTP 409 by refreshing the draft and asking the creator to retry against the latest revision; never silently overwrite.
- Add route-level tests for owner vs non-owner, locked status, stale revision, master-source resolution, removal/reorder, and duplicate-ID reconciliation.
- Run a real Firestore emulator transaction test for the endpoint before pilot.

**Baseline hardening included in this increment:** newly created quiz documents now explicitly persist `questionSetRevision: 1`; legacy documents continue to be interpreted as revision 1.

### 2. Verify the deployed environment, not just local source

The deployment documentation identifies `quizare-prod` and `(default)` as authoritative. It also records Cloud Run deployment as blocked pending owner-approved billing and requires a dedicated least-privilege runtime identity. No live deployment or production acceptance evidence was supplied in this audit.

**Required closure:**
- Choose the actual pilot runtime (AI Studio full-stack runtime or a separately approved Cloud Run service) and document one authoritative API origin.
- Confirm frontend build variables target `quizare-prod`; keep Admin credentials server-side only.
- Confirm exact Firebase Auth authorized domains and test Google + email/password sign-in, verification, password reset and sign-out on the pilot domain.
- Confirm the API runtime identity can access only the required Firebase services; test `/health/live` and `/health/ready`.
- Deploy and verify Firestore rules and indexes against the intended project only after an explicit deployment decision.
- Verify a tested backup/export and a practical restore procedure before real participant records are stored.

### 3. Keep the first pilot free-entry

The repository includes payment-related domain and Firestore structures, but the reviewed deployment runbook explicitly says payment collection and prize disbursement are deferred for the beta. The pilot should therefore use free-entry competitions only. Do not treat a client-side fee display or a payment status enum as proof of payment processing.

Before paid competitions, require provider checkout creation, signed webhook verification, idempotent transaction reconciliation, refund/dispute handling, financial ledger reconciliation, and an operational payout approval process.

### 4. Run security and browser acceptance against the current baseline

The user-supplied run confirms unit/API suites, but does not include a fresh run of the Firestore emulator rules suite, authz emulator suite, or the responsive browser suite after `be06e64`.

**Required local checks before pilot:**
```bash
npm run lint:rules
npm run test:rules
npm run test:authz
npx playwright test --workers=1
```

Do not make GitHub Actions a release gate; use the local results and manual pilot acceptance evidence.

## P1 — required during pilot preparation

1. **Operational audit history:** verify admin, moderation, role, suspension, review, result-finalization and financial actions are visible from server-sourced audit records. Define retention and who can inspect them.
2. **Support and incident process:** publish a support contact, incident severity levels, response owner, participant communication templates, and a way to pause a competition safely.
3. **Privacy and legal readiness:** publish Terms, Privacy Notice, data retention/deletion approach, rules for minors (if applicable), competition eligibility and dispute process. Obtain appropriate Nigerian legal/privacy review before broad public launch.
4. **Observability:** configure structured logs, error alerts, uptime checks, budget alerts and a documented escalation path. Never log ID tokens, service-account secrets, private profile data or answer keys.
5. **Capacity boundaries:** review fixed query limits and the 200-question cap against the intended pilot. Several workspace and result-review queries are deliberately bounded; document expected maximum participant counts and ensure overflow fails safely rather than producing partial financial totals.
6. **Content operations:** define who creates, reviews, approves, publishes and retires master questions; ensure provenance and commercial-use rights are recorded before publication.
7. **Manual acceptance script:** exercise one complete free competition from creator draft through independent review, moderation, registration, live attempt, timeout, result review, tie resolution (if needed), finalization and participant result visibility.

## P2 — can follow after the pilot

- Immutable full question-set revision snapshots and a creator-visible version history (the current edit audit event records the action/summary and revision, not a restorable copy of the previous set).
- More granular operational dashboards and automated support tooling.
- Larger-scale search/index optimization beyond the initial 5,000-question pool.
- Automated payment and payout operations, only after the financial controls above are implemented.
- Broader public growth, marketing and institutional onboarding.

## Evidence reviewed

- `backend/src/app.ts`: Helmet, explicit CORS policy, JSON body limit, API rate limiting, health routes and generic error handling.
- `backend/src/config.ts` and `backend/src/firebase-init.ts`: production project/database guard, production credential requirements, and controlled ADC allowance.
- `backend/src/routes/quizzes.ts`: trusted quiz creation, role/status checks, draft question-set transaction, registration checks and audit events.
- `backend/src/routes/attempts.ts`: server-side attempt creation, question delivery, timing and answer acceptance.
- `backend/src/routes/results.ts`: moderator-only result review/finalization workflow and bounded query handling.
- `backend/src/routes/admin.ts`: custom-claim role assignment, suspension/reinstatement and audit records.
- `firestore.rules` and `firestore.rules.test.ts`: default-deny posture and server-only writes for quiz lifecycle, attempts, answer keys, results and audit records.
- `CLOUD_RUN_DEPLOYMENT.md`, `FIREBASE_SETUP.md`, `SECURITY.md`, `TESTING.md`: deployment constraints, environment setup, security model and verification procedure.

## Pilot go/no-go

**Current decision: NOT YET READY to invite external pilot users.**

The immediate blockers are the missing creator-facing draft-edit flow, live environment verification, and fresh emulator/browser acceptance on this baseline. Once these are closed, start with a small, invited, free-entry pilot and a named operator watching each competition. This audit does not authorize billing enablement, production deployment, payment collection or payout.
