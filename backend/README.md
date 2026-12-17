# QUIZARE API

The trusted server boundary for QUIZARE. The owner-confirmed interim test deployment runs this Express API through the Google AI Studio full-stack Node.js server alongside the frontend. The API uses Firebase Authentication for identity verification and Firebase Admin SDK for privileged server-side data access. A future dedicated VPS + domain + PostgreSQL deployment is under architecture and migration assessment; Cloud Run is deferred and is not the current runtime.

## Production Firebase target

- **Google Cloud / Firebase project:** `quizare-prod`
- **Project number:** `162299343645`
- **Firestore database:** `(default)`
- **Firestore location:** `europe-west3`

The frontend Firebase web app configuration must point to this same project before authenticated production workflows are enabled. Do not deploy this API against a different project or database.

## Local development

Requirements: Node.js 22 or newer and npm.

```bash
cd backend
npm install
cp .env.example .env
gcloud auth application-default login
npm run dev
```

The API listens on port 8080 by default. The Firebase Admin SDK uses Application Default Credentials. Set `FIREBASE_PROJECT_ID` to a dedicated non-production project before starting. The server now fails fast when this value is missing. Local/non-production processes are blocked from `quizare-prod` unless `QUIZARE_ALLOW_PRODUCTION_FIREBASE=true` is deliberately set. Do not create or commit service-account JSON keys.

## Environment

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | No | `development` locally; set to the explicitly intended environment in the hosting platform |
| `PORT` | No | HTTP port; defaults to 8080 |
| `FIREBASE_PROJECT_ID` | Yes | Explicit Firebase project for every backend process; production must be `quizare-prod` |
| `FIRESTORE_DATABASE_ID` | No | Firestore database ID; defaults to `(default)` |
| `QUIZARE_ALLOW_PRODUCTION_FIREBASE` | Local only | Must be `true` to deliberately connect a non-production process to `quizare-prod`; omit/false by default |
| `CORS_ORIGINS` | Split-origin deployments | Comma-separated exact HTTPS origins allowed to call the API; AI Studio same-origin mode is configured separately with `QUIZARE_SAME_ORIGIN_MODE=true` |

Production startup intentionally fails when neither trusted CORS origins nor the deliberate same-origin mode is configured.

## Current endpoints

- `GET /health/live` — process liveness for the hosting platform.
- `GET /health/ready` — read-only Firestore dependency probe using the configured runtime identity.
- `GET /v1/me` — verifies a Firebase ID token (including revocation check) and returns the caller's verified identity.
- `GET /v1/users/eligible` — lists registered, non-suspended member profiles for independent reviewer/moderator assignment.
- `POST /v1/quizzes` — creates a persistent draft or submits a complete quiz, question pool, protected answer keys, private invitation secret and audit event in one atomic batch.
- `GET /v1/quizzes/mine` — returns quizzes where the caller is creator, appointed reviewer or appointed moderator; question content and answer keys are limited to creator/reviewer roles.
- `GET /v1/quizzes/:quizId` — returns an authorized quiz workspace; answer keys are never returned to ordinary participants or moderators.
- `POST /v1/quizzes/:quizId/submit` — creator submits a saved draft or requested changes after question/key completeness checks.
- `POST /v1/quizzes/:quizId/review` — appointed reviewer records approval or requested changes and question flags.
- `POST /v1/quizzes/:quizId/moderation` — appointed moderator approves and opens registration, rejects, suspends or escalates after reviewer approval.
- `GET /v1/progression/me` — returns the authenticated participant’s trusted progression summary, recent points ledger and earned milestones.
- `/v1/progression/admin/*` — administrator-only ruleset drafts/activation, enable/re-enable/disable, participant ledger inspection and reasoned idempotent adjustments; appointed or platform moderators can process finalized quizzes idempotently. Administrators can also reverse an individual positive quiz award through an append-only compensating ledger entry; this reverses points only and does not rewrite verified quiz counts or milestone history.
- `GET/POST /v1/progression/admin/assessment-periods` — create and inspect draft assessment periods; no standings are calculated until an aggregation formula is approved.

The browser uses `VITE_QUIZARE_API_URL` to reach the service. Leave it blank for the current AI Studio same-origin deployment; set it to `http://localhost:8080` for a separate local API process. A future split-origin deployment must set the exact API URL and matching CORS allowlist. Authenticated quiz creation and governance use this API; unauthenticated demo personas remain local-only.

Protected routes require `Authorization: Bearer <Firebase ID token>`. Never send a Firebase Admin credential or Paystack secret to the browser.

## PostgreSQL migration preparation (non-production)

The first three portable persistence slices are learning progress, progression award processing and attempt-answer submission:

- Learning invariants are in LearningStore, independent of Firestore; progression award rules are in ProgressionAwardService; answer timing/idempotency rules are in AttemptAnswerService.
- FirestoreLearningProgressRepository, FirestoreProgressionAwardRepository and FirestoreAttemptAnswerRepository remain the current/default adapters.
- PostgresLearningProgressRepository, PostgresProgressionAwardRepository and PostgresAttemptAnswerRepository use an injected pg Pool-compatible SQL interface.
- migrations/0002_learning_progress.sql, migrations/0003_progression.sql and migrations/0004_quiz_attempts.sql define these relational slices.
- Backend CI runs learning-progress, progression-award and attempt-answer adapter integration tests against a real PostgreSQL 16 service database. Unit contract tests also exercise learning SQL mapping through a deterministic fake.

The versioned schema migrations are migrations/0001_migration_staging.sql through migrations/0009_registration_lifecycle.sql. Migrations 0005–0007 add result publication, moderator result governance and the relational dispute/appeal audit model; migration 0008 adds quiz registration and confirmed-participation records; migration 0009 adds the registration lifecycle dependencies and audit tables. Preview the migration plan with npm run db:migrate --. To apply against an isolated staging/test database, set DATABASE_URL and QUIZARE_MIGRATION_APPROVED=true, then run npm run db:migrate -- --apply --confirm-target=quizare-migration-staging. The runner records SHA-256 checksums and refuses changed applied migrations.

The guarded Firestore tool supports recursive inventory, local JSONL export, checksum validation and import into the PostgreSQL staging table only:

```bash
# Read-only collection/document inventory. Configure FIREBASE_PROJECT_ID and credentials first.
npm run migration:staging -- inventory

# Export is local and write-protected by default; choose an explicit output path.
npm run migration:staging -- export --write --output=./tmp/quizare-firestore.jsonl

# Validate payload hashes, manifest counts and whole-file SHA-256.
npm run migration:staging -- validate --input=./tmp/quizare-firestore.jsonl

# Staging import requires a database name containing migration/staging/sandbox/test,
# --apply, --confirm-target and QUIZARE_MIGRATION_APPROVED=true.
npm run migration:staging -- stage --input=./tmp/quizare-firestore.jsonl --apply --confirm-target=quizare-migration-staging
```

Production Firestore export additionally requires explicit production-source flags and the approval environment variable. Do not set these during routine development. Export, manifest and temporary SQL files are created with owner-only permissions; store them only on encrypted local storage and securely dispose of them after validation. The tool imports only into migration_staging_documents; it never writes application tables, enables dual writes or changes Firestore authority. The first production data export/import remains unapproved.

After staging, use the separate PostgreSQL operations command for read-only reconciliation, staging-only rollback, custom-format backup verification and restore into a separately named restore-test database:

```bash
npm run ops:postgres-staging -- reconcile --run-id=YOUR_EXPORT_RUN_ID --manifest=./tmp/quizare-firestore.jsonl.manifest.json
npm run ops:postgres-staging -- backup --apply --confirm-target=quizare-backup-staging --output=./backups/quizare-staging.dump
npm run ops:postgres-staging -- verify-backup --input=./backups/quizare-staging.dump
npm run ops:postgres-staging -- restore-test --apply --confirm-target=quizare-restore-test --input=./backups/quizare-staging.dump
npm run ops:postgres-staging -- rollback --apply --confirm-target=quizare-migration-staging --run-id=YOUR_EXPORT_RUN_ID
```

The backup and restore commands require a non-production DATABASE_URL with a database name clearly marked staging/test/restore-test and explicit approval flags. The backup command creates a custom-format dump with owner-only local permissions but does not encrypt it; apply the approved encryption/key-management process before off-host storage. None of these operations has been run against a real database in this work.

The PostgreSQL registration model uses the Firestore-compatible `reg_{quizId}_{userId}` identity and retains payment status, transaction reference, registration timestamp and bounded import metadata. Only `FREE_CONFIRMED` and `VERIFIED_PAID` establish participation eligibility. The PostgreSQL dispute adapter checks registrations transactionally; live registration endpoints remain Firestore-backed and no dual writes or live import are enabled.

The PostgreSQL dispute model preserves the existing Firestore contract: a participant may appeal a decided dispute once; the appeal is a separate linked case; submission/evidence and decisions are immutable; and appeal reviewers must differ from the submitter, creator, assigned reviewer, assigned moderator and original decision-maker. Evidence is stored only as up to five opaque references, never arbitrary URLs or uploaded bytes. Appeal decisions do not rewrite finalized quiz results, leaderboards or prize allocations. The integration suite exercises these constraints against ephemeral PostgreSQL. This is schema and adapter preparation only: Firestore remains authoritative and no production data is moved.\n\nThe initial relational design and remaining table catalogue are documented in [POSTGRESQL_RELATIONAL_MODEL.md](../docs/POSTGRESQL_RELATIONAL_MODEL.md). The source inventory and observed schema drift are documented in [POSTGRESQL_MIGRATION_DATA_DICTIONARY.md](../docs/POSTGRESQL_MIGRATION_DATA_DICTIONARY.md).

## Initial data setup

Seed the 13 official subject categories once using an authenticated Google Cloud Application Default Credentials session:

```bash
npm run seed:categories
```

The script is restricted to `quizare-prod/(default)`, is idempotent, and does not create users or grant administrator roles. It refuses to run if the environment targets another project or database.

## Quality gates

```bash
npm run typecheck
npm test
npm run build
```

## Deferred Cloud Run deployment option

Cloud Run is not the current runtime. Billing and deployment are intentionally deferred and are not required for the current AI Studio test deployment. This template is retained only if the owner later selects Cloud Run and explicitly approves the costs. When separately authorized:

1. Enable billing for `quizare-prod` and configure billing alerts.
2. Use the existing Firestore location `europe-west3`; deploy Cloud Run in `europe-west3` to keep the API near Firestore.
3. Create a dedicated runtime service account. Grant only the permissions required by the endpoints being deployed; do not use the default broad Editor role.
4. Enable the Cloud Run, Cloud Build and Artifact Registry APIs.
5. Build and deploy from this directory:

```bash
gcloud run deploy quizare-api \
  --source . \
  --project quizare-prod \
  --region europe-west3 \
  --service-account YOUR_RUNTIME_SERVICE_ACCOUNT \
  --set-env-vars NODE_ENV=production,FIREBASE_PROJECT_ID=quizare-prod,FIRESTORE_DATABASE_ID=(default),CORS_ORIGINS=https://YOUR_QUIZARE_WEB_ORIGIN \
  --allow-unauthenticated
```

The service has a public HTTPS endpoint so the browser can reach it. This does not make protected data public: every application route under /v1 must verify a Firebase ID token. Health endpoints intentionally remain public.

6. Store future payment secrets in Secret Manager only when the Paystack integration is implemented.
7. Configure uptime monitoring against `/health/live` and alert on 5xx rates and instance failures.

This is a deployment template, not a completed deployment. No billing upgrade, Cloud Run service, service account, or live payment credential is created by this repository scaffold.

## Local PostgreSQL 16 (no cloud database required)

The local development database is an isolated PostgreSQL 16 container. It binds only to loopback (`127.0.0.1`) and uses development-only credentials. It is not a production or staging service, and its data volume stays on the developer's machine.

Requirements: Docker Engine with the Docker Compose v2 plugin.

```bash
cd backend
cp .env.example .env
npm run db:local:up
npm run db:local:status
npm run db:local:migrate
```

The local database is published on `127.0.0.1:54329` by default. To use another port, set `QUIZARE_POSTGRES_PORT` in the shell before starting the container and set the matching `QUIZARE_TEST_DATABASE_URL` in `.env`. The default connection string is:

```text
postgresql://quizare_test:quizare_test@127.0.0.1:54329/quizare_test
```

Useful commands:

```bash
npm run db:local:status
npm run db:local:logs
npm run db:local:down
```

`db:local:down` stops the container but retains its named volume. To deliberately delete the local database and all local test data, run `docker compose -f docker-compose.postgres.yml down --volumes` from this directory.

The migration runner applies the numbered migrations with checksums. Its target-name guard still rejects production database names. The `db:local:migrate` command explicitly selects `QUIZARE_TEST_DATABASE_URL` and will not fall back to `DATABASE_URL`. The local Compose credentials are for loopback development only; do not reuse them for any network-accessible deployment.

### Local adapter tests

After migrations complete, run the backend tests with the local integration-test connection:

```bash
QUIZARE_TEST_DATABASE_URL=postgresql://quizare_test:quizare_test@127.0.0.1:54329/quizare_test npm test
npm run typecheck
npm run build
```

PostgreSQL integration tests are skipped when `QUIZARE_TEST_DATABASE_URL` is absent. Supplying it enables the real-adapter tests against this local database. The tests use uniquely generated fixture IDs; do not point this variable at production or a shared database.

### Local registration reconciliation

The registration reconciliation command reads the Firestore project and compares it with the local PostgreSQL tables; it does not populate PostgreSQL. For local-only use, both Firebase emulators are mandatory and the fixture seeder additionally rejects remote emulator hosts and non-loopback PostgreSQL URLs.

Start Firebase Auth and Firestore emulators for the `demo-quizare` project, then configure these values in `.env` (adjust emulator ports only if your Firebase emulator configuration uses different ports):

```env
QUIZARE_E2E=true
NODE_ENV=development
FIREBASE_PROJECT_ID=demo-quizare
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
QUIZARE_TEST_DATABASE_URL=postgresql://quizare_test:quizare_test@127.0.0.1:54329/quizare_test
```

Seed a deterministic fixture into the Firestore emulator and local PostgreSQL. The seeder supports a clean baseline plus six deliberate discrepancy scenarios:

```bash
# Matching two-registration snapshot: expected exit 0.
npm run seed:reconciliation-fixtures -- --scenario=clean
npm run reconcile:registrations

# Deliberate discrepancy scenarios: reconciler reports findings with exit 2.
npm run seed:reconciliation-fixtures -- --scenario=drift --replace
npm run reconcile:registrations

npm run seed:reconciliation-fixtures -- --scenario=missing-in-postgres --replace
npm run reconcile:registrations

npm run seed:reconciliation-fixtures -- --scenario=missing-in-firestore --replace
npm run reconcile:registrations

npm run seed:reconciliation-fixtures -- --scenario=duplicate-firestore --replace
npm run reconcile:registrations

npm run seed:reconciliation-fixtures -- --scenario=transaction --replace
npm run reconcile:registrations

npm run seed:reconciliation-fixtures -- --scenario=timestamp --replace
npm run reconcile:registrations

# Remove only this fixture's exact Firestore documents and PostgreSQL rows.
npm run seed:reconciliation-fixtures -- --cleanup
```

The scenario expectations are, respectively: payment-state plus counter drift; a registration present only in Firestore; a registration present only in PostgreSQL; duplicate Firestore quiz/user registration pairs; transaction-reference mismatch; and timestamp mismatch beyond the default tolerance. Each scenario uses the same stable fixture IDs, and `--replace` first removes only those exact fixture IDs. The duplicate Firestore document has its own stable cleanup ID. The clean scenario is the only scenario expected to exit 0; every discrepancy scenario is expected to exit 2. Unexpected setup/runtime failures exit 1.

The fixture IDs are stable and namespaced with `quizare_local_reconcile_fixture_v1`. The seeder refuses to overwrite existing fixture IDs unless `--replace` is explicit; cleanup targets only those exact quiz and registration IDs and never truncates tables or scans/deletes unrelated records. It requires `QUIZARE_E2E=true`, `FIREBASE_PROJECT_ID=demo-quizare`, both emulator hosts on loopback, and `QUIZARE_TEST_DATABASE_URL` pointing specifically to loopback database `quizare_test`. It deliberately does not fall back to `DATABASE_URL`.

Do not set `QUIZARE_ALLOW_PRODUCTION_FIREBASE`, `QUIZARE_MIGRATION_APPROVED`, or production-source flags for this local workflow. The command is a comparison, not a migration/import command. Firestore remains the production authority; no dual writes, production reads/writes, or authority cutover are involved.

## FairPlay dispute and appeal persistence

The isolated PostgreSQL dispute repository, validation service, transaction guarantees, registration-backed participation parity and API authority boundary are documented in [POSTGRESQL_FAIRPLAY_DISPUTES.md](../docs/POSTGRESQL_FAIRPLAY_DISPUTES.md). The live governance API continues to use Firestore; PostgreSQL is not selected by the production runtime.
