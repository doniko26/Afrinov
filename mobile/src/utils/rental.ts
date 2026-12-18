import type { Lang } from '@/i18n/types';
import { formatMoney } from './format';

/** Dates de location : chaînes « AAAA-MM-JJ » (jour local), comparables telles quelles. Affichage JJ/MM/AAAA. */
const pad = (n: number) => String(n).padStart(2, '0');
export const toIso = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = (): string => toIso(new Date());
const fromIso = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0); // midi : insensible aux changements d'heure
};
export const addDaysIso = (iso: string, n: number): string => {
  const d = fromIso(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
};
export const diffDays = (a: string, b: string): number => Math.round((fromIso(b).getTime() - fromIso(a).getTime()) / 86_400_000);
/** « 2026-12-24 » → « 24/12/2026 » */
export const fmtDay = (iso: string): string => (iso ? iso.split('-').reverse().join('/') : '');

export const MONTHS: Record<Lang, string[]> = {
  fr: ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  pt: ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'],
};
/** Semaine commençant le lundi. */
export const WEEKDAYS: Record<Lang, string[]> = {
  fr: ['L', 'M', 'M', 'J', 'V', 'S', 'D'],
  en: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
  pt: ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'],
};

export interface DayRange {
  start: string;
  end: string;
}
/** Nuit déjà prise : « du jour de remise inclus au jour de restitution exclu ». */
export const isBusyNight = (day: string, busy: DayRange[]): boolean => busy.some((b) => day >= b.start && day < b.end);
/** La période [start, end) ne touche aucune période prise (remise le jour de la restitution d'un autre : autorisée). */
export const rangeFree = (start: string, end: string, busy: DayRange[]): boolean => !busy.some((b) => start < b.end && b.start < end);

export interface Quote {
  days: number;
  months: number;
  weeks: number;
  extraDays: number;
  total: number;
}

/**
 * Meilleur prix pour `days` jours (mois de 30 j, semaine de 7 j) : même calcul que le serveur, pour l'aperçu des tarifs du propriétaire.
 * Le serveur reste la référence au moment de la réservation.
 */
export function quoteRental(days: number, perDay: number, perWeek?: number | null, perMonth?: number | null): Quote {
  const cents = (n: number) => Math.round(n * 100);
  const best: number[] = new Array(days + 1).fill(0);
  const pick: ('d' | 'w' | 'm')[] = new Array(days + 1).fill('d');
  for (let i = 1; i <= days; i++) {
    let cost = best[i - 1] + cents(perDay);
    let how: 'd' | 'w' | 'm' = 'd';
    if (perWeek && perWeek > 0) {
      const c = best[Math.max(0, i - 7)] + cents(perWeek);
      if (c < cost) {
        cost = c;
        how = 'w';
      }
    }
    if (perMonth && perMonth > 0) {
      const c = best[Math.max(0, i - 30)] + cents(perMonth);
      if (c < cost) {
        cost = c;
        how = 'm';
      }
    }
    best[i] = cost;
    pick[i] = how;
  }
  let months = 0;
  let weeks = 0;
  let extraDays = 0;
  for (let i = days; i > 0; ) {
    if (pick[i] === 'm') {
      months++;
      i = Math.max(0, i - 30);
    } else if (pick[i] === 'w') {
      weeks++;
      i = Math.max(0, i - 7);
    } else {
      extraDays++;
      i--;
    }
  }
  return { days, months, weeks, extraDays, total: best[days] / 100 };
}

/** Montant + devise, ex. « 350 000 GNF » (mêmes symboles que le reste de l'application). */
export const money = (amount: number, currency: string): string => formatMoney({ amount, currency });
