import type { Lang } from '@/i18n/types';
import { translate } from '@/i18n';
import type { Money, PriceUnit } from '@/api/types';

const SYMBOLS: Record<string, string> = {
  XOF: 'FCFA', GNF: 'GNF', NGN: '₦', GHS: 'GH₵', CVE: 'Esc', GMD: 'D', LRD: 'L$', SLE: 'Le', MRU: 'UM', EUR: '€', USD: '$',
};
const PREFIX = new Set(['NGN', 'GHS', 'USD', 'LRD']);

/** 1500000 → "1 500 000" (espace fine insécable, lisible sur petit écran). */
export function groupDigits(n: number, decimals = 0): string {
  const fixed = Math.abs(n).toFixed(decimals);
  const [int, dec] = fixed.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${n < 0 ? '-' : ''}${grouped}${dec && Number(dec) !== 0 ? `,${dec}` : ''}`;
}

export function formatMoney(m: Money | null | undefined): string {
  if (!m) return '';
  const sym = SYMBOLS[m.currency] ?? m.currency;
  const decimals = ['EUR', 'USD', 'GHS'].includes(m.currency) && m.amount % 1 !== 0 ? 2 : 0;
  const value = groupDigits(m.amount, decimals);
  const text = PREFIX.has(m.currency) ? `${sym}${value}` : `${value} ${sym}`;
  return m.approximate ? `≈ ${text}` : text;
}

export function formatPrice(lang: Lang, price: Money | null, unit: PriceUnit, display?: Money | null): string {
  if (unit === 'ON_QUOTE') return translate(lang, 'priceUnit.ON_QUOTE');
  if (!price) return translate(lang, 'common.onQuote');
  const suffix = unit === 'TOTAL' ? '' : translate(lang, `priceUnit.${unit}`);
  return `${formatMoney(display ?? price)}${suffix ? ` ${suffix}` : ''}`;
}

/** Prix d'une annonce : pour une demande (« je recherche »), c'est un budget. */
export function formatListingPrice(lang: Lang, type: string, price: Money | null, unit: PriceUnit, display?: Money | null): string {
  if (type !== 'WANTED') return formatPrice(lang, price, unit, display);
  if (!price) return translate(lang, 'listing.budgetOpen');
  return translate(lang, 'listing.budget', { price: formatPrice(lang, price, unit === 'ON_QUOTE' ? 'TOTAL' : unit, display) });
}

export function currencySymbol(code: string): string {
  return SYMBOLS[code] ?? code;
}

export function timeAgo(lang: Lang, iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return translate(lang, 'common.justNow');
  if (diff < 3600) return translate(lang, 'common.minutesAgo', { n: Math.floor(diff / 60) });
  if (diff < 86400) return translate(lang, 'common.hoursAgo', { n: Math.floor(diff / 3600) });
  if (diff < 172800) return translate(lang, 'common.yesterday');
  if (diff < 604800) return translate(lang, 'common.daysAgo', { n: Math.floor(diff / 86400) });
  return formatDate(lang, iso);
}

export function formatDate(lang: Lang, iso?: string | null, withTime = false): string {
  if (!iso) return '';
  const d = new Date(iso);
  const months: Record<Lang, string[]> = {
    fr: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    pt: ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'],
  };
  const base = `${d.getDate()} ${months[lang][d.getMonth()]} ${d.getFullYear()}`;
  if (!withTime) return base;
  return `${base}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function clockTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function initials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : parts[0]?.[1] ?? '')).toUpperCase();
}

export function parseAmount(text: string): number | undefined {
  const clean = text.replace(/[\s ]/g, '').replace(',', '.');
  if (!clean) return undefined;
  const n = Number(clean);
  return Number.isFinite(n) ? n : undefined;
}
