/**
 * Pont Occa'Z Market ↔ Occa'Z GO : règles pures (sans base ni réseau).
 * Le vendeur confie le colis à un conducteur d'Occa'Z GO, puis rattache le numéro de suivi (OCZ…) à la commande.
 */
const TRACKING_PATTERN = /^OCZ[0-9A-F]{10}$/;

/** Accepte « OCZ 7F3A 91C2 B0 », « ocz7f3a91c2b0 », « OCZ7F3A91C2B0-02 » ; renvoie null si ce n'est pas un numéro Occa'Z GO. */
export function normalizeTrackingNumber(input: string | null | undefined): string | null {
  if (!input) return null;
  const compact = input.trim().toUpperCase().replace(/\s+/g, '').replace(/-\d{1,3}$/, '').replace(/[^A-Z0-9]/g, '');
  return TRACKING_PATTERN.test(compact) ? compact : null;
}

export type GoOutcome = 'ACTIVE' | 'DELIVERED' | 'CANCELLED' | 'INCIDENT';

export function parseOutcome(value: unknown): GoOutcome {
  return value === 'DELIVERED' || value === 'CANCELLED' || value === 'INCIDENT' ? value : 'ACTIVE';
}

/** Que dire aux parties quand l'état du colis change ? (null = rien à notifier) */
export function transitionNotice(previous: GoOutcome, next: GoOutcome): 'delivered' | 'cancelled' | 'incident' | null {
  if (previous === next) return null;
  if (next === 'DELIVERED') return 'delivered';
  if (next === 'CANCELLED') return 'cancelled';
  if (next === 'INCIDENT') return 'incident';
  return null;
}

/** Réponse de l'API d'Occa'Z GO : enveloppe { success, data } ou objet direct. */
export function unwrapTracking(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const inner = b.data && typeof b.data === 'object' ? (b.data as Record<string, unknown>) : b;
  return typeof inner.status === 'string' ? inner : null;
}

/** Un suivi est « frais » pendant 60 s : pas de nouvel appel réseau à chaque ouverture de l'écran. */
export const FRESH_MS = 60_000;
export const isFresh = (checkedAt: Date | null | undefined, now = Date.now()): boolean => Boolean(checkedAt && now - checkedAt.getTime() < FRESH_MS);
