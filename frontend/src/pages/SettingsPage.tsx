import React, { useState } from 'react';
import { Save } from 'lucide-react';
import { useSettings } from '../hooks/useSettings';

export const SettingsPage: React.FC = () => {
  const { settings, updateSettings } = useSettings();
  const [jalali, setJalali] = useState(settings.use_jalali_dates);
  const [persianDigits, setPersianDigits] = useState(settings.use_persian_digits);
  const [showGross, setShowGross] = useState(settings.show_gross_prices);
  const [sshCidr, setSshCidr] = useState(settings.default_ssh_allowed_cidr);
  const [refreshSec, setRefreshSec] = useState(settings.auto_refresh_seconds);
  const [saved, setSaved] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      use_jalali_dates: jalali,
      use_persian_digits: persianDigits,
      show_gross_prices: showGross,
      default_ssh_allowed_cidr: sshCidr,
      auto_refresh_seconds: Number(refreshSec),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-white">تنظیمات عمومی پنل</h1>
        <p className="text-xs text-slate-400 mt-1">شخصی‌سازی تقویم شمسی، اعداد فارسی و پیش‌فرض‌های شبکه</p>
      </div>

      {saved && <div className="card p-3.5 border-emerald-500/40 text-xs text-emerald-300">تنظیمات با موفقیت ذخیره شد.</div>}

      <form onSubmit={handleSave} className="card p-6 space-y-5 text-sm">
        <label className="flex items-center justify-between cursor-pointer">
          <span>نمایش تاریخ به تقویم شمسی (جلالی)</span>
          <input type="checkbox" checked={jalali} onChange={(e) => setJalali(e.target.checked)} />
        </label>
        <label className="flex items-center justify-between cursor-pointer">
          <span>نمایش اعداد با ارقام فارسی</span>
          <input type="checkbox" checked={persianDigits} onChange={(e) => setPersianDigits(e.target.checked)} />
        </label>
        <label className="flex items-center justify-between cursor-pointer">
          <span>نمایش قیمت‌ها با احتساب مالیات (Gross Price)</span>
          <input type="checkbox" checked={showGross} onChange={(e) => setShowGross(e.target.checked)} />
        </label>
        <div>
          <label className="block text-xs text-slate-300 mb-1.5">رنج IP پیش‌فرض مدیر برای فایروال و SSH (CIDR)</label>
          <input value={sshCidr} onChange={(e) => setSshCidr(e.target.value)} placeholder="مثلاً 203.0.113.10/32" className="input-field ltr-tech" />
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1.5">بازه بروزرسانی خودکار داشبورد (ثانیه — ۰ برای غیرفعال)</label>
          <input type="number" min={0} max={300} value={refreshSec} onChange={(e) => setRefreshSec(Number(e.target.value))} className="input-field ltr-tech" />
        </div>
        <button type="submit" className="btn-primary text-xs"><Save className="w-4 h-4" />ذخیره تنظیمات</button>
      </form>
    </div>
  );
};
