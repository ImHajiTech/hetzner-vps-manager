#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: sudo bash scripts/restore.sh /path/to/hcm-backup-YYYYMMDDTHHMMSSZ.tar.gz"
  exit 1
fi

ARCHIVE="$1"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

tar -xzf "$ARCHIVE" -C "$TMP_DIR"
INNER="$(find "$TMP_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"

if [[ -f "$INNER/.env" ]]; then
  mkdir -p /etc/hetzner-vps-manager
  cp -p "$INNER/.env" /etc/hetzner-vps-manager/.env
  chmod 600 /etc/hetzner-vps-manager/.env
fi

if [[ -f "$INNER/db.sql.gz" ]]; then
  echo "==> Restoring PostgreSQL dump..."
  gunzip -c "$INNER/db.sql.gz" | sudo -u postgres psql hetznermgr
elif [[ -f "$INNER/hetznermgr.db" ]]; then
  echo "==> Restoring SQLite database..."
  cp -p "$INNER/hetznermgr.db" /var/lib/hetzner-vps-manager/hetznermgr.db
fi

systemctl restart hetzner-vps-manager.service 2>/dev/null || true
echo "==> Restore completed."
