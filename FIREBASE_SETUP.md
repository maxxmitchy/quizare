# QUIZARE — Firebase Setup & Production Billing

## 1. Authoritative production project & environment configuration

QUIZARE's authoritative Firebase/Google Cloud project is:

- **Project ID:** `quizare-prod`
- **Project number:** `162299343645`
- **Firestore database ID:** `(default)`
- **Firestore location:** `europe-west3`

Do not use the legacy AI Studio project `cryptic-ward-440ks` or its named database for production.

### Frontend environment variables (`.env.local` / build environment)

`src/services/firebase.ts` loads the public Firebase Web SDK config exclusively through `src/config/firebaseEnv.ts` using Vite environment variables:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN` (`quizare-prod.firebaseapp.com`)
- `VITE_FIREBASE_PROJECT_ID` (`quizare-prod`)
- `VITE_FIREBASE_STORAGE_BUCKET` (`quizare-prod.firebasestorage.app`)
- `VITE_FIREBASE_APP_ID`
- `VITE_QUIZARE_API_URL` (Optional override; leave blank to use same-origin `/v1/*` routes served by AI Studio's full-stack Node.js server)

`vite build` validates these required `VITE_FIREBASE_*` variables at build time and fails if any are missing or left as template placeholders (`.env.example`).

- **Git hygiene:** Keep `.env.example` tracked with placeholders only; `.env` and `.env.local` are ignored in `.gitignore` and must never be committed.
- **Production builds:** Configure real `VITE_FIREBASE_*` values in your build environment; keep `VITE_QUIZARE_API_URL` blank for same-origin full-stack serving.
- **Backend separation:** Keep backend configuration (`FIREBASE_PROJECT_ID=quizare-prod`, `FIRESTORE_DATABASE_ID=(default)`, `FIREBASE_SERVICE_ACCOUNT_JSON` server secret in AI Studio, or ADC locally) strictly server-side. Never expose Firebase Admin credentials, service-account JSON, private keys, or server secrets in `.env`, `.env.local`, GitHub files, or `VITE_*` variables.

---

## 2. Authentication providers & verification action links

The `quizare-prod` Firebase Authentication project has Email/Password and Google sign-in configured. Before publishing, add the exact AI Studio preview and final hosting domains under **Firebase Console → Authentication → Settings → Authorized domains**. Do not add wildcard domains.

The application requires verified email for trusted competition workflows (`sendEmailVerification` in `src/services/QuizareContext.tsx`). Test both Google and Email/Password sign-in, email verification, password reset, and sign-out on the final hosting domain.

### Diagnosing an email verification link with an empty `apiKey=`

Moving `VITE_FIREBASE_API_KEY` into `.env` improves configuration hygiene, but Firebase constructs the emailed verification link (`https://quizare-prod.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=...&apiKey=...`) **server-side in Identity Toolkit**, not in client JavaScript. If an emailed verification link arrives with `&apiKey=` blank:

1. Check **Firebase Console → Authentication → Templates → Email address verification → Customize action URL** and confirm it has not been saved with a custom/malformed URL lacking the standard Firebase query parameters (reset to the default action URL if needed).
2. Check **Google Cloud Console → APIs & Services → Credentials** and **Firebase Console → Project Settings → General** for project `quizare-prod` (`162299343645`) to ensure the Web App (`Quizare Web`) is associated with an active, enabled Browser API key whose API restrictions include **Identity Toolkit API** (and **Token Service API** if restricted).
3. Confirm the built frontend actually received a valid `VITE_FIREBASE_API_KEY` (guaranteed by the `vite build` validation check).

## 3. Local project selection

The local Firebase CLI project alias should be:

```bash
firebase use production
firebase projects:list
```

Confirm that `production` resolves to `quizare-prod` before any deploy command. The `.firebaserc` file is local project selection metadata and should not contain credentials.

## 4. Deploy Firestore rules and indexes

After verifying that your `VITE_FIREBASE_PROJECT_ID` environment variable and local Firebase alias (`.firebaserc`) both point to `quizare-prod`, deploy:

```bash
firebase deploy --only firestore:rules,firestore:indexes --project quizare-prod
```

Rules and indexes are project/database configuration, not AI Studio Secrets. Never weaken the current default-deny and server-authoritative write boundaries to make a preview work.

## 5. Local trusted API credentials

The backend uses Firebase Admin SDK and Google Application Default Credentials. Local/non-production API processes now require an explicit `FIREBASE_PROJECT_ID`; they do not silently default to `quizare-prod`. Prefer a dedicated development Firebase project. To deliberately connect a local process to production, both values must be set explicitly in the server environment:

```bash
FIREBASE_PROJECT_ID=quizare-prod
QUIZARE_ALLOW_PRODUCTION_FIREBASE=true
gcloud config set project quizare-prod
gcloud auth application-default login
gcloud auth application-default set-quota-project quizare-prod
```

Do not put the opt-in in a shared example environment or leave it enabled after the production-data session. Do not commit service-account JSON keys or put them in frontend secrets. For Cloud Run, use a dedicated runtime service account with only the required Firestore and Firebase Authentication permissions.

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

## 8. AI Studio full-stack runtime and Cloud Run notes

AI Studio's Node.js full-stack server (`server.ts`) mounts the trusted Express API (`/health/*`, `/v1/*`) alongside the React frontend (Vite middleware in development, static `dist/` in production) on the same origin.

- **Project selection is explicit:** Set the server-side `FIREBASE_PROJECT_ID` to the intended project. The runtime never infers `quizare-prod` merely because it is running in AI Studio. If the variable is unset, a valid `FIREBASE_SERVICE_ACCOUNT_JSON` may supply its `project_id`; otherwise startup stops with a clear configuration error.
- **Development preview:** Prefer a dedicated non-production Firebase project. Configure its project ID, its matching server-side service-account JSON (or deliberately configured ADC), and matching `VITE_FIREBASE_*` web-app settings. The frontend and backend must target the same project. Do not use the production web-app settings with a development backend or vice versa.
- **Production runtime credential:** For the production deployment, configure `FIREBASE_PROJECT_ID=quizare-prod` and `FIREBASE_SERVICE_ACCOUNT_JSON` for `quizare-server-runtime@quizare-prod.iam.gserviceaccount.com` in the hosting platform's server-side Secrets panel. Do not store service-account JSON in `.env`, `.env.local`, GitHub files, or `VITE_*` variables.
- **Production-data guard:** A non-production process targeting `quizare-prod` remains blocked unless an operator deliberately sets `QUIZARE_ALLOW_PRODUCTION_FIREBASE=true`. Do not set this in shared preview configuration or as a workaround for missing development credentials.
- **Standalone Cloud Run deployment (optional / deferred):** Billing and standalone Cloud Run deployment remain deferred unless separately authorized.

## 9. AI Studio preview and environment verification

The AI Studio preview receives the five public Firebase client variables (`VITE_FIREBASE_*`) for the frontend and `FIREBASE_SERVICE_ACCOUNT_JSON` on the server:

- `VITE_FIREBASE_API_KEY`: the Web API key for the existing `Quizare Web` app in `quizare-prod`
- `VITE_FIREBASE_AUTH_DOMAIN=quizare-prod.firebaseapp.com`
- `VITE_FIREBASE_PROJECT_ID=quizare-prod`
- `VITE_FIREBASE_STORAGE_BUCKET=quizare-prod.firebasestorage.app`
- `VITE_FIREBASE_APP_ID`: the Web App ID for `Quizare Web`

The production application rejects any Firebase project ID other than `quizare-prod` and reports the selected project/database (but never the API key or member email) when public quiz discovery fails. The trusted backend separately requires explicit project selection and blocks local production targeting unless the operator deliberately opts in. Restart the server/preview after changing environment variables.

For local development, copy `.env.example` to `.env.local`, replace the API key and app ID placeholders with the values from Firebase Console → Project settings → General → Your apps → Quizare Web, leave `VITE_QUIZARE_API_URL=` empty for same-origin `/v1/*` requests, and run `npm run dev` (`tsx server.ts`).

Configure the same five `VITE_FIREBASE_*` values as GitHub Actions repository **Variables** (Settings → Secrets and variables → Actions → Variables) so the production-build CI step can validate its environment. These are public client configuration values, not service-account secrets. Never place Firebase Admin credentials or private keys in any `VITE_*` variable.

### Public quiz discovery permission failure

The repository rules intentionally allow the query `where('visibility', '==', 'PUBLIC')` for signed-out and unverified visitors; this does not grant access to private quizzes, question pools, or answer keys. Emulator regression tests cover both signed-out and unverified discovery. If the preview still receives `Missing or insufficient permissions`, compare the logged Firebase project/database with `quizare-prod/(default)`, then deploy the repository rules to the production project only after reviewing the target:

```bash
firebase deploy --only firestore:rules --project quizare-prod
```

Do not weaken the rules or use a different Firebase project to bypass the error. A successful local emulator test does not prove the production rules have been deployed.
