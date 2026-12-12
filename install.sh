#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Hetzner Cloud VPS Manager — One-Click Production Installer (Ubuntu 22.04/24.04)
# Supports: Persian (FA), English (EN), Russian (RU), Chinese (ZH)
# =============================================================================

REPO_URL="${REPO_URL:-https://github.com/ImHajiTech/hetzner-vps-manager.git}"
APP_USER="hetznermgr"
APP_DIR="/opt/hetzner-vps-panel"
ENV_DIR="/etc/hetzner-vps-panel"
DATA_DIR="/var/lib/hetzner-vps-panel"
LOG_DIR="/var/log/hetzner-vps-panel"
BACKUP_DIR="/var/backups/hetzner-vps-panel"

if [[ $EUID -ne 0 ]]; then
  echo "Error: Please run this installer as root (sudo bash ...)."
  exit 1
fi

echo "============================================================"
echo "   Hetzner Cloud VPS Manager — One-Click Ubuntu Installer"
echo "   Languages: فارسی | English | Русский | 中文"
echo "============================================================"

read -rp "Panel domain (e.g. panel.example.com) [leave empty for HTTP IP-only]: " DOMAIN </dev/tty
read -rp "Initial admin username [default: admin]: " ADMIN_USER </dev/tty
ADMIN_USER="${ADMIN_USER:-admin}"

while true; do
  read -rsp "Initial admin password (min 12 chars): " ADMIN_PASS </dev/tty
  echo ""
  if [[ ${#ADMIN_PASS} -ge 12 ]]; then
    break
  fi
  echo "Password must be at least 12 characters. Please try again."
done

export DEBIAN_FRONTEND=noninteractive
echo "==> [1/7] Installing system packages (Python 3, PostgreSQL, Node.js 20, Caddy, UFW, Fail2ban)..."
apt-get update -qq
apt-get install -y -qq git curl gnupg ca-certificates lsb-release rsync openssl ufw fail2ban   python3 python3-venv python3-pip postgresql postgresql-contrib caddy

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null
  apt-get install -y -qq nodejs
fi

systemctl enable --now postgresql caddy fail2ban

echo "==> [2/7] Configuring UFW firewall and Fail2ban..."
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow 22/tcp comment 'SSH' >/dev/null
ufw allow 80/tcp comment 'HTTP' >/dev/null
ufw allow 443/tcp comment 'HTTPS' >/dev/null
ufw --force enable >/dev/null

cat > /etc/fail2ban/jail.d/sshd-local.conf <<'F2B'
[sshd]
enabled = true
backend = systemd
port = 22
maxretry = 5
findtime = 10m
bantime = 1h
F2B
systemctl restart fail2ban

echo "==> [3/7] Creating non-root service user and syncing repository into $APP_DIR..."
id -u "$APP_USER" >/dev/null 2>&1 ||   useradd --system --create-home --home-dir "$DATA_DIR" --shell /usr/sbin/nologin "$APP_USER"

mkdir -p "$APP_DIR" "$ENV_DIR" "$DATA_DIR" "$LOG_DIR" "$BACKUP_DIR"

TMP_CLONE=$(mktemp -d)
trap 'rm -rf "$TMP_CLONE"' EXIT
git clone --depth 1 "$REPO_URL" "$TMP_CLONE"
rsync -a --exclude='.git' --exclude='venv' --exclude='node_modules' --exclude='.env' "$TMP_CLONE/" "$APP_DIR/"

chown -R "$APP_USER:$APP_USER" "$APP_DIR" "$ENV_DIR" "$DATA_DIR" "$LOG_DIR"
chmod 755 "$APP_DIR"
chmod 750 "$APP_DIR/backend" "$APP_DIR/scripts" "$ENV_DIR" "$DATA_DIR" "$LOG_DIR"

echo "==> [4/7] Configuring PostgreSQL database and encrypted .env..."
ENV_FILE="$ENV_DIR/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  DB_PASS=$(openssl rand -hex 24)
  SECRET_KEY=$(openssl rand -hex 32)
  FERNET_KEY=$(python3 -c 'import base64, os; print(base64.urlsafe_b64encode(os.urandom(32)).decode())')

  sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='hetznermgr'" | grep -q 1     && sudo -u postgres psql -c "ALTER USER hetznermgr WITH PASSWORD '${DB_PASS}';" >/dev/null     || sudo -u postgres psql -c "CREATE USER hetznermgr WITH PASSWORD '${DB_PASS}';" >/dev/null
  sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='hetznermgr'" | grep -q 1     || sudo -u postgres psql -c "CREATE DATABASE hetznermgr OWNER hetznermgr;" >/dev/null
  sudo -u postgres psql -c "REVOKE ALL ON DATABASE hetznermgr FROM PUBLIC;" >/dev/null
  sudo -u postgres psql -d hetznermgr -c "ALTER SCHEMA public OWNER TO hetznermgr;" >/dev/null

  SERVER_IP=$(curl -4 -s https://api.ipify.org || hostname -I | awk '{print $1}')
  if [[ -n "$DOMAIN" ]]; then
    ALLOWED_ORIGINS="https://${DOMAIN}"
    COOKIE_SECURE="true"
  else
    ALLOWED_ORIGINS="http://${SERVER_IP}"
    COOKIE_SECURE="false"
  fi

  cat > "$ENV_FILE" <<ENVEOF
APP_ENV=production
DEBUG=false
DRY_RUN=false
HOST=127.0.0.1
PORT=8000
WORKERS=2
DATABASE_URL=postgresql+psycopg://hetznermgr:${DB_PASS}@127.0.0.1:5432/hetznermgr
SECRET_KEY=${SECRET_KEY}
ENCRYPTION_MASTER_KEYS=${FERNET_KEY}
COOKIE_NAME=hcm_session
CSRF_COOKIE_NAME=hcm_csrf
COOKIE_SECURE=${COOKIE_SECURE}
COOKIE_SAMESITE=lax
SESSION_IDLE_MINUTES=60
SESSION_ABSOLUTE_HOURS=12
LOGIN_RATE_LIMIT_ATTEMPTS=5
LOGIN_RATE_LIMIT_WINDOW_SECONDS=300
LOGIN_LOCKOUT_SECONDS=900
ALLOWED_ORIGINS=${ALLOWED_ORIGINS}
HETZNER_API_BASE_URL=https://api.hetzner.cloud/v1
HETZNER_API_TIMEOUT_SECONDS=30.0
HETZNER_API_MAX_RETRIES=3
HETZNER_ACTION_POLL_INTERVAL_SECONDS=2.0
HETZNER_ACTION_POLL_TIMEOUT_SECONDS=600
ENVEOF
  chown "$APP_USER:$APP_USER" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
fi

echo "==> [5/7] Setting up Python backend, running migrations & creating admin..."
sudo -u "$APP_USER" python3 -m venv "$APP_DIR/venv"
sudo -u "$APP_USER" "$APP_DIR/venv/bin/pip" install --upgrade pip -q
sudo -u "$APP_USER" "$APP_DIR/venv/bin/pip" install -r "$APP_DIR/backend/requirements.txt" -q

sudo -u "$APP_USER" bash -c '
  set -euo pipefail
  set -a; source /etc/hetzner-vps-panel/.env; set +a
  cd /opt/hetzner-vps-panel/backend
  /opt/hetzner-vps-panel/venv/bin/alembic upgrade head
'

sudo -u "$APP_USER" ADMIN_USER="$ADMIN_USER" ADMIN_PASS="$ADMIN_PASS" bash -c '
  set -euo pipefail
  set -a; source /etc/hetzner-vps-panel/.env; set +a
  cd /opt/hetzner-vps-panel/backend
  /opt/hetzner-vps-panel/venv/bin/python3 -m app.cli create-admin     --username "$ADMIN_USER" --password "$ADMIN_PASS" --update-if-exists
'
unset ADMIN_PASS

echo "==> [6/7] Building React frontend..."
sudo -u "$APP_USER" bash -c '
  set -euo pipefail
  cd /opt/hetzner-vps-panel/frontend
  npm install --silent
  npm run build
'
chmod 755 "$APP_DIR/frontend" "$APP_DIR/frontend/dist"
chmod -R a+rX "$APP_DIR/frontend/dist"

echo "==> [7/7] Configuring Systemd service, Caddy HTTPS reverse proxy & daily backups..."
cat > /etc/systemd/system/hetzner-vps-panel.service <<'UNIT'
[Unit]
Description=Hetzner Cloud VPS Manager (FastAPI Backend)
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
Type=simple
User=hetznermgr
Group=hetznermgr
WorkingDirectory=/opt/hetzner-vps-panel/backend
EnvironmentFile=/etc/hetzner-vps-panel/.env
ExecStart=/opt/hetzner-vps-panel/venv/bin/gunicorn app.main:app -k uvicorn.workers.UvicornWorker --bind 127.0.0.1:8000 --workers 2 --timeout 120
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/hetzner-vps-panel /var/log/hetzner-vps-panel

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now hetzner-vps-panel.service

SITE_ADDR="${DOMAIN:-:80}"
cat > /etc/caddy/Caddyfile <<CADDYEOF
${SITE_ADDR} {
	encode zstd gzip
	header -Server

	handle /api/* {
		reverse_proxy 127.0.0.1:8000 {
			header_up X-Real-IP {remote_host}
		}
	}

	handle {
		header {
			Strict-Transport-Security "max-age=63072000; includeSubDomains; preload"
			X-Content-Type-Options "nosniff"
			X-Frame-Options "DENY"
			Referrer-Policy "strict-origin-when-cross-origin"
			Permissions-Policy "camera=(), microphone=(), geolocation=()"
		}
		root * /opt/hetzner-vps-panel/frontend/dist
		try_files {path} /index.html
		file_server
	}
}
CADDYEOF
caddy fmt --overwrite /etc/caddy/Caddyfile
systemctl restart caddy

cat > "$APP_DIR/scripts/backup.sh" <<'BKEOF'
#!/usr/bin/env bash
set -euo pipefail
BACKUP_DIR="/var/backups/hetzner-vps-panel"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET="${BACKUP_DIR}/hcm-backup-${STAMP}"
mkdir -p "$TARGET" && chmod 700 "$BACKUP_DIR" "$TARGET"
cp -p /etc/hetzner-vps-panel/.env "$TARGET/.env"
sudo -u postgres pg_dump hetznermgr | gzip > "$TARGET/db.sql.gz"
tar -czf "${BACKUP_DIR}/hcm-backup-${STAMP}.tar.gz" -C "$BACKUP_DIR" "hcm-backup-${STAMP}"
rm -rf "$TARGET"
chmod 600 "${BACKUP_DIR}/hcm-backup-${STAMP}.tar.gz"
find "$BACKUP_DIR" -maxdepth 1 -name 'hcm-backup-*.tar.gz' -type f -mtime +14 -delete
echo "Backup created: ${BACKUP_DIR}/hcm-backup-${STAMP}.tar.gz"
BKEOF
chmod 750 "$APP_DIR/scripts/backup.sh"
echo "0 3 * * * root /opt/hetzner-vps-panel/scripts/backup.sh >> /var/log/hetzner-vps-panel/backup.log 2>&1" > /etc/cron.d/hetzner-vps-panel-backup

sleep 3
echo ""
echo "============================================================"
echo " Installation Completed Successfully!"
echo " Health Check: $(curl -fsS http://127.0.0.1:8000/api/health)"
if [[ -n "$DOMAIN" ]]; then
  echo " Panel URL:    https://${DOMAIN}"
else
  echo " Panel URL:    http://$(curl -4 -s https://api.ipify.org)"
fi
echo " Admin User:   ${ADMIN_USER}"
echo "============================================================"
