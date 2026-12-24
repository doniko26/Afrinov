import type { Lang } from './types';

const LOCALES: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB', pt: 'pt-PT' };

export function formatDate(value: string | Date | null | undefined, lang: Lang, withTime = false): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  // format JJ/MM/AAAA partout
  const date: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' };
  return new Intl.DateTimeFormat(LOCALES[lang], withTime ? { ...date, hour: '2-digit', minute: '2-digit' } : date).format(d);
}

export function formatNumber(n: number, lang: Lang): string {
  return new Intl.NumberFormat(LOCALES[lang]).format(n);
}

export function formatMoney(amount: number | null | undefined, currency: string, lang: Lang): string {
  if (amount === null || amount === undefined) return '—';
  try {
    return new Intl.NumberFormat(LOCALES[lang], { style: 'currency', currency, maximumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount);
  } catch {
    return `${new Intl.NumberFormat(LOCALES[lang]).format(amount)} ${currency}`;
  }
}

export function relativeTime(value: string | null | undefined, lang: Lang): string {
  if (!value) return '—';
  const diff = (new Date(value).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(LOCALES[lang], { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return formatDate(value, lang);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}
