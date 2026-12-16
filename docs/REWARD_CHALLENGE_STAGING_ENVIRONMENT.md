# QUIZARE isolated staging environment

**Status: Firebase staging project, default Firestore database, staging Web App and Authentication providers are provisioned. Local frontend/backend staging configuration and the Firestore-backed local API readiness checks have been verified. A hosted staging runtime, dedicated runtime identity, approved hosting/billing decision and TransactPay merchant sandbox remain outstanding. No provider-backed test is authorized yet.**

This guide establishes the separate Firebase and API configuration needed for the controlled Reward Challenge rehearsal. It does not create cloud resources, link billing, deploy a service, enable a feature flag or call TransactPay.

## 1. Isolation requirements

The selected staging project is `quizare`, separate from `quizare-prod` and the demo emulator project. It must:

- Use the existing default Firestore database `(default)` in `europe-west1` (Belgium); this location is permanent.
- Use its own Firebase Authentication users and test identities.
- Use the separately registered Firebase Web App.
- Use a separate hosted runtime service account and secret bindings before any hosted provider-backed test.
- Never contain production users, production financial records, production service-account credentials or live TransactPay credentials.

Do not link a billing account or enable paid services as part of this guide. If a selected staging hosting option requires billing, stop and obtain separate approval first.

## 2. Firebase project setup — provisioned

The selected staging project is `quizare` (project number `326593631852`). Its default Firestore Native database, staging Web App and Authentication providers have already been provisioned. Do not recreate them.

- Firebase project: `quizare`.
- Firestore: existing `(default)` Native database in `europe-west1` (Belgium), with delete protection enabled.
- Web App: `QUIZARE Staging` (App ID `1:326593631852:web:e0347e83b95be08341ea49`).
- Authentication: Email/Password and Google sign-in providers have been deployed and verified.
- Keep staging test accounts isolated from production.
- The existing `.firebaserc` default and production aliases remain pinned to `quizare-prod`. Preserve them. Use an explicit project argument for every staging Firebase CLI operation.

For every staging rules/index deployment, pass the exact staging project explicitly:

    firebase deploy --only firestore:rules,firestore:indexes --project quizare

Review the target project before executing. Never rely on whichever Firebase alias happens to be active.

## 3. Frontend staging build — locally verified

The repository has an explicit staging build mode. It accepts a Firebase project only when:

- `VITE_QUIZARE_ENV=staging`;
- Vite is building with `MODE=staging`;
- the project ID is a valid dedicated Firebase project ID;
- the project is neither `quizare-prod` nor `demo-quizare`.

The local, untracked environment file is `.env.staging`, created from `.env.staging.example`. The staging build has completed successfully. Do not commit the populated `.env.staging`. Firebase Web SDK values are public client configuration; Firebase Admin credentials and provider secrets are not.

## 4. Backend staging configuration — locally verified, not hosted

The local backend is configured with `backend/.env.staging` and uses local Application Default Credentials to access the `quizare` Firestore database. The backend health endpoints returned successful liveness and readiness responses. The readiness check reached Firestore.

The local backend was started with:

    cd ~/projects/quizare/backend
    node --env-file=.env.staging --import tsx src/server.ts

The frontend's staging-only, opt-in Vite proxy was enabled with `VITE_QUIZARE_LOCAL_API_PROXY=true` and an empty `VITE_QUIZARE_API_URL`. Requests to `/health/live`, `/health/ready` and `/v1` were proxied to the local API successfully.

This proves the local staging configuration and local ADC path only. It does **not** establish a hosted staging service, a dedicated staging workload identity, hosted CORS/return-URL correctness or permission to run provider-backed tests.

For any future hosted staging runtime, configure and verify:

- `NODE_ENV=staging`
- `FIREBASE_PROJECT_ID=quizare`
- `FIRESTORE_DATABASE_ID=(default)`
- `CORS_ORIGINS` set to the exact HTTPS staging frontend origin
- `QUIZARE_ALLOW_PRODUCTION_FIREBASE=false`
- `QUIZARE_REWARD_CHALLENGES_ENABLED=false` until all isolation checks are independently verified
- `TRANSACTPAY_MODE=sandbox`
- `TRANSACTPAY_ENABLED=false` until sandbox account eligibility and secret bindings are confirmed

The backend rejects `quizare-prod`, `demo-quizare`, invalid project-ID placeholders and non-HTTPS CORS origins in staging mode.

Do not commit populated environment files. Do not store TransactPay keys, encryption material or Firebase Admin service-account JSON in source control, frontend variables, build arguments or chat. Use an approved staging secret manager. Prefer workload identity / attached service account credentials over downloaded JSON keys.

The hosted staging service account must be reviewed for least privilege. The API's administrator workflows may require Firestore access and Firebase Authentication administration; do not grant broad Owner or Editor roles as a shortcut.

## 5. Hosted runtime and network verification — outstanding

Before enabling Reward Challenges or TransactPay in a hosted staging environment:

- Obtain separate approval for the hosting option and any billing/cost implications.
- Verify the exact hosted runtime service, service account and Firebase project from deployed service configuration.
- Verify GET `/health/live` and GET `/health/ready` against the hosted staging API URL.
- Confirm readiness reaches the staging Firestore database using the hosted staging runtime identity.
- Confirm browser requests originate only from the staging HTTPS frontend origin.
- Confirm the hosted checkout return URL is HTTPS and belongs to the staging frontend origin.
- Confirm staging test identities and administrator separation.
- Confirm the kill switch can stop new staging challenges without deleting or rewriting already-created test obligations.

The production Cloud Run runbook targets `quizare-prod` and is not a staging deployment recipe. A Cloud Run staging service requires a separately approved billing/hosting decision, staging service name, region and runtime identity. Do not copy the production deploy command and merely change one environment variable.

## 6. Provider sandbox gate — outstanding

Before enabling the adapter in staging, obtain written confirmation that the dedicated TransactPay merchant account is a Test/Sandbox account and is enabled for the intended collection, beneficiary enquiry, payout and refund operations. Store the sandbox credentials in the approved staging secret manager and verify that the configured API base URL is the documented sandbox API host.

The merchant contract acceptance pack remains **NOT ACCEPTED**. It requires written confirmation of merchant/use-case eligibility, collection and payout/refund permissions, exact request/response and status semantics, refund identifiers/idempotency, and webhook authentication/replay-protection specifications and test vectors.

Only after all preceding checks are recorded may the staging operator deliberately set:

- `QUIZARE_REWARD_CHALLENGES_ENABLED=true`
- `TRANSACTPAY_ENABLED=true`
- `TRANSACTPAY_MODE=sandbox`

Keep provider webhooks out of the financial state machine; webhook signature verification is not implemented. Never retry an uncertain operation. Follow the funded-winner, no-winner refund and adversarial scenarios in the controlled staging rehearsal.

## 7. Current blockers and next action

**Completed:** dedicated Firebase project, default Firestore database, staging Web App, Email/Password and Google Authentication providers, local staging frontend build, local backend startup, local Firestore-backed readiness, and frontend-to-local-backend proxy verification.

**Still outstanding:**

1. A separately approved hosted staging runtime/hosting decision and any required billing approval.
2. A dedicated hosted staging runtime identity with reviewed least-privilege IAM and secret bindings.
3. Written TransactPay merchant eligibility and the exact merchant API/webhook contract.
4. Dedicated TransactPay Test/Sandbox account and credentials stored outside source control.
5. Actual merchant-account sandbox acceptance scenarios and restricted evidence review.
6. Authenticated webhook verification/replay protection, legal/compliance approval and the remaining production release gates.

The local deterministic lifecycle and supporting adapter test suites have passed. They use synthetic/mocked provider behaviour and do not substitute for the actual merchant-account sandbox rehearsal.

The `.firebaserc` default and production aliases remain unchanged. Staging feature flags remain false; TransactPay remains disabled; production remains NO-GO for public Reward Challenge activation and live money movement.
