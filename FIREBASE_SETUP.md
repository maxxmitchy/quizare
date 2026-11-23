# QUIZARE — Firebase Setup & Production Billing

## 1. Authoritative production project

QUIZARE's authoritative Firebase/Google Cloud project is:

- **Project ID:** `quizare-prod`
- **Project number:** `162299343645`
- **Firestore database ID:** `(default)`
- **Firestore location:** `europe-west3`
- **Client config file:** `/firebase-applet-config.json`, loaded by `src/services/firebase.ts`

Do not use the legacy AI Studio project `cryptic-ward-440ks` or its named database for production.

**Migration blocker:** the currently committed `firebase-applet-config.json` still points to the legacy project. It must be replaced with the exact SDK configuration for the existing `Quizare Web` app in `quizare-prod` before enabling real sign-in or publishing. Retrieve it with:

```bash
firebase apps:sdkconfig WEB 1:162299343645:web:87cc35ce224ba15c1c67f4
```

Replace the complete JSON file with that output, preserving the `firestoreDatabaseId` field set to `(default)`. Do not copy an API key, OAuth client ID, or app ID from the legacy project. This configuration is public web-app configuration, not an AI Studio secret.

## 2. Authentication providers

The `quizare-prod` Firebase Authentication project has Email/Password and Google sign-in configured. Before publishing, add the exact AI Studio preview and final hosting domains under **Firebase Console → Authentication → Settings → Authorized domains**. Do not add wildcard domains.

The application requires verified email for trusted competition workflows. Test both Google and Email/Password sign-in, email verification, password reset, and sign-out on the final hosting domain.

## 3. Local project selection

The local Firebase CLI project alias should be:

```bash
firebase use production
firebase projects:list
```

Confirm that `production` resolves to `quizare-prod` before any deploy command. The `.firebaserc` file is local project selection metadata and should not contain credentials.

## 4. Deploy Firestore rules and indexes

After verifying that the checked-out `firebase-applet-config.json` and local Firebase alias both point to `quizare-prod`, deploy:

```bash
firebase deploy --only firestore:rules,firestore:indexes --project quizare-prod
```

Rules and indexes are project/database configuration, not AI Studio Secrets. Never weaken the current default-deny and server-authoritative write boundaries to make a preview work.

## 5. Local trusted API credentials

The backend uses Firebase Admin SDK and Google Application Default Credentials:

```bash
gcloud config set project quizare-prod
gcloud auth application-default login
gcloud auth application-default set-quota-project quizare-prod
```

Do not commit service-account JSON keys or put them in frontend secrets. For Cloud Run, use a dedicated runtime service account with only the required Firestore and Firebase Authentication permissions.

## 6. Official category seed

The trusted API requires approved category records. After confirming ADC points to `quizare-prod`, seed the 13 official categories:

```bash
cd backend
cp .env.example .env
npm install
npm run seed:categories
```

The seed command defaults to `quizare-prod/(default)`. It does not grant administrator privileges.

## 7. Administrator bootstrap

The one-time bootstrap script is deliberately restricted to the approved, verified operator account and the `quizare-prod` project:

```bash
cd backend
npm run admin:bootstrap -- chinedumaduemezia6@gmail.com
```

Run this only after the account exists in Firebase Authentication and its email is verified. It grants the `admin` and `ADMIN` custom claims. The user must refresh their ID token by signing out and back in. Do not change the approved email or project guard without an explicit administrator decision.

## 8. Cloud Run and billing

The trusted API is a separate service from the Vite frontend. AI Studio's frontend preview does not run the Express backend. Authenticated persisted workflows require the backend URL in `VITE_QUIZARE_API_URL`.

Billing and Cloud Run deployment are intentionally deferred. When authorized, deploy the backend in `europe-west3`, set `NODE_ENV=production`, `FIREBASE_PROJECT_ID=quizare-prod`, `FIRESTORE_DATABASE_ID=(default)`, and exact `CORS_ORIGINS`. Then set `VITE_QUIZARE_API_URL` in the frontend build environment to the resulting HTTPS API URL.

No service account, billing upgrade, Cloud Run deployment, or payment credentials are provisioned by these instructions.