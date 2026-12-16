#!/usr/bin/env bash
set -euo pipefail

# Never allow gcloud to offer or attempt interactive API/service enablement.
# This keeps inventory commands non-interactive and prevents accidental writes.
export CLOUDSDK_CORE_DISABLE_PROMPTS=1

# Read-only inventory for the intended QUIZARE production project.
# Never prints environment-variable values or Secret Manager payloads.

PROJECT_ID="${QUIZARE_GCP_PROJECT_ID:-quizare-prod}"
DATABASE_ID="${QUIZARE_FIRESTORE_DATABASE_ID:-(default)}"
REGION="${QUIZARE_CLOUD_RUN_REGION:-europe-west3}"
SERVICE_NAME="${QUIZARE_CLOUD_RUN_SERVICE:-quizare-api}"

for command_name in gcloud jq; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "ERROR: $command_name is required." >&2
    exit 2
  fi
done

ACTIVE_PROJECT="$(gcloud config get-value project 2>/dev/null | tr -d '\r')"

echo "READ-ONLY QUIZARE runtime inventory"
echo "Target project: $PROJECT_ID"
echo "Active gcloud project (not changed): ${ACTIVE_PROJECT:-unset}"
echo "Cloud Run: $SERVICE_NAME ($REGION)"
echo "Firestore: $DATABASE_ID"
echo "Active gcloud identity:"
gcloud auth list --filter='status:ACTIVE' --format='value(account)'
echo

echo "=== Verify access to the explicitly targeted project ==="
# Every subsequent resource command passes --project explicitly. Do not require
# or mutate the user's global gcloud project selection.
gcloud projects describe "$PROJECT_ID" --quiet \
  --format='yaml(projectId,projectNumber,lifecycleState,parent)'
echo

echo "=== Project identity and lifecycle ==="
gcloud projects describe "$PROJECT_ID" \
  --format='yaml(projectId,projectNumber,lifecycleState,parent)'
echo

echo "=== Billing linkage (read-only) ==="
gcloud beta billing projects describe "$PROJECT_ID" --quiet \
  --format='yaml(projectId,billingAccountName,billingEnabled)'
echo

echo "=== Cloud Run service configuration (no env values) ==="
gcloud run services describe "$SERVICE_NAME" \
  --project="$PROJECT_ID" --region="$REGION" --quiet \
  --format='yaml(metadata.name,status.url,status.latestReadyRevisionName,status.conditions,spec.template.spec.serviceAccountName,spec.template.spec.containers[].ports,spec.template.spec.containers[].resources,spec.template.metadata.annotations)'
echo

echo "=== Cloud Run revision history ==="
gcloud run revisions list --service="$SERVICE_NAME" \
  --project="$PROJECT_ID" --region="$REGION" --quiet \
  --format='table(metadata.name,status.conditions[0].status,metadata.creationTimestamp,spec.serviceAccountName)'
echo

echo "=== Cloud Run environment variable names and Secret Manager references ==="
# Deliberately print names and secret references only, never literal values.
gcloud run services describe "$SERVICE_NAME" \
  --project="$PROJECT_ID" --region="$REGION" \
  --format=json |
  jq -r '.spec.template.spec.containers[]? | .env[]? |
    [(.name // ""), (.valueFrom.secretKeyRef.name // ""), (.valueFrom.secretKeyRef.key // "")] | @tsv' |
  awk 'BEGIN { print "ENV_NAME\tSECRET_NAME\tSECRET_VERSION" } { print }'
echo

echo "=== Project-level role bindings for runtime service account ==="
RUNTIME_ACCOUNT="$(gcloud run services describe "$SERVICE_NAME" \
  --project="$PROJECT_ID" --region="$REGION" \
  --format='value(spec.template.spec.serviceAccountName)')"
if [[ -n "$RUNTIME_ACCOUNT" ]]; then
  echo "Runtime service account: $RUNTIME_ACCOUNT"
  gcloud projects get-iam-policy "$PROJECT_ID" \
    --flatten='bindings[].members' \
    --filter="bindings.members:serviceAccount:$RUNTIME_ACCOUNT" \
    --format='table(bindings.role,bindings.members)'
else
  echo "No explicit runtime service account was returned; inspect the effective default identity and its inherited grants."
fi
echo

echo "=== Firestore database identity and location ==="
gcloud firestore databases describe --database="$DATABASE_ID" \
  --project="$PROJECT_ID" --quiet \
  --format='yaml(name,uid,locationId,type,concurrencyMode,appEngineIntegrationMode,deleteProtectionState)'
echo

echo "=== Firestore composite indexes ==="
gcloud firestore indexes composite list --database="$DATABASE_ID" \
  --project="$PROJECT_ID" \
  --format='table(name,state,queryScope)'
echo

echo "=== Cloud Run domain mappings ==="
gcloud run domain-mappings list --project="$PROJECT_ID" --region="$REGION" \
  --format='table(metadata.name,status.conditions[0].type,status.conditions[0].status,status.url)'
echo

if command -v firebase >/dev/null 2>&1; then
  echo "=== Firebase Hosting sites (site IDs only) ==="
  firebase hosting:sites:list --project="$PROJECT_ID"
else
  echo "Firebase CLI not installed; Hosting site inventory skipped."
fi

echo
echo "Inventory complete. All commands above are read-only."
echo "Project-level role bindings do not include inherited organization/folder grants or every resource-level policy."\necho "This does not prove live HTTP/authentication acceptance, deployed Firestore rules,"
echo "alert delivery, backup restoration, or legal approval."
