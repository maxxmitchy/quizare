# QUIZARE isolated staging environment

**Status: the dedicated Firebase staging project, default Firestore database and staging Web App are provisioned. Frontend/backend runtime configuration and provider-backed testing remain incomplete. No provider-backed test is authorized yet.**

This guide establishes the separate Firebase and API configuration needed for the controlled Reward Challenge rehearsal. It does not create cloud resources, link billing, deploy a service, enable a feature flag or call TransactPay.

## 1. Isolation requirements

Create or nominate a dedicated Google Cloud/Firebase project for staging. It must:

- Be a project separate from quizare-prod and the demo-quizare emulator project.
- Use the default Firestore database (default); use the already-created europe-west1 (Belgium) database; this location is permanent.
- Have its own Firebase Authentication users and test identities.
- Have a separately registered Firebase Web App.
- Have a separate runtime service account and secret bindings.
- Never contain production users, production financial records, production service-account credentials or live TransactPay credentials.

Do not link a billing account or enable paid services as part of this guide. If a selected staging hosting option requires billing, stop and obtain separate approval first.

## 2. Firebase project setup

The selected staging project is `quizare` (project number `326593631852`). Its default Firestore database and Web App have already been created. Do not recreate them.

1. Confirm the Firebase project ID is `quizare`.
2. Confirm the existing (default) Firestore Native database is in europe-west1 (Belgium), with delete protection enabled.
3. Enable the required Authentication providers (Email/Password and Google) and configure only the staging authorized domains.
4. Use the existing Web App `QUIZARE Staging` (App ID `1:326593631852:web:e0347e83b95be08341ea49`) and its public Firebase Web SDK configuration.
5. Keep staging test accounts isolated from production.
6. Add a staging Firebase CLI alias with firebase use --add. Preserve the existing default and production aliases; both currently point to quizare-prod.
7. For every staging rules/index deployment, pass the exact staging project explicitly:

    firebase deploy --only firestore:rules,firestore:indexes --project YOUR_STAGING_PROJECT_ID

Review the target project before executing. Never rely on whichever Firebase alias happens to be active.

## 3. Frontend staging build

The repository now has an explicit staging build mode. It accepts a Firebase project only when:

- VITE_QUIZARE_ENV=staging;
- Vite is building with MODE=staging;
- the project ID is a valid dedicated Firebase project ID;
- the project is neither quizare-prod nor demo-quizare.

Create a local, untracked environment file:

    cp .env.staging.example .env.staging

Replace every placeholder with the registered staging Web App values and the exact HTTPS staging API URL. Then build:

    npm run build:staging

Do not commit the completed .env.staging. Firebase Web SDK values are public client configuration; Firebase Admin credentials and provider secrets are not.

## 4. Backend staging runtime

Use a separate staging runtime and service account. Configure:

- NODE_ENV=staging
- FIREBASE_PROJECT_ID=YOUR_DEDICATED_STAGING_PROJECT_ID
- FIRESTORE_DATABASE_ID=(default)
- CORS_ORIGINS=https://YOUR_STAGING_FRONTEND_HOST (exact HTTPS origin only)
- QUIZARE_ALLOW_PRODUCTION_FIREBASE=false
- QUIZARE_REWARD_CHALLENGES_ENABLED=false until all isolation checks are independently verified
- TRANSACTPAY_MODE=sandbox
- TRANSACTPAY_ENABLED=false until sandbox account eligibility and secret bindings are confirmed

The backend now rejects quizare-prod, demo-quizare, invalid project-ID placeholders and non-HTTPS CORS origins in staging mode.

Create the local template only when needed:

    cp backend/.env.staging.example backend/.env.staging

Do not commit the populated file. Do not store TransactPay keys, encryption material or Firebase Admin service-account JSON in source control, frontend variables, build arguments or chat. Use the staging runtime's approved secret manager. Prefer workload identity / attached service account credentials over downloaded JSON keys.

The staging service account must be reviewed for least privilege. The API's existing administrator workflows may require Firestore access and Firebase Authentication administration; do not grant broad Owner or Editor roles as a shortcut.

## 5. Runtime and network verification

Before enabling Reward Challenges or TransactPay in staging:

- Verify the exact runtime service, service account and Firebase project from the deployed service configuration.
- Verify GET /health/live and GET /health/ready against the staging API URL.
- Confirm readiness reaches the staging Firestore database using the staging runtime identity.
- Confirm browser requests originate only from the staging HTTPS frontend origin.
- Confirm the hosted checkout return URL is HTTPS and belongs to the staging frontend origin.
- Confirm staging test identities and administrator separation.
- Confirm the kill switch can stop new staging challenges without deleting or rewriting already-created test obligations.

The production Cloud Run runbook targets quizare-prod and is not a staging deployment recipe. A Cloud Run staging service requires a separately approved billing/hosting decision, staging service name, region and runtime identity. Do not copy the production deploy command and merely change one environment variable.

## 6. Provider sandbox gate

Before enabling the adapter in staging, obtain written confirmation that the dedicated TransactPay merchant account is a Test/Sandbox account and is enabled for the intended collection, beneficiary enquiry, payout and refund operations. Store the sandbox credentials in the staging secret manager and verify that the configured API base URL is the documented sandbox API host.

Only after all preceding checks are recorded may the staging operator deliberately set:

- QUIZARE_REWARD_CHALLENGES_ENABLED=true
- TRANSACTPAY_ENABLED=true
- TRANSACTPAY_MODE=sandbox

Keep provider webhooks out of the financial state machine; webhook signature verification is not implemented. Never retry an uncertain operation. Follow the funded-winner, no-winner refund and adversarial scenarios in the controlled staging rehearsal.

## 7. Current blockers

The dedicated staging Firebase project (`quizare`), Firestore database and Web App now exist. Remaining blockers include staging Authentication provider configuration, staging API URL/runtime service account, hosting/billing approval and a TransactPay sandbox merchant account. Those are external environment facts and must not be guessed. The .firebaserc production/default aliases remain unchanged.

**Until those facts and approvals are supplied, staging remains unprovisioned, the staging feature flag stays false, TransactPay stays disabled, and production remains NO-GO for public Reward Challenge activation and live money movement.**
