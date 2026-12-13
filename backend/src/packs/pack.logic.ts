import { createHmac } from 'crypto';

/**
 * Logique pure (sans base de données) du pack pays et du paiement diaspora.
 * Isolée ici pour être testée seule (voir pack.logic.spec.ts).
 */

export type PayChannel = 'CARD' | 'MOBILE_MONEY' | 'BANK_TRANSFER';
export const PAY_CHANNELS: readonly PayChannel[] = ['CARD', 'MOBILE_MONEY', 'BANK_TRANSFER'];

/** Monnaies facturées au centime (les autres sont arrondies au multiple de 5, comme CinetPay). */
const CENT_CURRENCIES = new Set(['EUR', 'USD', 'GBP', 'CAD', 'CHF']);

export function roundUpTo(value: number, currency: string): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (CENT_CURRENCIES.has(currency)) return Math.ceil(Math.round(value * 1000) / 10) / 100;
  return Math.ceil(value / 5) * 5;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface QuoteInput {
  /** Montant dû au pays, dans la monnaie de la commande. */
  baseAmount: number;
  /** Combien de « monnaie du payeur » pour 1 unité de la monnaie de la commande (taux du marché). */
  marketRate: number;
  chargeCurrency: string;
  baseCurrency: string;
  /** Marge de change (%), appliquée seulement si les monnaies diffèrent. */
  fxMarkupPct: number;
  /** Frais de service diaspora (%), calculés sur le montant converti. */
  feePct: number;
}

export interface Quote {
  baseAmount: number;
  baseCurrency: string;
  chargeCurrency: string;
  /** Taux appliqué au payeur (marché + marge) : 1 baseCurrency = fxRate × chargeCurrency. */
  fxRate: number;
  /** Équivalent converti, avant frais. */
  converted: number;
  fee: number;
  /** Total réellement prélevé chez le payeur. */
  total: number;
}

/** Devis figé : ce que le payeur règle pour que le bénéficiaire reçoive exactement `baseAmount`. */
export function computeQuote(i: QuoteInput): Quote {
  if (!(i.baseAmount > 0) || !(i.marketRate > 0)) throw new Error('quote_invalid');
  const sameCurrency = i.chargeCurrency === i.baseCurrency;
  const fxRate = sameCurrency ? 1 : i.marketRate * (1 + Math.max(i.fxMarkupPct, 0) / 100);
  const converted = i.baseAmount * fxRate;
  const fee = Math.max(converted * (Math.max(i.feePct, 0) / 100), 0);
  const total = roundUpTo(converted + fee, i.chargeCurrency);
  const roundedConverted = roundUpTo(converted, i.chargeCurrency);
  return {
    baseAmount: round2(i.baseAmount),
    baseCurrency: i.baseCurrency,
    chargeCurrency: i.chargeCurrency,
    fxRate: Math.round(fxRate * 1e8) / 1e8,
    converted: roundedConverted,
    fee: round2(Math.max(total - roundedConverted, 0)),
    total,
  };
}

// ---------------------------------------------------------------- location / réservation
export interface RentalInput {
  unitPrice: number;
  periods: number;
  /** Frais de livraison / de service demandés par le vendeur. */
  extraFee?: number;
  /** Caution (fixée par le vendeur à l'acceptation). */
  securityDeposit?: number;
}

export function rentalTotals(i: RentalInput): { rent: number; securityDeposit: number; total: number } {
  const periods = Math.max(Math.floor(i.periods), 1);
  const rent = round2(i.unitPrice * periods);
  const securityDeposit = round2(Math.max(i.securityDeposit ?? 0, 0));
  return { rent, securityDeposit, total: round2(rent + securityDeposit + Math.max(i.extraFee ?? 0, 0)) };
}

/** Acompte de réservation : un pourcentage du prix, jamais moins de 1 unité ni plus que le prix. */
export function reservationAmount(fullPrice: number, pct: number): number {
  if (!(fullPrice > 0)) return 0;
  const raw = round2((fullPrice * Math.min(Math.max(pct, 1), 100)) / 100);
  return Math.min(Math.max(raw, 1), fullPrice);
}

// ---------------------------------------------------------------- remise (code à 6 chiffres)
/**
 * Code de remise des clés / du bien : dérivé de la commande et d'un secret serveur (rien à stocker,
 * impossible à deviner sans le secret). L'acheteur le voit dans son application et le donne à la
 * personne sur place ; le vendeur le saisit pour prouver que la remise a bien eu lieu.
 */
export function handoverCode(orderId: string, pepper: string): string {
  const digest = createHmac('sha256', pepper).update(`handover:${orderId}`).digest();
  const n = digest.readUInt32BE(0) % 1_000_000;
  return n.toString().padStart(6, '0');
}

export const HANDOVER_MAX_ATTEMPTS = 5;

// ---------------------------------------------------------------- conformité
export interface ComplianceItem {
  key: string;
  done: boolean;
  note?: string;
}

/** Une pack ne peut être ouvert que si ces points sont validés (ou assumés explicitement par l'admin). */
export const REQUIRED_COMPLIANCE: readonly string[] = ['terms', 'privacy', 'paymentProvider', 'identity'];

export function pendingCompliance(items: ComplianceItem[] | null | undefined): string[] {
  const done = new Set((items ?? []).filter((c) => c.done).map((c) => c.key));
  return REQUIRED_COMPLIANCE.filter((k) => !done.has(k));
}

export function parseCompliance(raw: unknown): ComplianceItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null && typeof (x as { key?: unknown }).key === 'string')
    .map((x) => ({ key: String(x.key).slice(0, 40), done: Boolean(x.done), note: typeof x.note === 'string' ? x.note.slice(0, 300) : undefined }));
}

export function parseStringList<T extends string>(raw: unknown, allowed?: readonly T[]): T[] {
  if (!Array.isArray(raw)) return [];
  const list = raw.filter((x): x is string => typeof x === 'string');
  return (allowed ? list.filter((x): x is T => (allowed as readonly string[]).includes(x)) : (list as T[])).filter((x, i, a) => a.indexOf(x) === i);
}

/** Vrai si un montant (en monnaie pivot) impose la vérification d'identité du payeur. */
export function needsPayerKyc(amountPivot: number, thresholdPivot: number): boolean {
  return thresholdPivot > 0 && amountPivot >= thresholdPivot;
}

// ---------------------------------------------------------------- prix d'une commande
export type OrderKindName = 'PURCHASE' | 'RENTAL' | 'RESERVATION';

export interface PricingInput {
  kind: OrderKindName;
  unitPrice: number;
  quantity: number;
  periods: number;
  reservationPct: number;
}

/** Montant des « articles » d'une commande à sa création (hors livraison, hors caution). */
export function orderItemsTotal(i: PricingInput): number {
  const units = i.kind === 'RENTAL' ? Math.max(Math.floor(i.periods), 1) : Math.max(Math.floor(i.quantity), 1);
  if (i.kind === 'PURCHASE') return round2(i.unitPrice * units);
  if (i.kind === 'RENTAL') return rentalTotals({ unitPrice: i.unitPrice, periods: units }).rent;
  const full = i.periods > 1 ? i.unitPrice * Math.floor(i.periods) : i.unitPrice * Math.max(Math.floor(i.quantity), 1);
  return reservationAmount(full, i.reservationPct);
}

/** Base de calcul de la commission : on exclut la livraison et la caution (remboursable). */
export function feeBaseOf(o: { kind: OrderKindName; unitPrice: number; quantity: number; periods: number; totalAmount: number; deliveryFee: number; securityDeposit: number }): number {
  if (o.kind === 'PURCHASE') return round2(o.unitPrice * o.quantity);
  if (o.kind === 'RENTAL') return rentalTotals({ unitPrice: o.unitPrice, periods: o.periods }).rent;
  return round2(Math.max(o.totalAmount - o.deliveryFee - o.securityDeposit, 0));
}

/** Total dû à l'acceptation (le vendeur peut ajouter livraison et, pour une location, une caution). */
export function totalAtAccept(o: { kind: OrderKindName; unitPrice: number; quantity: number; periods: number; totalAmount: number; deliveryFee: number; securityDeposit: number }, newDeliveryFee: number, newDeposit: number): number {
  const items = o.kind === 'PURCHASE' ? round2(o.unitPrice * o.quantity) : o.kind === 'RENTAL' ? rentalTotals({ unitPrice: o.unitPrice, periods: o.periods }).rent : feeBaseOf(o);
  return round2(items + Math.max(newDeliveryFee, 0) + (o.kind === 'RENTAL' ? Math.max(newDeposit, 0) : 0));
}
