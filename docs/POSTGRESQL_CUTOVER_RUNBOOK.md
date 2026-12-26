# Quizare PostgreSQL Migration and Cutover Runbook

**Status:** PREPARED — not authorized for production execution.  
**Current authority:** Firestore remains the authoritative application datastore.  
**Target direction:** dedicated VPS/domain with PostgreSQL; Firebase Authentication remains a separate decision and current candidate.  
**Rule:** Any failed or unproven mandatory gate means NO-GO.

## 1. Scope and safety

This runbook describes the future controlled migration from Firestore to PostgreSQL. It does not authorize production exports, writes, infrastructure purchases, DNS changes, authentication changes, payment activation or cutover.

The current AI Studio environment remains the interim test runtime. The first migration rehearsal must use synthetic/emulator data or an explicitly isolated non-production Firestore project and a disposable PostgreSQL database.

## 2. Preconditions

Before any production migration is scheduled:

- The owner has approved the VPS/provider, monthly budget, region, dedicated domain, PostgreSQL hosting model and object-storage costs.
- Legal/privacy review has approved data residency, cross-border processing, retention, access rights, privacy notices and processor agreements.
- The complete live Firestore census has been captured and reconciled against the source inventory, Firestore rules and indexes.
- All target relational tables and migrations are versioned, reviewed and tested on a representative staging dataset.
- Every domain that will be cut over has a PostgreSQL adapter and passing contract/integration tests. No direct Firestore route writes remain in that cutover domain.
- Authentication, role grants, suspension, revocation, account deletion and support workflows have passed staging acceptance.
- Backup and restore have been rehearsed into an isolated target, with checksums and row/document counts reconciled.
- Monitoring, alert routing, incident owner, maintenance window, customer communication and rollback decision authority are named.
- Payment, payout, refund and prize workflows remain disabled unless separately approved.

## 3. Pre-migration inventory and baseline

1. Capture the exact source Firebase project and Firestore database ID.
2. Run the guarded recursive inventory command and retain its timestamped output.
3. Create a JSONL export and manifest only from the approved source; verify the whole-file SHA-256 and every row payload hash.
4. Record collection counts, nested path counts, index definitions/build state, rules revision and TTL configuration.
5. Record current application health, error rates, request volumes, write rates and a source-data snapshot timestamp.
6. Verify the object-storage inventory separately; database exports do not contain media binaries.

The current tool stores a raw Firestore snapshot in migration_staging_documents only. It does not map all documents into domain tables. Domain importers must be completed and validated before any cutover.

## 4. Staging import and reconciliation

1. Provision a disposable PostgreSQL database whose name explicitly contains staging, migration or test.
2. Apply versioned SQL migrations in order and record migration checksums.
3. Validate the JSONL manifest locally before staging.
4. Import into migration_staging_documents only.
5. Run staging reconciliation; require source project/database match, exact expected/staged document counts and unique path counts.
6. Compare per-record hashes and parent/child paths; verify all foreign-key mappings after domain import.
7. Run domain invariants:
   - quiz questions have the expected protected answer-key references;
   - attempts have no duplicate accepted answers per question;
   - result/leaderboard rank and tie-break calculations match source;
   - progression accounts reconcile to append-only ledger entries and processed-event markers;
   - financial balances, funding, payout and refund records reconcile without floating-point conversion;
   - learning course order, versions and learner progress/resume positions match.
8. Produce a signed/redacted reconciliation report. Any mismatch is a NO-GO.

## 5. Backup and restore rehearsal

- Create an encrypted, off-host PostgreSQL custom-format backup.
- Verify the dump is readable with pg_restore --list.
- Restore into a separately named restore-test database, never into the source or production target.
- Run schema checks, row counts, checksums, foreign-key checks and representative application reads against the restored database.
- Record restore duration, backup age, RPO/RTO achieved and any manual recovery steps.
- Retain the Firestore source untouched and available throughout the initial migration window.

The repository's guarded staging operations support custom-format dump creation, dump readability checks, isolated restore and staging-run rollback. The local dump is owner-only but not encrypted by the script; use the approved encryption/key-management process before off-host storage. JSONL exports and temporary SQL files are also owner-only and must be kept on encrypted local storage. These operations have not yet been exercised against a real database outside ephemeral CI.

## 6. Production cutover sequence (future, approval required)

1. Announce the maintenance window and pause new writes/quiz starts using an owner-approved maintenance control.
2. Wait for active attempts and critical transactions to reach a safe terminal state; do not truncate active attempts.
3. Capture a final Firestore export and manifest after the write freeze.
4. Import and reconcile the final delta into PostgreSQL staging.
5. Run the complete smoke and acceptance suite against the PostgreSQL candidate:
   - sign-in and token revocation;
   - profile and role authorization;
   - quiz authoring, review and moderation;
   - registration, start, timer, answer, reconnect, expiry and finalization;
   - scoring, ties, result visibility and progression idempotency;
   - FairPlay human review and appeals;
   - course navigation, lesson completion and resume;
   - object storage uploads and signed access;
   - backup/restore and alert delivery.
6. Obtain written owner, engineering, operations, security and legal GO decisions.
7. Switch application configuration and hosting/DNS only after the candidate passes. Keep the old Firestore data read-only and preserve a source snapshot.
8. Run a controlled post-cutover smoke suite and monitor errors, latency, database connections, query plans and reconciliation counters.
9. Re-enable normal writes only after the release owner confirms the acceptance checklist.

## 7. Rollback decision

### Before PostgreSQL accepts authoritative writes

Rollback is to restore the previous application configuration and route traffic back to the untouched Firestore source. Keep the maintenance window active until Firestore health and write behavior are verified. Preserve the failed PostgreSQL candidate and logs for diagnosis.

### After PostgreSQL accepts authoritative writes

A simple DNS/config switch is not a safe rollback. First stop writes, capture the PostgreSQL delta, reconcile it against the cutover boundary, and either:
- apply a tested reverse migration to Firestore with idempotent replay and reconciliation; or
- remain in maintenance mode while repairing forward on PostgreSQL.

Do not silently discard PostgreSQL writes or enable ad-hoc dual writes. The reverse path must be designed and rehearsed before the first authoritative PostgreSQL write.

## 8. Go / No-Go record

The release record must include:

- source and target project/database identities (no credentials);
- application commit and migration version/checksums;
- export manifest and backup identifiers;
- source/target counts and hash reconciliation;
- foreign-key and domain invariant results;
- authentication/authorization and privacy sign-off;
- restore evidence and RPO/RTO;
- monitoring/alert delivery evidence;
- named decision owners and timestamp;
- explicit GO or NO-GO with unresolved risks.

## 9. Current status (updated 26 December 2026)

- **Current application datastore:** Firestore (sole production authority; zero dual writes; zero production traffic routed to PostgreSQL).
- **Current interim runtime:** Google AI Studio full-stack same-origin runtime.
- **PostgreSQL relational schema:** Versioned, checksummed SQL migrations **`0001`–`0020`** cover migration staging, learning progress, progression awards, quiz attempts/answers/preview isolation, result publication and governance, FairPlay disputes, Stage 2 post-disqualification appeals (`fairplay_disqualification_appeals` with conflict-of-interest CHECK & immutability trigger), participant notification delivery tracking (`user_notifications`), identity role assignments & append-only audit logs (`identity_role_assignments`, `identity_audit_events`), quiz registrations, reward funding and reconciliation leases, attempt-start and finalization side effects (FairPlay, progression, reward claims, Admin Instant Competition immutable `quiz_competition_winners`), payout beneficiary identity, challenge sponsors, private payout destination refs (`reward_payout_private_destinations`) and fail-closed signed provider webhook deduplication (`reward_provider_webhooks`).
- **PostgreSQL adapters & tests (Code-Owned):** Paired and engineering adapters exist for learning progress, progression awards, attempt start/answer/finalization, result publication/governance/disputes, Stage 2 FairPlay disqualification appeals & notifications (`PostgresFairPlayAppealRepository`), identity role/suspension & append-only audit events (`PostgresIdentityAdminRepository`), quiz registrations, challenge sponsors, reward funding/settlement/reconciliation observability, plus unit contract tests (`postgres-parity-contracts.test.ts` — verified passing) and CI ephemeral PostgreSQL 16 integration suites (`QUIZARE_TEST_DATABASE_URL` — skipped in local sandbox without `psql`/Docker, required to pass in CI). Quiz authoring/review, Learn Studio, and Master Question Library remain Firestore-only and must be extracted before any full-application cutover.
- **Operator / Owner-Owned prerequisites still open:**
  1. Owner-approved read-only live production Firestore collection census (including new `fairplay_appeals` and `user_notifications` root namespaces).
  2. Domain importers mapping `migration_staging_documents` into normalized relational tables with full reconciliation proofs.
  3. Costed and approved VPS/domain/TLS/encrypted off-host backup/monitoring plan and real isolated restore drill (`RPO`/`RTO` recorded).
  4. Written legal/privacy/NDPA sign-off and witnessed maintenance-window cutover/rollback rehearsal.
- **Production data export/import, dual-write, live-money payments/payouts and cutover:** **NOT AUTHORIZED (NO-GO).**
