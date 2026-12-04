#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# This launcher is deliberately isolated from every configured Firebase project.
# It clears credentials so Admin SDK calls can only reach the local emulators.
unset GOOGLE_APPLICATION_CREDENTIALS FIREBASE_SERVICE_ACCOUNT_JSON FIREBASE_USE_ADC
unset VITE_QUIZARE_ENV

export NODE_ENV=development
export FIREBASE_PROJECT_ID=demo-quizare
export FIRESTORE_DATABASE_ID="(default)"
export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
export QUIZARE_E2E=true
export CORS_ORIGINS=http://127.0.0.1:3000,http://localhost:3000
export APP_URL=http://127.0.0.1:3000
export UPSHIFT_STORAGE_PROVIDER=firebase
export FIREBASE_STORAGE_BUCKET=local-test.invalid
export UPSHIFT_MALWARE_SCANNER_HOST=""
export UPSHIFT_MALWARE_SCANNER_PORT=3310
export UPSHIFT_MALWARE_SCANNER_TIMEOUT_MS=10000
export TRANSACTPAY_ENABLED=false
export QUIZARE_REWARD_CHALLENGES_ENABLED=false
export COACH_MODEL_API_KEY=""

export VITE_QUIZARE_E2E=true
export VITE_QUIZARE_API_URL=""
export VITE_FIREBASE_API_KEY=demo-api-key
export VITE_FIREBASE_AUTH_DOMAIN=demo-quizare.firebaseapp.com
export VITE_FIREBASE_PROJECT_ID=demo-quizare
export VITE_FIREBASE_STORAGE_BUCKET=local-test.invalid
export VITE_FIREBASE_APP_ID=1:123456789:web:quizare-local-browser
export VITE_FIREBASE_FIRESTORE_DATABASE_ID="(default)"

echo "Starting isolated QUIZARE browser environment."
echo "Firebase project: demo-quizare (local Auth + Firestore emulators only)"
echo "Browser URL: http://127.0.0.1:3000"
echo "Press Ctrl+C to stop the app and emulators."

exec firebase emulators:exec --project demo-quizare --only auth,firestore \
  "npm run dev -- --host 127.0.0.1 --port 3000"
