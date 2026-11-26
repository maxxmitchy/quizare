#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ "${FIREBASE_PROJECT_ID:-demo-quizare}" != "demo-quizare" ]]; then
  echo "ERROR: recovery drill is emulator-only and requires FIREBASE_PROJECT_ID=demo-quizare." >&2
  exit 2
fi
if [[ -n "${GOOGLE_APPLICATION_CREDENTIALS:-}" || -n "${FIREBASE_SERVICE_ACCOUNT_JSON:-}" ]]; then
  echo "ERROR: remove production/service-account credentials before running the emulator recovery drill." >&2
  exit 2
fi
if [[ -n "${FIRESTORE_EMULATOR_HOST:-}" ]]; then
  echo "ERROR: do not run this drill inside an already-running emulator session." >&2
  exit 2
fi

unset GOOGLE_APPLICATION_CREDENTIALS FIREBASE_SERVICE_ACCOUNT_JSON
DRILL_ID="recovery-drill-$(date +%s)-$$"
WORK_DIR="$(mktemp -d)"
EXPORT_DIR="$WORK_DIR/firestore-export"
trap 'rm -rf "$WORK_DIR"' EXIT

echo "Phase 1/2: seed synthetic recovery records and export the Firestore emulator."
FIREBASE_PROJECT_ID=demo-quizare NODE_ENV=test RECOVERY_DRILL_ID="$DRILL_ID" \
  npx firebase-tools emulators:exec --project demo-quizare --only firestore \
  --export-on-exit="$EXPORT_DIR" \
  "cd backend && FIREBASE_PROJECT_ID=demo-quizare NODE_ENV=test RECOVERY_DRILL_ID='$DRILL_ID' npx tsx scripts/recovery-drill.ts seed"

if [[ ! -d "$EXPORT_DIR" ]]; then
  echo "ERROR: emulator export directory was not created." >&2
  exit 1
fi

echo "Phase 2/2: import the export into a fresh emulator and verify cross-collection integrity."
FIREBASE_PROJECT_ID=demo-quizare NODE_ENV=test RECOVERY_DRILL_ID="$DRILL_ID" \
  npx firebase-tools emulators:exec --project demo-quizare --only firestore \
  --import="$EXPORT_DIR" \
  "cd backend && FIREBASE_PROJECT_ID=demo-quizare NODE_ENV=test RECOVERY_DRILL_ID='$DRILL_ID' npx tsx scripts/recovery-drill.ts verify"

echo "PASS emulator export/import recovery drill."
echo "NOTE: this verifies the synthetic emulator recovery path, not a production Cloud Firestore backup or restore."
