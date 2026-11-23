# QUIZARE — Firebase Setup & Production Billing

## 1. Provisioned Project Details

- **Project ID:** `cryptic-ward-440ks`
- **Firestore Database ID:** `ai-studio-64b257f1-93a4-4ac2-a669-878a6d1ddc00`
- **Client Config File:** `/firebase-applet-config.json` (auto-loaded by `src/services/firebase.ts`)

---

## 2. Authentication Providers

### Google Sign-In (Enabled)
Google Sign-In via `signInWithPopup` is preconfigured by Firebase provisioning and works immediately inside the AI Studio preview and hosted environments.

### Email & Password Authentication (Console Step Required)
By default, `ProvisionFirebase` enables Google Login. To activate Email/Password registration, login, and password-recovery emails in production:
1. Open the [Firebase Console](https://console.firebase.google.com/project/cryptic-ward-440ks/authentication/providers).
2. Navigate to **Build → Authentication → Sign-in method**.
3. Click **Add new provider → Email/Password** and toggle **Enable**.
4. Save changes. The QUIZARE Auth Modal already supports Email/Password sign-up, sign-in, and `sendPasswordResetEmail` once enabled, and includes an inline demo-account mode for local evaluation without credentials.

---

## 3. Deploying Security Rules

Security rules live in `/firestore.rules` and are validated with `@firebase/eslint-plugin-security-rules`:

```bash
npm run lint:rules
```

Rules are deployed to the provisioned database via the Firebase deployment workflow.

---

## 4. Required Firestore Composite Indexes

When scaling live queries against Firestore, add these composite indexes in Firebase Console (or `firestore.indexes.json`):

1. `quizzes`: `status` (ASC), `visibility` (ASC), `startTimeMs` (ASC)
2. `quizzes`: `categoryId` (ASC), `status` (ASC), `startTimeMs` (ASC)
3. `quiz_registrations`: `quizId` (ASC), `userId` (ASC)
4. `quiz_registrations`: `userId` (ASC), `registeredAtMs` (DESC)
5. `discussion_comments`: `discussionId` (ASC), `createdAtMs` (ASC)
6. `transactions`: `userId` (ASC), `createdAtMs` (DESC)
7. `audit_logs`: `quizId` (ASC), `createdAtMs` (DESC)

---

## 5. Firebase Spark Plan Limitations & Alternatives

| Requirement | Spark Plan Limitation | QUIZARE Skeleton Mitigation |
| :--- | :--- | :--- |
| Cloud Functions / Webhooks | No outbound networking or server triggers on Spark | Payment provider webhooks (`Paystack`, `Flutterwave`) are abstracted behind `PaymentProviderAdapter` with a Sandbox adapter for dev |
| Firebase Admin SDK | IAM-backed Admin Firestore/Auth unavailable on Google-hosted Starter projects | Client SDK + Zero-Trust `firestore.rules` enforce ownership, validation, and RBAC |
| Scheduled 24h Deadlines | No server cron jobs on Spark | Deterministic deadline math (`startTimeMs - 24h`) enforced in domain logic and Firestore rule time checks (`request.time`) |
| Daily Read/Write Quotas | 50k reads / 20k writes per day on free tier | Minimal list queries, bounded subcollections, and local state caching |


## 6. Production Runtime — Cloud Run

The local/demo skeleton can be evaluated with Firebase's available free-tier services, but the production architecture uses a dedicated Cloud Run API with Firebase Admin SDK. Production server-side Firestore writes, payment webhooks, scheduled jobs and other privileged operations must not be implemented in the browser.

Before deploying production services:

1. Upgrade the Google Cloud/Firebase project to the Blaze plan and configure billing alerts.
2. Confirm the Firestore database location and select a compatible Cloud Run region.
3. Create a dedicated least-privilege Cloud Run runtime service account.
4. Follow [backend/README.md](./backend/README.md) for API configuration and deployment.
5. Keep Paystack secret keys in Secret Manager; never expose them in Vite environment variables or browser code.

No billing upgrade or Cloud Run deployment is performed automatically by this repository.
