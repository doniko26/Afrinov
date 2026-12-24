import { DepositStatus, InspectionPhase, OrderKind, OrderStatus } from '@prisma/client';

/** Photos par personne et par moment (entrée ou sortie). */
export const MAX_PHOTOS = 24; // plusieurs vues par pièce
/** Une photo ratée peut être retirée pendant ce délai ; ensuite elle fait foi. */
export const REMOVE_WINDOW_MS = 15 * 60_000;
/** L'état d'entrée peut encore être complété après la remise des clés. */
export const ENTRY_GRACE_MS = 48 * 3_600_000;

type Order = { kind: OrderKind; status: OrderStatus; completedAt: Date | null; depositStatus: DepositStatus | null };

export function canAddPhotos(o: Order, phase: InspectionPhase, now = Date.now()): boolean {
  if (o.kind !== OrderKind.RENTAL) return false;
  if (phase === InspectionPhase.IN) {
    const before: OrderStatus[] = [OrderStatus.ACCEPTED, OrderStatus.IN_DELIVERY, OrderStatus.DELIVERED, OrderStatus.DISPUTED];
    return before.includes(o.status) || (o.status === OrderStatus.COMPLETED && !!o.completedAt && now - o.completedAt.getTime() < ENTRY_GRACE_MS);
  }
  // sortie : tant que les montants de la caution ne sont pas arrêtés
  return o.status === OrderStatus.COMPLETED && o.depositStatus !== DepositStatus.TO_SETTLE && o.depositStatus !== DepositStatus.SETTLED;
}

/**
 * Moment proposé à l'ouverture de l'écran : l'entrée à la remise des clés, la sortie à l'approche de la fin de la location.
 * (La location est « terminée » dans l'application dès la remise : le statut seul ferait ranger l'entrée sous « Sortie ».)
 */
export function suggestedPhase(o: Order, start: Date | null, end: Date | null, now = Date.now()): InspectionPhase {
  if (o.status !== OrderStatus.COMPLETED) return InspectionPhase.IN;
  if (o.depositStatus && o.depositStatus !== DepositStatus.HELD) return InspectionPhase.OUT;
  if (start && end) {
    // dernière moitié d'une courte location, ou dernières 24 h d'une longue
    const margin = Math.min((end.getTime() - start.getTime()) / 2, 24 * 3_600_000);
    return now >= end.getTime() - margin ? InspectionPhase.OUT : InspectionPhase.IN;
  }
  return canAddPhotos(o, InspectionPhase.IN, now) ? InspectionPhase.IN : InspectionPhase.OUT;
}

const HOME = ['LIVING', 'BEDROOM', 'KITCHEN', 'BATHROOM', 'HALLWAY', 'OUTDOOR', 'METERS', 'KEYS', 'OTHER'];
const OFFICE = ['OVERVIEW', 'OUTDOOR', 'BATHROOM', 'METERS', 'KEYS', 'DEFECT', 'OTHER'];
const VEHICLE = ['FRONT', 'REAR', 'LEFT', 'RIGHT', 'INTERIOR', 'DASHBOARD', 'TYRES', 'OTHER'];
const LAND = ['OVERVIEW', 'DETAILS', 'DEFECT', 'OTHER'];
const ITEM = ['OVERVIEW', 'DETAILS', 'METERS', 'ACCESSORIES', 'DEFECT', 'OTHER'];
export const ALL_ZONES = [...new Set([...HOME, ...OFFICE, ...VEHICLE, ...LAND, ...ITEM])];

/** Parties à photographier selon ce qui est loué (catégorie de l'annonce). */
export function zonesFor(slug?: string | null, parentSlug?: string | null): string[] {
  if (slug === 'terrains') return LAND;
  if (slug === 'bureaux-commerces') return OFFICE;
  if (slug === 'location-vehicules' || slug === 'poids-lourds' || parentSlug === 'vehicules') return VEHICLE;
  if (slug === 'locations' || parentSlug === 'immobilier') return HOME;
  return ITEM;
}
