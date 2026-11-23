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
| `CORS_ORIGINS` | Production | Comma-separated exact HTTPS origins allowed to call the API |

Production startup intentionally fails when the Firebase project ID or trusted CORS origins are missing.

## Current endpoints

- `GET /health/live` — process liveness for Cloud Run.
- `GET /health/ready` — process configuration/readiness. Dependency probes will be added with the Firestore repository layer.
- `GET /v1/me` — verifies a Firebase ID token (including revocation check) and returns the caller's verified UID, email verification state and custom role claims.

Protected routes require `Authorization: Bearer <Firebase ID token>`. Never send a Firebase Admin credential or Paystack secret to the browser.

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
  --set-env-vars NODE_ENV=production,FIREBASE_PROJECT_ID=cryptic-ward-440ks,CORS_ORIGINS=https://YOUR_QUIZARE_WEB_ORIGIN \
  --no-allow-unauthenticated
``

The Cloud Run service should be reachable by the browser through an authenticated application gateway or a deliberately public HTTPS endpoint protected by Firebase ID-token verification at the API layer. For the current browser client, configure Cloud Run ingress/access so the frontend can reach the service; do not rely on Cloud Run IAM authentication for end-user browser requests.

5. Store future payment secrets in Secret Manager and expose them to the service only when the Paystack integration is implemented. Do not add secrets to environment files committed to Git.
6. Configure uptime monitoring against `/health/live` and alert on 5xx rates and instance failures.

The command above is a deployment template, not a deployment that has already been performed. No Cloud Run service, service account, billing change, or live payment credential is created by this repository scaffold.
