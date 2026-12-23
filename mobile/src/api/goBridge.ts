import { api } from './client';

/** Pont Occa'Z GO : colis rattaché à une commande Market (suivi public d'Occa'Z GO). */
export type GoOutcome = 'ACTIVE' | 'DELIVERED' | 'CANCELLED' | 'INCIDENT';

export interface GoProgressStep {
  key: 'PAID' | 'DRIVER' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | string;
  label: string;
  state: 'DONE' | 'CURRENT' | 'TODO';
}

export interface GoParcel {
  trackingNumber: string;
  status: string | null;
  outcome: GoOutcome;
  headline: string | null;
  pickupCity: string | null;
  deliveryCity: string | null;
  driverFirstName: string | null;
  progress: GoProgressStep[];
  checkedAt: string | null;
  trackingUrl: string;
}

export interface GoParcelView {
  enabled: boolean;
  canLink: boolean;
  canUnlink: boolean;
  parcel: GoParcel | null;
}

/** Proposition « Faire livrer avec Occa'Z GO » : le serveur décide (catégorie, volume, villes, état de la commande) et ne répond « éligible » que si c'est livrable. */
export type GoOffer =
  | { eligible: false }
  | {
      eligible: true;
      phase: 'WAITING_SELLER' | 'READY';
      services: ('SMALL_PARCEL' | 'STANDARD_PARCEL')[];
      route: { from: string; to: string };
      item: { title: string; thumbUrl: string | null; reference: string };
      recipient: { name: string; phone: string | null };
      openUrl: string;
    };

export const GoBridge = {
  delivery: (orderId: string) => api<GoOffer>(`/orders/${orderId}/go-delivery`),
  view: (orderId: string) => api<GoParcelView>(`/orders/${orderId}/go-parcel`),
  link: (orderId: string, trackingNumber: string) => api<GoParcelView>(`/orders/${orderId}/go-parcel`, { method: 'PUT', body: { trackingNumber } }),
  unlink: (orderId: string) => api<{ ok: boolean }>(`/orders/${orderId}/go-parcel`, { method: 'DELETE' }),
};
