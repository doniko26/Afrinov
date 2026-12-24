import { DepositStatus, EscrowStatus, PriceUnit } from '@prisma/client';
import { round2 } from '../packs/pack.logic';

/** Caution encore chez Occa'Z Market (rien n'a été viré à personne). */
export const UNSETTLED: DepositStatus[] = [DepositStatus.HELD, DepositStatus.CLAIMED, DepositStatus.DISPUTED, DepositStatus.TO_SETTLE];
/** Ce qui attend une décision ou un virement de l'équipe. */
export const STAFF_ACTION: DepositStatus[] = [DepositStatus.CLAIMED, DepositStatus.DISPUTED, DepositStatus.TO_SETTLE];

type Money = number | string | { toString(): string } | null | undefined;
const num = (v: Money) => Number(v ?? 0) || 0;

/**
 * La caution passe-t-elle par Occa'Z Market ? Oui pour un achat protégé, tant que le loyer n'a pas été libéré,
 * puis tant que la commande garde son suivi de caution. Les anciennes commandes (caution versée avec le reste) : non.
 */
export function platformHoldsDeposit(o: { isProtected: boolean; securityDeposit: Money; escrowStatus: EscrowStatus | null; depositStatus: DepositStatus | null }): boolean {
  if (!o.isProtected || !(num(o.securityDeposit) > 0)) return false;
  if (o.depositStatus) return true;
  return o.escrowStatus !== EscrowStatus.RELEASED && o.escrowStatus !== EscrowStatus.PAID_OUT;
}

/** Part du loyer (ou du prix) qui revient au vendeur : total − commission − caution gardée. */
export function sellerShare(o: { totalAmount: Money; platformFee: Money; isProtected: boolean; securityDeposit: Money; escrowStatus: EscrowStatus | null; depositStatus: DepositStatus | null }): number {
  const held = platformHoldsDeposit(o) ? num(o.securityDeposit) : 0;
  return Math.max(round2(num(o.totalAmount) - num(o.platformFee) - held), 0);
}

/** Ajoute des mois en restant dans le mois d'arrivée (31 janvier + 1 mois = fin février). */
function addMonths(d: Date, months: number): Date {
  const out = new Date(d);
  const day = out.getUTCDate();
  out.setUTCDate(1);
  out.setUTCMonth(out.getUTCMonth() + months);
  const last = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
  out.setUTCDate(Math.min(day, last));
  return out;
}

/** Fin prévue de la location. `null` quand l'unité de prix ne donne pas de durée (forfait, au m², sur devis). */
export function rentalEndsAt(start: Date, periods: number, unit: PriceUnit | null | undefined): Date | null {
  const n = Math.max(Math.floor(periods), 1);
  const plus = (ms: number) => new Date(start.getTime() + ms);
  switch (unit) {
    case PriceUnit.PER_HOUR:
      return plus(n * 3_600_000);
    case PriceUnit.PER_DAY:
      return plus(n * 86_400_000);
    case PriceUnit.PER_WEEK:
      return plus(n * 7 * 86_400_000);
    case PriceUnit.PER_MONTH:
      return addMonths(start, n);
    case PriceUnit.PER_YEAR:
      return addMonths(start, n * 12);
    default:
      return null;
  }
}

export function depositDueAt(end: Date | null, claimDays: number): Date | null {
  return end ? new Date(end.getTime() + Math.max(claimDays, 1) * 86_400_000) : null;
}

/** Date JJ/MM/AAAA pour les notifications. */
export function frDay(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}
