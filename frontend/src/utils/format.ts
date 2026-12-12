import { Language } from '../i18n/translations';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: string | number, enabled = true): string {
  const s = String(input);
  if (!enabled) return s;
  return s.replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

export function formatNumber(n: number, usePersianDigits = true, decimals?: number): string {
  const formatted = decimals !== undefined ? n.toFixed(decimals) : n.toLocaleString('en-US');
  return toPersianDigits(formatted, usePersianDigits);
}

export function formatEur(amount: number, usePersianDigits = true, decimals = 2): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount).toFixed(decimals);
  return `${sign}€${toPersianDigits(abs, usePersianDigits)}`;
}

export function formatDate(
  iso: string | null | undefined,
  useJalali = true,
  usePersianDigits = true,
  lang: Language = 'fa'
): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  try {
    let locale = 'en-GB';
    if (lang === 'fa') {
      locale = useJalali ? 'fa-IR-u-ca-persian' : 'en-GB';
    } else if (lang === 'ru') {
      locale = 'ru-RU';
    } else if (lang === 'zh') {
      locale = 'zh-CN';
    }
    const str = new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
    if (lang === 'fa' && useJalali) {
      return usePersianDigits
        ? str
        : str.replace(/[۰-۹]/g, (c) => String(PERSIAN_DIGITS.indexOf(c)));
    }
    return lang === 'fa' ? toPersianDigits(str, usePersianDigits) : str;
  } catch {
    return dt.toISOString();
  }
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}


export function formatBytes(bytes: number | null | undefined, usePersianDigits = true): string {
  const val = Number(bytes || 0);
  if (!Number.isFinite(val) || val <= 0) {
    return `${toPersianDigits('0', usePersianDigits)} GB`;
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let unitIdx = 0;
  let num = val;
  while (num >= 1024 && unitIdx < units.length - 1) {
    num /= 1024;
    unitIdx += 1;
  }
  const decimals = unitIdx <= 1 ? 0 : num >= 100 ? 1 : 2;
  return `${toPersianDigits(num.toFixed(decimals), usePersianDigits)} ${units[unitIdx]}`;
}
