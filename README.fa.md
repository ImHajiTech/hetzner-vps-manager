<div dir="rtl" align="center">

# مدیریت سرورهای ابری هتزنر (Hetzner Cloud VPS Manager)

**پنل تحت وب کامل، چندزبانه و آماده محیط عملیاتی (Production) برای مدیریت سرورهای ابری Hetzner Cloud از طریق API رسمی.**

[English](./README.md) | **فارسی (Persian)** | [Русский (Russian)](./README.ru.md) | [中文 (Chinese)](./README.zh.md)

</div>

---

<div dir="rtl">

## امکانات کلیدی

- **پشتیبانی از ۴ زبان زنده (تعویض آنی):** پشتیبانی کامل از **فارسی (RTL با تقویم شمسی و ارقام فارسی)**، **انگلیسی (LTR)**، **روسی (LTR)** و **چینی ساده‌شده (LTR)**.
- **مانیتورینگ حجم مصرفی و ترافیک (GB / TB):** نمایش دقیق ترافیک خروجی (محاسبه‌شونده)، ورودی (رایگان)، مجموع کل و سقف مجاز ماهانه برای هر سرور و هر حساب، همراه با نوار پیشرفت، هشدار مازاد مصرف و مرتب‌سازی بر اساس بیشترین مصرف.
- **داشبورد لحظه‌ای واقعی:** نمایش آمار سرورهای کل/فعال/خاموش، آدرس‌های IPv4/IPv6، توزیع دیتاسنترها، تسک‌های ساخت و ارتقا، برآورد هزینه ماهانه به تفکیک هر حساب و آخرین رویدادهای امنیتی.
- **ایجاد VPS جدید:** دریافت زنده لوکیشن‌ها، پلن‌ها، قیمت‌ها و ایمیج‌های سیستم‌عامل (از جمله Ubuntu 24.04 / 22.04 / 26.04 در صورت ارائه در API) بدون هاردکد کردن Image ID، به همراه صفحه تایید نهایی و نوار پیشرفت زنده.
- **سیستم کامل ارتقای سرور (Server Upgrade):** مقایسه کنار هم مشخصات و اختلاف هزینه، بررسی سازگاری معماری (`x86`/`arm`)، دیسک و لوکیشن، هشدار غیرقابل‌بازگشت بودن `upgrade_disk` و هشدار دانگرید، خاموش‌سازی ایمن و اجرای رسمی `POST /servers/{id}/actions/change_type`.
- **ریست رمز Root سرور از داخل پنل:** بازنشانی رمز عبور کاربر `root` هر سرور از طریق API رسمی هتزنر و نمایش امن یک‌بارمصرف (بدون ذخیره در دیتابیس یا لاگ).
- **مدیریت چند ادمین و سطوح دسترسی دقیق (RBAC):** تعریف مدیران جدید از داخل پنل، محدودسازی دسترسی به یک یا چند حساب خاص هتزنر و تعیین مجوز جداگانه برای هر عملیات (مثلاً اجازه ریبوت بدون اجازه حذف سرور).
- **مدیریت کامل چرخه سرور:** روشن/خاموش، Shutdown نرم، ریبوت، ریست سخت (با هشدار جدی)، تغییر نام، نصب مجدد سیستم‌عامل (Rebuild)، مدیریت بکاپ خودکار، تاریخچه Actionها و حذف با تایید تایپ دقیق نام سرور.
- **پشتیبانی از چند حساب هتزنر:** مدیریت همزمان چندین پروژه هتزنر با ذخیره رمزنگاری‌شده توکن‌ها توسط **MultiFernet** (همراه با قابلیت چرخش کلید). توکن‌ها هرگز به مرورگر ارسال نمی‌شوند.
- **پیکربندی Cloud-Init و فایروال:** سازنده گرافیکی Cloud-Init اوبونتو (امن‌سازی SSH بدون رمز، UFW، Fail2ban، آپدیت خودکار، Docker و Swap) به همراه اعتبارسنجی YAML، مدیریت کلیدهای عمومی SSH (رد کلیدهای خصوصی) و فایروال با محافظت Anti-Lockout.
- **امنیت سازمانی:** هش رمز عبور با **Argon2id**، احراز هویت دو مرحله‌ای **TOTP 2FA** با کدهای بازیابی یک‌بارمصرف، کوکی نشست `HttpOnly/Secure/SameSite`، محافظت CSRF، محدودیت نرخ ورود و قفل موقت، هدرهای امنیتی و لاگ ممیزی با سانسور خودکار اسرار.

---

## نصب سریع تک‌خطی روی Ubuntu 22.04 / 24.04 LTS

ابتدا رکورد `A` دامنه خود را به IP سرور متصل کنید و سپس با کاربر `root` دستور زیر را اجرا کنید:

</div>

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/ImHajiTech/hetzner-vps-manager/main/install.sh)
```

<div dir="rtl">

اسکریپت نصب به‌صورت خودکار موارد زیر را انجام می‌دهد:
1. ایجاد کاربر اختصاصی غیر root (`hetznermgr`) و تنظیم مجوزهای امن.
2. نصب و پیکربندی PostgreSQL فقط روی `127.0.0.1:5432` و اجرای مایگریشن‌های Alembic.
3. تولید خودکار `SECRET_KEY` و `ENCRYPTION_MASTER_KEYS` در `/etc/hetzner-vps-panel/.env` با مجوز `600`.
4. راه‌اندازی بک‌اند FastAPI (`Gunicorn + UvicornWorker`) روی `127.0.0.1:8000` با سرویس سخت‌سازی‌شده `systemd`.
5. بیلد فرانت‌اند React/TypeScript و راه‌اندازی **Caddy** با گواهی SSL خودکار Let's Encrypt.
6. فعال‌سازی فایروال **UFW** (فقط پورت‌های `22`، `80` و `443`)، **Fail2ban** برای SSH و بکاپ روزانه خودکار.

---

## نصب با Docker Compose

</div>

```bash
git clone https://github.com/ImHajiTech/hetzner-vps-manager.git
cd hetzner-vps-manager
cp .env.example .env
# مقادیر SECRET_KEY، ENCRYPTION_MASTER_KEYS، POSTGRES_PASSWORD و DOMAIN را تنظیم کنید
docker compose up -d --build
docker compose exec backend python3 -m app.cli create-admin
```

<div dir="rtl">

---

## پشتیبان‌گیری، بازیابی و نگهداری

- **تهیه بکاپ دستی:**
</div>

```bash
sudo bash /opt/hetzner-vps-panel/scripts/backup.sh
```

<div dir="rtl">

- **بازیابی از بکاپ:**
</div>

```bash
sudo bash /opt/hetzner-vps-panel/scripts/restore.sh /var/backups/hetzner-vps-panel/hcm-backup-YYYYMMDDTHHMMSSZ.tar.gz
```

<div dir="rtl">

- **اجرای تست‌های بک‌اند و بیلد فرانت‌اند:**
</div>

```bash
cd backend && python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt && pytest -v

cd ../frontend && npm install && npm run build
```

<div dir="rtl">

## مجوز انتشار

تحت مجوز [MIT License](./LICENSE) منتشر شده است.

</div>
