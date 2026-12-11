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

export function formatDate(iso: string | null | undefined, useJalali = true, usePersianDigits = true): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  try {
    const locale = useJalali ? 'fa-IR-u-ca-persian' : 'en-GB';
    const str = new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
    return useJalali ? (usePersianDigits ? str : str.replace(/[۰-۹]/g, (c) => String(PERSIAN_DIGITS.indexOf(c)))) : toPersianDigits(str, usePersianDigits);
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
