# Reward Challenge controlled staging rehearsal

**Status: READY FOR ISOLATED STAGING PREPARATION — NOT A LIVE-MONEY AUTHORIZATION.**

This runbook defines the evidence required to rehearse the complete Reward Challenge lifecycle in a dedicated non-production environment. Repository integration tests use deterministic provider mocks and Firebase emulators; they prove application behaviour, not the TransactPay merchant account contract. A real merchant-account sandbox rehearsal remains a separate, externally gated activity.

## 1. Non-negotiable safety boundary

Complete the [isolated staging environment setup](REWARD_CHALLENGE_STAGING_ENVIRONMENT.md) and record its evidence before proceeding to any provider-backed step below.

- Use a dedicated Firebase project and a dedicated TransactPay Test/Sandbox merchant account.
- Never use production service-account credentials, production Firestore, production customer data or live provider keys.
- Keep TRANSACTPAY_MODE=sandbox. The current adapter rejects live mode independently of feature flags.
- Set QUIZARE_REWARD_CHALLENGES_ENABLED=true only in the isolated staging runtime after its project, service identity, CORS origin and secret bindings have been independently checked.
- Production must keep QUIZARE_REWARD_CHALLENGES_ENABLED=false.
- Do not configure a production scheduler, apply monitoring Terraform, or enable provider webhooks as a financial source during this rehearsal.
- Never retry an uncertain checkout, payout or refund. Reconcile the persisted intent first.
- Never paste credentials, full bank account numbers, customer PII or raw provider payloads into a ticket, chat or committed evidence.

If the environment cannot be positively identified as isolated staging, stop. Do not try the operation "just to see".

## 2. Entry checklist

Record a named owner and evidence for each item before any provider-backed test:

| Entry requirement | Required evidence |
|---|---|
| Firebase isolation | Staging project ID, Firestore database and proof it is not production |
| Runtime identity | Exact staging service and service account; least-privilege IAM review |
| Provider account | Written confirmation that the merchant account is Test/Sandbox and enabled for the intended test operations |
| Provider credentials | Test credentials stored in the approved secret manager; no values in source control |
| Application config | NODE_ENV=staging, sandbox mode, staging-only feature opt-in and verified HTTPS return URL |
| Creator contact profile | Creator has a server-persisted Nigerian mobile number normalized to E.164 (+234…) |
| Network boundary | CORS limited to the staging application origin |
| Test identities | Dedicated creator, reviewer, moderator, winner, participant and two distinct refund administrators |
| Evidence handling | Restricted evidence location, retention owner and redaction process |
| Kill switch | Verified procedure to disable new staging challenges without stranding already-created test obligations |

**Do not begin merchant-account operations while any entry item is missing.** The code-level integration suite can still be run locally without these external prerequisites.

## 3. Local deterministic rehearsal

From the repository root, run the focused lifecycle suite:

```bash
cd ~/projects/quizare &&
npm --prefix backend exec -- tsx --test src/domain/reward-financial-lifecycle.integration.test.ts
```

Then run the complete backend suite:

```bash
cd ~/projects/quizare/backend &&
npm run typecheck &&
npm test
```

The lifecycle integration suite uses an injected fetch implementation and synthetic responses. It must not make network requests to TransactPay. A green result confirms deterministic state-machine and adapter behaviour only.

## 4. Merchant-account sandbox rehearsal

Use only the dedicated staging application and Test/Sandbox credentials. Keep webhooks disabled as a source of financial state; the current parser is not an authenticated webhook verifier.

### Scenario A — funded challenge with a confirmed winner

1. Create a reviewed challenge using synthetic test content and the approved NGN test amount.
2. Start checkout once; record the persisted funding attempt ID and merchant reference in the restricted evidence log.
3. Complete hosted checkout using the provider's sandbox test method.
4. Verify funding server-to-server. Confirm exact merchant reference, processor reference, amount and NGN currency before the challenge is considered funded. Checkout customer mobile must come from the creator's trusted QUIZARE profile, not a client-supplied request field.
5. Activate the challenge through the normal reviewer/moderator controls.
6. Participate using dedicated test accounts. Submit one or more perfect-score candidates and verify server-accepted ordering.
7. Complete the participation window and wait for every accepted final submission to finish scoring.
8. Have an independent moderator review and confirm the eligible winner.
9. Verify the winner's beneficiary through the sandbox name-enquiry contract. Confirm account number and bank code match the submitted test beneficiary.
10. Initiate one payout. Confirm the persisted payout remains PROCESSING after provider acknowledgement.
11. Requery the exact persisted client reference. Only exact client reference, provider reference, amount and currency may settle the payout.
12. Confirm the claim/challenge aggregate and immutable audit trail agree with the payout ledger.

Expected result: one verified funding attempt and one deterministic payout obligation; no duplicate provider submission; payout becomes PAID only after exact terminal requery.

### Scenario B — expired challenge with no eligible winner

1. Create and fund a second reviewed challenge through the same sandbox flow.
2. Run the participation window with no perfect-score candidate.
3. Ensure all server-accepted submissions have completed scoring.
4. Run the existing administrator-triggered expiry flow. Confirm the parent quiz is completed, the reward is expired and the claim remains open.
5. Request the refund once. Persist the refund intent before provider submission.
6. Confirm provider acknowledgement leaves the refund REFUND_PENDING; acknowledgement is not settlement.
7. Obtain provider-side evidence from the approved sandbox dashboard or contractually authoritative lookup.
8. Have a second administrator — not the requester and not the challenge creator — independently confirm the evidence.
9. Verify the refund ledger, funding aggregate, challenge state and audit history agree.

Expected result: a single refund intent, no duplicate refund request, and REFUNDED only after independent evidence confirmation.

### Scenario C — ambiguous and adversarial outcomes

Exercise each case with a fresh synthetic challenge or test fixture, not by reusing an uncertain financial obligation:

| Case | Expected result |
|---|---|
| Checkout request times out after submission | Persist reconciliation-required state; do not create a replacement checkout blindly |
| Funding lookup has wrong merchant reference, amount or currency | Keep funding in reconciliation; do not activate as funded |
| Beneficiary lookup returns a different account number or bank code | Reject beneficiary verification |
| Payout initiation is acknowledged but no final result is available | Keep PROCESSING or reconciliation-required; never mark paid from acknowledgement |
| Payout requery omits identity/amount/currency or mismatches any field | Keep reconciliation-required |
| Payout status is later returned as processing after a terminal state was recorded | Preserve the terminal state |
| Original payout submission errors after independent settlement | Preserve the confirmed terminal payout state |
| Refund request times out or returns ambiguous data | Keep reconciliation-required; do not submit a second refund |
| Refund acknowledgement is pending | Do not mark refunded |
| Refund requester attempts to confirm their own evidence | Reject dual-control confirmation |
| Creator attempts to confirm their own refund | Reject |
| Browser attempts to read/write private funding, payout, refund or beneficiary records | Deny through Firestore rules |
| Unauthenticated or non-admin user invokes operational endpoints | Reject |
| Duplicate provider event or unverified webhook is presented | No financial state transition |

## 5. Evidence record

Store one record per rehearsal in the approved restricted location. Do not put provider secrets, raw account details or full customer payloads in the evidence.

| Field | Value |
|---|---|
| Rehearsal ID | |
| Date/time and timezone | |
| Environment/project | |
| Application commit SHA | |
| Provider sandbox account identifier (masked) | |
| Scenario | A / B / C |
| Funding attempt / payout / refund IDs | |
| Sanitized provider evidence references | |
| Expected result | |
| Actual result | |
| Audit trail reviewed by | |
| Discrepancies and follow-up owner | |
| Final disposition | PASS / FAIL / BLOCKED |

A scenario is PASS only when the persisted ledgers, challenge/claim aggregates, provider evidence and audit trail agree. A UI success message or HTTP 200 is not sufficient.

## 6. Exit criteria and escalation

The controlled rehearsal is complete only when:

- Scenarios A and B complete in the actual merchant-account sandbox.
- Every Scenario C case has a recorded expected and actual result.
- No duplicate financial intent or provider submission is observed.
- Every terminal state is supported by exact provider evidence and matching persisted identity/amount/currency.
- Firestore isolation and administrator dual-control checks pass.
- Sanitized evidence is retained and reviewed by engineering and operations owners.
- All discrepancies are resolved or explicitly block progression.

Escalate any unknown provider result, mismatched reference/amount/currency, unexpected terminal transition, duplicate submission, authorization failure or audit inconsistency. Leave the obligation in its safe pending/reconciliation state; do not manually edit ledger documents or retry the provider call.

## 7. What this rehearsal does not authorize

Passing this runbook does not authorize public Reward Challenge activation or live money movement. Separate gates remain mandatory: written TransactPay merchant eligibility and API/webhook contract confirmation, authenticated webhook implementation, Nigerian legal/compliance approval, production runtime and workload identity, authenticated expiry scheduler, delivered monitoring alerts, backup/restore rehearsal, private evidence storage/retention and named incident ownership.

**Production release decision remains NO-GO until every gate in the production release gate has dated evidence and named approval.**
