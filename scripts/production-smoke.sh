#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${QUIZARE_BASE_URL:-}"
if [[ -z "$BASE_URL" ]]; then
  echo "ERROR: Set QUIZARE_BASE_URL to the verified HTTPS production origin." >&2
  exit 2
fi
BASE_URL="${BASE_URL%/}"
if [[ "$BASE_URL" != https://* ]]; then
  echo "ERROR: Production smoke tests require an HTTPS origin." >&2
  exit 2
fi

TMP_BODY="$(mktemp)"
TMP_HEADERS="$(mktemp)"
trap 'rm -f "$TMP_BODY" "$TMP_HEADERS"' EXIT

request() {
  local label="$1" url="$2" expected="$3"
  local status
  status="$(curl --silent --show-error --output "$TMP_BODY" --write-out '%{http_code}' "$url")"
  if [[ "$status" != "$expected" ]]; then
    echo "FAIL $label: expected HTTP $expected, received $status"
    cat "$TMP_BODY"
    exit 1
  fi
  echo "PASS $label (HTTP $status)"
}

request "frontend/API root" "$BASE_URL/" "200"
request "API liveness" "$BASE_URL/health/live" "200"
grep -q '"status":"ok"' "$TMP_BODY" || { echo "FAIL liveness payload"; exit 1; }

request "Firestore readiness" "$BASE_URL/health/ready" "200"
grep -q '"status":"ready"' "$TMP_BODY" || { echo "FAIL readiness payload"; exit 1; }

if [[ -n "${QUIZARE_SMOKE_ID_TOKEN:-}" ]]; then
  status="$(curl --silent --show-error --output "$TMP_BODY" --write-out '%{http_code}' \
    -H "Authorization: Bearer $QUIZARE_SMOKE_ID_TOKEN" "$BASE_URL/v1/me")"
  if [[ "$status" != "200" ]]; then
    echo "FAIL authenticated profile read: expected HTTP 200, received $status"
    cat "$TMP_BODY"
    exit 1
  fi
  echo "PASS authenticated verified profile read (HTTP 200)"
else
  echo "SKIP authenticated profile read (QUIZARE_SMOKE_ID_TOKEN not supplied)"
fi

if [[ -n "${QUIZARE_SMOKE_ORIGIN:-}" ]]; then
  status="$(curl --silent --show-error --dump-header "$TMP_HEADERS" --output "$TMP_BODY" --write-out '%{http_code}' \
    -X OPTIONS "$BASE_URL/v1/me" \
    -H "Origin: $QUIZARE_SMOKE_ORIGIN" \
    -H 'Access-Control-Request-Method: GET' \
    -H 'Access-Control-Request-Headers: authorization,content-type')"
  if [[ "$status" != "204" && "$status" != "200" ]]; then
    echo "FAIL CORS preflight: expected HTTP 200/204, received $status"
    cat "$TMP_BODY"
    exit 1
  fi
  tr -d '\r' < "$TMP_HEADERS" | grep -Fqi "access-control-allow-origin: $QUIZARE_SMOKE_ORIGIN" || {
    echo "FAIL CORS origin was not explicitly allowed"; exit 1;
  }
  echo "PASS CORS preflight for configured frontend origin (HTTP $status)"
else
  echo "SKIP CORS preflight (QUIZARE_SMOKE_ORIGIN not supplied)"
fi

echo "Smoke checks complete. These read-only checks do not certify authentication workflows or competition lifecycle acceptance."
