# QUIZARE Operations, Backup & Recovery Runbook

**Status:** preparation runbook; not evidence that production backups, alerts or restores are configured.
**Applies to:** `quizare-prod`, Firestore `(default)`, and whichever single runtime is formally selected.
**Safety:** never test restore, seed, wipe, or deploy commands against the live project.

## 1. Operating principles

1. Keep competitions free-entry. Payment collection and prize disbursement are outside this pilot runbook.
2. Treat the trusted API and Firestore as authoritative. Do not repair scores, attempts, registrations, answer keys, or published leaderboards by editing documents manually.
3. Preserve an incident timeline, actor, UTC timestamps, affected competition IDs, request/correlation IDs where available, and the exact decision taken.
4. Pause new registrations or a live competition through an authorized product control/runbook path; do not delete or rewrite attempts to stop activity.
5. Restore into an isolated recovery project first. Never overwrite `quizare-prod` during a rehearsal.
6. Record evidence and obtain a second-person review for any recovery affecting participant records.

## 2. Data inventory and recovery scope

| Data | Purpose | Recovery concern |
|---|---|---|
| `users` | Profiles and role-linked account state | Firebase Authentication users and Firestore profiles are separate systems; plan both |
| `quizzes` and `questions` subcollections | Competition definitions and immutable quiz snapshots | Preserve approved question ordering and settings |
| `quiz_registrations` | Eligibility and registration state | Reconcile with quiz status; paid registration is not enabled |
| `quiz_attempts`, `quiz_answers`, `quiz_results` | Server-owned attempt, answer and scoring records | Highest integrity priority; never reconstruct from browser state |
| `fairplay_cases` | Review evidence and decisions | Preserve original signals, appeal history and moderator provenance |
| `leaderboards`, `prize_allocations` | Official published standings and allocations | Published results are immutable business records; do not silently republish |
| `master_questions` subcollections | Canonical editorial records, immutable versions and protected answer keys | Preserve version pointers and protected answer-key separation |
| `question_taxonomy`, import collections | Taxonomy and resumable editorial batches | Restore batch state and row-level staging outcomes |
| `audit_logs` | Administrative and lifecycle audit trail | Preserve actor/action/target/timestamp; never treat as disposable cache |
| Firebase Authentication | Identity, disabled state and custom claims | Requires a separate export/recovery plan and role revalidation |

Before pilot data is accepted, the owner must confirm the complete collection inventory against the live project. Firestore exports do not, by themselves, constitute a Firebase Authentication user export.

## 3. Backup policy to configure

The project owner and cloud operator must select a supported Firestore backup mechanism for the actual database and confirm billing, regional and retention constraints before enabling it. Firestore scheduled backups require billing and incur storage/restore charges; do not enable them until the owner approves the cost.

Minimum pilot policy proposal (approve before adoption):

- Automated daily recovery point with a target RPO of 24 hours or better.
- Retain at least 14 daily recovery points (within Firestore's supported maximum of 14 weeks).
- Restrict backup creation, listing, restore and deletion to named operators using least-privilege IAM.
- Keep backup storage protected by Google Cloud IAM and encryption at rest; document CMEK only if it is actually configured.
- Alert on failed backup jobs and missing expected recovery points.
- Record backup resource name, source database, snapshot timestamp, expiry and operator.
- Keep a separate, tested procedure for Firebase Authentication users and role claims.
- Do not state that backups are active until a successful READY backup and its restore point are visible in the target project.

Firestore scheduled-backup restore creates a **new database in the same project and source location**; it does not overwrite the source database and does not restore to a different project. A restore to a new database in `quizare-prod` can be isolated from production traffic, but remains a database in the production project. If a separate project is required, use a separately planned export/import migration path rather than assuming scheduled-backup restore supports cross-project restore.

The schedule, retention and RPO above are proposed controls, not currently verified configuration. A prepared daily/14-day schedule module is in `ops/backup`; it has not been applied.

## 4. Restore rehearsal (new isolated database; no production traffic)

Run this before accepting pilot records and repeat at least quarterly or after a material data-model change.

1. Confirm billing approval, the active project `quizare-prod`, source database `(default)`, source location `europe-west3`, and the operator's restore permissions.
2. Confirm a backup is READY; record its full resource name, snapshot time, source database and expiry.
3. Restore to a **new, uniquely named database** in the same project and location (for example, `quizare-recovery-YYYYMMDD`). Never select `(default)` as the destination. Do not point the production runtime at it.
4. Wait for the long-running restore operation to complete. Create a dedicated non-production API/runtime configuration with `FIRESTORE_DATABASE_ID` set to the restored database ID.
5. Reapply/verify Firestore Security Rules and IAM for the new database. Firestore backups do not include Firebase Security Rules or TTL policies; reapply TTL policies if used. Verify index configuration and query behavior.
6. Run read-only integrity checks:
   - expected collection/document counts are plausible;
   - quiz/question relationships and question ordering remain intact;
   - every published master question points to an existing immutable version;
   - protected answer keys exist for the relevant versions and are not returned by participant APIs;
   - attempts, answers and results link to the same quiz/user/attempt identifiers;
   - FairPlay decisions and audit events remain present;
   - finalized leaderboard entries agree with the finalized result records.
6. Test a read-only login/profile lookup with a dedicated test identity. Recreate test users separately if Auth was not included in the recovery mechanism.
7. Re-run unit, rules and Auth/Firestore emulator tests against the recovered dataset or a sanitized fixture derived from it.
8. Record elapsed restore and validation time, missing data, operator names, and whether the proposed RPO/RTO was met.
9. Destroy or retain the isolated recovery environment according to the approved data-handling policy. Never copy real participant data to an unmanaged laptop.
10. Test Authentication recovery separately. Firestore backups do not contain Firebase Authentication users or custom claims; verify the separate Auth recovery plan without exporting passwords or placing identity data on unmanaged devices.
11. Obtain a second-person sign-off and attach evidence to the incident/recovery record.

**RTO proposal:** restore service within one business day for the initial controlled pilot. Validate this target in the rehearsal; do not advertise it until measured.

**Backup limitations to preserve in the sign-off:** scheduled backups contain documents and index configuration, but not Firebase Security Rules or TTL policies. The restored database is created in the same project and location as the source backup. Reapply/verify rules and IAM, and reapply TTL policies where used.

## 5. Monitoring and alerting

Configure and verify these checks in the selected hosting project:

| Signal | Check | Initial response |
|---|---|---|
| Frontend availability | HTTPS homepage returns expected content | Confirm hosting status, recent release and DNS/domain |
| API liveness | `GET /health/live` returns 200 | Process/container restart or runtime incident |
| API readiness | `GET /health/ready` returns 200 | Check runtime identity, Firestore availability, IAM and project/database |
| Authentication | Controlled sign-in and token verification | Check authorized domains, provider settings, action links and Identity Platform status |
| API errors | 5xx rate and error logs | Correlate request IDs; do not expose provider details to users |
| Competition integrity | Sudden attempt failures, duplicate submissions, result-finalization failures | Pause affected competition and preserve records |
| Backup jobs | Expected backup point appears on schedule | Escalate to cloud operator; do not assume last successful run is current |
| Spend | Billing budget notifications | Review usage and pause nonessential activity; budgets are alerts, not hard caps |

Set alert destinations, thresholds, escalation owner and test dates in the operations register. A green local health-probe test is not a live uptime monitor.

## 6. Incident severity and response

- **SEV-1 — integrity/security:** answer-key exposure, unauthorized privileged action, corrupted/falsified official results, cross-user data exposure. Immediately restrict affected workflow, preserve logs, notify the incident owner and privacy/legal contact, and do not alter evidence.
- **SEV-2 — competition unavailable:** live competition cannot progress, broad sign-in failure, Firestore readiness failure, or result finalization unavailable. Pause affected competition, communicate status, preserve attempts and retry only through idempotent trusted routes.
- **SEV-3 — limited degradation:** isolated import row failures, noncritical UI issue, or delayed nonessential analytics. Record, triage and provide a workaround that does not bypass server authorization.

For every incident capture: start/end time (UTC), affected users/competitions, observed behavior, evidence links, mitigation, data-integrity assessment, communications, root cause, follow-up owner and closure approval.

## 7. Competition-specific recovery

- **Participant reconnect:** return to the same authenticated account and existing attempt. The attempt ID is deterministic per quiz/user, and the question endpoint retains the original question start timestamp while an active timer exists. Do not create a replacement attempt to bypass a timeout.
- **Late/duplicate answer:** server-side transaction and answer-document identity are authoritative. Do not accept a client-side claim that an answer was submitted if the API did not persist it.
- **Timed-out question:** the server accepts the explicit timed-out answer only after the timer expires; preserve the attempt and allow the client to recover the current question state.
- **Abandoned attempt:** moderator closure marks sufficiently stale active attempts abandoned; closure refuses while non-stale attempts remain active. Review this outcome before finalizing.
- **FairPlay case:** preserve original signals. A moderator decision must include a meaningful note and is audited. Never clear a case by deleting it.
- **Tie:** use the configured tie-break rule. For moderator review, include every verified participant in the tied score group and record the reason and order.
- **Finalized results:** the backend locks edits after publication. Corrections require a separately approved, auditable correction process; do not edit leaderboard documents directly.

## 8. Operator access and audit

- Use individual named accounts with MFA where supported; no shared administrator login.
- Keep runtime identity separate from human operator accounts.
- Grant only the roles required for the task and review IAM periodically.
- Preserve audit logs and export them to a controlled location under the approved retention policy.
- Verify audit entries for role changes, suspensions, editorial publication/revisions, competition close, FairPlay decisions, tie-breaks and result finalization.
- The current audit UI/API is a bounded recent view, not a complete retention-managed audit archive. Do not use it as the only compliance archive until pagination/export/retention controls are implemented.

## 9. Recovery sign-off register

For each rehearsal or real recovery, record:

- Incident/rehearsal ID:
- Source project/database:
- Destination project/database:
- Backup point/job ID and timestamp (UTC):
- Restore start/end (UTC):
- Operator and independent reviewer:
- Collection and relationship validation:
- Authentication recovery validation:
- Protected answer-key access validation:
- Test suite and smoke-test results:
- RPO/RTO achieved:
- Data gaps and remediation owner:
- Final approval and date:
