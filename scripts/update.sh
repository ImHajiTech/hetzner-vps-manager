#!/usr/bin/env bash
set -euo pipefail

# Safe in-place update script: NEVER overwrites .env, database, or user data.
APP_USER="hetznermgr"
APP_DIR="/opt/hetzner-vps-manager"
ENV_FILE="/etc/hetzner-vps-manager/.env"
DEPLOY_MODE="${DEPLOY_MODE:-native}"

if [[ $EUID -ne 0 ]]; then
  echo "Run as root: sudo bash scripts/update.sh"
  exit 1
fi

SCRIPT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
echo "==> Updating code in $APP_DIR (preserving .env and database)..."
rsync -a --exclude='.git' --exclude='node_modules' --exclude='venv' --exclude='.env' "$SCRIPT_ROOT/" "$APP_DIR/"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"

if [[ "$DEPLOY_MODE" == "docker" ]]; then
  cd "$APP_DIR"
  docker compose build backend caddy
  docker compose up -d --no-deps backend caddy
  docker compose ps
else
  set -a; source "$ENV_FILE"; set +a
  sudo -u "$APP_USER" "$APP_DIR/venv/bin/pip" install -r "$APP_DIR/backend/requirements.txt" -q
  cd "$APP_DIR/backend"
  sudo -u "$APP_USER" -E "$APP_DIR/venv/bin/alembic" upgrade head
  cd "$APP_DIR/frontend"
  sudo -u "$APP_USER" npm install --silent
  sudo -u "$APP_USER" npm run build
  systemctl restart hetzner-vps-manager.service
  sleep 2
  curl -fsS http://127.0.0.1:8000/api/health && echo ""
fi

echo "==> Update completed safely."
