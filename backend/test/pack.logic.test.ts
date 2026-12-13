import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  HANDOVER_MAX_ATTEMPTS,
  computeQuote,
  feeBaseOf,
  handoverCode,
  needsPayerKyc,
  orderItemsTotal,
  parseCompliance,
  parseStringList,
  pendingCompliance,
  rentalTotals,
  reservationAmount,
  roundUpTo,
  totalAtAccept,
} from '../src/packs/pack.logic';

test('roundUpTo : centimes pour EUR/USD, multiple de 5 pour les autres', () => {
  assert.equal(roundUpTo(10.504, 'EUR'), 10.51);
  assert.equal(roundUpTo(10.5, 'EUR'), 10.5);
  assert.equal(roundUpTo(0.1 + 0.2, 'USD'), 0.3);
  assert.equal(roundUpTo(1001, 'XOF'), 1005);
  assert.equal(roundUpTo(1000, 'GNF'), 1000);
  assert.equal(roundUpTo(0, 'EUR'), 0);
});

test('computeQuote : conversion, marge de change et frais', () => {
  // 8 500 000 GNF, 1 EUR = 10 000 GNF (marché 0,0001), marge 1 %, frais 2,5 %
  const q = computeQuote({ baseAmount: 8_500_000, baseCurrency: 'GNF', chargeCurrency: 'EUR', marketRate: 0.0001, fxMarkupPct: 1, feePct: 2.5 });
  assert.equal(q.fxRate, 0.000101);
  assert.equal(q.converted, 858.5); // 850 × 1,01
  assert.equal(q.total, 879.97); // 858,5 + 2,5 % = 879,9625 → 879,97
  assert.equal(q.fee, 21.47);
  assert.ok(q.total >= q.converted);
  assert.equal(Math.round((q.fee + q.converted) * 100) / 100, q.total);
});

test('computeQuote : même monnaie = pas de marge de change', () => {
  const q = computeQuote({ baseAmount: 100_000, baseCurrency: 'XOF', chargeCurrency: 'XOF', marketRate: 1, fxMarkupPct: 5, feePct: 0 });
  assert.equal(q.fxRate, 1);
  assert.equal(q.total, 100_000);
  assert.equal(q.fee, 0);
});

test('computeQuote : refuse un montant ou un taux invalide', () => {
  assert.throws(() => computeQuote({ baseAmount: 0, baseCurrency: 'GNF', chargeCurrency: 'EUR', marketRate: 0.0001, fxMarkupPct: 0, feePct: 0 }));
  assert.throws(() => computeQuote({ baseAmount: 10, baseCurrency: 'GNF', chargeCurrency: 'EUR', marketRate: 0, fxMarkupPct: 0, feePct: 0 }));
});

test('location : loyer × périodes + caution', () => {
  assert.deepEqual(rentalTotals({ unitPrice: 2_000_000, periods: 3, securityDeposit: 4_000_000 }), { rent: 6_000_000, securityDeposit: 4_000_000, total: 10_000_000 });
  assert.equal(rentalTotals({ unitPrice: 100, periods: 0 }).rent, 100); // au moins une période
  assert.equal(rentalTotals({ unitPrice: 100, periods: 2, extraFee: 50 }).total, 250);
});

test('réservation : pourcentage borné entre 1 et le prix', () => {
  assert.equal(reservationAmount(1000, 10), 100);
  assert.equal(reservationAmount(5, 10), 1);
  assert.equal(reservationAmount(0.5, 10), 0.5);
  assert.equal(reservationAmount(1000, 500), 1000);
  assert.equal(reservationAmount(0, 10), 0);
});

test('orderItemsTotal : achat, location, réservation', () => {
  const base = { unitPrice: 1000, quantity: 2, periods: 1, reservationPct: 10 };
  assert.equal(orderItemsTotal({ ...base, kind: 'PURCHASE' }), 2000);
  assert.equal(orderItemsTotal({ ...base, kind: 'RENTAL', periods: 3 }), 3000);
  assert.equal(orderItemsTotal({ ...base, kind: 'RESERVATION', quantity: 1 }), 100);
  assert.equal(orderItemsTotal({ ...base, kind: 'RESERVATION', quantity: 1, periods: 6 }), 600);
});

test("commission et total à l'acceptation : la caution et la livraison sont hors commission", () => {
  const rental = { kind: 'RENTAL' as const, unitPrice: 1000, quantity: 1, periods: 2, totalAmount: 2000, deliveryFee: 0, securityDeposit: 0 };
  assert.equal(feeBaseOf(rental), 2000);
  assert.equal(totalAtAccept(rental, 0, 3000), 5000);
  const reservation = { kind: 'RESERVATION' as const, unitPrice: 50_000, quantity: 1, periods: 1, totalAmount: 5000, deliveryFee: 0, securityDeposit: 0 };
  assert.equal(feeBaseOf(reservation), 5000);
  assert.equal(totalAtAccept(reservation, 200, 999), 5200); // la caution ne s'applique pas à une réservation
  const purchase = { kind: 'PURCHASE' as const, unitPrice: 100, quantity: 3, periods: 1, totalAmount: 300, deliveryFee: 0, securityDeposit: 0 };
  assert.equal(totalAtAccept(purchase, 20, 0), 320);
});

test('code de remise : 6 chiffres, stable, dépend du secret et de la commande', () => {
  const a = handoverCode('order-1', 'secret');
  assert.match(a, /^\d{6}$/);
  assert.equal(handoverCode('order-1', 'secret'), a);
  assert.notEqual(handoverCode('order-2', 'secret'), a);
  assert.notEqual(handoverCode('order-1', 'autre'), a);
  assert.ok(HANDOVER_MAX_ATTEMPTS >= 3);
});

test('conformité : points obligatoires et nettoyage des données', () => {
  assert.deepEqual(pendingCompliance([]), ['terms', 'privacy', 'paymentProvider', 'identity']);
  assert.deepEqual(pendingCompliance([{ key: 'terms', done: true }, { key: 'privacy', done: true }, { key: 'paymentProvider', done: true }, { key: 'identity', done: true }]), []);
  assert.deepEqual(parseCompliance([{ key: 'a', done: 1 }, { nope: true }, 'x', null]), [{ key: 'a', done: true, note: undefined }]);
  assert.deepEqual(parseCompliance('n/importe quoi'), []);
});

test('listes : valeurs inconnues et doublons écartés', () => {
  assert.deepEqual(parseStringList(['CARD', 'CARD', 'X', 3], ['CARD', 'BANK_TRANSFER'] as const), ['CARD']);
  assert.deepEqual(parseStringList(null), []);
});

test("KYC du payeur : au-dessus du seuil (en monnaie pivot)", () => {
  assert.equal(needsPayerKyc(299.99, 300), false);
  assert.equal(needsPayerKyc(300, 300), true);
  assert.equal(needsPayerKyc(10_000, 0), false);
});
