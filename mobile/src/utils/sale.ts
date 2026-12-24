import type { QueryClient } from '@tanstack/react-query';
import type { Availability, ListingStatus, ListingType, OrderStatus } from '@/api/types';

/** Disponibilité d'une annonce (l'API la fournit ; repli sur le statut pour un cache ancien). */
export function availabilityOf(l: { availability?: Availability; status: ListingStatus }): Availability {
  return l.availability ?? (l.status === 'ACTIVE' ? 'AVAILABLE' : l.status === 'SOLD' ? 'SOLD' : 'UNAVAILABLE');
}

/** Clé du macaron « Vendu / Loué / Réservé » (rien tant que l'article est en vente). */
export function saleLabelKey(availability: Availability, type?: ListingType): 'sale.sold' | 'sale.rented' | 'sale.reserved' | null {
  if (availability === 'SOLD') return type === 'RENT' ? 'sale.rented' : 'sale.sold';
  return availability === 'RESERVED' ? 'sale.reserved' : null;
}

/** Commande pas encore terminée : on la suit, on ne rachète pas. */
export function isOpenOrder(status?: OrderStatus | null): boolean {
  return Boolean(status) && !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(status!);
}

/** Tout ce qui affiche l'état d'une vente : à rafraîchir après chaque étape (achat, annulation, vente…). */
const SALE_KEYS = ['orders', 'listing', 'recent', 'featured', 'search', 'similar', 'favorites', 'my-listings', 'user-listings', 'conversations', 'conversation', 'notifications', 'unread', 'me-stats', 'seller-stats'];

export function refreshSales(qc: QueryClient): void {
  for (const key of SALE_KEYS) void qc.invalidateQueries({ queryKey: [key] });
}
