/**
 * Prix suspect : très inférieur au prix habituel de la même catégorie (appât classique des arnaques).
 * Fonction pure : le service fournit les prix comparables (déjà convertis dans la même devise pivot).
 */
export const PRICE_MIN_COMPARABLES = 8;
export const PRICE_LOW_RATIO = 0.25;

export function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function isSuspiciousLowPrice(price: number | null | undefined, comparables: number[]): boolean {
  if (price === null || price === undefined || !(price > 0)) return false;
  const usable = comparables.filter((v) => v > 0);
  if (usable.length < PRICE_MIN_COMPARABLES) return false;
  const m = median(usable);
  return m > 0 && price < m * PRICE_LOW_RATIO;
}
