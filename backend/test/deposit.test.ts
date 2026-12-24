import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DepositStatus, EscrowStatus, PriceUnit, Prisma } from '@prisma/client';
import { platformHoldsDeposit, rentalEndsAt, depositDueAt, sellerShare } from '../src/orders/deposit.logic';
import { DepositsService } from '../src/orders/deposits.service';

const base = { totalAmount: 600_000, platformFee: 5_000, isProtected: true, securityDeposit: 100_000, escrowStatus: EscrowStatus.HELD, depositStatus: null };

test('caution : exclue de la part du vendeur, sauf anciennes commandes déjà libérées', () => {
  assert.equal(sellerShare(base), 495_000);
  assert.equal(sellerShare({ ...base, escrowStatus: EscrowStatus.RELEASED, depositStatus: DepositStatus.HELD }), 495_000);
  assert.equal(sellerShare({ ...base, escrowStatus: EscrowStatus.PAID_OUT }), 595_000);
  assert.equal(sellerShare({ ...base, isProtected: false, platformFee: 0 }), 600_000);
  assert.equal(platformHoldsDeposit({ ...base, securityDeposit: 0 }), false);
});

test('caution : fin de location selon l’unité de prix', () => {
  const start = new Date('2027-01-31T10:00:00Z');
  assert.equal(rentalEndsAt(start, 1, PriceUnit.PER_MONTH)!.toISOString(), '2027-02-28T10:00:00.000Z');
  assert.equal(rentalEndsAt(start, 3, PriceUnit.PER_DAY)!.toISOString(), '2027-02-03T10:00:00.000Z');
  assert.equal(rentalEndsAt(start, 2, PriceUnit.TOTAL), null);
  assert.equal(depositDueAt(null, 3), null);
  assert.equal(depositDueAt(start, 3)!.toISOString(), '2027-02-03T10:00:00.000Z');
});

function fake(row: Record<string, unknown>) {
  const sent: { userId: string; key: string; params: Record<string, unknown> }[] = [];
  const order = {
    id: 'o1', reference: 'CMD-1', buyerId: 'tenant', sellerId: 'owner', currencyCode: 'XOF', securityDeposit: new Prisma.Decimal(100_000),
    depositStatus: DepositStatus.HELD, depositDueAt: null as Date | null, rentalEndsAt: null, depositRetained: new Prisma.Decimal(0), listing: { title: 'Studio' }, ...row,
  };
  const prisma = {
    order: {
      findFirst: async () => ({ ...order }),
      findMany: async ({ where }: { where: Record<string, unknown> }) => {
        const due = (where.depositDueAt as { lte?: Date }).lte;
        return order.depositStatus === DepositStatus.HELD && due && order.depositDueAt && order.depositDueAt <= due ? [{ ...order }] : [];
      },
      updateMany: async ({ where, data }: { where: { depositStatus: DepositStatus | { in: DepositStatus[] } }; data: Record<string, unknown> }) => {
        const from = typeof where.depositStatus === 'string' ? [where.depositStatus] : where.depositStatus.in;
        if (!from.includes(order.depositStatus)) return { count: 0 };
        Object.assign(order, data);
        return { count: 1 };
      },
    },
    notification: { findFirst: async () => null },
  };
  const service = new DepositsService(
    prisma as never,
    { notify: async (n: { userId: string; key: string; params: Record<string, unknown> }) => void sent.push(n) } as never,
    { emitToUsers: () => undefined } as never,
    { number: async () => 3 } as never,
    { log: async () => undefined } as never,
  );
  return { service, order, sent };
}

const user = (id: string) => ({ id, roles: [], permissions: [] }) as never;

test('caution : une retenue n’est appliquée qu’après accord ou décision', async () => {
  const { service, order } = fake({});
  await assert.rejects(service.claim(user('tenant'), 'o1', 10_000, 'vitre'));
  await assert.rejects(service.claim(user('owner'), 'o1', 150_000, 'vitre'));
  await service.claim(user('owner'), 'o1', 30_000, 'vitre cassée');
  assert.equal(order.depositStatus, DepositStatus.CLAIMED);
  await assert.rejects(service.settle(user('staff'), 'o1'));
  await service.contest(user('tenant'), 'o1', 'déjà cassée à l’arrivée');
  await assert.rejects(service.accept(user('tenant'), 'o1'));
  await service.decide(user('staff'), 'o1', 10_000);
  assert.equal(order.depositStatus, DepositStatus.TO_SETTLE);
  await service.settle(user('staff'), 'o1', 'OM-123');
  assert.equal(order.depositStatus, DepositStatus.SETTLED);
});

test('caution : sans retenue avant l’échéance, elle repart au locataire', async () => {
  const { service, order, sent } = fake({ depositDueAt: new Date(Date.now() - 1000) });
  await assert.rejects(service.claim(user('owner'), 'o1', 10_000, 'trop tard'));
  const out = await service.run();
  assert.equal(out.released, 1);
  assert.equal(order.depositStatus, DepositStatus.TO_SETTLE);
  assert.equal(sent.find((s) => s.userId === 'tenant')!.params.back, 100_000);
});
