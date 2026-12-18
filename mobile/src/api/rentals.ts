import { api } from './client';

/** Location de véhicules : conditions, calendrier, devis et réservations (API `/listings/:id/rental`, `/rentals`). */
export type RentalStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'COMPLETED' | 'EXPIRED';

export interface RentalOffer {
  currency: string;
  pricePerDay: number;
  pricePerWeek: number | null;
  pricePerMonth: number | null;
  securityDeposit: number | null;
  minDays: number;
  maxDays: number;
  withDriver: boolean;
  mileageLimitKm: number | null;
  pickupNote: string | null;
  instantBooking: boolean;
  isActive: boolean;
}

export interface RentalBusy {
  start: string;
  end: string;
  kind: 'booked' | 'blocked';
}

export interface RentalPublic {
  offer: RentalOffer | null;
  busy: RentalBusy[];
}

export interface RentalQuote {
  available: boolean;
  currency: string;
  start: string;
  end: string;
  securityDeposit: number | null;
  days: number;
  months: number;
  weeks: number;
  extraDays: number;
  total: number;
  saving: number;
}

export interface RentalBlock {
  id: string;
  start: string;
  end: string;
  note: string | null;
}

export interface RentalManage {
  offer: RentalOffer | null;
  blocks: RentalBlock[];
}

export interface RentalOfferInput {
  pricePerDay: number;
  pricePerWeek: number | null;
  pricePerMonth: number | null;
  securityDeposit: number | null;
  minDays: number;
  maxDays: number;
  withDriver: boolean;
  mileageLimitKm: number | null;
  pickupNote: string | null;
  instantBooking: boolean;
  isActive: boolean;
}

export interface RentalBooking {
  id: string;
  reference: string;
  status: RentalStatus;
  role: 'renter' | 'owner';
  start: string;
  end: string;
  days: number;
  currency: string;
  total: number;
  securityDeposit: number | null;
  breakdown: { months?: number; weeks?: number; days?: number; saving?: number };
  message: string | null;
  declineReason: string | null;
  datesTaken: boolean;
  createdAt: string;
  listing: { id: string; reference: string; title: string; thumbUrl: string | null };
  counterpart: { id: string; displayName: string; avatarUrl: string | null };
  contactPhone: string | null;
  canAccept: boolean;
  canDecline: boolean;
  canCancel: boolean;
  canComplete: boolean;
}

export const Rentals = {
  offer: (idOrRef: string) => api<RentalPublic>(`/listings/${encodeURIComponent(idOrRef)}/rental`),
  quote: (idOrRef: string, start: string, end: string) => api<RentalQuote>(`/listings/${encodeURIComponent(idOrRef)}/rental/quote`, { query: { start, end } }),
  manage: (id: string) => api<RentalManage>(`/listings/${id}/rental/manage`),
  save: (id: string, body: RentalOfferInput) => api<RentalOffer>(`/listings/${id}/rental`, { method: 'PUT', body }),
  addBlock: (id: string, start: string, end: string, note?: string) => api<RentalBlock>(`/listings/${id}/rental/blocks`, { body: { start, end, note: note || undefined } }),
  removeBlock: (blockId: string) => api<{ ok: boolean }>(`/rental-blocks/${blockId}`, { method: 'DELETE' }),
  book: (idOrRef: string, start: string, end: string, message?: string) =>
    api<RentalBooking>(`/listings/${encodeURIComponent(idOrRef)}/rental/bookings`, { body: { start, end, message: message || undefined } }),
  mine: (role: 'renter' | 'owner') => api<RentalBooking[]>('/rentals', { query: { role } }),
  one: (id: string) => api<RentalBooking>(`/rentals/${id}`),
  pendingCount: () => api<{ pending: number }>('/rentals/pending-count'),
  accept: (id: string) => api<RentalBooking>(`/rentals/${id}/accept`, { body: {} }),
  decline: (id: string, reason?: string) => api<RentalBooking>(`/rentals/${id}/decline`, { body: { reason: reason || undefined } }),
  cancel: (id: string, reason?: string) => api<RentalBooking>(`/rentals/${id}/cancel`, { body: { reason: reason || undefined } }),
  complete: (id: string) => api<RentalBooking>(`/rentals/${id}/complete`, { body: {} }),
};
