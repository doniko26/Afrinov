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

export const GoBridge = {
  view: (orderId: string) => api<GoParcelView>(`/orders/${orderId}/go-parcel`),
  link: (orderId: string, trackingNumber: string) => api<GoParcelView>(`/orders/${orderId}/go-parcel`, { method: 'PUT', body: { trackingNumber } }),
  unlink: (orderId: string) => api<{ ok: boolean }>(`/orders/${orderId}/go-parcel`, { method: 'DELETE' }),
};
