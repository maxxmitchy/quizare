# QUIZARE — Professional Knowledge & Engagement Platform

**LEARN. PARTICIPATE. CONNECT. GROW.**

QUIZARE brings professionals together through knowledge challenges, continuous learning, participation and recognition. Pharmacy is the first professional community; the platform is designed to grow across other professions over time.

Knowledge challenges are the starting point for participation—not the limit of the product's identity. The current application provides challenge discovery, creation, timed participation, creator-to-reviewer publishing, platform oversight, trusted results and participant activity records. Future professional communities and capabilities should be introduced deliberately and described as available only when they are actually live.

## Product principles

- **Professional knowledge first:** make it easier for people in a profession to engage with relevant knowledge and learn continuously.
- **Participation with purpose:** create clear ways to discover, contribute to and take part in knowledge challenges.
- **Trust and integrity:** preserve independent question review, platform-level moderation, FairPlay safeguards and server-authoritative results.
- **Recognition grounded in evidence:** present verified participation and results accurately; never imply that platform activity is a professional qualification, licence or accredited CPD.
- **Designed to expand:** support a broader professional platform without suggesting that every profession or community is already active.
- **Preserve what works:** positioning and visual improvements must not weaken existing workflows, permissions, data boundaries or security controls.

## Current application capabilities

The application currently includes:

- **Challenge discovery:** browse and filter available knowledge challenges, inspect details and follow public/private access rules.
- **Challenge creation:** create challenges and build structured question sets with supported configuration options.
- **Independent quality review:** review question accuracy, sources and suitability through the reviewer workspace.
- **Platform oversight and integrity:** handle safety suspension/escalation, FairPlay cases and governance actions through role-restricted workspaces; routine publication opens after reviewer approval.
- **Publishing workflow:** see [Competition Publishing Workflow](docs/COMPETITION_PUBLISHING_WORKFLOW.md) for the two-person creator/reviewer lifecycle and Reward Challenge funding gate.
- **Timed participation:** focused live challenge experience with answer locking, countdowns, reconnection handling and missed-question behavior.
- **Trusted results:** server-authoritative scoring, tie-breaking and verified final standings.
- **Participant activity:** personal dashboard, participant profile, challenge history and available recognition records.
- **Platform governance:** role-based administration, access controls and audit-oriented workflows.
- **Light and dark themes:** responsive application styling with both theme modes.

### Important scope boundaries

- Pharmacy is the initial professional community. Do not represent other professional communities as launched unless they have been activated.
- QUIZARE participation and results do not confer a professional licence, qualification, regulatory standing or accredited CPD credit.
- The platform complements—not replaces—professional associations, regulators, employers or formal education providers.
- Payment and prize-disbursement functionality is not active for real transactions in the current application. Do not promise or imply that users can make real payments or receive payouts.
- Progression or recognition elements must remain governed by their approved backend rules and activation gates. Do not invent points, awards, rankings or participant statistics.

---

## Local development (Debian / WSL / Linux)

### 1. Prerequisites
- Node.js `>= 22.x`
- npm `>= 10.x`

### 2. Install dependencies
```bash
npm ci
```

### 3. Configure environment
Copy `.env.example` to `.env.local` and set your Firebase Web SDK variables (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`). Leave `VITE_QUIZARE_API_URL` blank to use the same-origin `/v1/*` API served by `server.ts`.

Production builds fail automatically if any required `VITE_FIREBASE_*` variable is missing or left as a placeholder. Never commit `.env` or `.env.local`. See `FIREBASE_SETUP.md` for full frontend, backend and Firebase Console setup.

### 4. Run the development server
```bash
npm run dev
```
Open `http://localhost:3000`.

### 5. Run verification and tests
```bash
npm run lint
npx tsx --test src/domain/domain.test.ts
npm test
npm run lint:rules
npm run build

# Browser and responsive tests (Java 21+ required for Firebase emulators)
npm run test:e2e:install
npm run test:e2e:browser
npm run test:e2e
```

---

## UPSHIFT planning and execution

- [UPSHIFT integration blueprint](./docs/UPSHIFT_INTEGRATION_BLUEPRINT.md) — accepted product decisions, architecture, data/API contracts, delivery roadmap and progress record
- [UPSHIFT first-release screen specification](./docs/UPSHIFT_FIRST_RELEASE_SCREEN_SPEC.md) — navigation, onboarding, Today, Learn, Build, Coach, Challenges and implementation acceptance criteria
- [UPSHIFT pharmacy pilot playbook](./docs/UPSHIFT_PHARMACY_PILOT_PLAYBOOK.md) — buyer/provider discovery, minimum data, manual diagnostic method, regulatory boundaries and pilot scorecard

## Project documentation

- [Development roadmap](./DEVELOPMENT_PLAN.md) — phased development roadmap and status log
- [Product experience blueprint](./docs/GAME_EXPERIENCE_BLUEPRINT.md) — positioning, product principles, user journeys and experience direction
- [Screen design specification](./docs/SCREEN_DESIGN_SPEC.md) — screen-by-screen experience specification
- [Route access policy](./docs/ROUTE_ACCESS_POLICY.md) — route access, role/assignment authorization and sign-out policy
- [Progression systems](./docs/GAME_SYSTEMS_SPEC.md) — points ledger, levels, milestones and ranking boundaries
- [Progression implementation](./docs/PROGRESSION_IMPLEMENTATION_SPEC.md) — backend-authoritative progression architecture and activation gates
- [Master question library blueprint](./docs/MASTER_QUESTION_LIBRARY_BLUEPRINT.md) — future searchable, reviewed question library
- [Architecture](./ARCHITECTURE.md) — system architecture, data boundaries and infrastructure constraints
- [PostgreSQL migration data dictionary](./docs/POSTGRESQL_MIGRATION_DATA_DICTIONARY.md) — repository-wide Firestore collection, route, rule and index inventory
- [PostgreSQL relational model](./docs/POSTGRESQL_RELATIONAL_MODEL.md) — proposed normalized table catalogue, relationships, constraints and transaction boundaries
- [PostgreSQL cutover runbook](./docs/POSTGRESQL_CUTOVER_RUNBOOK.md) — staging, reconciliation, backup/restore, cutover and rollback gates
- [Firebase setup](./FIREBASE_SETUP.md) — Firebase Auth, Firestore collections, indexes and setup
- [Security](./SECURITY.md) — security model, Firestore rules and integrity/privacy stance
- [Testing](./TESTING.md) — unit, security rules and Playwright E2E testing instructions
- [Backend setup](./backend/README.md) — trusted API local setup, environment, quality gates and deployment
