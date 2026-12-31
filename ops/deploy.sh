#!/usr/bin/env bash
set -euo pipefail

# Klearvoy v2 zero-downtime deployment script
# Usage:
#   ./ops/deploy.sh server <path-to-klearvoy-server-binary>
#   ./ops/deploy.sh web <path-to-astro-dist-dir>

APP_DIR="${APP_DIR:-/opt/klearvoy}"
WEB_ROOT="${WEB_ROOT:-/var/www/klearvoy}"
RELEASES_DIR="${WEB_ROOT}/releases"
CURRENT_LINK="${WEB_ROOT}/current"
KEEP_RELEASES="${KEEP_RELEASES:-3}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:8090/api/klearvoy/public/health}"

mode="${1:-}"
src="${2:-}"

if [[ -z "$mode" || -z "$src" ]]; then
  echo "Usage: $0 <server|web> <artifact-path>" >&2
  exit 1
fi

case "$mode" in
  server)
    if [[ ! -f "$src" ]]; then
      echo "Binary not found: $src" >&2
      exit 1
    fi
    tmp_bin="${APP_DIR}/klearvoy-server.new"
    install -m 0755 "$src" "$tmp_bin"
    mv -f "$tmp_bin" "${APP_DIR}/klearvoy-server"
    systemctl restart klearvoy-server
    for i in $(seq 1 30); do
      if curl -sf "$HEALTH_URL" > /dev/null; then
        echo "Server healthy after ${i}s"
        exit 0
      fi
      sleep 1
    done
    echo "Server health check failed" >&2
    systemctl status klearvoy-server --no-pager || true
    exit 1
    ;;

  web)
    if [[ ! -d "$src" ]]; then
      echo "Dist directory not found: $src" >&2
      exit 1
    fi
    ts="$(date -u +%Y%m%d%H%M%S)"
    release_dir="${RELEASES_DIR}/${ts}"
    mkdir -p "$release_dir"
    cp -a "${src}/." "$release_dir/"
    ln -sfn "$release_dir" "$CURRENT_LINK"
    echo "Switched ${CURRENT_LINK} -> ${release_dir}"

    # Retain latest N releases
    ls -1dt "${RELEASES_DIR}"/* 2>/dev/null | tail -n +"$((KEEP_RELEASES + 1))" | xargs -r rm -rf
    echo "Retained latest ${KEEP_RELEASES} releases"
    ;;

  *)
    echo "Unknown mode: $mode (expected server or web)" >&2
    exit 1
    ;;
esac
