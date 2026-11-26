#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="${QUIZARE_GCP_PROJECT_ID:-quizare-prod}"
DATABASE_ID="${QUIZARE_FIRESTORE_DATABASE_ID:-(default)}"
LOCATION="${QUIZARE_FIRESTORE_LOCATION:-europe-west3}"

if ! command -v gcloud >/dev/null 2>&1; then
  echo "ERROR: Google Cloud CLI (gcloud) is required." >&2
  exit 2
fi

ACTIVE_PROJECT="$(gcloud config get-value project 2>/dev/null | tr -d '\r')"
if [[ "$ACTIVE_PROJECT" != "$PROJECT_ID" ]]; then
  echo "ERROR: active gcloud project is '$ACTIVE_PROJECT'; expected '$PROJECT_ID'." >&2
  echo "Select the verified project explicitly, then rerun. This script will not change it." >&2
  exit 2
fi

echo "READ-ONLY QUIZARE production operations inspection"
echo "Project: $PROJECT_ID"
echo "Firestore database: $DATABASE_ID"
echo "Firestore location: $LOCATION"
echo

echo "=== Firestore backup schedules ==="
gcloud firestore backups schedules list --project="$PROJECT_ID" --database="$DATABASE_ID"

echo
echo "=== Firestore backups ==="
gcloud firestore backups list --project="$PROJECT_ID" --location="$LOCATION" \
  --format="table(name,database,state,snapshotTime,expireTime)"

echo
echo "=== Cloud Monitoring uptime checks ==="
gcloud monitoring uptime list-configs --project="$PROJECT_ID" \
  --format="table(displayName,uptimeCheckId,period)"

echo
echo "=== Cloud Monitoring alert policies ==="
gcloud monitoring policies list --project="$PROJECT_ID" \
  --format="table(displayName,enabled)"

echo
echo "=== Cloud Monitoring notification channels ==="
# Notification channel commands are currently exposed on the beta release track
# in some installed Google Cloud CLI distributions.
gcloud beta monitoring channels list --project="$PROJECT_ID" \
  --format="table(displayName,type,enabled)"

echo
echo "Inspection complete. This reports configuration only; it does not test alert delivery or perform a restore."
