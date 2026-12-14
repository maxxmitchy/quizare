#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

run() {
  echo
  echo "============================================================"
  echo "RUN: $*"
  echo "============================================================"
  "$@"
}

echo "QUIZARE acceptance sweep"
echo "This runs local checks and emulator-backed tests. It does not deploy or mutate production data."

run npm run lint
run npm test
run npm run lint:rules
run npm run test:rules
run npm run test:storage-rules
run npm run test:authz
run npm run test:recovery-drill
run npm --prefix backend run typecheck
run npm --prefix backend test
run npm run build
run npm run test:e2e:install
run npm run test:e2e:browser
run npm run test:e2e

if command -v terraform >/dev/null 2>&1; then
  run terraform fmt -check -recursive ops/monitoring
  run terraform fmt -check -recursive ops/backup
  run terraform -chdir=ops/monitoring init -backend=false
  run terraform -chdir=ops/monitoring validate
  run terraform -chdir=ops/backup init -backend=false
  run terraform -chdir=ops/backup validate
else
  echo "SKIP Terraform validation: terraform CLI is not installed."
fi

if [[ -n "${QUIZARE_SMOKE_ID_TOKEN:-}" ]]; then
  echo
  echo "Running read-only production smoke checks with the supplied short-lived ID token."
  QUIZARE_BASE_URL="${QUIZARE_BASE_URL:-https://quizare.ai.studio}" npm run smoke:production
else
  echo
  echo "SKIP production authenticated smoke: obtain a fresh ID token with Profile > Developer access."
  echo "Do not paste the token into chat or commit it to Git."
fi

if [[ "${QUIZARE_RUN_GCLOUD_INSPECTION:-false}" == "true" ]]; then
  run npm run ops:inspect-production
else
  echo "SKIP read-only Google Cloud backup/monitoring inspection (set QUIZARE_RUN_GCLOUD_INSPECTION=true when gcloud is configured)."
fi

echo
echo "PASS: all selected QUIZARE acceptance sweep commands completed."
