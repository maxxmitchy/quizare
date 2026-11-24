# Local frontend environment

The frontend now requires the Firebase Web App configuration at Vite startup/build time. This is intentional: the old committed `firebase-applet-config.json` has been removed so the project has one explicit configuration source.

## Configure a local checkout

From the repository root:

```bash
cp .env.example .env.local
```

Open `.env.local` and replace the placeholders using the **Quizare Web app** configuration from Firebase Console:

1. Open Firebase Console and select `quizare-prod`.
2. Open Project settings → General.
3. Under Your apps, select the registered Web app for QUIZARE (register the app only if no QUIZARE Web app exists).
4. Copy the values from its Firebase SDK configuration into these variables:

```dotenv
VITE_FIREBASE_API_KEY=<the Web app apiKey>
VITE_FIREBASE_AUTH_DOMAIN=quizare-prod.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=quizare-prod
VITE_FIREBASE_STORAGE_BUCKET=quizare-prod.firebasestorage.app
VITE_FIREBASE_APP_ID=<the Web app appId>
```

Use the exact `apiKey` and `appId` shown for that Web app. Do not use a service-account key or Admin SDK credential here. These VITE variables are included in browser code and are public Firebase client configuration, not secrets.

Leave `VITE_QUIZARE_API_URL=` empty for now. The trusted API is not deployed because Cloud Run billing/deployment remains intentionally deferred. With the URL empty, Firebase Authentication and public quiz discovery can be exercised, but trusted API-backed operations (profile provisioning, quiz authoring, registration, review, moderation, community and results) are not available.

Restart the Vite dev server after changing `.env.local`. Then run:

```bash
npm run lint
npm test
npm run lint:rules
npm run test:rules
npm run build
```

Do not commit `.env.local`. The same five `VITE_FIREBASE_*` values must be configured as GitHub Actions repository Variables for a CI production build. Do not add private keys or service-account credentials to VITE variables.
