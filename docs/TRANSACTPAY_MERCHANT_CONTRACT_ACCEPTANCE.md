# TransactPay merchant contract acceptance pack

**Status: NOT ACCEPTED — provider contract evidence has not been supplied or verified.**

This document is the evidence-capture template for the QUIZARE Reward Challenge integration. It is deliberately provider-neutral where the merchant contract is not yet confirmed. Do not change the adapter, enable webhook state transitions, or enable live money movement based on assumptions or generic documentation alone.

## 1. Merchant/account eligibility

Obtain written confirmation from the assigned TransactPay merchant/account representative.

| Confirmation | Required evidence | Status |
|---|---|---|
| QUIZARE's legal entity and use case are eligible for NGN collections | Written approval identifying the merchant account and Reward Challenge use case | NOT RECEIVED |
| The account is enabled for payouts to Nigerian bank accounts | Written confirmation of payout permissions, limits and settlement rules | NOT RECEIVED |
| The account is enabled for refunds | Written confirmation of full/partial refund permissions, limits and time windows | NOT RECEIVED |
| The account may collect and disburse creator-funded competition/reward funds | Explicit written approval; do not infer from generic merchant approval | NOT RECEIVED |
| Required KYC/KYB documents and account restrictions are complete | Merchant onboarding checklist and approval status | NOT RECEIVED |

## 2. Contract questions — obtain exact answers

### Hosted checkout and funding

- What exact response field contains the hosted checkout URL? Provide successful, rejected and malformed response examples.
- Which identifier is the merchant-supplied order reference? Which identifier is the processor/payment reference?
- Which status values mean pending, successful, failed, reversed, cancelled and expired? Identify which are terminal.
- Which exact amount and currency fields are authoritative in a status lookup?
- Can a successful status later be reversed, charged back or adjusted? How is that communicated?
- What is the authoritative server-to-server lookup endpoint, HTTP method, authentication header and request/response schema?

### Beneficiary verification

- Confirm the exact encryption algorithm, key format, envelope, headers and request canonicalization.
- Confirm the bank-code format and authoritative bank-code list/version.
- Identify the exact response fields that prove the account number and bank code match the returned account name.
- Describe timeout, unavailable-bank and ambiguous-result responses.

### Payout initiation and requery

- Identify the merchant client reference, provider payout reference and batch reference in each response.
- Confirm whether payout initiation is synchronous or queued and which response statuses are acknowledgements only.
- Identify the exact requery endpoint, authentication, request key and response schema.
- Define final success, final failure, reversal and unknown/pending states.
- Confirm whether a payout marked successful can later be reversed, and how the merchant is notified.
- Confirm provider-side idempotency support and duplicate-submission behaviour.

### Refund request and retrieval

- Confirm which identifier the refund request's `reference` field expects: merchant order reference, processor/payment reference or another provider transaction ID.
- Confirm whether the amount is expressed in naira or kobo, the decimal precision, and whether full and partial refunds are supported.
- Identify the unique refund ID returned by a successful request. Do not treat the original payment reference as a refund ID unless TransactPay explicitly confirms that contract.
- Confirm the refund status/retrieval endpoint, host, authentication header, lookup key and exact response fields.
- Define pending, successful, failed, rejected and reversed refund statuses and their finality.
- Confirm refund idempotency and duplicate-request behaviour.

### Webhook authentication and delivery

Obtain the complete webhook security specification and provider test vectors before implementing verification.

- Exact signature/authentication header name and format.
- Signing algorithm, key source/rotation procedure and signature encoding.
- Whether the signature covers raw request bytes, a canonical JSON representation, selected fields, or a timestamp plus body.
- Exact timestamp header, allowed clock skew and replay-protection procedure.
- Event identifiers and duplicate-delivery semantics.
- Retry schedule, timeout expectations, ordering guarantees and terminal delivery behaviour.
- Separate schemas and authentication rules for collections, payouts and refunds.
- At least one valid and invalid signature test vector for each event family, including a modified-body case.

**No webhook event may update funding, payout or refund state until this contract is confirmed and cryptographic verification plus replay protection are implemented and tested.**

## 3. Evidence bundle to retain

Store the following in the approved restricted-access project location, not in source control or a public issue:

1. Dated written merchant eligibility confirmation.
2. Versioned API specification and webhook security specification supplied for this merchant account.
3. Sanitized successful and unsuccessful sandbox request/response pairs for every operation above.
4. Provider-issued webhook test vectors and verification results.
5. Merchant-account sandbox end-to-end test report, including exact correlation references and timestamps.
6. Provider support escalation route and documented incident response expectations.

Redact API keys, encryption private keys, customer contact details, full bank account numbers and other personal data. Preserve only the minimum identifiers needed to correlate evidence.

## 4. Required sandbox acceptance scenarios

| Scenario | Expected QUIZARE behaviour | Evidence required |
|---|---|---|
| Checkout created | Persist intent before provider call; accept only the confirmed checkout URL field | Sanitized request/response and persisted attempt |
| Checkout response ambiguous | Mark outcome unknown; do not create a replacement attempt blindly | Timeout/ambiguous response and ledger state |
| Funding success | Match merchant reference, processor reference, amount and NGN currency exactly | Status lookup response and verified ledger state |
| Funding mismatch | Do not mark funded; retain reconciliation state | Mismatched amount/reference/currency test |
| Beneficiary enquiry | Verify account number, bank code and returned account name | Sanitized response and private record state |
| Payout accepted/queued | Keep payout PROCESSING | Initiation response and persisted intent |
| Payout terminal success | Settle only after exact authenticated provider requery | Requery response and ledger transition |
| Payout unknown/reversal | Do not blindly retry; require reconciliation | Unknown/reversal scenario and audit record |
| Refund accepted/queued | Keep refund pending; acknowledgement is not settlement | Refund response and persisted intent |
| Refund terminal success | Confirm only from the contractually authoritative refund lookup/evidence | Retrieval response and independent confirmation |
| Duplicate webhook | No duplicate financial transition | Replayed event and unchanged final state |
| Invalid webhook signature | Reject without financial mutation | Invalid signature test vector |
| Modified body / stale timestamp | Reject without financial mutation | Tampering and replay test vectors |

The actual merchant-account sandbox must be used for this acceptance. Mocked provider responses and Firebase emulator tests remain necessary but are not substitutes.

## 5. Adapter change-control

After the evidence bundle is complete:

1. Map each confirmed provider field to a typed adapter contract.
2. Add sanitized contract fixtures from the merchant account.
3. Add positive, negative, mismatch, timeout, duplicate and replay tests.
4. Implement webhook verification from the exact provider specification; verify raw-body handling and replay protection.
5. Keep provider notifications as signals only where the provider contract does not establish finality; perform exact server-to-server requery before financial settlement.
6. Review idempotency, unknown outcomes and reversal handling independently.
7. Run the complete local acceptance sweep and a real merchant sandbox end-to-end exercise.
8. Obtain separate engineering, operations and legal/compliance approvals.

Do not remove `assertTransactPayLiveMoneyDisabled`, relax the sandbox-only client, or change production feature gates as part of contract discovery. A future live-money release requires a separately reviewed change after every release gate is satisfied.
