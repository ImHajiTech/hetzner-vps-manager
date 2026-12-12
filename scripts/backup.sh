#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/hetzner-vps-panel}"
ENV_FILE="${ENV_FILE:-/etc/hetzner-vps-panel/.env}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET="${BACKUP_DIR}/hcm-backup-${STAMP}"

mkdir -p "$TARGET"
chmod 700 "$BACKUP_DIR" "$TARGET"

if [[ -f "$ENV_FILE" ]]; then
  cp -p "$ENV_FILE" "$TARGET/.env"
fi

sudo -u postgres pg_dump hetznermgr | gzip > "$TARGET/db.sql.gz"

ARCHIVE="${BACKUP_DIR}/hcm-backup-${STAMP}.tar.gz"
tar -czf "$ARCHIVE" -C "$BACKUP_DIR" "hcm-backup-${STAMP}"
rm -rf "$TARGET"
chmod 600 "$ARCHIVE"

find "$BACKUP_DIR" -maxdepth 1 -name 'hcm-backup-*.tar.gz' -type f -mtime +"$RETENTION_DAYS" -delete
echo "Backup created: $ARCHIVE"
