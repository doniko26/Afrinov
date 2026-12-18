import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { isFresh, normalizeTrackingNumber, parseOutcome, transitionNotice, unwrapTracking } from '../src/go-bridge/go-bridge.logic';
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
  await assert.rejects(make({}).svc.link(buyer, 'o1', 'OCZ7F3A91C2B0'));
  await assert.rejects(make({ enabled: false }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
  await assert.rejects(make({}).svc.link(seller, 'o1', 'ABC'));
  await assert.rejects(make({ existing: { id: 'x' } }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
  await assert.rejects(make({ used: { id: 'x' } }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
  await assert.rejects(make({ tracking: null }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
  await assert.rejects(make({ order: { id: 'o1', reference: 'C', status: 'PENDING', buyerId: 'buyer', sellerId: 'seller', listing: { title: 'x' } } }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
  await assert.rejects(make({ order: { id: 'o1', reference: 'C', status: 'ACCEPTED', buyerId: 'a', sellerId: 'b', listing: { title: 'x' } } }).svc.link(seller, 'o1', 'OCZ7F3A91C2B0'));
});
