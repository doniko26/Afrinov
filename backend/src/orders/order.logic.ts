import { ListingStatus, OrderStatus } from '@prisma/client';

/** Commandes qui retiennent le stock : l'article est promis à un acheteur, mais la vente n'est pas finie. */
export const IN_PROGRESS_STATUSES: OrderStatus[] = ['ACCEPTED', 'IN_DELIVERY', 'DELIVERED', 'DISPUTED'];

/** Commandes encore ouvertes (demande en attente comprise). */
export const OPEN_STATUSES: OrderStatus[] = ['PENDING', ...IN_PROGRESS_STATUSES];

/** Motif interne d'une demande annulée faute de réponse du vendeur. */
export const NO_ANSWER = 'NO_ANSWER';

export type Availability = 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'UNAVAILABLE';

/**
 * Ce que voit un visiteur. La base ne connaît que « en ligne » ou « vendue » ; tant qu'une commande
 * n'est pas terminée, l'article épuisé est « réservé » (il revient en ligne si elle est annulée).
 */
export function availabilityOf(status: ListingStatus, inProgressOrders: number): Availability {
  if (status === 'ACTIVE') return 'AVAILABLE';
  if (status === 'SOLD') return inProgressOrders > 0 ? 'RESERVED' : 'SOLD';
  return 'UNAVAILABLE';
}

/** Un colis est entre les mains d'un conducteur d'Occa’Z GO (ou déjà livré). */
export function parcelMoving(parcel: { lastOutcome: string | null } | null | undefined): boolean {
  return Boolean(parcel) && parcel!.lastOutcome !== 'CANCELLED';
}

/** L'acheteur peut déclarer « j'ai bien reçu » : c'est toujours son droit dès que l'article a pu lui parvenir (ou pour clore un litige). */
export function canConfirmReception(o: { status: string; deliveryMode: string; goParcel?: { lastOutcome: string | null } | null }): boolean {
  if (o.status === 'DELIVERED' || o.status === 'IN_DELIVERY' || o.status === 'DISPUTED') return true;
  return o.status === 'ACCEPTED' && (o.deliveryMode === 'PICKUP' || parcelMoving(o.goParcel));
}

/** Argent versé directement au vendeur (hors achat protégé) puis vente annulée : il faut le rendre. */
export function refundOwed(o: { isProtected: boolean; status: string; paymentStatus: string }): boolean {
  return !o.isProtected && (o.status === 'CANCELLED' || o.status === 'REJECTED') && (o.paymentStatus === 'PAID' || o.paymentStatus === 'PENDING');
}
