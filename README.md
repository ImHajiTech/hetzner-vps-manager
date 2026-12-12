<div align="center">

# Hetzner Cloud VPS Manager

**Production-ready, multilingual web dashboard for managing Hetzner Cloud VPS infrastructure via the official Hetzner Cloud API v1.5**

**English** | [فارسی (Persian)](./README.fa.md) | [Русский (Russian)](./README.ru.md) | [中文 (Chinese)](./README.zh.md)

</div>

---

## Key Features

- **4 Built-in Languages (Instant Switcher):** Full UI support for **Persian (RTL + optional Jalali calendar & Persian digits)**, **English (LTR)**, **Russian (LTR)**, and **Simplified Chinese (LTR)**.
- **Bandwidth & Traffic Monitoring (GB/TB):** Live outgoing, incoming, combined total, and included monthly quota tracking per server and per account with usage progress bars, overage alerts, and traffic sorting.
- **Real-Time Dashboard:** Live server metrics (total, running, stopped), IPv4/IPv6 inventory, datacenter distribution, background provisioning/upgrade tasks, estimated monthly cost breakdown per account, and recent audit activity.
- **Dynamic VPS Provisioning:** Fetches locations, server types, pricing, and OS images (including Ubuntu 24.04 / 22.04 / 26.04 when offered) live from Hetzner API — no hardcoded image IDs. Includes a final confirmation screen and real-time action polling.
- **Official Server Upgrade System:** Side-by-side spec & pricing comparison, architecture/disk/location compatibility checks, irreversible `upgrade_disk` safeguard, downgrade warnings, safe shutdown, official `POST /servers/{id}/actions/change_type` execution, and post-upgrade verification.
- **Reset Server Root Password:** One-click root password reset via Hetzner Cloud API with secure one-time display (never logged or stored).
- **Multi-Admin & Granular RBAC:** Create sub-administrators from the UI, restrict access to specific Hetzner accounts, and assign granular per-action permissions (e.g. prevent server deletion or upgrades).
- **Full Server Lifecycle:** Power on/off, graceful shutdown, soft reboot, hard reset (with warning), rename, OS rebuild, automatic backups toggle, action history, and typed-name confirmation for deletion.
- **Multi-Account Support:** Manage multiple Hetzner Cloud projects with separate API tokens encrypted at rest via **MultiFernet** (with key rotation support). Tokens are never exposed to frontend JavaScript.
- **Cloud-Init & Firewall Security:** Visual Ubuntu Cloud-Init builder (SSH hardening, UFW, Fail2ban, Unattended Upgrades, Docker, Swap) with YAML validation, SSH public key management (rejects private keys), and Hetzner Firewalls with anti-lockout protection.
- **Enterprise Security:** Argon2id password hashing, optional **TOTP 2FA** with one-time recovery codes, `HttpOnly`/`Secure`/`SameSite` session cookies, CSRF protection, login rate limiting & lockout, strict CSP/security headers, idempotency keys, and secret-redacting audit logs.

---

## Quick One-Click Installation (Ubuntu 22.04 / 24.04 LTS)

Run as `root` on a fresh Ubuntu server (point your domain's `A` record to the server IP first for automatic Let's Encrypt HTTPS):

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/ImHajiTech/hetzner-vps-manager/main/install.sh)
```

The installer automatically sets up:
1. Non-root dedicated service user (`hetznermgr`) and hardened permissions.
2. PostgreSQL 16 bound strictly to `127.0.0.1:5432` with Alembic migrations.
3. Auto-generated `SECRET_KEY` and `ENCRYPTION_MASTER_KEYS` stored in `/etc/hetzner-vps-panel/.env` (`chmod 600`).
4. FastAPI backend (`Gunicorn + UvicornWorker`) on `127.0.0.1:8000` via hardened `systemd` unit.
5. Built React/TypeScript frontend served via **Caddy** with automatic Let's Encrypt HTTPS.
6. **UFW** firewall (only ports `22`, `80`, `443` open), **Fail2ban** SSH protection, and daily automated backups at `03:00 UTC`.

---

## Docker Compose Deployment

```bash
git clone https://github.com/ImHajiTech/hetzner-vps-manager.git
cd hetzner-vps-manager
cp .env.example .env
# Edit .env and set SECRET_KEY, ENCRYPTION_MASTER_KEYS, POSTGRES_PASSWORD, DOMAIN
docker compose up -d --build
docker compose exec backend python3 -m app.cli create-admin
```

---

## Backup, Restore & Maintenance

- **Manual Backup:**
  ```bash
  sudo bash /opt/hetzner-vps-panel/scripts/backup.sh
  ```
- **Restore from Backup:**
  ```bash
  sudo bash /opt/hetzner-vps-panel/scripts/restore.sh /var/backups/hetzner-vps-panel/hcm-backup-YYYYMMDDTHHMMSSZ.tar.gz
  ```
- **Rotate Encryption Master Key:** Prepend the new key in `ENCRYPTION_MASTER_KEYS` (`NEW_KEY,OLD_KEY`) and run:
  ```bash
  sudo -u hetznermgr bash -c 'set -a; source /etc/hetzner-vps-panel/.env; set +a; cd /opt/hetzner-vps-panel/backend && /opt/hetzner-vps-panel/venv/bin/python3 -m app.cli rotate-master-key'
  sudo systemctl restart hetzner-vps-panel.service
  ```

---

## Running Tests & Local Build

```bash
# Backend Tests (Pytest + Mocked Hetzner API)
cd backend && python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt && pytest -v

# Frontend Build
cd ../frontend && npm install && npm run build
```

## License

Released under the [MIT License](./LICENSE).
