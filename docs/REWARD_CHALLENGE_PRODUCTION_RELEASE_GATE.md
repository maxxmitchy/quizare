# QUIZARE Reward Challenge production release gate

**Current decision: NO-GO for public Reward Challenge activation and live money movement.**

This is the operational decision checklist for a future release. A green application test suite does not by itself satisfy provider, legal, infrastructure or operational approvals. Every gate below requires an evidence artifact and a named approver.

## Release gates

| Gate | Required proof | Current status | Release owner |
|---|---|---|---|
| Application correctness | Full local acceptance sweep, CI quality/browser jobs green, no unresolved high-severity defects | PARTIAL (26 Dec 2026) — Sandbox frontend (`83/83`), backend unit/contract (`311/311`, 23 live-Postgres skipped), `lint:rules`, builds, and non-emulator Playwright (`27/27` desktop, `20/20` tablet/mobile) pass; full CI emulator + Postgres 16 matrix run required on `main` | Engineering |
| Authorization and data isolation | Firestore rules/authz suites green; independent review of admin, dispute, beneficiary and financial ledgers | PARTIAL (26 Dec 2026) — `fairplay_appeals`, `user_notifications`, and read-only PII-redacted `/v1/admin/operations/diagnostics` added with RBAC/redaction unit tests; CI emulator rules/authz execution and rules deployment required | Engineering/Security |
| TransactPay merchant eligibility | Written approval for QUIZARE's legal entity and creator-funded reward use case, collections, payouts and refunds | NOT RECEIVED | Business/Provider |
| Provider API contract | Completed [merchant contract acceptance pack](TRANSACTPAY_MERCHANT_CONTRACT_ACCEPTANCE.md), exact schemas, identifiers, statuses, idempotency and reversal semantics | NOT RECEIVED | Engineering/Provider |
| Authenticated webhooks | Confirmed signature contract, raw-body verification, key rotation, timestamp tolerance, replay protection and event-specific tests | PARTIAL (Engineering-Only) — Isolated PostgreSQL fail-closed webhook ingestion implemented & contract-tested; live TransactPay signature contract not received or mounted | Engineering/Security |
| Real merchant sandbox | End-to-end fund, verify, participate, score, confirm winner, beneficiary, payout/requery; separate no-winner refund exercise | NOT RUN | Engineering/Finance |
| Nigerian legal and compliance | Written legal/compliance approval covering promotions/competition rules, consumer disclosures, KYC/KYB, AML, tax, privacy, complaints and unclaimed/failed rewards | NOT RECEIVED | Legal/Compliance |
| Production runtime | Verified hosting architecture, project, region, runtime identity, IAM, secrets, CORS, billing and deployment/rollback procedure | NOT VERIFIED | Platform/Owner |
| Expiry scheduler | Dedicated workload identity, authenticated invocation, least-privilege access, bounded execution, idempotency and failure alerts | NOT DEPLOYED | Platform |
| Monitoring and alert delivery | Reviewed Terraform plan/apply, verified uptime checks, operator-owned notification channel and delivered test alert | PARTIAL (26 Dec 2026) — Read-only PII-redacted `/v1/admin/operations/diagnostics` + Admin Console panel implemented; Cloud Monitoring Terraform apply and live test-alert receipt remain unverified | Operations |
| Backup and recovery | Billing approval, scheduled backup, isolated restore rehearsal, rules/IAM/TTL restoration and Auth recovery procedure | NOT VERIFIED | Platform/Operations |
| Evidence and dispute operations | Private evidence upload, malware scanning, access audit, retention/deletion policy and legal-hold process | PARTIAL (26 Dec 2026) — Opaque evidence references, Stage 2 independent FairPlay disqualification appeals, and non-mutating manual correction procedure implemented; private binary evidence upload/malware scanning & legal-hold SOP remain open | Security/Operations |
| Support and incident ownership | Named operational owner, provider escalation contact, support workflow, incident severity and customer communication runbook | NOT ASSIGNED | Operations |

A gate can be marked PASS only when the evidence is dated, retained in the approved restricted location and reviewed by the named owner. A verbal assurance or an undocumented console screenshot is not sufficient for a critical financial control.

## Mandatory safety invariants

These remain in force through staging and production preparation:

- `QUIZARE_REWARD_CHALLENGES_ENABLED` remains false in production until the release is separately approved.
- The TransactPay adapter remains sandbox-only. Live mode and live-money flags remain rejected by code.
- Unsigned or unverified webhooks never change funding, payout or refund state.
- A checkout acknowledgement is not proof of funding.
- A payout initiation acknowledgement is not proof of settlement.
- A refund acknowledgement is not proof of a completed refund.
- Unknown provider outcomes are reconciled; they are not blindly retried.
- Financial intent is persisted before provider calls and duplicate intent creation remains blocked.
- Private beneficiary, payout, refund and dispute data remain inaccessible to browser Firestore clients.
- Admin decisions affecting a financial obligation retain independent-review and audit-history requirements.
- Monitoring dashboards are observational; they must not silently retry, release, settle, refund or mutate financial records.
- Do not deploy a public unauthenticated cron endpoint to invoke administrator-only expiry processing.

## Deployment and operational evidence

Before any production rollout, record:

1. The actual frontend and API serving topology; do not assume the API shares the frontend hostname.
2. The exact Google Cloud project, Firestore database and region.
3. The runtime service account and its minimum required IAM roles.
4. The secret-store names, access policy, rotation owner and tested rollback procedure. Never record secret values in this checklist.
5. The reviewed deployment plan and immutable application revision.
6. Verified CORS origins and HTTPS configuration.
7. Monitoring uptime checks, alert policy IDs, notification-channel owner and a delivered test alert.
8. Backup schedule, retention, latest successful backup and isolated restore evidence.
9. The operator runbook for funding ambiguity, payout uncertainty, refund reconciliation, disputes and service outage.
10. The rollback trigger, decision owner and steps that preserve already-created financial obligations.

The repository's Terraform modules are declarations, not proof that infrastructure is deployed. Do not apply monitoring or backup resources until project, billing, costs, notification recipients and plan are explicitly reviewed.

## Controlled staging rehearsal

Complete the [isolated staging environment setup](REWARD_CHALLENGE_STAGING_ENVIRONMENT.md) before any provider-backed rehearsal. The frontend staging build and backend staging runtime have explicit project-isolation guards, but the actual staging project/runtime and merchant sandbox still require external provisioning and evidence.

The step-by-step staging rehearsal, entry controls, funded-winner scenario, no-winner refund scenario, adversarial cases and evidence template are maintained in [Reward Challenge controlled staging rehearsal](REWARD_CHALLENGE_STAGING_REHEARSAL.md). This runbook is for isolated non-production validation only; it does not change the current NO-GO release decision.

## Release sequence

### Stage A — controlled non-production

- Use a dedicated Firebase project and TransactPay test credentials.
- Enable Reward Challenges only in the isolated staging environment.
- Complete the full lifecycle and negative-case matrix.
- Keep all provider webhooks out of the financial state machine until authenticated verification is approved.
- Capture sanitized evidence and resolve every discrepancy.

### Stage B — operational readiness

- Complete runtime identity, secrets, deployment, scheduler, monitoring, backup and restore work.
- Verify an alert reaches the named operator.
- Rehearse funding, payout, refund, dispute and incident runbooks.
- Confirm evidence storage, retention and access controls.
- Obtain legal/compliance and provider approvals.

### Stage C — separate release authorization

- Review every gate with engineering, security, operations, finance/business and legal/compliance owners.
- Approve an explicit, bounded rollout plan with monitoring and rollback.
- Implement any required live provider adapter as a separate reviewed change.
- Do not treat an environment-variable change as authorization to enable live money movement.
- Preserve existing funded obligations and reconciliation access if new challenge creation is disabled or rolled back.

## Release record

Complete this section only at the time of a real release review.

| Field | Value |
|---|---|
| Release candidate / commit | NOT SET |
| Review date | NOT SET |
| Engineering approver | NOT SET |
| Security approver | NOT SET |
| Operations approver | NOT SET |
| Finance/business approver | NOT SET |
| Legal/compliance approver | NOT SET |
| Evidence bundle location | NOT SET |
| Decision | NO-GO |
| Rollback owner | NOT SET |

**A single failed or unproven mandatory gate keeps the release at NO-GO.**
