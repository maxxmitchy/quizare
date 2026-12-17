# Local PostgreSQL development

Quizare can run its PostgreSQL migration and repository integration tests locally with Docker. This requires no OVH VPS, Cloud SQL instance, billing account or public database endpoint.

## Requirements

- Docker Engine with the Compose plugin (Docker Desktop with WSL integration also works).
- Node.js 22+ and npm.
- Dependencies installed with `npm ci`.

## Start the isolated database

From this directory (`backend/`):

```bash
npm run db:local:up
npm run db:local:status
```

The Compose service runs PostgreSQL 16. It publishes the database only on host loopback at `127.0.0.1:54329` and stores data in a named Docker volume. The development-only credentials are:

- Database: `quizare_test`
- User: `quizare_test`
- Password: `quizare_test`

These credentials are intentionally disposable local-development credentials. Never reuse them outside the local container.

To use another host port, set `QUIZARE_POSTGRES_PORT` before starting Compose and use the matching port in the connection URL.

## Apply the complete schema locally

```bash
npm run db:local:migrate
```

This applies the numbered migrations using the same checksummed migration runner used in CI. The target database name is `quizare_test`, which passes the runner's non-production target guard. The command does not connect to Firestore.

To inspect the migration plan without applying it:

```bash
DATABASE_URL=postgresql://quizare_test:quizare_test@127.0.0.1:54329/quizare_test npm run db:migrate --
```

## Run PostgreSQL integration tests

Export the local test connection string in the current WSL/Linux shell:

```bash
export QUIZARE_TEST_DATABASE_URL=postgresql://quizare_test:quizare_test@127.0.0.1:54329/quizare_test
npm test
```

The backend test suite includes PostgreSQL adapter integration tests. Tests that require PostgreSQL are skipped when `QUIZARE_TEST_DATABASE_URL` is absent. The schema must be migrated before running them.

## Local registration reconciliation

The reconciliation command accepts `QUIZARE_TEST_DATABASE_URL` as a fallback target when `DATABASE_URL` is not set. An explicit `DATABASE_URL` always takes precedence. Both are checked against the non-production database-name allowlist.

For a meaningful report, the local PostgreSQL `quizzes` and `quiz_registrations` tables must already contain the corresponding imported registration snapshot. An empty local database is not a valid comparison target: it will correctly report the source registrations as missing from PostgreSQL.

**Important current limitation:** the existing `migration:staging stage` command imports generic documents into `migration_staging_documents`; it does not normalize registrations into `quiz_registrations` or quiz counters into `quizzes`. Do not treat that generic staging import as a completed registration migration, and do not run the registration parity report against an empty application schema expecting a clean result. A separately reviewed domain import is needed before this comparison can establish parity.

The reconciliation script reads Firestore and PostgreSQL in read-only transactions/queries and writes only the local report file. It never writes to Firestore. When the source is `quizare-prod`, its existing two-layer approval remains mandatory:

- `QUIZARE_ALLOW_PRODUCTION_FIREBASE=true` permits local Firebase Admin initialization against the production project.
- `QUIZARE_MIGRATION_APPROVED=true`, `--allow-production-source` and `--confirm-source=quizare-prod` authorize this specific read-only reconciliation run.

Use production-source approval only when deliberately comparing an approved production snapshot. Do not set these variables for ordinary local development. Do not interpret a report against an empty or incomplete local target as migration parity.

## Stop the database

```bash
npm run db:local:down
```

This stops and removes the container but **preserves** the named data volume. Do not use `docker compose down -v` unless you deliberately intend to destroy the local database and all its data.

## Architecture and authority

- Firestore remains Quizare's production authority.
- This local PostgreSQL instance is for schema development, adapter integration tests and controlled migration validation.
- No production database, cloud resource, dual-write path or production cutover is created by these commands.
- PostgreSQL is not exposed to the public internet.
- Local container storage is not a backup strategy; keep any valuable development fixtures reproducible.
