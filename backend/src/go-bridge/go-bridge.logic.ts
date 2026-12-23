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

// ---------------------------------------------------------------------------------------------------------------------------------
//  Proposition « Faire livrer avec Occa'Z GO » : un article n'est proposé que s'il peut réellement voyager dans la voiture d'un conducteur.
// ---------------------------------------------------------------------------------------------------------------------------------

/** LIGHT : tient dans un sac · MEDIUM : colis de taille normale (coffre) · BULKY : trop volumineux/lourd · NEVER : ne se livre pas (bien immobilier, véhicule, service…). */
export type GoTier = 'LIGHT' | 'MEDIUM' | 'BULKY' | 'NEVER';

/** Catégories précises (feuilles) : prioritaires sur la catégorie parente. */
const TIER_BY_SLUG: Record<string, GoTier> = {
  // se glissent dans un sac
  'telephones-tablettes': 'LIGHT', ordinateurs: 'LIGHT', 'photo-video': 'LIGHT', 'consoles-jeux-video': 'LIGHT', 'accessoires-electroniques': 'LIGHT',
  'montres-bijoux': 'LIGHT', 'sacs-accessoires': 'LIGHT', 'beaute-cosmetiques': 'LIGHT', vetements: 'LIGHT', chaussures: 'LIGHT', 'tissus-pagnes': 'LIGHT',
  'vetements-enfants': 'LIGHT', jouets: 'LIGHT', 'fournitures-scolaires': 'LIGHT', 'linge-maison': 'LIGHT', decoration: 'LIGHT', 'cuisine-vaisselle': 'LIGHT',
  'epices-produits-locaux': 'LIGHT',
  // colis de taille normale
  'tv-audio': 'MEDIUM', bricolage: 'MEDIUM', jardinage: 'MEDIUM', 'equipement-bebe': 'MEDIUM', 'equipements-bureau': 'MEDIUM', 'materiel-medical': 'MEDIUM',
  'pieces-detachees': 'MEDIUM',
  // trop encombrants pour une voiture de covoiturage
  ameublement: 'BULKY', electromenager: 'BULKY', 'mobilier-enfant': 'BULKY', 'energie-solaire-groupes': 'BULKY', 'cereales-vivriers': 'BULKY', boissons: 'BULKY',
  'btp-chantier': 'BULKY', 'poids-lourds': 'BULKY', 'equipements-restaurants-hotels': 'BULKY', 'equipements-commerces-marches': 'BULKY', velos: 'BULKY',
  // ne se livrent pas
  'produits-frais': 'NEVER', 'location-vehicules': 'NEVER',
};

/** Catégories parentes : valeur par défaut d'une catégorie ajoutée plus tard par l'administration. */
const TIER_BY_ROOT: Record<string, GoTier> = {
  immobilier: 'NEVER', vehicules: 'NEVER', emploi: 'NEVER', services: 'NEVER', evenements: 'NEVER',
  'materiel-professionnel': 'BULKY', 'maison-jardin': 'BULKY', electronique: 'MEDIUM', famille: 'MEDIUM', mode: 'LIGHT', alimentation: 'MEDIUM',
};

/** `slugs` : de la catégorie de l'annonce vers sa racine (ex. ['voitures', 'vehicules']). Inconnu → MEDIUM (cas « divers »). */
export function goTierOf(slugs: (string | null | undefined)[]): GoTier {
  const chain = slugs.filter((s): s is string => Boolean(s));
  for (const s of chain) if (TIER_BY_SLUG[s]) return TIER_BY_SLUG[s]!;
  for (const s of chain) if (TIER_BY_ROOT[s]) return TIER_BY_ROOT[s]!;
  return 'MEDIUM';
}

/** Raison pour laquelle rien n'est proposé (sert aux tests et à l'administration, jamais affichée à l'utilisateur). */
export type GoOfferReason =
  | 'DISABLED' | 'NOT_BUYER' | 'NOT_PURCHASE' | 'NOT_SALE' | 'NOT_DELIVERABLE' | 'BULKY' | 'ORDER_STATE' | 'ALREADY_ARRANGED' | 'ALREADY_LINKED'
  | 'NO_DESTINATION' | 'SAME_CITY' | 'CROSS_BORDER';

export interface GoOfferInput {
  enabled: boolean;
  viewerIsBuyer: boolean;
  kind: string; // PURCHASE | RENTAL | RESERVATION
  listingType: string; // SALE | RENT | …
  categorySlugs: (string | null | undefined)[];
  orderStatus: string;
  deliveryMode: string; // PICKUP | SELLER_DELIVERY | COURIER
  courierRequestStatus?: string | null; // état de la demande de livreur Market, s'il y en a une
  linked: boolean; // un colis GO est déjà rattaché
  originCityId: string;
  originCountry: string;
  destinationCityId?: string | null;
  destinationCountry?: string | null;
}

export type GoOffer =
  | { eligible: true; phase: 'WAITING_SELLER' | 'READY'; tier: Exclude<GoTier, 'NEVER' | 'BULKY'> }
  | { eligible: false; reason: GoOfferReason };

/** Statuts d'une demande de livreur Market qui montrent que la livraison est déjà organisée. */
const COURIER_ARRANGED = new Set(['REQUESTED', 'ASSIGNED', 'PICKED_UP', 'DELIVERED']);

/**
 * Décide si l'acheteur se voit proposer Occa'Z GO. Règles, dans l'ordre : service ouvert · c'est l'acheteur · achat d'un objet en vente (pas
 * une location ni un acompte) · objet qui peut voyager (catégorie, volume) · commande en cours (en attente du vendeur, ou acceptée) ·
 * livraison pas déjà organisée · villes de départ et d'arrivée différentes, dans le même pays.
 */
export function evaluateGoOffer(i: GoOfferInput): GoOffer {
  const no = (reason: GoOfferReason): GoOffer => ({ eligible: false, reason });
  if (!i.enabled) return no('DISABLED');
  if (!i.viewerIsBuyer) return no('NOT_BUYER');
  if (i.kind !== 'PURCHASE') return no('NOT_PURCHASE');
  if (i.listingType !== 'SALE') return no('NOT_SALE');
  const tier = goTierOf(i.categorySlugs);
  if (tier === 'NEVER') return no('NOT_DELIVERABLE');
  if (tier === 'BULKY') return no('BULKY');
  if (i.orderStatus !== 'PENDING' && i.orderStatus !== 'ACCEPTED') return no('ORDER_STATE');
  if (i.linked) return no('ALREADY_LINKED');
  if (i.deliveryMode === 'SELLER_DELIVERY') return no('ALREADY_ARRANGED');
  if (i.deliveryMode === 'COURIER' && i.courierRequestStatus && COURIER_ARRANGED.has(i.courierRequestStatus)) return no('ALREADY_ARRANGED');
  if (!i.destinationCityId || !i.destinationCountry) return no('NO_DESTINATION');
  if (i.destinationCountry !== i.originCountry) return no('CROSS_BORDER');
  if (i.destinationCityId === i.originCityId) return no('SAME_CITY');
  return { eligible: true, phase: i.orderStatus === 'ACCEPTED' ? 'READY' : 'WAITING_SELLER', tier };
}

/** Services proposés selon la taille : un petit objet peut voyager dans un sac, un colis normal demande de la place dans le coffre. */
export function goServicesFor(tier: 'LIGHT' | 'MEDIUM'): ('SMALL_PARCEL' | 'STANDARD_PARCEL')[] {
  return tier === 'LIGHT' ? ['SMALL_PARCEL', 'STANDARD_PARCEL'] : ['STANDARD_PARCEL'];
}
