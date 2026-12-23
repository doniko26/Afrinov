import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { evaluateGoOffer, goServicesFor, goTierOf, isFresh, normalizeTrackingNumber, parseOutcome, transitionNotice, unwrapTracking, type GoOfferInput } from '../src/go-bridge/go-bridge.logic';
import { GoBridgeService } from '../src/go-bridge/go-bridge.service';

test('numéro de suivi : écritures humaines acceptées, autres refusées', () => {
  assert.equal(normalizeTrackingNumber('OCZ 7F3A 91C2 B0'), 'OCZ7F3A91C2B0');
  assert.equal(normalizeTrackingNumber('ocz7f3a91c2b0'), 'OCZ7F3A91C2B0');
  assert.equal(normalizeTrackingNumber('OCZ7F3A91C2B0-02'), 'OCZ7F3A91C2B0');
  assert.equal(normalizeTrackingNumber('OCZ7F3A91C2'), null);
  assert.equal(normalizeTrackingNumber('XYZ7F3A91C2B0'), null);
  assert.equal(normalizeTrackingNumber('OCZ7F3A91C2BG'), null);
  assert.equal(normalizeTrackingNumber(''), null);
  assert.equal(normalizeTrackingNumber(undefined), null);
});

test('issue : valeurs inconnues → ACTIVE', () => {
  assert.equal(parseOutcome('DELIVERED'), 'DELIVERED');
  assert.equal(parseOutcome('autre'), 'ACTIVE');
  assert.equal(parseOutcome(undefined), 'ACTIVE');
});

test('notifications : uniquement aux changements utiles', () => {
  assert.equal(transitionNotice('ACTIVE', 'DELIVERED'), 'delivered');
  assert.equal(transitionNotice('ACTIVE', 'CANCELLED'), 'cancelled');
  assert.equal(transitionNotice('ACTIVE', 'INCIDENT'), 'incident');
  assert.equal(transitionNotice('DELIVERED', 'DELIVERED'), null);
  assert.equal(transitionNotice('INCIDENT', 'ACTIVE'), null);
});

test('réponse GO : enveloppe { success, data } ou objet direct', () => {
  assert.equal(unwrapTracking({ success: true, data: { status: 'IN_TRANSIT' } })?.status, 'IN_TRANSIT');
  assert.equal(unwrapTracking({ status: 'PAID' })?.status, 'PAID');
  assert.equal(unwrapTracking({ success: true, data: {} }), null);
  assert.equal(unwrapTracking(null), null);
});

test('fraîcheur : 60 secondes', () => {
  assert.equal(isFresh(new Date(Date.now() - 30_000)), true);
  assert.equal(isFresh(new Date(Date.now() - 90_000)), false);
  assert.equal(isFresh(null), false);
});

// --- service avec base et réglages simulés
function make(opts: { enabled?: boolean; order?: Record<string, unknown> | null; existing?: unknown; used?: unknown; tracking?: Record<string, unknown> | null }) {
  const created: unknown[] = [];
  const sent: { key: string; userId: string }[] = [];
  const prisma = {
    order: { findUnique: async () => (opts.order === undefined ? { id: 'o1', reference: 'CMD-1', status: 'ACCEPTED', buyerId: 'buyer', sellerId: 'seller', listing: { title: 'Sac' } } : opts.order) },
    goParcelLink: {
      findUnique: async (a: { where: { orderId?: string; trackingNumber?: string } }) => (a.where.orderId ? opts.existing ?? null : opts.used ?? null),
      create: async (a: { data: Record<string, unknown> }) => { created.push(a.data); return { id: 'l1', ...a.data, progress: [], lastCheckedAt: new Date() }; },
    },
  };
  const settings = { bool: async () => opts.enabled ?? true, get: async (k: string) => (k.endsWith('apiUrl') ? 'https://api.example.org/api/v1' : 'https://occaz.sarl') };
  const notifications = { notify: async (n: { key: string; userId: string }) => { sent.push(n); } };
  const svc = new GoBridgeService(prisma as never, settings as never, notifications as never);
  svc.fetchTracking = async () => (opts.tracking === undefined ? { status: 'PAID', outcome: 'ACTIVE', headline: 'Confirmé', pickupCity: 'Conakry', deliveryCity: 'Labé', progress: [] } : opts.tracking);
  svc.view = async () => ({ enabled: true, canLink: false, canUnlink: true, parcel: null }) as never;
  return { svc, created, sent };
}
const seller = { id: 'seller', permissions: [], roles: [] } as never;
const buyer = { id: 'buyer', permissions: [], roles: [] } as never;

test('rattacher : le vendeur lie un colis valide, l\'acheteur est prévenu', async () => {
  const { svc, created, sent } = make({});
  await svc.link(seller, 'o1', 'ocz 7f3a91c2b0');
  assert.equal((created[0] as { trackingNumber: string }).trackingNumber, 'OCZ7F3A91C2B0');
  assert.deepEqual(sent.map((s) => [s.key, s.userId]), [['goBridge.linked', 'buyer']]);
});

test('rattacher : refus (acheteur, pont fermé, numéro faux, déjà lié, déjà utilisé, inconnu, commande non éligible)', async () => {
  await assert.rejects(make({}).svc.link({ id: 'stranger', permissions: [], roles: [] } as never, 'o1', 'OCZ7F3A91C2B0')); // ni acheteur ni vendeur
  await assert.rejects(make({ enabled: false }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
  await assert.rejects(make({}).svc.link(seller, 'o1', 'ABC'));
  await assert.rejects(make({ existing: { id: 'x' } }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
  await assert.rejects(make({ used: { id: 'x' } }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
  await assert.rejects(make({ tracking: null }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
  await assert.rejects(make({ order: { id: 'o1', reference: 'C', status: 'PENDING', buyerId: 'buyer', sellerId: 'seller', listing: { title: 'x' } } }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
  await assert.rejects(make({ order: { id: 'o1', reference: 'C', status: 'ACCEPTED', buyerId: 'a', sellerId: 'b', listing: { title: 'x' } } }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
});

test('rattacher : l\'acheteur peut aussi rattacher le colis, et c\'est le vendeur qui est prévenu', async () => {
  const { svc, created, sent } = make({});
  await svc.link(buyer, 'o1', 'OCZ7F3A91C2B0');
  assert.equal(created.length, 1);
  assert.deepEqual(sent.map((n) => [n.key, n.userId]), [['goBridge.linked', 'seller']]);
});

// --- proposition « Faire livrer avec Occa'Z GO » : l'intelligence est dans les refus
const base: GoOfferInput = {
  enabled: true, viewerIsBuyer: true, kind: 'PURCHASE', listingType: 'SALE', categorySlugs: ['telephones-tablettes', 'electronique'], orderStatus: 'ACCEPTED',
  deliveryMode: 'PICKUP', linked: false, originCityId: 'kindia', originCountry: 'GN', destinationCityId: 'conakry', destinationCountry: 'GN',
};
const offer = (over: Partial<GoOfferInput>) => evaluateGoOffer({ ...base, ...over });
const reason = (over: Partial<GoOfferInput>) => { const r = offer(over); return r.eligible ? 'OK' : r.reason; };

test('catégories : petit objet, colis normal, encombrant, jamais livrable', () => {
  assert.equal(goTierOf(['telephones-tablettes', 'electronique']), 'LIGHT');
  assert.equal(goTierOf(['tv-audio', 'electronique']), 'MEDIUM');
  assert.equal(goTierOf(['electromenager', 'maison-jardin']), 'BULKY');
  assert.equal(goTierOf(['voitures', 'vehicules']), 'NEVER');
  assert.equal(goTierOf(['pieces-detachees', 'vehicules']), 'MEDIUM'); // une pièce détachée n'est pas un véhicule
  assert.equal(goTierOf(['velos', 'vehicules']), 'BULKY');
  assert.equal(goTierOf(['locations', 'immobilier']), 'NEVER');
  assert.equal(goTierOf(['offres-emploi', 'emploi']), 'NEVER');
  assert.equal(goTierOf(['produits-frais', 'alimentation']), 'NEVER');
  assert.equal(goTierOf(['nouvelle-categorie', 'maison-jardin']), 'BULKY'); // catégorie ajoutée plus tard : valeur du parent
  assert.equal(goTierOf(['divers']), 'MEDIUM');
  assert.equal(goTierOf([]), 'MEDIUM');
});

test('proposition : un téléphone acheté à Kindia pour Conakry est proposé, prêt à commander', () => {
  assert.deepEqual(offer({}), { eligible: true, phase: 'READY', tier: 'LIGHT' });
  assert.deepEqual(goServicesFor('LIGHT'), ['SMALL_PARCEL', 'STANDARD_PARCEL']);
  assert.deepEqual(goServicesFor('MEDIUM'), ['STANDARD_PARCEL']);
});

test('proposition : juste après l\'achat, en attendant que le vendeur accepte', () => {
  assert.deepEqual(offer({ orderStatus: 'PENDING' }), { eligible: true, phase: 'WAITING_SELLER', tier: 'LIGHT' });
});

test('proposition : jamais pour ce qui ne peut pas voyager', () => {
  assert.equal(reason({ categorySlugs: ['voitures', 'vehicules'] }), 'NOT_DELIVERABLE');
  assert.equal(reason({ categorySlugs: ['ventes-immobilieres', 'immobilier'] }), 'NOT_DELIVERABLE');
  assert.equal(reason({ categorySlugs: ['electromenager', 'maison-jardin'] }), 'BULKY');
  assert.equal(reason({ kind: 'RENTAL' }), 'NOT_PURCHASE');
  assert.equal(reason({ kind: 'RESERVATION' }), 'NOT_PURCHASE');
  assert.equal(reason({ listingType: 'RENT' }), 'NOT_SALE');
  assert.equal(reason({ listingType: 'SERVICE' }), 'NOT_SALE');
});

test('proposition : seulement à l\'acheteur, commande en cours, service ouvert', () => {
  assert.equal(reason({ viewerIsBuyer: false }), 'NOT_BUYER');
  assert.equal(reason({ enabled: false }), 'DISABLED');
  for (const s of ['IN_DELIVERY', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'DISPUTED']) assert.equal(reason({ orderStatus: s }), 'ORDER_STATE');
});

test('proposition : pas si la livraison est déjà organisée ou le colis déjà rattaché', () => {
  assert.equal(reason({ linked: true }), 'ALREADY_LINKED');
  assert.equal(reason({ deliveryMode: 'SELLER_DELIVERY' }), 'ALREADY_ARRANGED');
  assert.equal(reason({ deliveryMode: 'COURIER', courierRequestStatus: 'ASSIGNED' }), 'ALREADY_ARRANGED');
  assert.equal(reason({ deliveryMode: 'COURIER', courierRequestStatus: 'CANCELLED' }), 'OK'); // la demande de livreur est tombée à l'eau
  assert.equal(reason({ deliveryMode: 'COURIER', courierRequestStatus: null }), 'OK');
});

test('proposition : villes et pays (même ville = livreur local ; autre pays = hors périmètre)', () => {
  assert.equal(reason({ destinationCityId: 'kindia' }), 'SAME_CITY');
  assert.equal(reason({ destinationCityId: null, destinationCountry: null }), 'NO_DESTINATION');
  assert.equal(reason({ destinationCityId: 'dakar', destinationCountry: 'SN' }), 'CROSS_BORDER');
});
