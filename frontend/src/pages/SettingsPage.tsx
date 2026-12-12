import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { useSettings } from '../hooks/useSettings';
import { useI18n } from '../i18n/useI18n';
import { LANGUAGES, Language } from '../i18n/translations';

export const SettingsPage: React.FC = () => {
  const { settings, updateSettings } = useSettings();
  const { t, lang, setLanguage } = useI18n();
  const [selectedLang, setSelectedLang] = useState<Language>(settings.language || lang);
  const [jalali, setJalali] = useState(settings.use_jalali_dates);
  const [persianDigits, setPersianDigits] = useState(settings.use_persian_digits);
  const [showGross, setShowGross] = useState(settings.show_gross_prices);
  const [sshCidr, setSshCidr] = useState(settings.default_ssh_allowed_cidr);
  const [refreshSec, setRefreshSec] = useState(settings.auto_refresh_seconds);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSelectedLang(settings.language || lang);
    setJalali(settings.use_jalali_dates);
    setPersianDigits(settings.use_persian_digits);
    setShowGross(settings.show_gross_prices);
    setSshCidr(settings.default_ssh_allowed_cidr);
    setRefreshSec(settings.auto_refresh_seconds);
  }, [settings, lang]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLanguage(selectedLang);
    await updateSettings({
      language: selectedLang,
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
        <h1 className="text-2xl font-bold text-white">{t('settings.title')}</h1>
        <p className="text-xs text-slate-400 mt-1">{t('settings.subtitle')}</p>
      </div>

      {saved && <div className="card p-3.5 border-emerald-500/40 text-xs text-emerald-300">{t('settings.savedMsg')}</div>}

      <form onSubmit={handleSave} className="card p-6 space-y-5 text-sm">
        <div>
          <label className="block text-xs text-slate-300 mb-1.5">{t('settings.languageLabel')}</label>
          <select
            value={selectedLang}
            onChange={(e) => setSelectedLang(e.target.value as Language)}
            className="input-field"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.label} ({l.short})</option>
            ))}
          </select>
        </div>

        <label className="flex items-center justify-between cursor-pointer">
          <span>{t('settings.jalaliLabel')}</span>
          <input type="checkbox" checked={jalali} onChange={(e) => setJalali(e.target.checked)} />
        </label>
        <label className="flex items-center justify-between cursor-pointer">
          <span>{t('settings.persianDigitsLabel')}</span>
          <input type="checkbox" checked={persianDigits} onChange={(e) => setPersianDigits(e.target.checked)} />
        </label>
        <label className="flex items-center justify-between cursor-pointer">
          <span>{t('settings.grossPriceLabel')}</span>
          <input type="checkbox" checked={showGross} onChange={(e) => setShowGross(e.target.checked)} />
        </label>
        <div>
          <label className="block text-xs text-slate-300 mb-1.5">{t('settings.sshCidrLabel')}</label>
          <input value={sshCidr} onChange={(e) => setSshCidr(e.target.value)} placeholder="203.0.113.10/32" className="input-field ltr-tech" />
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1.5">{t('settings.refreshSecLabel')}</label>
          <input type="number" min={0} max={300} value={refreshSec} onChange={(e) => setRefreshSec(Number(e.target.value))} className="input-field ltr-tech" />
        </div>
        <button type="submit" className="btn-primary text-xs"><Save className="w-4 h-4" />{t('settings.saveBtn')}</button>
      </form>
    </div>
  );
};
