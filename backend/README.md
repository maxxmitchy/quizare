# QUIZARE API

The trusted server boundary for QUIZARE. This service is designed for Google Cloud Run and uses Firebase Authentication for identity verification and the Firebase Admin SDK for privileged server-side data access.

## Production Firebase target

- **Google Cloud / Firebase project:** `quizare-prod`
- **Project number:** `162299343645`
- **Firestore database:** `(default)`
- **Firestore location:** `europe-west3`

The frontend Firebase web app configuration must point to this same project before authenticated production workflows are enabled. Do not deploy this API against a different project or database.

## Local development

Requirements: Node.js 22 or newer and npm.

```bash
cd backend
npm install
cp .env.example .env
gcloud auth application-default login
npm run dev
```

The API listens on port 8080 by default. The Firebase Admin SDK uses Application Default Credentials. Set `FIREBASE_PROJECT_ID` to a dedicated non-production project before starting. The server now fails fast when this value is missing. Local/non-production processes are blocked from `quizare-prod` unless `QUIZARE_ALLOW_PRODUCTION_FIREBASE=true` is deliberately set. Do not create or commit service-account JSON keys.

## Environment

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | No | `development` locally; Cloud Run sets `production` |
| `PORT` | No | HTTP port; defaults to 8080 |
| `FIREBASE_PROJECT_ID` | Yes | Explicit Firebase project for every backend process; production must be `quizare-prod` |
| `FIRESTORE_DATABASE_ID` | No | Firestore database ID; defaults to `(default)` |
| `QUIZARE_ALLOW_PRODUCTION_FIREBASE` | Local only | Must be `true` to deliberately connect a non-production process to `quizare-prod`; omit/false by default |
| `CORS_ORIGINS` | Production | Comma-separated exact HTTPS origins allowed to call the API |

Production startup intentionally fails when the trusted CORS origins are missing.

## Current endpoints

- `GET /health/live` — process liveness for Cloud Run.
- `GET /health/ready` — process configuration/readiness. Firestore dependency probes remain pending.
- `GET /v1/me` — verifies a Firebase ID token (including revocation check) and returns the caller's verified identity.
- `GET /v1/users/eligible` — lists registered, non-suspended member profiles for independent reviewer/moderator assignment.
- `POST /v1/quizzes` — creates a persistent draft or submits a complete quiz, question pool, protected answer keys, private invitation secret and audit event in one atomic batch.
- `GET /v1/quizzes/mine` — returns quizzes where the caller is creator, appointed reviewer or appointed moderator; question content and answer keys are limited to creator/reviewer roles.
- `GET /v1/quizzes/:quizId` — returns an authorized quiz workspace; answer keys are never returned to ordinary participants or moderators.
- `POST /v1/quizzes/:quizId/submit` — creator submits a saved draft or requested changes after question/key completeness checks.
- `POST /v1/quizzes/:quizId/review` — appointed reviewer records approval or requested changes and question flags.
- `POST /v1/quizzes/:quizId/moderation` — appointed moderator approves and opens registration, rejects, suspends or escalates after reviewer approval.
- `GET /v1/progression/me` — returns the authenticated participant’s trusted progression summary, recent points ledger and earned milestones.
- `/v1/progression/admin/*` — administrator-only ruleset drafts/activation, enable/re-enable/disable, participant ledger inspection and reasoned idempotent adjustments; appointed or platform moderators can process finalized quizzes idempotently. Administrators can also reverse an individual positive quiz award through an append-only compensating ledger entry; this reverses points only and does not rewrite verified quiz counts or milestone history.
- `GET/POST /v1/progression/admin/assessment-periods` — create and inspect draft assessment periods; no standings are calculated until an aggregation formula is approved.

The browser uses `VITE_QUIZARE_API_URL` to reach the service. Set it to `http://localhost:8080` for local API testing or the deployed Cloud Run URL in the frontend build environment. Authenticated quiz creation and governance use this API; unauthenticated demo personas remain local-only.

Protected routes require `Authorization: Bearer <Firebase ID token>`. Never send a Firebase Admin credential or Paystack secret to the browser.

## Initial data setup

Seed the 13 official subject categories once using an authenticated Google Cloud Application Default Credentials session:

```bash
npm run seed:categories
```

The script is restricted to `quizare-prod/(default)`, is idempotent, and does not create users or grant administrator roles. It refuses to run if the environment targets another project or database.

## Quality gates

```bash
npm run typecheck
npm test
npm run build
```

## Cloud Run deployment

Billing and deployment are intentionally deferred. When explicitly authorized:

1. Enable billing for `quizare-prod` and configure billing alerts.
2. Use the existing Firestore location `europe-west3`; deploy Cloud Run in `europe-west3` to keep the API near Firestore.
3. Create a dedicated runtime service account. Grant only the permissions required by the endpoints being deployed; do not use the default broad Editor role.
4. Enable the Cloud Run, Cloud Build and Artifact Registry APIs.
5. Build and deploy from this directory:

```bash
gcloud run deploy quizare-api \
  --source . \
  --project quizare-prod \
  --region europe-west3 \
  --service-account YOUR_RUNTIME_SERVICE_ACCOUNT \
  --set-env-vars NODE_ENV=production,FIREBASE_PROJECT_ID=quizare-prod,FIRESTORE_DATABASE_ID=(default),CORS_ORIGINS=https://YOUR_QUIZARE_WEB_ORIGIN \
  --allow-unauthenticated
```

The service has a public HTTPS endpoint so the browser can reach it. This does not make protected data public: every application route under /v1 must verify a Firebase ID token. Health endpoints intentionally remain public.

6. Store future payment secrets in Secret Manager only when the Paystack integration is implemented.
7. Configure uptime monitoring against `/health/live` and alert on 5xx rates and instance failures.

This is a deployment template, not a completed deployment. No billing upgrade, Cloud Run service, service account, or live payment credential is created by this repository scaffold.