# QUIZARE Cloud Run Deployment Runbook

## Current deployment decision

- Target Google Cloud project: `quizare-prod` (project number `162299343645`)
- Target region: `europe-west3` (same region as the production Firestore database)
- Cloud Run service name: `quizare-api`
- Container source: `backend/Dockerfile`
- Runtime: Node.js 22
- Port: `8080`
- Billing: **not authorized / not enabled as part of this preparation**
- Deployment status: **BLOCKED until the project is linked to an active Cloud Billing account**

Cloud Run deployment requires billing to be enabled on the user-managed Google Cloud project. Free-tier usage does not remove this prerequisite. Do not link a billing account, enable billing, enable paid services, or deploy a billable resource without the owner's separate approval.

## What is already prepared

- The backend has a production Dockerfile and listens on `0.0.0.0:$PORT`.
- Production configuration enforces `FIREBASE_PROJECT_ID=quizare-prod` and `FIRESTORE_DATABASE_ID=(default)`.
- Production requires at least one explicit trusted origin in `CORS_ORIGINS`.
- Firebase Admin uses Application Default Credentials, so no service-account JSON key belongs in the image or repository.
- The backend exposes `/health/live` and `/health/ready` for liveness/readiness checks.

## Pre-deployment checklist (no billing changes)

1. Confirm `gcloud` is installed and the operator is authenticated:
   ```bash
   gcloud --version
   gcloud auth list
   gcloud config set project quizare-prod
   gcloud config get-value project
   ```
2. Inspect billing status without changing it:
   ```bash
   gcloud beta billing projects describe quizare-prod
   ```
   If `billingEnabled` is false or no billing account is linked, stop here. Do not run deployment or enable-service commands.
3. Confirm the active project is `quizare-prod`, not the legacy `quizare` project.
4. Confirm the final frontend origin(s). The initial Firebase Hosting origin is `https://quizare-prod.web.app`; add any custom domain only after it is configured and verified.
5. Keep Firebase Admin credentials out of source control, frontend variables, and container build arguments.

## Deployment procedure (only after separate billing approval)

Once billing is enabled by the owner and the project is confirmed in good standing:

1. Create a dedicated runtime service account for the API (for example, `quizare-api-runtime@quizare-prod.iam.gserviceaccount.com`). Do not use a downloaded service-account key.
2. Grant the runtime identity the following project roles, and no broader project-owner/editor role:
   - `roles/datastore.user` for the Firestore reads/writes used by the API.
   - `roles/firebaseauth.admin` because the API's protected administrator workflows use Firebase Admin Auth to look up accounts, update disabled state, manage custom claims, and revoke refresh tokens.
   - `roles/serviceusage.serviceUsageConsumer` if required by the project's service-usage/quota configuration.
   Review the effective permissions after deployment; these are server-side permissions and must never be granted to frontend users.
3. Enable the required Cloud Run, Cloud Build, Artifact Registry, and logging APIs only after billing approval.
4. From the repository root, build and deploy the backend source:
   ```bash
   gcloud run deploy quizare-api \
     --source backend \
     --project quizare-prod \
     --region europe-west3 \
     --platform managed \
     --allow-unauthenticated \
     --service-account YOUR_RUNTIME_SERVICE_ACCOUNT \
     --port 8080 \
     --memory 512Mi \
     --cpu 1 \
     --min 0 \
     --max 3 \
     --timeout 60 \
     --set-env-vars NODE_ENV=production,FIREBASE_PROJECT_ID=quizare-prod,FIRESTORE_DATABASE_ID='(default)',FIREBASE_USE_ADC=true,CORS_ORIGINS=YOUR_VERIFIED_FRONTEND_ORIGIN
   ```
   The API is publicly invokable at the transport layer because browser clients call it directly; application routes still enforce Firebase ID-token authentication and authorization. Do not remove those checks.
5. Capture the HTTPS service URL returned by the deployment. Do not guess or hard-code a URL.

The API uses Application Default Credentials on Cloud Run. Set `FIREBASE_USE_ADC=true` explicitly when no `FIREBASE_SERVICE_ACCOUNT_JSON` secret is supplied; production startup intentionally rejects an implicit ADC fallback. Replace `YOUR_VERIFIED_FRONTEND_ORIGIN` with the exact HTTPS origin confirmed for the deployed frontend (the production acceptance record names `https://quizare.ai.studio`, while the earlier example used the Firebase Hosting `web.app` origin). Do not copy a guessed or stale origin into CORS.
6. Set `VITE_QUIZARE_API_URL` to that exact URL in the frontend build environment, rebuild, and deploy Firebase Hosting.
7. Verify `/`, `/health/live`, and `/health/ready`; then run live authentication, authorization, quiz governance, registration, attempt, scoring, and results acceptance tests against production.
8. Review Cloud Run request-based billing, minimum instances set to zero, maximum instances set to three, logs, and budget alerts. These controls reduce idle usage but are not a hard spending cap.

## Stop conditions

- If billing is not enabled, do not deploy.
- If the runtime service account or its least-privilege access is not ready, do not deploy.
- If production CORS origins are unknown, do not deploy.
- If the deployed API URL has not been supplied to the frontend build, do not describe the beta as fully operational.
- Do not enable payment collection or prize disbursement as part of this deployment; the agreed beta remains free-entry.


## Readiness semantics

- `GET /health/live` checks that the HTTP process is serving.
- `GET /health/ready` performs a read-only lookup of `_system/health` using the Cloud Run runtime identity's Firebase Admin Firestore client. The document does not need to exist; the lookup verifies Firestore reachability and read permission without writing data.
- A failed dependency probe returns HTTP 503 with a generic error and does not disclose provider or IAM details.
- The local API test suite injects success/failure probes so it does not require production credentials. A successful local test does not prove production IAM is configured; verify the live endpoint after deployment.
