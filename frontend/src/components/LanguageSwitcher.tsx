import React from 'react';
import { Globe } from 'lucide-react';
import { LANGUAGES, Language } from '../i18n/translations';
import { useI18n } from '../i18n/useI18n';
import { useAuth } from '../hooks/useAuth';
import { useSettings } from '../hooks/useSettings';

export const LanguageSwitcher: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { lang, setLanguage } = useI18n();
  const { admin } = useAuth();
  const { updateSettings } = useSettings();

  const handleChange = async (next: Language) => {
    setLanguage(next);
    if (admin) {
      updateSettings({ language: next }).catch(() => {});
    }
  };

  return (
    <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-navy-800/90 border border-slate-700/80 text-xs">
      <Globe className="w-3.5 h-3.5 text-blue-400 shrink-0" />
      <select
        aria-label="Language"
        value={lang}
        onChange={(e) => handleChange(e.target.value as Language)}
        className="bg-transparent text-slate-200 outline-none cursor-pointer text-xs"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} className="bg-navy-900 text-slate-100">
            {compact ? `${l.short} · ${l.label}` : l.label}
          </option>
        ))}
      </select>
    </div>
  );
};
