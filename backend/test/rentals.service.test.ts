import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RentalsService } from '../src/rentals/rentals.service';
import { formatDay, today } from '../src/rentals/rental.logic';

const plus = (n: number) => new Date(today().getTime() + n * 86_400_000);

function service(busyBookings: { startDate: Date; endDate: Date }[]) {
  const listing = { id: 'l1', reference: 'AFR-X', title: 'Toyota', sellerId: 'owner', status: 'ACTIVE', currencyCode: 'GNF', categoryId: 'c', deletedAt: null };
  const offer = { id: 'o1', listingId: 'l1', pricePerDay: 100_000, pricePerWeek: 600_000, pricePerMonth: null, securityDeposit: 500_000, minDays: 2, maxDays: 30, withDriver: false, mileageLimitKm: null, pickupNote: null, instantBooking: false, isActive: true };
  const prisma = {
    listing: { findFirst: async () => listing },
    rentalOffer: { findUnique: async () => offer },
    rentalBooking: { findMany: async () => busyBookings },
    rentalBlock: { findMany: async () => [] },
  };
  const svc = Object.create(RentalsService.prototype) as RentalsService & Record<string, unknown>;
  svc['prisma'] = prisma;
  return svc;
}

test('devis : dates libres → disponible, avec le meilleur prix', async () => {
  const svc = service([]);
  const r = await svc.quote('AFR-X', { start: formatDay(plus(2)), end: formatDay(plus(8)) }); // 6 jours : 1 semaine (600 000) = 6 jours (600 000)
  assert.equal(r.available, true);
  assert.equal(r.total, 600_000);
  assert.equal(r.currency, 'GNF');
  assert.equal(r.securityDeposit, 500_000);
});

test('devis : dates qui chevauchent une location confirmée → indisponible ; remise le jour de restitution → disponible', async () => {
  const svc = service([{ startDate: plus(5), endDate: plus(10) }]);
  const clash = await svc.quote('AFR-X', { start: formatDay(plus(8)), end: formatDay(plus(12)) });
  assert.equal(clash.available, false);
  const ok = await svc.quote('AFR-X', { start: formatDay(plus(10)), end: formatDay(plus(13)) });
  assert.equal(ok.available, true);
});

test('devis : durée minimale, durée maximale et dates dans le passé refusées', async () => {
  const svc = service([]);
  await assert.rejects(() => svc.quote('AFR-X', { start: formatDay(plus(2)), end: formatDay(plus(3)) }), (e: { key?: string }) => e.key === 'errors.rental.tooShort');
  await assert.rejects(() => svc.quote('AFR-X', { start: formatDay(plus(2)), end: formatDay(plus(40)) }), (e: { key?: string }) => e.key === 'errors.rental.tooLong');
  await assert.rejects(() => svc.quote('AFR-X', { start: formatDay(plus(-3)), end: formatDay(plus(2)) }), (e: { key?: string }) => e.key === 'errors.rental.startInPast');
  await assert.rejects(() => svc.quote('AFR-X', { start: formatDay(plus(5)), end: formatDay(plus(3)) }), (e: { key?: string }) => e.key === 'errors.rental.endBeforeStart');
});
