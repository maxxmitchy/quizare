# QUIZARE API

The trusted server boundary for QUIZARE. This service is designed for Google Cloud Run and uses Firebase Authentication for identity verification and the Firebase Admin SDK for privileged server-side data access.

## Local development

Requirements: Node.js 22 or newer and npm.

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

The API listens on port 8080 by default. For local Firebase Authentication verification, use a Firebase service-account credential or Application Default Credentials. Do not commit service-account JSON files.

## Environment

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | No | `development` locally; Cloud Run sets `production` |
| `PORT` | No | HTTP port; defaults to 8080 |
| `FIREBASE_PROJECT_ID` | Production | Firebase project ID; must match the app's Firebase project |
| `FIRESTORE_DATABASE_ID` | No | Named Firestore database ID; defaults to the app's configured `ai-studio-64b257f1-93a4-4ac2-a669-878a6d1ddc00` database |
| `CORS_ORIGINS` | Production | Comma-separated exact HTTPS origins allowed to call the API |

Production startup intentionally fails when the Firebase project ID or trusted CORS origins are missing.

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

The browser uses `VITE_QUIZARE_API_URL` to reach the service. Set it to `http://localhost:8080` for local API testing or the deployed Cloud Run URL in the frontend environment. Authenticated quiz creation and governance use this API; unauthenticated demo personas remain local-only.

Protected routes require `Authorization: Bearer <Firebase ID token>`. Never send a Firebase Admin credential or Paystack secret to the browser.

## Initial data setup

Seed the 13 official subject categories once using an authenticated Google Cloud Application Default Credentials session:

```bash
npm run seed:categories
```

The script is idempotent and writes the official category catalog to the configured Firestore project. It does not create users or grant administrator roles.

## Quality gates

```bash
npm run typecheck
npm test
npm run build
```

## Cloud Run deployment

1. Enable billing for the Firebase/Google Cloud project and confirm the Firestore database region before choosing a Cloud Run region.
2. Create a dedicated runtime service account. Grant only the permissions required by the endpoints being deployed; do not use the default broad Editor role.
3. Enable the Cloud Run, Cloud Build and Artifact Registry APIs.
4. Build and deploy from this directory, choosing a Cloud Run region close to the Firestore database:

```bash
gcloud run deploy quizare-api \
  --source . \
  --region YOUR_CLOUD_RUN_REGION \
  --service-account YOUR_RUNTIME_SERVICE_ACCOUNT \
  --set-env-vars NODE_ENV=production,FIREBASE_PROJECT_ID=cryptic-ward-440ks,FIRESTORE_DATABASE_ID=ai-studio-64b257f1-93a4-4ac2-a669-878a6d1ddc00,CORS_ORIGINS=https://YOUR_QUIZARE_WEB_ORIGIN \
  --allow-unauthenticated
``

The service has a public HTTPS endpoint so the browser can reach it. This does not make protected data public: every application route under /v1 must verify a Firebase ID token. Health endpoints intentionally remain public. Do not put sensitive operations on an unprotected route.

5. Store future payment secrets in Secret Manager and expose them to the service only when the Paystack integration is implemented. Do not add secrets to environment files committed to Git.
6. Configure uptime monitoring against `/health/live` and alert on 5xx rates and instance failures.

The command above is a deployment template, not a deployment that has already been performed. No Cloud Run service, service account, billing change, or live payment credential is created by this repository scaffold.
