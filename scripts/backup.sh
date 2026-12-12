#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/hetzner-vps-manager}"
ENV_FILE="${ENV_FILE:-/etc/hetzner-vps-manager/.env}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET="${BACKUP_DIR}/hcm-backup-${STAMP}"

mkdir -p "$TARGET"
chmod 700 "$BACKUP_DIR" "$TARGET"

echo "==> Backing up configuration..."
if [[ -f "$ENV_FILE" ]]; then
  cp -p "$ENV_FILE" "$TARGET/.env"
fi

echo "==> Backing up database..."
if command -v docker >/dev/null 2>&1 && docker compose -f /opt/hetzner-vps-manager/docker-compose.yml ps db >/dev/null 2>&1; then
  docker compose -f /opt/hetzner-vps-manager/docker-compose.yml exec -T db pg_dump -U hetznermgr hetznermgr | gzip > "$TARGET/db.sql.gz"
elif command -v pg_dump >/dev/null 2>&1; then
  sudo -u postgres pg_dump hetznermgr | gzip > "$TARGET/db.sql.gz"
elif [[ -f /var/lib/hetzner-vps-manager/hetznermgr.db ]]; then
  cp -p /var/lib/hetzner-vps-manager/hetznermgr.db "$TARGET/hetznermgr.db"
fi

tar -czf "${BACKUP_DIR}/hcm-backup-${STAMP}.tar.gz" -C "$BACKUP_DIR" "hcm-backup-${STAMP}"
rm -rf "$TARGET"
chmod 600 "${BACKUP_DIR}/hcm-backup-${STAMP}.tar.gz"

echo "==> Backup created: ${BACKUP_DIR}/hcm-backup-${STAMP}.tar.gz"
echo "IMPORTANT: Store backups in an encrypted off-server location because .env contains ENCRYPTION_MASTER_KEYS."
