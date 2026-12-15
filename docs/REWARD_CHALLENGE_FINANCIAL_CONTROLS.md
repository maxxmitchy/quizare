# Reward Challenge financial controls

## Current implementation boundary

The repository now has mounted trusted Reward Challenge routes for sandbox funding checkout/verification, winner beneficiary submission and verification, payout release/requery, refund request/independent confirmation, administrator queues and financial reconciliation. These routes use the concrete `TransactPaySandboxClient` and remain gated to the explicitly enabled sandbox mode. They do **not** authorize live money movement.

There is no production Paystack/Flutterwave adapter and no authenticated provider-webhook route that can mutate financial state. Paid standard registration remains explicitly rejected by the trusted API. Production reward flags and live-money guards must remain disabled until the separate release gate is approved.

The existing `transactions`, `prize_allocations`, and `payouts` collections belong to the existing entry-fee / standard competition workflow. Reward Challenge funding and the single-winner payout must not be inferred from those records or silently mixed into the standard top-three prize-pool finalizer.

## Financial invariants

1. Reward amount is stored as a positive integer in minor currency units (NGN kobo for NGN).
2. Funding is not verified by a browser redirect, a client callback, a screenshot, or a creator assertion.
3. Only a server-verified provider event or server-to-server provider verification can move funding to `VERIFIED`.
4. Provider, reference, exact amount, and currency must match the persisted funding intent. Any mismatch enters `RECONCILIATION_REQUIRED`.
5. Provider event IDs are persisted for idempotent event processing.
6. A payout requires a moderator-confirmed winner, verified full funding, and a separately verified provider beneficiary reference.
7. Payout initiation uses a stable idempotency key. A timeout or unknown provider outcome enters `RECONCILIATION_REQUIRED`; it must never trigger a blind second transfer.
8. A provider reversal after settlement is recorded as `REVERSED`, not hidden as an ordinary failure.
9. A creator refund is eligible only after expiry, with no winner claim, verified funding, and all accepted final submissions fully scored.
10. Financial state changes must be performed by the trusted backend and accompanied by a durable audit record in the same transaction or persisted operation transition. Privileged payout/refund requests and provider reconciliation actions require a recorded operator reason.

## Provider port

`reward-payment-provider.ts` defines the server-side contract for:
- creating a funding checkout;
- initiating a winner payout;
- refunding the original funding transaction;
- verifying webhooks using exact raw request bytes;
- querying provider references during operations reconciliation.

The mounted `TransactPaySandboxClient` is a non-production adapter for the current sandbox workflows. It is not a production provider registration. The raw-body webhook contract exists, but authenticated webhook verification is not yet integrated into a route and must not be assumed to protect any incoming provider callback. The interface deliberately returns an `UNKNOWN` outcome when a provider call times out or cannot establish whether a transfer was accepted.

## State machines

### Funding ledger

`PENDING -> VERIFIED | FAILED | RECONCILIATION_REQUIRED`

`VERIFIED -> REFUND_PENDING -> REFUNDED`

A refund failure or amount/reference mismatch requires manual reconciliation. A late event must not downgrade a verified or refunded record.

### Payout ledger

`PENDING -> PROCESSING -> PAID | FAILED | RECONCILIATION_REQUIRED`

`PAID -> REVERSED`

An uncertain provider response is not a retry permission. A definitive failure can be assessed by operations before any new payout attempt is authorized. A new transfer attempt must have a separately auditable attempt identity and must not reuse a paid transfer's state.

## What remains before live money movement

1. Select and contract with a provider that supports creator collections, server-side verification, refunds, and beneficiary payouts for the intended Nigerian business model.
2. Complete legal/compliance review for the platform's role, promotional rewards, KYC/AML, tax treatment, disputes, refund terms, and provider restrictions.
3. Obtain written merchant eligibility and provider contract acceptance, then implement and independently review a production adapter using server-managed secrets. Webhook signature verification must use raw request bytes and provider-specific verification rules.
4. Persist funding intents before redirecting creators; process verified events transactionally and idempotently.
5. Add payout beneficiary onboarding and verification without storing raw bank credentials in general quiz documents.
6. Add a privileged operations reconciliation queue for mismatches, timeouts, refunds, reversals, and failed payouts.
7. Add emulator-backed integration tests for duplicate/out-of-order authenticated webhooks, concurrent callbacks, amount/currency mismatches, provider timeouts, independent refund confirmation and payout retries.
8. Keep live money movement disabled until provider, legal, operational, and security sign-offs are complete.

## Phase 5A delivered

- Pure provider-neutral funding and payout state transitions.
- Strict event signature / provider reference / amount / currency matching.
- Idempotent provider-event handling.
- Beneficiary verification and confirmed-winner gates.
- Refund eligibility requires completed scoring.
- Unknown payout outcomes require reconciliation.
- Explicit provider port with raw-body webhook verification contract.
- Focused domain tests included in the backend test command.

This is an architecture and control foundation, not a production payment integration or legal representation of escrow.
