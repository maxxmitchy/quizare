# Reward Challenge production-readiness audit

**Audit status: NO-GO for public production activation and live money movement.**

This document is the operational release gate for QUIZARE Reward Challenges. It does not certify the payment provider, merchant account, legal structure or regulatory treatment. The current implementation remains a controlled non-production sandbox workflow.

## Phase 5I audit scope

The audit covers the full creator-funded lifecycle:

1. Draft creation and independent reviewer approval; verified reward funding is a separate activation gate.
2. Funding checkout, idempotency and server-to-server verification.
3. Participation window, server acceptance order and final scoring.
4. First-perfect-score candidate selection and moderator verification.
5. Winner beneficiary verification and one-time payout intent.
6. Provider payout requery and settlement.
7. Expiry, no-winner refund intent and independent refund reconciliation.
8. Firestore isolation, authenticated API boundaries, audit trail and operational limits.

## Current code-level safeguards

### Rollout and production kill switch

- `QUIZARE_REWARD_CHALLENGES_ENABLED` defaults to `false`.
- New Reward Challenge creation and new funding checkout require explicit opt-in; platform moderators do not perform routine publication approval.
- The opt-in is accepted only when `NODE_ENV` is `development`, `test` or `staging`; missing or unknown runtime environments fail closed.
- `NODE_ENV=production` cannot create or activate new Reward Challenges, even if the opt-in is accidentally set to `true`.
- Existing obligations can still be reconciled and settled through the protected administrative routes; disabling new rollout must not strand already funded obligations.
- The TransactPay adapter independently rejects `TRANSACTPAY_MODE=live` and `TRANSACTPAY_LIVE_MONEY_ENABLED=true`.

For controlled sandbox testing, set `QUIZARE_REWARD_CHALLENGES_ENABLED=true` only in a dedicated non-production environment. Keep it false in production.

### Participation and expiry consistency

- Reward participation requires verified funding, a LIVE or WINNER_PENDING_VERIFICATION reward state, and a server time no later than the configured close time.
- The same gate is applied when starting an attempt, loading a question, submitting an answer and auto-starting a scheduled quiz.
- A provisional winner does not close the reward window early; later perfect-score candidates remain eligible until the published deadline.
- When a provisional winner is disqualified, the next candidate is found by an accepted-ordinal cursor scan after the current candidate, skipping prior disqualifications. Promotion does not truncate candidate history at a fixed 450-record page; a 5,000-record transaction scan guard fails closed and requires operator-assisted continuation if exceeded.
- Expiry waits until every server-accepted final submission has completed scoring.
- Expiry closes the parent quiz as COMPLETED as well as marking the reward EXPIRED.
- When a winner is still awaiting moderator review at the close time, the parent quiz closes but the reward remains WINNER_PENDING_VERIFICATION.
- A missing claim with candidate records is protected from refund. An OPEN claim with any candidate history that is not explicitly disqualified (or a candidate history exceeding the reviewed limit) is also protected. A reserved/awaiting-review/confirmed/settled claim is never treated as a no-winner refund.
- Suspended challenges are excluded from automatic expiry/refund processing and remain subject to explicit moderation/operations resolution.
- The refund path rechecks the parent quiz, challenge state, claim state, verified funding provider, full amount, NGN currency and scoring counters in a trusted transaction.

### Financial controls

- Funding is verified server-to-server against exact merchant reference, processor reference, amount and currency.
- Payout intent is persisted before provider submission; one deterministic payout record exists per challenge.
- Provider payout acceptance is PROCESSING, not PAID. Only exact provider requery can settle the claim.
- Unknown payout outcomes are not blindly retried.
- Refund intent is persisted before provider submission; one deterministic refund record exists per challenge.
- Provider refund acknowledgement is REFUND_PENDING, not REFUNDED. QUIZARE does not mistake the original transaction reference in TransactPay's sample response for a unique refund ID; it records a refund ID only if the response explicitly supplies one.
- Unknown refund outcomes require reconciliation; duplicate calls never submit a second provider refund.
- Final refund settlement requires provider evidence and a different administrator from the requester. A challenge creator who also has administrator privileges cannot request or confirm their own refund.
- Funding, payout, refund and private beneficiary ledgers are backend-only in Firestore rules.
- Public APIs expose masked beneficiary information and do not expose original funding references or full bank account numbers.

## Release decision matrix

| Area | Current state | Production decision |
|---|---|---|
| Reward domain and first-perfect-score rule | Implemented and covered by tests | Ready for continued staging validation |
| Creator/reviewer publishing and separate reward funding gate | Implemented | New production activation blocked |
| TransactPay hosted checkout | Sandbox adapter only; response URL shape needs merchant confirmation | No-go |
| Funding verification | Server-to-server lookup and exact matching | Sandbox only |
| Winner selection and FairPlay review | Server ordinal, candidate retention, moderator decision | Staging validation required |
| Beneficiary verification | Sandbox name enquiry; response/encryption contract needs merchant confirmation | No-go |
| Payout initiation and requery | Sandbox only; provider response semantics need merchant confirmation | No-go |
| Refund request | Sandbox only; original reference semantics need confirmation | No-go |
| Refund retrieval | Public docs describe list/detail endpoints but examples conflict on host and auth scheme | Manual independent evidence only |
| Webhooks | Parser classifies payloads but does not authenticate signatures | Do not use for money state |
| Legal/compliance | External sign-off not recorded in repository | No-go |
| Operations | Cursor pagination for expiry, refund and payout queues implemented; expiry remains administrator-triggered; scheduled processing and exception monitoring remain outstanding | Controlled pilot only |

## TransactPay contract confirmations required

Before any production adapter can be approved, obtain written confirmation from the merchant/account team and test the same contracts against the account's sandbox:

1. **Hosted checkout:** exact create-order response field containing the checkout URL; order reference and processor-reference meanings.
2. **Funding status:** exact terminal success/failure values, amount/currency fields and stable references.
3. **Beneficiary name enquiry:** encryption envelope, required headers, bank-code format and returned account identity fields.
4. **Payout:** initiation response identity, payout requery endpoint/authentication, exact client/provider reference mapping, finality of Successful/Failed and reversal handling.
5. **Refund request:** whether the `reference` field must be the merchant order reference, processor/payment reference or provider transaction ID; exact amount semantics; whether full refunds are supported for this merchant account.
6. **Refund retrieval:** the public Refunds guide documents `GET /refund` and `GET /refund/:id`, but its examples use `payment-api-service.transactpay.ai` for creation and `api.transactpay.co` for retrieval, with different authentication header conventions. It does not clearly establish which ID is returned by the create-refund response for the detail endpoint. Confirm the actual host, authentication header, filter key, identifier mapping and terminal statuses for this merchant account.
7. **Webhooks:** signature header, signing algorithm, raw-body/canonicalization rules, replay protection, timestamp tolerance and provider test vectors for collection, payout and refund events.
8. **Idempotency:** provider-side duplicate/refund behaviour and whether an idempotency key is supported. QUIZARE must retain its own intent-before-call and no-blind-retry guarantees regardless.

Do not infer a production contract from an HTTP 200, a queued response, a sample response from another product/host or an unsigned webhook.

## Non-production sandbox rollout procedure

1. Use a dedicated Firebase project and separate TransactPay Test credentials.
2. Set `NODE_ENV=staging` (or the approved non-production runtime), `QUIZARE_REWARD_CHALLENGES_ENABLED=true`, `TRANSACTPAY_ENABLED=true`, and `TRANSACTPAY_MODE=sandbox`.
3. Store public, secret and encryption keys only in a protected backend secret store. Never use Vite-prefixed variables, browser storage, committed files or chat.
4. Restrict CORS to the staging application origin and configure the HTTPS Creator Studio return URL.
5. Verify the provider's exact sandbox responses using test-only values. Keep webhook callbacks disabled as a source of financial state until signatures are verifiable.
6. Exercise one complete test challenge: fund, verify, activate, participate, score, review a winner, verify beneficiary, initiate payout, requery to terminal state.
7. Exercise a second challenge with no perfect score: expire after all accepted scoring is complete, request a refund, reconcile it, and confirm it using a different administrator.
8. Exercise negative cases: duplicate requests, timeouts, mismatched amount/currency/reference, scoring delay, orphan candidates, creator/admin conflict, suspended accounts, missing provider fields and Firestore client access.
9. Keep all evidence sanitized. Do not store full account numbers or secrets in tickets, logs or test reports.

## Operator runbook

### Funding is pending or ambiguous

- Do not ask the creator to start another checkout.
- Locate the persisted funding attempt and merchant reference.
- Use the authenticated creator verification flow or the provider dashboard/status lookup.
- Confirm exact amount, currency, merchant reference and processor reference.
- If any field is absent or mismatched, leave the attempt in reconciliation and escalate to the payment operator.

### Winner is awaiting verification

- Wait until all accepted final submissions have scored.
- Review candidates in server-accepted order and inspect FairPlay evidence.
- Record an evidence-based moderation decision.
- If disqualified, confirm that the next eligible candidate is promoted. Do not manually edit claim documents.

### Payout is pending or uncertain

- Never release a second payout.
- Requery the exact persisted client reference.
- Match client reference, provider reference, amount and currency.
- If the provider cannot produce an exact match, leave the record in reconciliation and escalate.

### No-winner refund

- Run the expiry sweep; inspect its counts.
- Confirm the parent quiz is COMPLETED, reward is EXPIRED, all accepted submissions are scored, funding is exactly verified and claim is OPEN.
- Request the refund once. A queued/acknowledged response is not settlement.
- If the outcome is unknown, do not retry. Obtain provider evidence.
- A second administrator, who is not the requester and is not the challenge creator, must independently verify the provider evidence before marking REFUNDED.
- Retain the provider evidence reference and a substantive note in the audit trail.

## Known operational limits and follow-up work

- Expiry sweep scans at most 100 Reward Challenge documents per invocation and is administrator-triggered; it is not scheduled.
- Refund and payout queues currently inspect at most 100 challenges; cursor pagination and ordering are required before meaningful scale.
- Winner review currently queries at most 450 candidate records; pagination and a scalable scoring-completion strategy are required before high-volume deployment.
- Refund settlement is manual because the provider's retrieval contract is not yet confirmed.
- No authenticated webhook event can currently change funding, payout or refund state.
- Provider-specific sandbox smoke testing with the actual merchant account has not been completed by repository tests.
- Legal/compliance sign-off, support escalation contacts, customer disclosures, KYC/AML/tax handling, fee allocation, chargeback/reversal procedures and a documented incident owner must be completed before public money movement.

## Required approvals before a live-money release

- TransactPay confirms the business use case and enables the merchant account for NGN collections, payouts and refunds.
- Provider contracts above are confirmed and tested with the merchant account.
- Nigerian legal/compliance review is completed and recorded.
- Operational owner and escalation path are assigned.
- Production secrets are stored in a managed secret service with least-privilege access and rotation.
- A separate, reviewed release removes the current live-money hard block; this must not be done by changing environment variables alone.
- Feature rollout is explicitly approved, monitored and reversible.

**Until every required approval is recorded, production Reward Challenge creation and activation remain disabled.**


## Phase 5J.1 — operational pagination

The expiry sweep, refund queue and payout queue now use cursor-based Firestore pagination:

- Each request accepts an optional `cursor` and a bounded `limit` (1–100; default 100).
- Responses include `nextCursor`; a missing cursor means the query is exhausted.
- The cursor is the final quiz document ID from the ordered page. Clients must pass it back unchanged and must not synthesize or skip cursor values.
- The Admin Console expiry action processes up to ten pages (at most 1,000 reward challenges) per click and retains the continuation cursor when more records remain.
- The admin payout/refund queue clients follow pages sequentially, with a defensive maximum of 100 pages per refresh.

Pagination does not change any funding, scoring, winner, payout or refund eligibility rule. It only changes how candidate challenge documents are traversed. The expiry operation remains idempotent and revalidates each challenge inside its existing Firestore transaction.

**Still outstanding in Phase 5J:** a production scheduler with an explicitly authorized workload identity, financial exception metrics/alert thresholds, and a consolidated reconciliation dashboard. These must be implemented and validated before claiming scheduled expiry or operational monitoring is live. Do not configure a generic unauthenticated cron call to the administrator endpoint.


## Phase 5 closure — operational controls delivered

Phase 5 implementation now includes bounded cursor pagination for expiry, refund and payout queues, plus an administrator-triggered expiry continuation flow. The implementation is safe to operate in controlled non-production environments and preserves the existing financial state-machine safeguards.

The expiry sweep remains manual. A production scheduler is intentionally not activated: the documented Cloud Run deployment is still blocked pending owner-approved billing enablement and confirmation of the runtime service identity. Do not create a public cron endpoint or weaken administrator authentication to work around that deployment prerequisite. Once deployment is separately authorized, scheduler execution must use a dedicated workload identity and an independently reviewed authorization boundary.

This closes the Phase 5 application implementation scope; it does not change the NO-GO decision for public Reward Challenge activation or live money movement.

## Phase 6 — Administration and monitoring

Phase 6 is the platform administration and monitoring milestone. Its agreed scope is:

1. Campaign oversight and operational visibility.
2. Financial reconciliation dashboard and exception triage.
3. Disputes and appeals workflow.
4. Suspicious-campaign detection and review signals.
5. Searchable audit history and evidence retention.
6. Payout monitoring and overdue-obligation follow-up.

### Phase 6A — Reward operations overview

The first implementation slice adds a Reward Overview tab to the Admin Console. It consolidates the currently loaded payout and refund queues into operational counts and an exception list, with direct navigation to the existing controlled payout and refund workflows.

The overview is intentionally read-only. It does not settle payments, retry provider operations, alter eligibility, or assert that Cloud Monitoring alerts are deployed. Counts are derived from the trusted queue responses loaded by the Admin Console and are not lifetime ledger totals. Subsequent Phase 6 work will add server-side reconciliation data, campaign risk signals, disputes/appeals and durable audit filtering.


### Phase 6B — server-authoritative financial reconciliation

The Admin Console now includes a read-only Financial Reconciliation workspace backed by an authenticated administrator endpoint. For each Reward Challenge in the requested cursor page, the backend loads the canonical challenge terms and independently compares the funding ledger, winner claim, refund intent and payout record.

The reconciliation checks include:

- Missing funding records where the challenge has advanced into a funded or awarded state.
- Funding amount, currency and status differences against the challenge's canonical reward terms.
- Missing provider references on records marked as verified.
- Refund original-reference, amount, currency and settlement-state mismatches against funding.
- Payout winner and amount/currency differences against the confirmed claim.
- Paid payout records not reflected in the claim and challenge state.
- Reversed payouts and overlapping refund/payout obligations that require operator review.

The response includes page-scoped scanned, clean and exception counts plus expected reward obligations grouped by currency. The interface explicitly labels these figures as current-page results; they are not lifetime financial totals while a continuation cursor exists.

This endpoint is deliberately read-only. It does not repair ledger records, change settlement states, issue provider calls, retry transfers/refunds or override the existing financial controls. Exceptions must be investigated against provider evidence and resolved through a separately authorized workflow with an audit trail. It is not a substitute for provider settlement confirmation, scheduled monitoring or live-money approval.


### Phase 6C — campaign oversight and explainable review signals

The Admin Console now provides a Campaign Oversight workspace backed by an authenticated administrator endpoint. It scans campaigns in bounded, cursor-paginated pages and identifies concrete data-integrity or governance conditions that warrant human review.

Current signals include:

- A campaign beyond draft/review stages without the required reviewer approval and (for Reward Challenges) verified funding.
- Creator/reviewer assignment conflicts.
- Missing independent reviewer assignments on campaigns that have progressed.
- Reward configuration missing or containing an invalid amount/currency.
- Reward state marked live/awarded without verified funding.
- Missing funding ledger documents or disagreement between the challenge and funding ledger amount, currency or status.

Signals are explanatory and advisory. They do not establish intent, fraud or misconduct, and they do not automatically suspend accounts, reject campaigns, change campaign status or alter financial records. Administrators must inspect the underlying records and use the existing separately authorized workflows for any action.

The endpoint is read-only, returns at most 100 campaigns per page and exposes a continuation cursor. The workspace labels its counts as page-scoped; it does not claim a full-platform risk score or a complete historical scan until every page has been traversed. These checks are a first integrity layer, not a replacement for behavioural abuse detection, participant-level FairPlay review or a durable case-management workflow.


### Phase 6D — disputes, appeals and independent decisions

The application now supports structured challenge disputes for result, FairPlay, winner-selection, payout, refund and campaign concerns. Authenticated participants or campaign creators can submit a reason and up to five opaque evidence references. Participants can inspect their submitted cases and appeal a decided case once; the original decision remains preserved.

The administrator dispute queue is cursor-paginated. Decisions are restricted to administrators who are not the submitter, campaign creator or assigned reviewer. Each decision requires a reason, changes the case to a terminal decided state, creates an immutable decision-history document and appends an audit event. Firestore client access to dispute records and decision history is denied; the trusted API mediates access.

Evidence handling is reference-based in this implementation. The API rejects arbitrary URLs and file bytes, and it does not implement binary upload, malware scanning or a new evidence-storage bucket. Any referenced file must remain in an existing approved private storage system under its own retention/access controls. The dispute record retains the reference and decision history; this is not a claim that file retention or legal-hold controls have been provisioned.

The existing FairPlay appeal path remains available. Formal dispute outcomes do not automatically change challenge results, suspend accounts, release funds, issue refunds or alter payout state.

### Phase 6E — searchable audit history and evidence traceability

The Admin Console now provides page-by-page audit search by free-text action/summary/actor name, action substring, exact actor UID and exact target ID. The backend scans a bounded, cursor-paginated window of the append-only audit collection and reports the page scope and continuation cursor. Filters are applied within each scanned page, so operators must continue through older pages when searching historical records.

Audit records remain backend-written. Firestore client writes to `audit_logs` remain denied. Dispute evidence references and immutable decision-history entries are retained with their case records; no automatic deletion or file-retention policy is introduced by this change.

### Phase 6F — payout and refund obligation monitoring

A new administrator workspace scans Reward Challenge payout and refund ledgers and highlights unresolved provider states, including confirmed winners awaiting beneficiary verification, verified beneficiaries awaiting manual release, pending, processing, failed and reconciliation-required obligations. It shows the obligation amount, last recorded update age, whether a provider reference is present and a specific manual follow-up instruction. It never exposes private beneficiary details.

The 24-hour age indicator is an advisory operational review prompt, not a contractual provider settlement SLA. A reconciliation-required state is escalated immediately and explicitly warns operators not to resubmit an uncertain provider operation. The workspace does not retry, release, settle, refund or mutate financial records. It is cursor-paginated and its counts are limited to the loaded challenge page.

### Phase 6D–6F implementation boundary

These workspaces improve case handling, traceability and operator visibility; they do not establish external alert delivery, an evidence-upload/retention service, a legally approved dispute policy, a provider settlement SLA or live-money readiness. Those dependencies remain part of production-readiness approval.


## Phase 9 administration and financial-control hardening — 15 December 2026

The administration implementation now adds bounded search and stable cursor pagination for member, transaction, category moderation and audit directories. Member role display is sourced from effective Firebase custom claims. Audit history has one administrator-only route; the older fixed-limit route was removed. Filtered scans use bounded lookahead and continuation cursors so an exact page boundary does not advertise a phantom next page.

Privileged changes now require reasons and explicit confirmation where appropriate: role grants/revocations, category decisions, homepage feature changes, progression activation/toggles, payout release/requery and refund requests. Sequential retries of unchanged role, progression and homepage state changes return idempotently without emitting duplicate audit events. Account suspension continues to use durable fail-closed synchronization and retry recovery.

The campaign-oversight signals were reconciled with the current creator + independent-reviewer publishing contract. Legacy per-competition moderator metadata no longer creates false missing-moderator or moderator-approval alerts.

The Auth/Firestore emulator suite has been expanded for the new directory authorization, search, pagination, stale-cursor and required-reason boundaries, as well as progression idempotency. These tests are committed but have not yet been executed against the final Phase 9 source. This section records source implementation only, not a passing verification result.

The separate production release decision remains **NO-GO**. The new reason/audit controls do not substitute for authenticated provider webhooks, merchant contract acceptance, a real merchant sandbox rehearsal, legal/compliance approval, deployed scheduler/monitoring, backup/restore evidence or private dispute-evidence retention. Do not enable live money movement.

## Regression and security audit — 29 November 2026

The post-Phase-6 review covered the Reward Challenge lifecycle and its privileged boundaries: creator funding, exact provider verification, winner claims, beneficiary verification, administrator payout, independent refund confirmation, campaign oversight, financial reconciliation, disputes/appeals, audit history and obligation monitoring.

### Controls confirmed in source review

- New Reward Challenge creation/activation is opt-in and restricted to development, test and staging. Production fails closed.
- The TransactPay client is sandbox-only; live mode is rejected independently of the feature flag.
- Funding requires a persisted attempt, idempotency key and server-to-server verification of merchant reference, amount and NGN currency. Unknown outcomes lock replacement attempts pending reconciliation.
- Payout requires a confirmed winner, verified full funding and verified beneficiary. Provider acceptance remains PROCESSING; only an exact provider requery can mark PAID. Unknown outcomes are not retried.
- Refunds require the expiry/no-winner/scoring gates, one persisted refund intent and independent second-administrator evidence confirmation. Provider acknowledgement is not settlement.
- Private beneficiary, payout, refund, dispute and decision-history collections are denied to browser Firestore clients.
- New administration endpoints require verified authentication and administrator claims. Dispute decisions exclude the submitter, creator and reviewer.
- Audit and operational dashboards are read-only; no provider retry, automatic settlement, account suspension or financial mutation is performed by the monitoring views.

### Additional regression coverage added

The Auth emulator suite now exercises dispute submission with opaque evidence references, rejection of arbitrary URLs, administrator-only dispute queues, creator/reviewer conflict rejection, independent decision recording, participant-only case history, one-time appeal enforcement and administrator authorization for the 6E/6F oversight endpoints. Cleanup removes dispute decision subcollections after the tests.

This additional coverage has been committed, but the expanded suite must be rerun locally before its result is considered verified.

### Remaining findings and release blockers

1. **No authenticated TransactPay webhook verification:** provider webhook events remain untrusted. Written signature/authentication details and test vectors are required before a webhook can affect financial state.
2. **No production merchant contract confirmation:** checkout response fields, payout status finality, refund identifier/requery semantics, refund idempotency and merchant eligibility still require written confirmation and sandbox proof.
3. **No real merchant-account end-to-end smoke test:** current lifecycle integration tests use deterministic mocked provider responses and Firebase emulators.
4. **No production Cloud Run scheduler:** expiry remains administrator-triggered until billing, runtime identity, scheduler authorization and deployment are approved.
5. **Monitoring infrastructure is not proven deployed:** Terraform defines uptime/readiness checks and alert policies, but a reviewed plan/apply, verified notification channel and delivered test alert are still required. The application-level 24-hour follow-up indicator is not external alert delivery.
6. **Evidence storage/retention is reference-only:** disputes do not yet have a dedicated private evidence upload, malware scanning, retention schedule or legal-hold workflow.
7. **CI runner execution is currently unreliable:** recent GitHub Actions jobs were created with runner ID 0 and no executed steps. Local verification is required; those workflow failures must not be mistaken for code test failures.

**Audit disposition: application controls remain sandbox-only and production remains NO-GO for public Reward Challenge activation and live money movement.** Do not weaken the production feature flag or live-money guard to bypass any of these requirements.


## Phase 7C — controlled staging rehearsal

The detailed non-production rehearsal procedure is maintained in [REWARD_CHALLENGE_STAGING_REHEARSAL.md](REWARD_CHALLENGE_STAGING_REHEARSAL.md). It covers the funded-winner lifecycle, no-winner refund lifecycle, ambiguous provider outcomes, dual-control checks, data isolation and sanitized evidence capture. The local integration suite remains deterministic and mocked; an actual TransactPay merchant-account sandbox exercise is still required. This phase does not authorize public activation or live money movement.

## Phase 7 — production-readiness evidence pack

The detailed external-dependency and release-approval records are maintained in two focused documents:

- [TransactPay merchant contract acceptance pack](TRANSACTPAY_MERCHANT_CONTRACT_ACCEPTANCE.md): written merchant eligibility, exact API and webhook contract questions, evidence retention, sandbox acceptance scenarios and adapter change-control.
- [Reward Challenge production release gate](REWARD_CHALLENGE_PRODUCTION_RELEASE_GATE.md): mandatory evidence owners, deployment and operations requirements, release sequence, safety invariants and the formal NO-GO/GO record.

These documents do not change the current release decision. Provider contract evidence, legal/compliance approval, authenticated webhook verification, real merchant-account sandbox acceptance, production runtime approval, scheduler, monitoring delivery, backup/restore rehearsal and private evidence storage remain open. The live-money code guard and production feature kill switch remain unchanged.

## Phase 7A — structured operational signals and alert declarations

**Status: backend instrumentation and Terraform declarations committed; local verification and infrastructure deployment pending.**

This tranche closes part of the gap between an administrator discovering an exception in the console and an operator being notified that an exception has occurred.

### Backend operational events

The trusted API now emits the structured event `QUIZARE_REWARD_OPERATION_RECONCILIATION_REQUIRED` when it records or detects an uncertain financial operation in these paths:

- Funding checkout outcome cannot be confirmed.
- Funding provider lookup does not exactly reconcile.
- Payout submission outcome is unknown.
- Payout requery does not exactly match the persisted payout.
- Payout requery is unavailable.
- Refund submission outcome is unknown.

The event contains only a severity, subsystem, challenge ID, bounded reason code, optional operation ID and timestamp. It deliberately excludes provider references, account numbers, names, email addresses, secrets and raw provider payloads. The event is observational: it does not change financial state, retry an operation or settle an obligation.

### Cloud Monitoring declarations

The additive Terraform root module is in `ops/reward-challenge-alerts/`. It declares:

1. A Cloud Logging metric and immediate alert for the structured reward-reconciliation event.
2. A Cloud Run 5xx request-rate alert (default threshold: 0.05 requests/second sustained for five minutes).
3. A successful-request p95 latency alert (default threshold: 2,500 ms sustained for ten minutes).

The existing homepage and API readiness uptime checks are not duplicated.

### Deployment boundary

These are infrastructure declarations, not proof of monitoring delivery. They have not been applied. Before planning or applying them:

- Confirm billing and monitoring costs are separately approved.
- Deploy and verify the Cloud Run API in `europe-west3`.
- Create an operator-owned Cloud Monitoring notification channel and verify delivery with a test notification.
- Supply the exact Cloud Run service name and notification channel resource name.
- Run Terraform formatting, validation and a reviewed plan.

No Cloud Scheduler job is introduced in this tranche. Reward expiry remains administrator-triggered until a separate workload identity, authenticated invocation boundary, bounded execution design and failure handling are reviewed and approved.

### Operational response invariant

An alert means **investigate the existing obligation**, not retry it. Operators must inspect the persisted intent and match provider evidence before taking an action. An uncertain checkout, payout or refund must never be replaced by a new request merely because an alert fired.

### Product boundary

This operational work supports QUIZARE's wider ambition to become a trusted professional knowledge and engagement platform. It strengthens the reliability of participation, recognition and collective opportunity without turning the member experience into a financial operations dashboard. It does not activate subscriptions, professional-body membership, sponsorship sales, CPD accreditation, live-money movement or additional professional communities.

**Verification required:** run the backend typecheck and complete backend test suite after pulling the commits; then run `terraform fmt -check -recursive`, `terraform init` and `terraform validate` from `ops/reward-challenge-alerts/`. Do not apply the module without the deployment approvals above.


## Phase 7D — isolated staging environment support

The repository now supports an explicit Vite staging build and a separately guarded backend staging runtime. The frontend requires VITE_QUIZARE_ENV=staging and MODE=staging, rejects production and emulator Firebase projects, and validates the staging project ID. The backend requires an explicit valid dedicated staging project, rejects quizare-prod and demo-quizare, and requires HTTPS CORS origins. Environment templates are provided at .env.staging.example and backend/.env.staging.example; both are safe placeholders and are now explicitly allow-listed by .gitignore.

The environment bootstrap and verification procedure is documented in [REWARD_CHALLENGE_STAGING_ENVIRONMENT.md](REWARD_CHALLENGE_STAGING_ENVIRONMENT.md). This is configuration support only: no staging Firebase project, API runtime, service account, billing approval or TransactPay sandbox merchant account has been provisioned or verified. The existing .firebaserc default and production aliases remain pinned to quizare-prod. Staging flags remain false and the production release decision remains NO-GO.
