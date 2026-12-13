import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ProAvailability, ProCard, ProPriceUnit, ProRequestStatus, ProTargetStatus, ProUrgency } from '@/api/types';
import type { TKey, TParams } from '@/i18n';
import { colors } from '@/theme';
import { formatMoney } from './format';
import type { IconName } from './icons';

type T = (key: TKey, params?: TParams) => string;

/** Icône d'un métier : si l'administration saisit un nom inconnu, on retombe sur une icône neutre. */
export function tradeIcon(name?: string | null): IconName {
  const glyphs = MaterialCommunityIcons.glyphMap as Record<string, number>;
  return (name && glyphs[name] ? name : 'hammer-wrench') as IconName;
}

/** « Dès 5 000 FCFA par jour » / « Sur devis ». */
export function proPrice(t: T, price: ProCard['price']): string {
  if (price.unit === 'QUOTE' || !price.from) return t('pros.priceUnit.QUOTE');
  const unit = t(`pros.priceUnit.${price.unit}` as TKey);
  return `${t('pros.priceFrom', { price: formatMoney({ amount: price.from, currency: price.currency }) })} ${unit}`;
}

/** Délai moyen de réponse lisible : 12 min, 3 h, 2 j. */
export function responseTimeLabel(t: T, minutes: number | null | undefined): string | null {
  if (minutes === null || minutes === undefined) return null;
  if (minutes < 60) return t('pros.minutes', { n: Math.max(1, Math.round(minutes)) });
  if (minutes < 1440) return t('pros.hours', { n: Math.round(minutes / 60) });
  return t('pros.days', { n: Math.round(minutes / 1440) });
}

export const AVAILABILITY_TONE: Record<ProAvailability, { fg: string; bg: string }> = {
  AVAILABLE_NOW: { fg: colors.successDark, bg: colors.successSoft },
  THIS_WEEK: { fg: '#B07A0D', bg: colors.warningSoft },
  BUSY: { fg: colors.dangerDark, bg: colors.dangerSoft },
};

export const URGENCY_TONE: Record<ProUrgency, { fg: string; bg: string; icon: IconName }> = {
  URGENT: { fg: colors.dangerDark, bg: colors.dangerSoft, icon: 'lightning-bolt' },
  THIS_WEEK: { fg: '#B07A0D', bg: colors.warningSoft, icon: 'calendar-week' },
  FLEXIBLE: { fg: colors.primaryDark, bg: colors.primarySoft, icon: 'calendar-blank-outline' },
};

export const TARGET_TONE: Record<ProTargetStatus, { fg: string; bg: string; icon: IconName }> = {
  SENT: { fg: colors.inkSoft, bg: colors.blob, icon: 'send-outline' },
  VIEWED: { fg: colors.primaryDark, bg: colors.primarySoft, icon: 'eye-outline' },
  ACCEPTED: { fg: colors.successDark, bg: colors.successSoft, icon: 'check-circle-outline' },
  QUOTED: { fg: colors.successDark, bg: colors.successSoft, icon: 'file-document-outline' },
  DECLINED: { fg: colors.dangerDark, bg: colors.dangerSoft, icon: 'close-circle-outline' },
  HIRED: { fg: colors.white, bg: colors.success, icon: 'handshake-outline' },
  NOT_RETAINED: { fg: colors.inkSoft, bg: colors.blob, icon: 'minus-circle-outline' },
  EXPIRED: { fg: colors.inkSoft, bg: colors.blob, icon: 'clock-outline' },
  WITHDRAWN: { fg: colors.inkSoft, bg: colors.blob, icon: 'undo-variant' },
};

export const REQUEST_TONE: Record<ProRequestStatus, { fg: string; bg: string }> = {
  OPEN: { fg: colors.primaryDark, bg: colors.primarySoft },
  HIRED: { fg: colors.successDark, bg: colors.successSoft },
  CANCELLED: { fg: colors.inkSoft, bg: colors.blob },
  EXPIRED: { fg: colors.inkSoft, bg: colors.blob },
};

/** Réponses positives : l'artisan est disponible ou a chiffré. */
export const isPositive = (s: ProTargetStatus) => s === 'ACCEPTED' || s === 'QUOTED' || s === 'HIRED';
/** Statuts pour lesquels le client peut encore retenir l'artisan. */
export const canHireTarget = (s: ProTargetStatus) => s === 'ACCEPTED' || s === 'QUOTED';

/** Numéro WhatsApp → lien wa.me (chiffres uniquement). */
export function whatsappUrl(number: string, text?: string): string {
  const digits = number.replace(/[^\d]/g, '');
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

/** Ajoute ou retire un élément d'une liste (sélection multiple), avec plafond. */
export function toggleInList<T>(list: T[], item: T, max = Infinity): T[] {
  if (list.includes(item)) return list.filter((x) => x !== item);
  return list.length >= max ? list : [...list, item];
}
