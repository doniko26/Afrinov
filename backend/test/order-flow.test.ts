import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availabilityOf } from '../src/orders/order.logic';
import { rejectPendingOrders } from '../src/orders/pending-orders';
import { OrdersService } from '../src/orders/orders.service';
import { ListingsService } from '../src/listings/listings.service';
import { canConfirmReception, refundOwed } from '../src/orders/order.logic';
import { threadDelay, typicalHours } from '../src/listings/reply-time';

/* eslint-disable @typescript-eslint/no-explicit-any */
const fails = (key: string) => (e: { key?: string }) => e.key === key;

test('disponibilité : réservé tant que la commande n’est pas terminée, vendu ensuite', () => {
  assert.equal(availabilityOf('ACTIVE', 0), 'AVAILABLE');
  assert.equal(availabilityOf('ACTIVE', 1), 'AVAILABLE'); // il reste du stock
  assert.equal(availabilityOf('SOLD', 1), 'RESERVED');
  assert.equal(availabilityOf('SOLD', 0), 'SOLD');
  assert.equal(availabilityOf('ARCHIVED', 0), 'UNAVAILABLE');
});

function deps(pending: { id: string; buyerId: string; quantity: number }[]) {
  const notified: string[] = [];
  const rejected: string[] = [];
  let askedAbove = -1;
  const prisma = {
    order: {
      findMany: async ({ where }: any) => {
        askedAbove = where.quantity.gt;
        return pending.filter((o) => o.quantity > where.quantity.gt).map((o) => ({ ...o, reference: o.id, sellerId: 's', listing: { title: 'Frigo' } }));
      },
      updateMany: async ({ where }: any) => (rejected.push(where.id), { count: 1 }),
    },
  };
  const notifications = { notify: async (n: any) => void notified.push(`${n.userId}:${n.key}`) };
  const realtime = { emitToUsers: () => undefined };
  return { prisma, notifications, realtime, notified, rejected, askedAbove: () => askedAbove };
}

test('article vendu : les autres demandes sont refusées et chaque acheteur est prévenu', async () => {
  const d = deps([{ id: 'o1', buyerId: 'a', quantity: 1 }, { id: 'o2', buyerId: 'b', quantity: 2 }]);
  assert.equal(await rejectPendingOrders(d as any, 'l1'), 2);
  assert.deepEqual(d.rejected, ['o1', 'o2']);
  assert.deepEqual(d.notified, ['a:order.soldToOther', 'b:order.soldToOther']);
});

test('stock restant : seules les demandes qui ne tiennent plus sont refusées', async () => {
  const d = deps([{ id: 'o1', buyerId: 'a', quantity: 1 }, { id: 'o2', buyerId: 'b', quantity: 3 }]);
  assert.equal(await rejectPendingOrders(d as any, 'l1', 2), 1);
  assert.deepEqual(d.rejected, ['o2']);
  assert.equal(d.askedAbove(), 2);
});

test('achat : un second appui ne crée pas de deuxième commande', async () => {
  const svc = Object.create(OrdersService.prototype) as any;
  svc.settings = { bool: async () => true };
  svc.diaspora = { assertKindMatches: () => undefined };
  svc.packs = { assertSameCountry: async () => undefined };
  svc.prisma = {
    listing: { findFirst: async () => ({ id: 'l1', status: 'ACTIVE', type: 'SALE', priceAmount: 100, sellerId: 's', quantity: 1, countryCode: 'GN' }) },
    order: { findFirst: async () => ({ reference: 'CMD-1' }) },
  };
  await assert.rejects(() => svc.create({ id: 'b' }, { listingId: 'l1', deliveryMode: 'PICKUP' }), fails('errors.order.alreadyOpen'));
});

test('retrait : le vendeur peut signaler la remise, sauf pour un achat protégé', async () => {
  const svc = Object.create(OrdersService.prototype) as any;
  let order: any = { id: 'o', sellerId: 's', buyerId: 'b', status: 'ACCEPTED', deliveryMode: 'PICKUP', isProtected: false };
  let moved = '';
  svc.get = async () => order;
  svc.transition = async (_o: unknown, to: string) => (moved = to);
  await svc.markDelivered({ id: 's' }, 'o');
  assert.equal(moved, 'DELIVERED');
  order = { ...order, isProtected: true };
  await assert.rejects(() => svc.markDelivered({ id: 's' }, 'o'), fails('errors.order.invalidTransition'));
  order = { ...order, isProtected: false, deliveryMode: 'SELLER_DELIVERY' };
  await assert.rejects(() => svc.markDelivered({ id: 's' }, 'o'), fails('errors.order.invalidTransition'));
});

test('annonce réservée : ni remise en vente, ni retrait, ni suppression', async () => {
  const svc = Object.create(ListingsService.prototype) as any;
  svc.owned = async () => ({ id: 'l1', status: 'SOLD', type: 'SALE', quantity: 0, countryCode: 'GN' });
  svc.packs = { assertSameCountry: async () => undefined };
  svc.prisma = { order: { count: async () => 1 }, listing: { update: async () => assert.fail('aucune écriture attendue') } };
  await assert.rejects(() => svc.renew('s', 'l1'), fails('errors.listing.orderInProgress'));
  await assert.rejects(() => svc.archive('s', 'l1'), fails('errors.listing.orderInProgress'));
  await assert.rejects(() => svc.remove('s', 'l1'), fails('errors.listing.orderInProgress'));
});

test('code de remise : ouvert à tout retrait accepté, l’achat protégé attend le paiement', () => {
  const svc = Object.create(OrdersService.prototype) as any;
  const base = { status: 'ACCEPTED', deliveryMode: 'PICKUP', isProtected: false, escrowStatus: null, handoverAt: null };
  assert.equal(svc.handoverReady(base), true);
  assert.equal(svc.handoverReady({ ...base, isProtected: true }), false);
  assert.equal(svc.handoverReady({ ...base, isProtected: true, escrowStatus: 'HELD' }), true);
  assert.equal(svc.handoverReady({ ...base, deliveryMode: 'SELLER_DELIVERY' }), false);
  assert.equal(svc.handoverReady({ ...base, status: 'PENDING' }), false);
});

test('code de remise : bon code en paiement direct = vente terminée ; mauvais code = refus', async () => {
  const svc = Object.create(OrdersService.prototype) as any;
  svc.get = async () => ({ id: 'o', sellerId: 's', buyerId: 'b', status: 'ACCEPTED', deliveryMode: 'PICKUP', isProtected: false, handoverAt: null, handoverAttempts: 0 });
  let completed = 0;
  svc.complete = async () => void completed++;
  svc.present = () => ({ ok: true });
  svc.prisma = { order: { update: async () => ({}) } };
  svc.audit = { log: async () => undefined };
  svc.realtime = { emitToUsers: () => undefined };
  svc.diaspora = { checkHandover: async (_o: unknown, code: string) => code === '123456' };
  await assert.rejects(() => svc.confirmHandover({ id: 's' }, 'o', '000000'), fails('errors.diaspora.handoverInvalid'));
  assert.equal(completed, 0);
  await svc.confirmHandover({ id: 's' }, 'o', '123456');
  assert.equal(completed, 1);
  await assert.rejects(() => svc.confirmHandover({ id: 'b' }, 'o', '123456'), () => true); // l'acheteur ne valide pas à la place du vendeur
});

test('demandes sans réponse : rappel unique à mi-délai, annulation au terme, réglable à zéro', async () => {
  const hour = 3_600_000;
  const svc = Object.create(OrdersService.prototype) as any;
  const mk = (id: string, age: number) => ({ id, reference: id, buyerId: `buyer-${id}`, sellerId: `seller-${id}`, status: 'PENDING', createdAt: new Date(Date.now() - age * hour), listing: { title: 'Frigo' } });
  const orders = [mk('recent', 2), mk('late', 30), mk('old', 60)];
  const sent: string[] = [];
  const cancelled: string[] = [];
  let setting = 48;
  svc.settings = { number: async () => setting };
  svc.notifications = { notify: async (n: any) => void sent.push(`${n.userId}:${n.key}`) };
  svc.realtime = { emitToUsers: () => undefined };
  svc.prisma = {
    order: {
      findMany: async ({ where }: any) =>
        orders.filter((o) => o.createdAt < where.createdAt.lt && (!where.createdAt.gte || o.createdAt >= where.createdAt.gte)),
      updateMany: async ({ where }: any) => (cancelled.push(where.id), { count: 1 }),
    },
    notification: { findFirst: async ({ where }: any) => (sent.includes(`${where.userId}:order.reminder`) ? { id: 'n' } : null) },
  };
  assert.equal(await svc.expirePending(), 1);
  assert.deepEqual(cancelled, ['old']);
  assert.deepEqual(sent, ['seller-late:order.reminder', 'buyer-old:order.expired', 'seller-old:order.expiredSeller']);
  await svc.expirePending(); // pas de second rappel
  assert.equal(sent.filter((s) => s.endsWith('order.reminder')).length, 1);
  setting = 0;
  assert.equal(await svc.expirePending(), 0);
});

test('délai de réponse : médiane, silences comptés, rien sans assez d’échanges', () => {
  const at = (h: number) => new Date(Date.UTC(2026, 0, 1) + h * 3_600_000);
  const now = at(500).getTime();
  const thread = (replyAfter: number | null) => ({
    buyerId: 'b',
    messages: [{ senderId: 'b', createdAt: at(0) }, ...(replyAfter === null ? [] : [{ senderId: 's', createdAt: at(replyAfter) }])],
  });
  assert.equal(threadDelay(thread(2), 's', now), 2);
  assert.equal(threadDelay(thread(null), 's', now), 72);
  assert.equal(threadDelay(thread(null), 's', at(5).getTime()), null);
  assert.equal(typicalHours([1, 2]), null);
  assert.equal(typicalHours([0.2, 0.3, 40]), 1);
  assert.equal(typicalHours([1, 3, 5, 72]), 4);
});

test('réception et remboursement : règles', () => {
  const o = { status: 'ACCEPTED', deliveryMode: 'COURIER', goParcel: null as { lastOutcome: string | null } | null };
  assert.equal(canConfirmReception(o), false);
  assert.equal(canConfirmReception({ ...o, goParcel: { lastOutcome: 'ACTIVE' } }), true);
  assert.equal(canConfirmReception({ ...o, goParcel: { lastOutcome: 'CANCELLED' } }), false);
  assert.equal(canConfirmReception({ ...o, status: 'DISPUTED' }), true);
  assert.equal(refundOwed({ isProtected: false, status: 'CANCELLED', paymentStatus: 'PAID' }), true);
  assert.equal(refundOwed({ isProtected: false, status: 'CANCELLED', paymentStatus: 'UNPAID' }), false);
  assert.equal(refundOwed({ isProtected: true, status: 'CANCELLED', paymentStatus: 'PAID' }), false);
});

function cancelSetup(order: Record<string, unknown>) {
  const sent: string[] = [];
  const svc = Object.create(OrdersService.prototype) as any;
  let state = { id: 'o', reference: 'CMD-1', listingId: 'l', buyerId: 'b', sellerId: 's', quantity: 1, currencyCode: 'GNF', totalAmount: 100, listing: { title: 'T' }, ...order };
  const write = async ({ data }: any) => {
    state = { ...state, ...data };
    return state;
  };
  svc.get = async () => state;
  svc.present = (o: unknown) => o;
  svc.notifications = { notify: async (n: any) => void sent.push(`${n.userId}:${n.key}`) };
  svc.realtime = { emitToUsers: () => undefined, listingChanged: () => undefined };
  svc.prisma = {
    $transaction: async (fn: any) => fn({ order: { updateMany: async () => ({ count: 1 }), update: write }, listing: { findUnique: async () => null } }),
    deliveryRequest: {
      findFirst: async () => ({ id: 'd', reference: 'LIV-1', requesterId: 's', courier: { userId: 'c' } }),
      updateMany: async () => ({ count: 1 }),
    },
    deliveryEvent: { create: async () => ({}) },
  };
  return { svc, sent };
}

test('annulation : le livreur est prévenu et l’argent déjà versé n’est pas oublié', async () => {
  const { svc, sent } = cancelSetup({ status: 'ACCEPTED', isProtected: false, paymentStatus: 'PAID', deliveryMode: 'COURIER', goParcel: null });
  await svc.cancel({ id: 'b' }, 'o');
  assert.ok(sent.includes('c:delivery.cancelled'));
  assert.ok(sent.includes('s:order.refundDue'));
  assert.ok(sent.includes('b:order.refundExpected'));
});

test('annulation : impossible avec un colis en route ; un litige ne s’annule que par le vendeur', async () => {
  const moving = cancelSetup({ status: 'ACCEPTED', isProtected: false, paymentStatus: 'UNPAID', goParcel: { lastOutcome: 'ACTIVE' } });
  await assert.rejects(() => moving.svc.cancel({ id: 'b' }, 'o'), fails('errors.order.parcelInTransit'));
  const dispute = cancelSetup({ status: 'DISPUTED', isProtected: true, escrowStatus: 'HELD', paymentStatus: 'PAID', goParcel: null });
  await assert.rejects(() => dispute.svc.cancel({ id: 'b' }, 'o'), fails('errors.order.invalidTransition'));
  await dispute.svc.cancel({ id: 's' }, 'o');
  assert.ok(dispute.sent.includes('b:order.refundPending'));
});
