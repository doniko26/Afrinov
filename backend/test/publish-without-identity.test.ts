import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { VerificationService } from '../src/verification/verification.service';
import { NudgesService } from '../src/nudges/nudges.service';
import { ReportsService } from '../src/reports/reports.service';

/** Vérificateur dont tous les réglages « exiger l'identité » sont ACTIVÉS : rien ne doit bloquer la publication. */
function verification() {
  const settings = { bool: async () => true };
  const prisma = { user: { findUniqueOrThrow: async () => ({ identityStatus: 'NONE', accountType: 'PROFESSIONAL' }) }, businessDocument: { count: async () => 0 } };
  const packs = { get: async () => ({ identityToPublish: true, selfieRequired: true, businessDocsRequired: true }) };
  const config = { get: () => '' };
  return new VerificationService(config as never, prisma as never, settings as never, {} as never, {} as never, {} as never, {} as never, packs as never);
}

test('publication : jamais bloquée ni retenue, même sans pièce d’identité et même si l’exigence est activée', async () => {
  const v = verification();
  const user = { id: 'u1', roles: [] } as never;
  assert.deepEqual(await v.assertCanPublish(user, 'GN'), { awaitingIdentity: false });
  assert.equal((await v.rules('GN')).required, false);
  assert.equal((await v.rules('GN')).requireBusiness, false);
});

test('rappel d’identité : une seule notification par période, jamais deux fois de suite', async () => {
  const sent: string[] = [];
  const claimed = new Set<string>();
  const prisma = {
    user: { findMany: async () => [{ id: 'a', identityStatus: 'NONE', _count: { listings: 2 } }, { id: 'b', identityStatus: 'REJECTED', _count: { listings: 1 } }] },
    nudgeLog: {
      create: async ({ data }: { data: { userId: string; kind: string; key: string } }) => {
        const k = `${data.userId}|${data.kind}|${data.key}`;
        if (claimed.has(k)) throw Object.assign(new (require('@prisma/client').Prisma.PrismaClientKnownRequestError)('dup', { code: 'P2002', clientVersion: 'x' }));
        claimed.add(k);
      },
    },
  };
  const settings = { bool: async () => true, number: async () => 7 };
  const notifications = { notify: async (i: { userId: string; key: string }) => void sent.push(`${i.userId}:${i.key}`) };
  const svc = new NudgesService(prisma as never, settings as never, notifications as never);
  const first = await (svc as unknown as { identityReminder(): Promise<number> }).identityReminder();
  const second = await (svc as unknown as { identityReminder(): Promise<number> }).identityReminder();
  assert.equal(first, 2);
  assert.equal(second, 0);
  assert.deepEqual(sent, ['a:nudge.identity', 'b:nudge.identityRejected']);
});

test('rappel d’identité : désactivé quand l’intervalle vaut 0', async () => {
  const svc = new NudgesService({} as never, { bool: async () => true, number: async () => 0 } as never, {} as never);
  assert.equal(await (svc as unknown as { identityReminder(): Promise<number> }).identityReminder(), 0);
});

test('signalement : toute l’équipe concernée est alertée, sauf la personne qui signale', async () => {
  const notified: string[] = [];
  let whereSeen: unknown;
  const prisma = {
    user: { findMany: async (q: unknown) => { whereSeen = q; return [{ id: 's1' }, { id: 's2' }]; } },
    report: { count: async () => 3 },
    listing: { findUnique: async () => ({ title: 'Toyota Corolla', reference: 'AFR-1' }) },
  };
  const notifications = { notify: async (i: { userId: string; key: string; params: { count: number; target: string } }) => void notified.push(`${i.userId}:${i.key}:${i.params.count}:${i.params.target}`) };
  const svc = new ReportsService(prisma as never, {} as never, notifications as never, {} as never);
  await (svc as unknown as { alertStaff(id: string, t: string, r: string, d: object): Promise<void> }).alertStaff('r1', 'LISTING', 'SCAM', { reporterId: 'buyer', listingId: 'l1' });
  assert.deepEqual(notified, ['s1:report.new:3:Toyota Corolla (AFR-1)', 's2:report.new:3:Toyota Corolla (AFR-1)']);
  assert.match(JSON.stringify(whereSeen), /"not":"buyer"/);
  assert.match(JSON.stringify(whereSeen), /reports\.handle/);
});
