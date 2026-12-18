/**
 * Calculs de la location de véhicules : durée, meilleur prix jour / semaine / mois, chevauchement de dates.
 * Fonctions pures (sans base de données) : testables et réutilisées à l'identique par la page publique et l'application.
 */

export const MS_DAY = 86_400_000;
/** Durées facturées : un mois = 30 jours, une semaine = 7 jours. */
export const WEEK_DAYS = 7;
export const MONTH_DAYS = 30;

export interface RentalRates {
  perDay: number;
  perWeek?: number | null;
  perMonth?: number | null;
}

export interface RentalQuote {
  days: number;
  months: number;
  weeks: number;
  /** jours facturés au tarif journalier */
  extraDays: number;
  total: number;
  /** économie par rapport au tarif journalier seul */
  saving: number;
}

/** « 2026-12-24 » → date UTC à minuit ; null si le format ou la date est invalide. */
export function parseDay(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return null;
  return d;
}

export const formatDay = (d: Date): string => d.toISOString().slice(0, 10);

/** Aujourd'hui (UTC) à minuit. */
export function today(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** Nombre de jours entre la remise et la restitution (le jour de restitution n'est pas facturé). */
export function daysBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / MS_DAY);
}

/** Deux périodes [début, fin) se chevauchent-elles ? Restitution et remise le même jour : pas de conflit. */
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Meilleur prix pour `days` jours : le moins cher des mélanges de mois, de semaines et de jours.
 * Une semaine (ou un mois) entamée peut être facturée en entier si c'est moins cher que les jours restants
 * (ex. 6 jours à 10 000/jour mais 50 000/semaine → 50 000).
 */
export function quoteRental(days: number, rates: RentalRates): RentalQuote {
  if (!Number.isInteger(days) || days < 1) throw new RangeError('days must be a positive integer');
  const perDay = rates.perDay;
  const perWeek = rates.perWeek && rates.perWeek > 0 ? rates.perWeek : null;
  const perMonth = rates.perMonth && rates.perMonth > 0 ? rates.perMonth : null;
  // programmation dynamique en centimes entiers : pas d'erreur d'arrondi
  const cents = (n: number) => Math.round(n * 100);
  const best: number[] = new Array(days + 1).fill(0);
  const pick: ('d' | 'w' | 'm')[] = new Array(days + 1).fill('d');
  for (let i = 1; i <= days; i++) {
    let cost = best[i - 1] + cents(perDay);
    let how: 'd' | 'w' | 'm' = 'd';
    if (perWeek !== null) {
      const c = best[Math.max(0, i - WEEK_DAYS)] + cents(perWeek);
      if (c < cost) (cost = c), (how = 'w');
    }
    if (perMonth !== null) {
      const c = best[Math.max(0, i - MONTH_DAYS)] + cents(perMonth);
      if (c < cost) (cost = c), (how = 'm');
    }
    best[i] = cost;
    pick[i] = how;
  }
  let months = 0;
  let weeks = 0;
  let extraDays = 0;
  for (let i = days; i > 0; ) {
    if (pick[i] === 'm') (months += 1), (i = Math.max(0, i - MONTH_DAYS));
    else if (pick[i] === 'w') (weeks += 1), (i = Math.max(0, i - WEEK_DAYS));
    else (extraDays += 1), (i -= 1);
  }
  const total = round2(best[days] / 100);
  return { days, months, weeks, extraDays, total, saving: round2(Math.max(0, perDay * days - total)) };
}

/** Contrôle de cohérence des tarifs saisis par le propriétaire ; renvoie la clé d'erreur ou null. */
export function ratesProblem(r: { perDay: number; perWeek?: number | null; perMonth?: number | null; minDays: number; maxDays: number }): string | null {
  if (!(r.perDay > 0)) return 'errors.rental.rateInvalid';
  if (r.perWeek != null && !(r.perWeek > 0)) return 'errors.rental.rateInvalid';
  if (r.perMonth != null && !(r.perMonth > 0)) return 'errors.rental.rateInvalid';
  if (r.minDays < 1 || r.maxDays < r.minDays) return 'errors.rental.durationInvalid';
  // un tarif plus long ne peut pas coûter plus que le tarif plus court multiplié
  if (r.perWeek != null && r.perWeek > r.perDay * WEEK_DAYS) return 'errors.rental.weekTooHigh';
  if (r.perMonth != null && r.perMonth > r.perDay * MONTH_DAYS) return 'errors.rental.monthTooHigh';
  if (r.perWeek != null && r.perMonth != null && r.perMonth > r.perWeek * Math.ceil(MONTH_DAYS / WEEK_DAYS)) return 'errors.rental.monthTooHigh';
  return null;
}
