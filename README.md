# Hetzner Cloud VPS Manager (مدیریت سرورهای ابری هتزنر)

پنل تحت وب فارسی (RTL) و Production-ready برای مدیریت کامل، ساخت، ارتقا، فایروال، کلید SSH و مانیتورینگ سرورهای **Hetzner Cloud** از طریق API رسمی.

## نصب سریع تک‌خطی روی Ubuntu 22.04 / 24.04 LTS

کافی است دستور زیر را با دسترسی `root` روی سرور تازه اجرا کنید:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/ImHajiTech/hetzner-vps-manager/main/install.sh)
```

در حین نصب فقط **دامنه** (برای دریافت خودکار SSL)، **نام کاربری ادمین** و **رمز عبور** از شما پرسیده می‌شود و کل سیستم (PostgreSQL، Backend، Frontend، Caddy، UFW، Fail2ban و بکاپ خودکار) راه‌اندازی می‌گردد.

---

# Hetzner Cloud VPS Manager (مدیریت سرورهای ابری هتزنر)

یک اپلیکیشن تحت وب کامل و آماده محیط عملیاتی (Production) برای مدیریت سرورهای ابری **Hetzner Cloud** از طریق API رسمی (`https://api.hetzner.cloud/v1`) با رابط کاربری تیره (Dark Navy)، زبان پیش‌فرض فارسی و پشتیبانی کامل از RTL.

## قابلیت‌های کلیدی

- **داشبورد لحظه‌ای واقعی:** آمار سرورهای کل/فعال/خاموش، تعداد IPv4/IPv6، توزیع دیتاسنترها، تسک‌های ساخت و ارتقا، برآورد هزینه ماهانه و تفکیک هزینه به تفکیک حساب.
- **ایجاد VPS جدید:** دریافت زنده لوکیشن‌ها، پلن‌ها و ایمیج‌های سیستم‌عامل (شامل Ubuntu 24.04 / 22.04 / 26.04 در صورت ارائه در API) بدون هاردکد کردن Image ID، صفحه تایید نهایی با برآورد قیمت، و پایش عملیات تا تایید رسمی هتزنر.
- **سیستم کامل ارتقای سرور (Server Upgrade):** مقایسه کنار هم مشخصات فعلی و مقصد، محاسبه اختلاف CPU/RAM/Disk/قیمت، بررسی سازگاری معماری و دیسک و لوکیشن، هشدار غیرقابل‌بازگشت بودن `upgrade_disk` و هشدار دانگرید، خاموش‌سازی امن، اجرای رسمی `POST /servers/{id}/actions/change_type` و پایش تا تکمیل.
- **مدیریت چند حساب هتزنر:** ذخیره رمزنگاری‌شده توکن‌ها با **MultiFernet** (پشتیبانی از Key Rotation)، تست اتصال، فعال/غیرفعال‌سازی و چرخش توکن.
- **مدیریت کلیدهای SSH و فایروال‌ها:** رد کردن کلیدهای خصوصی، سیاست پیش‌فرض محدودسازی SSH به IP مدیر و محافظت در برابر قفل شدن دسترسی (Anti-Lockout).
- **پیکربندی اولیه Cloud-Init اوبونتو:** آپدیت پکیج‌ها، Timezone، امن‌سازی SSH (بدون فعال‌سازی رمز عبور)، UFW، Fail2ban، Unattended Upgrades، Docker و Swap + اعتبارسنجی YAML.
- **امنیت سازمانی:** هش رمز عبور با **Argon2id**، تایید دو مرحله‌ای **TOTP 2FA** با کدهای بازیابی، کوکی نشست `HttpOnly`/`Secure`/`SameSite`، محافظت CSRF، محدودسازی نرخ ورود (Rate Limiting + Lockout)، هدرهای امنیتی و CSP، لاگ ممیزی (Audit Log) با سانسور خودکار اسرار، و کلید Idempotency.

## ساختار پروژه

```text
hetzner-cloud-vps-manager/
├── backend/
│   ├── alembic/                  # مایگریشن‌های دیتابیس
│   ├── app/
│   │   ├── api/                  # روترهای REST API
│   │   ├── core/                 # تنظیمات، دیتابیس و لاگینگ امن
│   │   ├── models/               # مدل‌های SQLAlchemy
│   │   ├── schemas/              # اعتبارسنجی Pydantic
│   │   ├── security/             # Argon2id، MultiFernet، TOTP، CSRF، RateLimit
│   │   ├── services/             # کلاینت رسمی Hetzner، ارتقا، Cloud-init، Audit
│   │   ├── workers/              # اجرای پس‌زمینه و پایش Hetzner Actions
│   │   ├── cli.py                # ساخت ادمین و چرخش کلید رمزنگاری
│   │   └── main.py
│   ├── tests/                    # تست‌های Pytest با Mock Hetzner API
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── components/           # کامپوننت‌های مشترک
│       ├── hooks/                # Auth & Settings Context
│       ├── layouts/              # چیدمان داشبورد RTL
│       ├── pages/                # ۱۲ صفحه کامل اپلیکیشن
│       ├── services/             # کلاینت API با CSRF و Idempotency
│       └── utils/                # فرمت جلالی، ارقام فارسی و ارز یورو
├── deploy/                       # Caddyfile، Nginx و Systemd Service
├── scripts/                      # install.sh، update.sh، backup.sh، restore.sh
├── Dockerfile.backend
├── Dockerfile.frontend
├── docker-compose.yml
└── .env.example
```

## نصب سریع روی Ubuntu 24.04 LTS

### روش ۱: نصب خودکار Native (Systemd + PostgreSQL + Caddy SSL)
```bash
unzip hetzner-cloud-vps-manager.zip
cd hetzner-cloud-vps-manager
sudo DOMAIN=vps.yourdomain.com DEPLOY_MODE=native bash scripts/install.sh
```

### روش ۲: نصب با Docker Compose + Let's Encrypt خودکار
```bash
cp .env.example .env
# مقادیر SECRET_KEY، ENCRYPTION_MASTER_KEYS، POSTGRES_PASSWORD و DOMAIN را تنظیم کنید
docker compose up -d --build
docker compose exec backend python3 -m app.cli create-admin
```

## اجرای تست‌ها و ساخت فرانت‌اند

```bash
# Backend Tests (Pytest + Mocked Hetzner API)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest -v

# Frontend Build (TypeScript + Vite)
cd ../frontend
npm install
npm run build
```

## بروزرسانی و پشتیبان‌گیری

- **بروزرسانی ایمن (بدون پاک کردن داده‌ها یا .env):** `sudo bash scripts/update.sh`
- **پشتیبان‌گیری:** `sudo bash scripts/backup.sh`
- **بازیابی:** `sudo bash scripts/restore.sh /var/backups/hetzner-vps-manager/hcm-backup-XXXX.tar.gz`
- **چرخش کلید رمزنگاری اصلی:** کلید جدید را ابتدای `ENCRYPTION_MASTER_KEYS` قرار دهید (`NEW_KEY,OLD_KEY`) و سپس اجرا کنید:
  `python3 -m app.cli rotate-master-key`
