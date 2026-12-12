#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: sudo bash /opt/hetzner-vps-panel/scripts/restore.sh /var/backups/hetzner-vps-panel/hcm-backup-XXXX.tar.gz"
  exit 1
fi

ARCHIVE="$1"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

tar -xzf "$ARCHIVE" -C "$TMP_DIR"
INNER="$(find "$TMP_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"

systemctl stop hetzner-vps-panel.service 2>/dev/null || true

if [[ -f "$INNER/.env" ]]; then
  mkdir -p /etc/hetzner-vps-panel
  cp -p "$INNER/.env" /etc/hetzner-vps-panel/.env
  chown hetznermgr:hetznermgr /etc/hetzner-vps-panel/.env
  chmod 600 /etc/hetzner-vps-panel/.env
fi

if [[ -f "$INNER/db.sql.gz" ]]; then
  sudo -u postgres psql -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='hetznermgr' AND pid <> pg_backend_pid();" >/dev/null
  sudo -u postgres psql -c "DROP DATABASE IF EXISTS hetznermgr;"
  sudo -u postgres psql -c "CREATE DATABASE hetznermgr OWNER hetznermgr;"
  gunzip -c "$INNER/db.sql.gz" | sudo -u postgres psql hetznermgr >/dev/null
fi

systemctl start hetzner-vps-panel.service
sleep 2
curl -fsS http://127.0.0.1:8000/api/health && echo ""
echo "Restore completed successfully."
