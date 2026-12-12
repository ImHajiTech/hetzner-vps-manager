#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Hetzner Cloud VPS Manager - Ubuntu 22.04 / 24.04 Fresh Installer
# Supports Docker Compose (default) or native Systemd deployment.
# Safe: Never removes unrelated containers, packages, or existing data.
# =============================================================================

APP_USER="hetznermgr"
APP_DIR="/opt/hetzner-vps-manager"
ENV_DIR="/etc/hetzner-vps-manager"
DATA_DIR="/var/lib/hetzner-vps-manager"
LOG_DIR="/var/log/hetzner-vps-manager"
DEPLOY_MODE="${DEPLOY_MODE:-native}"  # native | docker
DOMAIN="${DOMAIN:-}"

if [[ $EUID -ne 0 ]]; then
  echo "Error: Please run this installer as root (sudo bash scripts/install.sh)."
  exit 1
fi

# 1. Verify Ubuntu version
if [[ -f /etc/os-release ]]; then
  # shellcheck disable=SC1091
  source /etc/os-release
  if [[ "${ID:-}" != "ubuntu" ]] || [[ ! "${VERSION_ID:-}" =~ ^(22\.04|24\.04)$ ]]; then
    echo "Warning: Tested primarily on Ubuntu 22.04 / 24.04 LTS (detected: ${PRETTY_NAME:-unknown})."
  fi
fi

echo "==> Installing system dependencies..."
apt-get update -qq
apt-get install -y -qq curl gnupg ca-certificates openssl rsync

# 2. Create dedicated non-root application user
if ! id -u "$APP_USER" >/dev/null 2>&1; then
  useradd --system --create-home --home-dir "$DATA_DIR" --shell /usr/sbin/nologin "$APP_USER"
fi

mkdir -p "$APP_DIR" "$ENV_DIR" "$DATA_DIR" "$LOG_DIR"
SCRIPT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "==> Syncing application files into $APP_DIR (preserving data)..."
rsync -a --exclude='.git' --exclude='node_modules' --exclude='venv' --exclude='.env' "$SCRIPT_ROOT/" "$APP_DIR/"

# 3. Generate secrets if .env does not yet exist
ENV_FILE="$ENV_DIR/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  SECRET_KEY="$(openssl rand -hex 32)"
  FERNET_KEY="$(python3 -c 'import base64, os; print(base64.urlsafe_b64encode(os.urandom(32)).decode())')"
  DB_PASS="$(openssl rand -hex 20)"
  if [[ -n "$DOMAIN" ]]; then
    ALLOWED_ORIGINS="https://${DOMAIN}"
    COOKIE_SECURE="true"
  else
    ALLOWED_ORIGINS="http://localhost"
    COOKIE_SECURE="false"
  fi

  cat > "$ENV_FILE" <<EOF
APP_ENV=production
DEBUG=false
DRY_RUN=false
HOST=127.0.0.1
PORT=8000
WORKERS=2
POSTGRES_DB=hetznermgr
POSTGRES_USER=hetznermgr
POSTGRES_PASSWORD=${DB_PASS}
DATABASE_URL=sqlite:///${DATA_DIR}/hetznermgr.db
SECRET_KEY=${SECRET_KEY}
ENCRYPTION_MASTER_KEYS=${FERNET_KEY}
DOMAIN=${DOMAIN:-:80}
ALLOWED_ORIGINS=${ALLOWED_ORIGINS}
COOKIE_SECURE=${COOKIE_SECURE}
COOKIE_SAMESITE=lax
HETZNER_API_BASE_URL=https://api.hetzner.cloud/v1
EOF
  chmod 600 "$ENV_FILE"
  chown "$APP_USER:$APP_USER" "$ENV_FILE"
  echo "==> Generated new encrypted configuration at $ENV_FILE"
else
  echo "==> Existing $ENV_FILE detected; preserving existing secrets and database config."
fi

chown -R "$APP_USER:$APP_USER" "$APP_DIR" "$DATA_DIR" "$LOG_DIR"

if [[ "$DEPLOY_MODE" == "docker" ]]; then
  echo "==> Configuring Docker Compose deployment..."
  if ! command -v docker >/dev/null 2>&1; then
    curl -fsSL https://get.docker.com | sh
  fi
  cp "$ENV_FILE" "$APP_DIR/.env"
  sed -i "s|^DATABASE_URL=.*|DATABASE_URL=postgresql+psycopg://hetznermgr:$(grep POSTGRES_PASSWORD "$ENV_FILE" | cut -d= -f2)@db:5432/hetznermgr|" "$APP_DIR/.env"
  chmod 600 "$APP_DIR/.env"
  cd "$APP_DIR"
  docker compose up -d --build
  echo "==> Creating initial administrator inside backend container..."
  docker compose exec -it backend python3 -m app.cli create-admin
  echo "==> Verifying service health..."
  sleep 3
  docker compose ps
else
  echo "==> Configuring Native Systemd deployment on Ubuntu 24.04..."
  apt-get install -y -qq python3 python3-venv python3-pip postgresql caddy
  if ! command -v node >/dev/null 2>&1; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y -qq nodejs
  fi

  # Setup PostgreSQL database safely if not already configured
  DB_PASS="$(grep '^POSTGRES_PASSWORD=' "$ENV_FILE" | cut -d= -f2)"
  sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='hetznermgr'" | grep -q 1 ||     sudo -u postgres psql -c "CREATE USER hetznermgr WITH PASSWORD '${DB_PASS}';"
  sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='hetznermgr'" | grep -q 1 ||     sudo -u postgres psql -c "CREATE DATABASE hetznermgr OWNER hetznermgr;"
  sed -i "s|^DATABASE_URL=.*|DATABASE_URL=postgresql+psycopg://hetznermgr:${DB_PASS}@127.0.0.1:5432/hetznermgr|" "$ENV_FILE"

  # Python virtualenv
  sudo -u "$APP_USER" python3 -m venv "$APP_DIR/venv"
  sudo -u "$APP_USER" "$APP_DIR/venv/bin/pip" install --upgrade pip -q
  sudo -u "$APP_USER" "$APP_DIR/venv/bin/pip" install -r "$APP_DIR/backend/requirements.txt" -q

  # Run database migrations
  set -a; source "$ENV_FILE"; set +a
  cd "$APP_DIR/backend"
  sudo -u "$APP_USER" -E "$APP_DIR/venv/bin/alembic" upgrade head

  # Build React frontend
  cd "$APP_DIR/frontend"
  sudo -u "$APP_USER" npm install --silent
  sudo -u "$APP_USER" npm run build

  # Install Systemd unit
  cp "$APP_DIR/deploy/hetzner-vps-manager.service" /etc/systemd/system/hetzner-vps-manager.service
  systemctl daemon-reload
  systemctl enable --now hetzner-vps-manager.service

  # Configure Caddy with automatic Let's Encrypt HTTPS when DOMAIN is provided
  SITE_ADDR="${DOMAIN:-:80}"
  cat > /etc/caddy/Caddyfile <<EOF
${SITE_ADDR} {
    encode zstd gzip
    handle /api/* {
        reverse_proxy 127.0.0.1:8000
    }
    handle {
        root * ${APP_DIR}/frontend/dist
        try_files {path} /index.html
        file_server
    }
}
EOF
  systemctl enable --now caddy
  systemctl reload caddy

  echo "==> Create initial administrator account:"
  cd "$APP_DIR/backend"
  sudo -u "$APP_USER" -E "$APP_DIR/venv/bin/python3" -m app.cli create-admin

  echo "==> Verifying backend health..."
  sleep 2
  curl -fsS http://127.0.0.1:8000/api/health && echo ""
  systemctl status hetzner-vps-manager.service --no-pager -l | head -n 15
fi

echo "==> Installation complete!"
