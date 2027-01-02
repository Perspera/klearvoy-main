#!/usr/bin/env bash
set -euo pipefail

# Klearvoy v2 zero-downtime deployment & rollback script
# Usage:
#   ./ops/deploy.sh server <path-to-klearvoy-server-binary>
#   ./ops/deploy.sh web <path-to-astro-dist-dir>
#   ./ops/deploy.sh rollback-server
#   ./ops/deploy.sh rollback-web [release-id]

APP_DIR="${APP_DIR:-/opt/klearvoy}"
WEB_ROOT="${WEB_ROOT:-/var/www/klearvoy}"
RELEASES_DIR="${WEB_ROOT}/releases"
CURRENT_LINK="${WEB_ROOT}/current"
KEEP_RELEASES="${KEEP_RELEASES:-3}"
SERVICE_NAME="${SERVICE_NAME:-klearvoy-server}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:8090/api/klearvoy/public/readiness}"

mode="${1:-}"
src="${2:-}"

if [[ -z "$mode" ]]; then
  echo "Usage: $0 <server|web|rollback-server|rollback-web> [artifact-or-release-id]" >&2
  exit 1
fi

wait_for_health() {
  for i in $(seq 1 30); do
    if curl -sf "$HEALTH_URL" > /dev/null; then
      echo "Server healthy after ${i}s"
      return 0
    fi
    sleep 1
  done
  return 1
}

case "$mode" in
  server)
    if [[ -z "$src" || ! -f "$src" ]]; then
      echo "Binary not found: ${src:-<empty>}" >&2
      exit 1
    fi
    cur_bin="${APP_DIR}/klearvoy-server"
    prev_bin="${APP_DIR}/klearvoy-server.prev"
    tmp_bin="${APP_DIR}/klearvoy-server.new"
    if [[ -f "$cur_bin" ]]; then
      cp -a "$cur_bin" "$prev_bin"
      echo "Backed up current binary to ${prev_bin}"
    fi
    install -m 0755 "$src" "$tmp_bin"
    mv -f "$tmp_bin" "$cur_bin"
    systemctl restart "$SERVICE_NAME"
    if wait_for_health; then
      exit 0
    fi
    echo "Server health check failed; attempting automatic rollback" >&2
    if [[ -f "$prev_bin" ]]; then
      cp -a "$prev_bin" "$tmp_bin"
      mv -f "$tmp_bin" "$cur_bin"
      systemctl restart "$SERVICE_NAME"
      if wait_for_health; then
        echo "Rolled back to previous binary successfully" >&2
      else
        echo "Automatic rollback also failed health check" >&2
      fi
    fi
    systemctl status "$SERVICE_NAME" --no-pager || true
    exit 1
    ;;

  rollback-server)
    cur_bin="${APP_DIR}/klearvoy-server"
    prev_bin="${APP_DIR}/klearvoy-server.prev"
    tmp_bin="${APP_DIR}/klearvoy-server.new"
    if [[ ! -f "$prev_bin" ]]; then
      echo "Previous binary backup not found: ${prev_bin}" >&2
      exit 1
    fi
    cp -a "$prev_bin" "$tmp_bin"
    mv -f "$tmp_bin" "$cur_bin"
    systemctl restart "$SERVICE_NAME"
    if wait_for_health; then
      echo "Server rollback complete"
      exit 0
    fi
    echo "Server rollback health check failed" >&2
    systemctl status "$SERVICE_NAME" --no-pager || true
    exit 1
    ;;

  web)
    if [[ -z "$src" || ! -d "$src" ]]; then
      echo "Dist directory not found: ${src:-<empty>}" >&2
      exit 1
    fi
    ts="$(date -u +%Y%m%d%H%M%S)"
    release_dir="${RELEASES_DIR}/${ts}"
    mkdir -p "$release_dir"
    cp -a "${src}/." "$release_dir/"
    ln -sfn "$release_dir" "$CURRENT_LINK"
    echo "Switched ${CURRENT_LINK} -> ${release_dir}"

    # Retain latest N releases, never deleting the currently active symlink target
    cur_real="$(readlink -f "$CURRENT_LINK" || true)"
    kept=0
    while IFS= read -r rel_dir; do
      [[ -z "$rel_dir" || ! -d "$rel_dir" ]] && continue
      rel_real="$(readlink -f "$rel_dir" || echo "$rel_dir")"
      if [[ "$rel_real" == "$cur_real" ]]; then
        kept=$((kept + 1))
        continue
      fi
      if [[ "$kept" -lt "$KEEP_RELEASES" ]]; then
        kept=$((kept + 1))
        continue
      fi
      rm -rf "$rel_dir"
    done < <(ls -1dt "${RELEASES_DIR}"/* 2>/dev/null || true)
    echo "Retained latest ${KEEP_RELEASES} releases (active preserved)"
    ;;

  rollback-web)
    target_dir=""
    if [[ -n "$src" ]]; then
      if [[ ! "$src" =~ ^[0-9A-Za-z._-]+$ ]]; then
        echo "Invalid release-id: ${src}" >&2
        exit 1
      fi
      target_dir="${RELEASES_DIR}/${src}"
      if [[ ! -d "$target_dir" ]]; then
        echo "Release directory not found: ${target_dir}" >&2
        exit 1
      fi
    else
      cur_target=""
      if [[ -L "$CURRENT_LINK" || -e "$CURRENT_LINK" ]]; then
        cur_target="$(readlink -f "$CURRENT_LINK" || true)"
      fi
      while IFS= read -r cand; do
        [[ -z "$cand" || ! -d "$cand" ]] && continue
        cand_real="$(readlink -f "$cand" || echo "$cand")"
        if [[ "$cand_real" != "$cur_target" ]]; then
          target_dir="$cand"
          break
        fi
      done < <(ls -1dt "${RELEASES_DIR}"/* 2>/dev/null || true)
      if [[ -z "$target_dir" ]]; then
        echo "No previous release found in ${RELEASES_DIR}" >&2
        exit 1
      fi
    fi
    ln -sfn "$target_dir" "$CURRENT_LINK"
    echo "Rolled back ${CURRENT_LINK} -> ${target_dir}"
    ;;

  *)
    echo "Unknown mode: $mode (expected server, web, rollback-server, or rollback-web)" >&2
    exit 1
    ;;
esac
