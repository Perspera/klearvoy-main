#!/usr/bin/env bash
set -euo pipefail

# Klearvoy v2 isolated backup restore drill script.
# Never touches the live /opt/klearvoy/pb_data directory.
#
# Usage:
#   ./ops/verify-backup-restore.sh <backup.zip> [klearvoy-server-bin]
#   ./ops/verify-backup-restore.sh --latest <backups-dir> [klearvoy-server-bin]

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <backup.zip|--latest <backups-dir>> [klearvoy-server-bin]" >&2
  exit 1
fi

BACKUP_ZIP=""
SERVER_BIN=""

if [[ "$1" == "--latest" ]]; then
  if [[ $# -lt 2 || ! -d "$2" ]]; then
    echo "Usage: $0 --latest <backups-dir> [klearvoy-server-bin]" >&2
    exit 1
  fi
  BACKUP_ZIP="$(ls -1t "$2"/*.zip 2>/dev/null | head -n 1 || true)"
  if [[ -z "$BACKUP_ZIP" || ! -f "$BACKUP_ZIP" ]]; then
    echo "No .zip backups found in $2" >&2
    exit 1
  fi
  SERVER_BIN="${3:-/opt/klearvoy/klearvoy-server}"
else
  BACKUP_ZIP="$1"
  SERVER_BIN="${2:-/opt/klearvoy/klearvoy-server}"
fi

if [[ ! -f "$BACKUP_ZIP" ]]; then
  echo "Backup archive not found: $BACKUP_ZIP" >&2
  exit 1
fi
if [[ ! -x "$SERVER_BIN" ]]; then
  echo "Server binary not executable: $SERVER_BIN" >&2
  exit 1
fi

DRILL_PORT="${DRILL_PORT:-18090}"
TMP_DIR="$(mktemp -d -t klearvoy-restore-drill-XXXXXX)"
PB_PID=""

cleanup() {
  if [[ -n "$PB_PID" ]] && kill -0 "$PB_PID" 2>/dev/null; then
    kill "$PB_PID" 2>/dev/null || true
    wait "$PB_PID" 2>/dev/null || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

echo "Extracting ${BACKUP_ZIP} into isolated dir ${TMP_DIR}..."
unzip -q "$BACKUP_ZIP" -d "$TMP_DIR"

DB_FILE="${TMP_DIR}/data.db"
if [[ ! -f "$DB_FILE" ]]; then
  echo "data.db missing inside backup archive" >&2
  exit 1
fi

if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "sqlite3 CLI is required to verify integrity and isolate drill DB" >&2
  exit 1
fi
integrity="$(sqlite3 "$DB_FILE" "PRAGMA integrity_check;" | head -n 1)"
echo "SQLite integrity_check: ${integrity}"
if [[ "$integrity" != "ok" ]]; then
  echo "Integrity check failed: ${integrity}" >&2
  exit 1
fi
# Ensure isolated drill DB never connects to live S3/OSS, schedules backups, or dispatches real emails.
sqlite3 "$DB_FILE" "UPDATE _params SET value = json_set(value, '$.s3.enabled', json('false'), '$.smtp.enabled', json('false'), '$.backups.s3.enabled', json('false'), '$.backups.cron', '') WHERE id = 'settings';"
sqlite3 "$DB_FILE" "UPDATE system_settings SET value = 'false' WHERE key = 'MAIL_ENABLED';"
enabled_check="$(sqlite3 "$DB_FILE" "SELECT COALESCE(json_extract(value, '$.s3.enabled'),0), COALESCE(json_extract(value, '$.smtp.enabled'),0), COALESCE(json_extract(value, '$.backups.s3.enabled'),0) FROM _params WHERE id = 'settings';")"
echo "Drill DB isolation flags (s3|smtp|backups.s3): ${enabled_check}"
if [[ -n "$enabled_check" && "$enabled_check" != "0|0|0" ]]; then
  echo "Failed to disable live integrations in drill DB: ${enabled_check}" >&2
  exit 1
fi

LOG_FILE="${TMP_DIR}/server.log"
KLEARVOY_DISABLE_CRON=1 "$SERVER_BIN" serve --http="127.0.0.1:${DRILL_PORT}" --dir="$TMP_DIR" >"$LOG_FILE" 2>&1 &
PB_PID=$!

BASE_URL="http://127.0.0.1:${DRILL_PORT}"
healthy=0
for i in $(seq 1 30); do
  if curl -sf "${BASE_URL}/api/klearvoy/public/health" >/dev/null; then
    healthy=1
    echo "Isolated server healthy after ${i}s"
    break
  fi
  sleep 1
done
if [[ "$healthy" -ne 1 ]]; then
  echo "Isolated server failed health check" >&2
  cat "$LOG_FILE" >&2 || true
  exit 1
fi

check_endpoint() {
  local label="$1"
  local path="$2"
  local body
  body="$(curl -sf "${BASE_URL}${path}")"
  if ! printf '%s' "$body" | grep -q '"success":true'; then
    echo "Endpoint ${label} (${path}) did not return success:true" >&2
    exit 1
  fi
  printf '%s' "$body"
}

check_endpoint "dictionaries" "/api/klearvoy/public/dictionaries?lang=en" >/dev/null
prod_json="$(check_endpoint "products" "/api/klearvoy/public/products?page=1&size=1&lang=en")"
cases_json="$(check_endpoint "cases" "/api/klearvoy/public/cases?page=1&size=1&lang=en")"
news_json="$(check_endpoint "news" "/api/klearvoy/public/news?page=1&size=1&lang=en")"

extract_total() {
  printf '%s' "$1" | sed -n 's/.*"total":\([0-9][0-9]*\).*/\1/p' | head -n 1
}

prod_total="$(extract_total "$prod_json")"
cases_total="$(extract_total "$cases_json")"
news_total="$(extract_total "$news_json")"

echo "Restore drill summary:"
echo "  products total : ${prod_total:-0}"
echo "  cases total    : ${cases_total:-0}"
echo "  news total     : ${news_total:-0}"

if [[ "${prod_total:-0}" -le 0 ]]; then
  echo "Restore drill failed: products total is 0" >&2
  exit 1
fi

echo "Restore drill PASSED (temporary directory will be removed automatically)."
