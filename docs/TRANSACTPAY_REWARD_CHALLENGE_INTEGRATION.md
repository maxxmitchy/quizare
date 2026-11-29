# QUIZARE + TransactPay integration (Phase 5B)

## Provider identity and API surface

Selected provider: **TransactPay** — https://www.transactpay.ai/

Official developer hub: https://transactpay.readme.io/

The implementation targets the TransactPay API host documented by its developer hub:

`https://payment-api-service.transactpay.ai`

Do not confuse this with similarly named payment products or unrelated `transacty.ai` documentation.

## Confirmed API contract from public documentation

### Hosted NGN collection

- `POST /payment/order/create`
- Header: `api-key` (public key for the documented example)
- JSON body: `{ "data": "<base64 RSA ciphertext>" }`
- The inner order payload contains customer, order and payment sections.
- Payload encryption: RSA PKCS#1 v1.5 using the account public encryption key. The published encryption guide describes this key as Base64-encoded XML containing RSA Modulus and Exponent; it is not necessarily PEM.
- New order creation may return `statusCode: "01"` with `status: "success"`; this means the order was created, not that the payment settled.
- Order status verification: `POST /payment/order/status` with an encrypted `{ reference }` payload.
- Amount is major currency units with at most two decimal places. QUIZARE stores NGN in kobo and converts to naira only at the provider boundary.
- The documented sandbox API host is the same API hostname with Test credentials; Test and Live credentials are not interchangeable.

### NGN payout

- Account-name enquiry: `POST /payout/name-enquiry`; documentation requires an `api-key`, an `encryption: RSA` header and RSA PKCS#1 v1.5 encrypted request data.
- Payout initiation: `POST /payout/initiate` with a `payoutDetails` array. NGN fields include clientReference, accountNumber, bankCode, amount, description, accountName, creditCurrency and debitCurrency.
- Payout requery: `GET /payout/requery?clientReference=...`; documentation specifies the Secret Key for this status lookup.
- The initiation response supplies payout/batch references and says the payout has been logged for processing. QUIZARE records this as PROCESSING, never PAID.
- Payout status must be checked separately through the documented requery endpoint. QUIZARE marks a successful status response as paid only after matching the provider reference, amount, currency and merchant reference to the stored payout intent.

### Webhooks

TransactPay documents JSON collection and payout webhook payloads. Collection notifications include orderReference, paymentReference, totalAmountCharged, status, currencyName and productName. Payout notifications use a differently cased Data envelope with PayoutReference, Amount, Status and Currency.

**Security blocker:** the public webhook documentation currently inspected does not specify a signature header, signing algorithm, or a verifiable callback-authentication procedure. Therefore:
- the webhook parser is classification-only and returns `verified: false`;
- no provider webhook can mark a Reward Challenge funded or paid;
- do not configure the production webhook to activate rewards until TransactPay confirms the signature/authentication mechanism in writing and provides test vectors;
- provider-side status requery must be used as an independent verification path.

The public docs describe a refund endpoint at `POST /payment/order/refund`, authenticated with the Secret Key and a body containing the original reference, reason and amount in major currency units. The refund response can be queued/pending; it is not proof of completion. The sample's `data.transaction.reference` is the original transaction reference, not a unique refund ID; QUIZARE only records a refund identifier if the provider explicitly returns a `refundReference` or `refundId` field. The public Refunds guide also describes GET /refund and GET /refund/:id retrieval. However, its examples conflict on the API host (payment-api-service.transactpay.ai versus api.transactpay.co), use different authentication header conventions, and do not clearly identify which returned field is the refund ID for the detail lookup. The create-refund sample exposes a transaction reference and pending status, not an unambiguous refund resource ID; TransactPay must also confirm whether the refund request's `reference` expects the order reference or the processor/payment reference. The public docs also do not specify a provider-side idempotency key. QUIZARE therefore persists a refund intent and requires independent provider evidence plus second-administrator confirmation until TransactPay confirms the exact merchant-account retrieval contract.

## Implemented code

- `backend/src/domain/transactpay.ts`
  - NGN order payload builder;
  - kobo-to-naira conversion;
  - RSA PKCS#1 v1.5 encryption;
  - NGN payout payload builder;
  - encrypted order status verification request;
  - RSA-encrypted beneficiary name enquiry;
  - sandbox payout status requery;
  - sandbox refund request (records REFUND_PENDING only);
  - untrusted webhook event classifier;
  - explicit live-money execution guard.
- `backend/src/integrations/transactpay-sandbox-client.ts`
  - sandbox-only hosted checkout order creation;
  - sandbox-only payout initiation;
  - payout status requery;
  - injectable fetch for deterministic tests;
  - no API key or account credential is committed.
- `backend/src/domain/transactpay.test.ts`
- `backend/src/domain/transactpay-client.test.ts`

The sandbox client is disabled by default. It requires explicit `TRANSACTPAY_ENABLED=true`, sandbox public and secret keys, and the account-specific RSA encryption public key. It rejects live mode and any attempt to set `TRANSACTPAY_LIVE_MONEY_ENABLED=true`.

## QUIZARE funding attempt API

The sandbox-only backend exposes two creator-authenticated endpoints:

- `POST /v1/quizzes/:quizId/reward-funding/checkout`
  - Requires a verified Firebase identity and an `Idempotency-Key` header.
  - Only the creator of an approved Reward Challenge in `AWAITING_FUNDING` may use it.
  - Creates a unique payment-attempt record under `reward_funding/{quizId}/attempts/{attemptId}` before contacting TransactPay.
  - Uses the creator's verified profile name and email, plus a mobile number supplied at checkout; the browser cannot supply or override the payment amount or verified profile identity.
  - Returns the hosted checkout URL and attempt ID. Repeating the same idempotency key returns the same checkout attempt.
  - A second concurrent checkout is blocked while an earlier attempt is awaiting payment.
- `POST /v1/quizzes/:quizId/reward-funding/attempts/:attemptId/verify`
  - Calls TransactPay's server-to-server encrypted order-status endpoint.
  - Requires an exact match on merchant reference, NGN amount in kobo and currency.
  - Only an exact provider-confirmed successful status updates the funding ledger and the challenge's `fundingStatus` to `VERIFIED`.
  - Pending status remains pending. Missing/mismatched provider fields or ambiguous outcomes require reconciliation.
  - A previously ambiguous attempt can be rechecked and resolved by a later definitive provider status.
  - This endpoint does not activate the challenge or bypass moderator approval.

Attempt references are distinct from the parent funding obligation. Unknown checkout-creation outcomes lock further attempts and return the attempt ID so operations can reconcile the original provider order. Do not manually change the funding state in Firestore.

Set `QUIZARE_REWARD_RETURN_URL` to the Creator Studio pipeline URL (not the public homepage), using HTTPS and an origin included in `CORS_ORIGINS`. The return page should ask the authenticated creator to verify the specific attempt; the redirect itself is never proof of payment.

The Creator Studio funding pipeline collects the creator's mobile number at checkout time because the existing public profile does not yet expose a contact-phone field. The backend normalizes and validates it, while the creator name and email continue to come from the trusted QUIZARE profile and verified Firebase identity. The mobile number is sent only to TransactPay as checkout customer data; it is not written back to the public profile.

After returning to the configured Creator Studio URL, the app reads the challenge and attempt references, calls the authenticated verification endpoint, displays the authoritative result, and refreshes the creator's challenge list. If checkout creation had an ambiguous outcome, the API returns the attempt ID and the UI exposes a reconciliation check rather than allowing a duplicate checkout.



## Environment variables (server-side only)

```dotenv
QUIZARE_REWARD_CHALLENGES_ENABLED=false
TRANSACTPAY_ENABLED=false
TRANSACTPAY_MODE=sandbox
TRANSACTPAY_API_BASE_URL=https://payment-api-service.transactpay.ai
TRANSACTPAY_PUBLIC_KEY=
TRANSACTPAY_SECRET_KEY=
TRANSACTPAY_ENCRYPTION_PUBLIC_KEY=
```

Never put these credentials in Vite variables, frontend source, Firebase client config, GitHub commits, or browser storage. Store them in the backend deployment's secret manager. Do not paste credentials into ChatGPT or a repository issue.

## Still blocked before real collections or payouts

1. TransactPay confirms in writing that QUIZARE's business model and reward-challenge use case are permitted for the merchant account.
2. TransactPay approves the NGN collection and payout products, merchant category, expected volumes, limits, fees, settlement timing, chargeback handling and refund flow.
3. TransactPay supplies webhook signing/authentication details and test vectors. Until then webhooks are untrusted.
4. TransactPay confirms the webhook signing/authentication mechanism and test vectors, checkout URL response shape, name-enquiry encryption envelope, payout status finality, and refund request reference semantics, retrieval host/authentication/ID mapping, terminal status values and idempotency contract.
5. QUIZARE completes Nigerian legal/compliance review for promotional rewards, platform role, consumer disclosures, KYC/AML, tax and dispute handling.
6. Operations procedures exist for duplicate callbacks, delayed settlement, provider timeouts, failed/reversed payouts, reconciliation and refunds.
7. Separate production secrets are installed in a managed secret store and live access is explicitly approved through a later controlled release.

## Financial boundaries

- A creator's reward is funded in full before the challenge can become LIVE.
- The reward amount is a gross NGN amount in kobo. Provider fees and who bears them must be agreed before checkout; never silently reduce the advertised winner reward.
- A payout is allowed only after moderator confirmation, verified funding and a verified beneficiary.
- A provider's initial payout acknowledgement is not proof of beneficiary credit.
- Unknown outcomes enter reconciliation; no blind retry.
- Refund requests use the documented TransactPay refund endpoint only after expiry, no-winner and complete-scoring gates. Provider acknowledgement remains pending; because the public docs' refund retrieval examples conflict on host and authentication and do not establish the create-response refund ID mapping for this merchant account, final settlement requires independent provider evidence and a second administrator.
- Standard quiz entry-fee transactions and top-three prize allocations remain separate from creator-funded Reward Challenges.

## Operational next step

Run the repository test suite. Then use TransactPay's sandbox dashboard credentials only in a local secret file ignored by Git or in a protected development secret manager. Exercise the sandbox client and inspect provider responses with test values only. Do not enable live mode.


## Phase 5E — Winner beneficiary and payout controls

The sandbox-only payout API is mounted under `/v1`:

- `GET /quizzes/:quizId/reward-payout`: the confirmed winner or an administrator can view the payout state and a masked beneficiary summary.
- `POST /quizzes/:quizId/reward-payout/beneficiary`: only the moderator-confirmed winner can submit a Nigerian bank code and 10-digit account number. The backend performs TransactPay name enquiry and stores the verified details in the backend-only `reward_payout_private` collection. The API returns the account name and last four digits only.
- `POST /quizzes/:quizId/reward-payout/release`: administrator-only. It requires the confirmed winner, exact full reward amount, verified funding and a verified beneficiary. A unique payout intent is written before the provider call. One payout record per challenge prevents a second transfer request.
- `POST /quizzes/:quizId/reward-payout/requery`: administrator-only. It checks the stored client reference against TransactPay's response, and requires exact provider reference, NGN amount and currency before it can mark the challenge paid.

Payout initiation acknowledgement is recorded as `PROCESSING`, never `PAID`. An exception or unknown provider response is recorded as `RECONCILIATION_REQUIRED`; the endpoint will not issue a second transfer. Only a successful provider requery with exact response identity, amount and currency marks the claim `SETTLED` and the challenge `PAID`. A definitive failed status is recorded without an automatic retry.

Full beneficiary account details are held only in a backend-only Firestore collection. Firestore rules explicitly deny browser reads and writes to both the private beneficiary and payout collections. The public API never returns a full account number. Administrator payout release is stricter than winner review: a moderator role alone cannot release money.

This is still a sandbox control path, not a live payout service. TransactPay's public requery response fields must include the matching client reference, provider reference, amount and currency for automated settlement; if any are absent, QUIZARE deliberately leaves the payout in reconciliation. Confirm this response contract with the merchant account before production. Webhooks remain untrusted because a documented signature-verification contract is still outstanding.


### Phase 5F — Participant and administrator interfaces

The participant profile now shows Reward Challenges for which the signed-in participant is the confirmed winner. The winner can submit a six-digit Nigerian bank code and 10-digit account number, request TransactPay name enquiry, and see only the verified account name and final four digits. The full account number is not rendered back into the browser.

The administrator console includes a dedicated Reward payouts workspace. It lists confirmed reward obligations, funding and beneficiary readiness, masked account details, and payout state. Administrators can explicitly release one full reward or requery an existing provider transfer. A winner cannot release their own payout, even if their account also has an administrator claim. The queue currently displays up to 100 Reward Challenge documents returned by the backend query; ordering and cursor pagination are later scale improvements.


### Phase 5G — Financial lifecycle verification

The backend test suite now includes a deterministic sandbox lifecycle integration test that drives the actual TransactPay HTTP client with controlled provider responses through checkout creation, exact funding lookup, beneficiary name enquiry, payout initiation, and payout requery. It asserts that provider acceptance remains PROCESSING and that only an exact server-to-server settlement lookup can produce PAID.

Additional coverage includes:
- Funding amount, currency, merchant-reference and provider-reference mismatches remain in reconciliation.
- Previously ambiguous funding attempts can be resolved by a later definitive provider lookup. Both PENDING and RECONCILIATION_REQUIRED parent funding states remain eligible for that lookup; VERIFIED and FAILED do not.
- Winner confirmation, verified funding and beneficiary verification are all mandatory before payout preparation.
- Payout identity is deterministic per challenge, preventing a second independent payout obligation.
- Unknown payout outcomes remain RECONCILIATION_REQUIRED; the system does not blindly retry.
- Payout settlement requires exact client reference, provider reference, amount and currency. A mismatch does not overwrite an already stored provider reference.
- Firebase Auth emulator coverage verifies that only the confirmed winner or an administrator can read payout status, only administrators can read the payout queue, and full bank-account numbers are not returned by either endpoint.

These tests use mocked TransactPay sandbox responses and Firebase emulators; they do not move money or certify the merchant account's live behaviour. TransactPay webhook events remain untrusted until the provider documents and supplies a verifiable signature contract. Live funding and payout remain disabled.


### Phase 5H — Expiry, refunds and independent reconciliation

The backend now exposes administrator-only controls:

- `POST /v1/admin/reward-challenges/expire-sweep` scans up to 100 Reward Challenges and marks a challenge EXPIRED only after its close time, only when funding is verified, every accepted final submission has completed scoring, and the claim is OPEN (or no claim exists). When no claim exists, an OPEN claim record is created. RESERVED, AWAITING_REVIEW, CONFIRMED or otherwise protected claims are never expired into a refund.
- `GET /v1/admin/reward-refunds` returns eligible no-winner refunds and existing refund intents without exposing the original funding reference or private provider payloads.
- `POST /v1/admin/quizzes/:quizId/reward-refund/release` creates one deterministic refund intent before calling TransactPay. It refunds the full verified NGN funding amount against the exact original provider transaction reference. A duplicate request returns the existing intent and never calls the provider again.
- `POST /v1/admin/quizzes/:quizId/reward-refund/confirm` records final settlement only after a second, different administrator supplies a provider evidence reference and a substantive verification note. The initial requester cannot confirm their own refund.

The financial state transitions are deliberately conservative:
- Before the provider call, the refund intent, funding REFUND_PENDING state and challenge REFUND_PENDING state are persisted atomically.
- A TransactPay acknowledgement remains REFUND_PENDING, even if the provider supplies a refund reference. It is not proof of settlement.
- A timeout, malformed response or uncertain outcome moves the refund and funding records to RECONCILIATION_REQUIRED. No retry is issued.
- Final REFUNDED state requires independent evidence review by a different administrator. The refund, funding and challenge states are updated together and an audit event is written.
- Refund ledger documents are denied to browser Firestore clients. The admin API returns only the fields needed for operations.

The expiry sweep is currently an explicit administrator operation, not a scheduled background job. It scans the first 100 Reward Challenge documents; cursor pagination and scheduled processing are future operational improvements. The public TransactPay Refunds guide describes GET /refund and GET /refund/:id, but its examples conflict on host and authentication headers and do not clearly map the create-refund response to the detail lookup ID. Until TransactPay confirms the merchant-account host, authentication scheme, refund identifier and terminal status values—and supplies webhook authentication details—do not automate refund settlement based solely on an API acknowledgement or unsigned callback.

These controls remain sandbox-only. They do not authorize live money movement or replace the required merchant, legal and compliance approvals.


### Phase 5I — Production-readiness audit and rollout gate

The new `QUIZARE_REWARD_CHALLENGES_ENABLED` flag defaults to false. New Reward Challenge creation, new funding checkout and moderator activation require explicit opt-in. The flag is honored only in `development`, `test` or `staging`; missing/unknown runtime environments fail closed and `NODE_ENV=production` cannot create or activate new Reward Challenges even if the flag is mistakenly enabled.

Existing obligations can still be reconciled and settled through their protected administrative workflows so disabling new rollout does not strand an already funded challenge. The TransactPay live-money guard remains independent and rejects live mode regardless of this feature flag.

A lifecycle audit also corrected expiry consistency: the parent quiz is now marked COMPLETED when the reward window closes; winner-pending review is preserved after the deadline; and start-attempt, question-load, answer-submit and scheduled auto-start paths all enforce the funded reward participation window. Missing claim documents with candidate records are protected from refund; an OPEN claim is also protected when candidate history contains a non-disqualified record or exceeds the reviewed candidate-history limit. Creator administrators cannot request or independently confirm their own no-winner refund.

See [REWARD_CHALLENGE_PRODUCTION_READINESS.md](./REWARD_CHALLENGE_PRODUCTION_READINESS.md) for the current NO-GO decision, provider confirmation list, sandbox rollout procedure, operator runbook, known scale limits and required approvals. Do not remove the production activation gate or live-money guard through environment changes alone.
