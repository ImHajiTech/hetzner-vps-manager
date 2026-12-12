import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { LANGUAGES, Language, TRANSLATIONS } from './translations';

const LANG_COOKIE = 'hcm_lang';

function readLangCookie(): Language {
  if (typeof document === 'undefined') return 'fa';
  const m = document.cookie.match(new RegExp('(?:^|; )' + LANG_COOKIE + '=([^;]*)'));
  const val = m ? decodeURIComponent(m[1]) : '';
  if (val === 'fa' || val === 'en' || val === 'ru' || val === 'zh') return val;
  return 'fa';
}

function writeLangCookie(lang: Language) {
  if (typeof document === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${LANG_COOKIE}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

interface I18nContextValue {
  lang: Language;
  dir: 'rtl' | 'ltr';
  isRtl: boolean;
  setLanguage: (lang: Language) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'fa',
  dir: 'rtl',
  isRtl: true,
  setLanguage: () => {},
  t: (k) => k,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => readLangCookie());

  const meta = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];
  const dir = meta.dir;
  const isRtl = dir === 'rtl';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  const setLanguage = useCallback((next: Language) => {
    setLangState(next);
    writeLangCookie(next);
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>): string => {
      let str = TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.en[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          str = str.replace(new RegExp(`\{${k}\}`, 'g'), String(v));
        }
      }
      return str;
    },
    [lang]
  );

  return (
    <I18nContext.Provider value={{ lang, dir, isRtl, setLanguage, t }}>
      {children}
    </I18nContext.Provider>
  );
};

export const useI18n = () => useContext(I18nContext);
