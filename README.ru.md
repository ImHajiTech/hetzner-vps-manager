<div align="center">

# Hetzner Cloud VPS Manager

**Готовая к продакшену мультиязычная веб-панель для управления серверами Hetzner Cloud через официальный Hetzner Cloud API v1.**

[English](./README.md) | [فارسی (Persian)](./README.fa.md) | **Русский (Russian)** | [中文 (Chinese)](./README.zh.md)

</div>

---

## Основные возможности

- **4 встроенных языка (мгновенное переключение):** Полная поддержка **персидского (RTL)**, **английского (LTR)**, **русского (LTR)** и **упрощённого китайского (LTR)**.
- **Дашборд в реальном времени:** Статистика серверов (всего, запущены, выключены), IPv4/IPv6, распределение по дата-центрам, фоновые задачи создания и апгрейда, расчёт ежемесячных расходов по аккаунтам и журнал аудита.
- **Динамическое создание VPS:** Все локации, тарифы, цены и образы ОС (включая Ubuntu 24.04 / 22.04 / 26.04) загружаются напрямую из API Hetzner без захардкоженных ID. Экран подтверждения конфигурации и отслеживание прогресса.
- **Официальная система апгрейда серверов:** Сравнение параметров и цен, проверка совместимости архитектуры (`x86`/`arm`), диска и локации, защита от необратимого `upgrade_disk`, предупреждение при даунгрейде, безопасное выключение и вызов `POST /servers/{id}/actions/change_type`.
- **Полное управление сервером:** Включение/выключение, Shutdown, мягкая перезагрузка, Hard Reset, переименование, переустановка ОС (Rebuild), управление бэкапами, история Hetzner Actions и удаление с подтверждением имени сервера.
- **Мультиаккаунтность:** Поддержка нескольких проектов Hetzner Cloud с хранением токенов в зашифрованном виде (**MultiFernet** + ротация ключей). Токены никогда не передаются в браузер.
- **Cloud-Init и файрволы:** Конструктор Cloud-Init для Ubuntu (усиление SSH, UFW, Fail2ban, автообновления, Docker, Swap) с проверкой YAML, управление публичными SSH-ключами (приватные отклоняются) и файрволы с защитой от потери SSH-доступа.
- **Безопасность корпоративного уровня:** Хеширование паролей **Argon2id**, двухфакторная аутентификация **TOTP 2FA** с резервными кодами, защищённые cookie (`HttpOnly`/`Secure`/`SameSite`), защита от CSRF, ограничение попыток входа (Rate Limiting), заголовки CSP и журнал аудита с автоматическим скрытием секретов.

---

## Быстрая установка одной командой (Ubuntu 22.04 / 24.04 LTS)

Направьте A-запись вашего домена на IP сервера и выполните от имени `root`:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/ImHajiTech/hetzner-vps-manager/main/install.sh)
```

Скрипт автоматически настроит:
1. Отдельного системного пользователя без прав root (`hetznermgr`).
2. PostgreSQL 16 (только на `127.0.0.1:5432`) и миграции Alembic.
3. Генерацию `SECRET_KEY` и `ENCRYPTION_MASTER_KEYS` в `/etc/hetzner-vps-panel/.env` (`chmod 600`).
4. Бэкенд FastAPI (`Gunicorn + UvicornWorker`) на `127.0.0.1:8000` как службу `systemd`.
5. Сборку фронтенда React/TypeScript и проксирование через **Caddy** с автоматическим SSL Let's Encrypt.
6. Файрвол **UFW** (открыты только `22`, `80`, `443`), **Fail2ban** для SSH и ежедневное резервное копирование.

---

## Запуск через Docker Compose

```bash
git clone https://github.com/ImHajiTech/hetzner-vps-manager.git
cd hetzner-vps-manager
cp .env.example .env
# Укажите SECRET_KEY, ENCRYPTION_MASTER_KEYS, POSTGRES_PASSWORD и DOMAIN в .env
docker compose up -d --build
docker compose exec backend python3 -m app.cli create-admin
```

---

## Резервное копирование и восстановление

- **Создать бэкап вручную:**
  ```bash
  sudo bash /opt/hetzner-vps-panel/scripts/backup.sh
  ```
- **Восстановить из бэкапа:**
  ```bash
  sudo bash /opt/hetzner-vps-panel/scripts/restore.sh /var/backups/hetzner-vps-panel/hcm-backup-YYYYMMDDTHHMMSSZ.tar.gz
  ```

## Лицензия

Проект распространяется по лицензии [MIT License](./LICENSE).
