#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: sudo bash /opt/hetzner-vps-panel/scripts/update.sh /path/to/new-release.zip"
  exit 1
fi

NEW_ZIP="$1"
APP_DIR="/opt/hetzner-vps-panel"

echo "==> Taking automatic pre-update backup..."
bash "${APP_DIR}/scripts/backup.sh"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
unzip -q "$NEW_ZIP" -d "$TMP_DIR"
SRC_DIR="$(find "$TMP_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"

echo "==> Syncing code (preserving venv, node_modules and .env)..."
rsync -a --exclude='venv' --exclude='node_modules' --exclude='.env' "$SRC_DIR/" "$APP_DIR/"
chown -R hetznermgr:hetznermgr "$APP_DIR"
chmod 750 "$APP_DIR/backend" "$APP_DIR/scripts"
chmod 750 "$APP_DIR/scripts/"*.sh

echo "==> Updating backend dependencies & running Alembic migrations..."
sudo -u hetznermgr "${APP_DIR}/venv/bin/pip" install -r "${APP_DIR}/backend/requirements.txt" -q
sudo -u hetznermgr bash -c '
  set -euo pipefail
  set -a; source /etc/hetzner-vps-panel/.env; set +a
  cd /opt/hetzner-vps-panel/backend
  /opt/hetzner-vps-panel/venv/bin/alembic upgrade head
'

echo "==> Rebuilding frontend..."
sudo -u hetznermgr bash -c '
  set -euo pipefail
  cd /opt/hetzner-vps-panel/frontend
  npm install --silent
  npm run build
'
chmod -R a+rX "${APP_DIR}/frontend/dist"

echo "==> Restarting backend service..."
systemctl restart hetzner-vps-panel.service
sleep 2
curl -fsS http://127.0.0.1:8000/api/health && echo ""
echo "==> Update completed safely."
