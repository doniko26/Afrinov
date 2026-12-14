import type { Lang } from '../types';

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export type I18nText = Partial<Record<Lang, string>>;

/** Résout un libellé JSON { fr, en, pt } dans la langue demandée (repli fr puis première valeur). */
export function localize(value: unknown, lang: Lang): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  const obj = value as Record<string, string>;
  return obj[lang] ?? obj.fr ?? obj.en ?? Object.values(obj)[0] ?? '';
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Normalise un numéro au format E.164 : +2246xxxxxxx */
export function normalizePhone(phone: string, dialCode?: string): string {
  let p = phone.replace(/[\s.\-()]/g, '');
  if (p.startsWith('00')) p = `+${p.slice(2)}`;
  if (!p.startsWith('+') && dialCode) p = `${dialCode}${p.replace(/^0+/, '')}`;
  return p;
}

/** Le numéro (au format +…) appartient-il au pays ? Indicatif, puis format local quand le pays en définit un. */
export function phoneMatchesCountry(phone: string, country: { dialCode: string; phoneRegex?: string | null }): boolean {
  if (!/^\+\d{8,15}$/.test(phone) || !phone.startsWith(country.dialCode)) return false;
  if (!country.phoneRegex) return true;
  try {
    return new RegExp(country.phoneRegex).test(phone);
  } catch {
    return true; // expression mal saisie par un administrateur : ne bloque pas les inscriptions
  }
}

/** Masque un téléphone pour l'affichage public : +224 6•• •• •• 45 */
export function maskPhone(phone?: string | null): string | null {
  if (!phone) return null;
  return phone.slice(0, 6) + '•'.repeat(Math.max(phone.length - 8, 0)) + phone.slice(-2);
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Le numéro saisi (+…) est-il celui qui nous a écrit sur WhatsApp ?
 * La Côte d'Ivoire et le Bénin sont passés à 10 chiffres : WhatsApp peut encore connaître l'ancien numéro à 8 chiffres.
 */
export function sameWhatsappNumber(phone: string, whatsappDigits: string): boolean {
  const a = phone.replace(/\D/g, '');
  const b = whatsappDigits.replace(/\D/g, '');
  if (a === b) return Boolean(a);
  const dial = a.slice(0, 3);
  if (dial !== '225' && dial !== '229') return false;
  return b.startsWith(dial) && a.length === 13 && b.length === 11 && a.slice(-8) === b.slice(-8);
}
