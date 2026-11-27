#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://127.0.0.1:3000}"
COOKIE_JAR="$(mktemp)"
trap 'rm -f "$COOKIE_JAR"' EXIT

check() {
  local name="$1"
  local url="$2"
  local expected="${3:-200}"
  local code
  code=$(curl -s -o /dev/null -w "%{http_code}" "$url")
  if [[ "$code" == "$expected" ]]; then
    echo "PASS: $name ($code)"
  else
    echo "FAIL: $name (got $code, expected $expected)"
    exit 1
  fi
}

check "Landing page /" "$BASE_URL/" 200
check "Login page /login" "$BASE_URL/login" 200
check "Register page /register" "$BASE_URL/register" 200
check "App shell /app" "$BASE_URL/app" 200
check "API health /api/health" "$BASE_URL/api/health" 200
check "API search /api/search" "$BASE_URL/api/search?q=wallet" 200

LOGIN_CODE=$(curl -s -c "$COOKIE_JAR" -o /tmp/fw_login.json -w "%{http_code}" \
  -H "Content-Type: application/json" \
  -H "X-Requested-With: fetch" \
  -d '{"email":"kushagra@medicaps.ac.in","password":"Findwell@123"}' \
  "$BASE_URL/api/auth/login")

if [[ "$LOGIN_CODE" == "200" ]]; then
  echo "PASS: Demo student login (200)"
else
  echo "FAIL: Demo student login ($LOGIN_CODE)"
  exit 1
fi

AUTH_CODE=$(curl -s -b "$COOKIE_JAR" -o /dev/null -w "%{http_code}" "$BASE_URL/api/items/mine")
if [[ "$AUTH_CODE" == "200" ]]; then
  echo "PASS: Authenticated /api/items/mine (200)"
else
  echo "FAIL: Authenticated /api/items/mine ($AUTH_CODE)"
  exit 1
fi

ADMIN_GUARD=$(curl -s -b "$COOKIE_JAR" -o /dev/null -w "%{http_code}" "$BASE_URL/api/admin/stats")
if [[ "$ADMIN_GUARD" == "403" ]]; then
  echo "PASS: Role guard blocks student from /api/admin/stats (403)"
else
  echo "FAIL: Role guard expected 403, got $ADMIN_GUARD"
  exit 1
fi

echo "All smoke checks passed."
