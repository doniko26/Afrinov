import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DiasporaService } from '../src/packs/diaspora.service';
import type { PackView } from '../src/packs/packs.service';

const frPack: PackView = {
  countryCode: 'FR', implicit: false, status: 'ACTIVE' as PackView['status'], listingEnabled: false, residenceEnabled: true, payFromEnabled: true, payToEnabled: false,
  chargeCurrency: 'EUR', payChannels: ['CARD', 'MOBILE_MONEY', 'BANK_TRANSFER'], provider: 'stripe', payoutMethods: [], escrowMode: 'PLATFORM' as PackView['escrowMode'],
  minPaymentPivot: 10, maxPaymentPivot: 5000, kycThresholdPivot: 150, diasporaFeePct: 2.5, fxMarkupPct: 1, reservationPct: 10,
  identityToPublish: null, selfieRequired: null, businessDocsRequired: null, legal: {}, compliance: [], notes: null, activatedAt: null,
};

function build(opts: { providers: { cinetpay: boolean; stripe: boolean; manual: boolean }; bank?: Record<string, Record<string, string>>; pack?: Partial<PackView>; identity?: string }) {
  const rates: Record<string, number> = { GNF: 10_000, XOF: 656, EUR: 1, USD: 1.1 };
  const settings = {
    bool: async () => true,
    number: async () => 30,
    get: async (k: string) => (k === 'diaspora.bankTransfer' ? opts.bank ?? {} : undefined),
  };
  const currencies = {
    warm: async () => undefined,
    convertSync: (a: number, from: string, to: string) => (a / rates[from]) * rates[to],
    toPivot: async (a: number, c: string) => a / rates[c],
  };
  const payments = { providers: async () => opts.providers };
  const pack = { ...frPack, ...opts.pack };
  const packs = { get: async () => pack, allows: (p: PackView) => p.status === 'ACTIVE' && p.payFromEnabled };
  const prisma = { user: { findUniqueOrThrow: async () => ({ identityStatus: opts.identity ?? 'UNVERIFIED' }) } };
  const config = { get: () => 'pepper' };
  return new DiasporaService(prisma as never, settings as never, currencies as never, payments as never, packs as never, config as never);
}

test('options : carte Stripe en EUR, mobile money CinetPay en GNF, virement indisponible sans coordonnées', async () => {
  const svc = build({ providers: { cinetpay: true, stripe: true, manual: true } });
  const r = await svc.options(8_500_000, 'GNF', 'FR');
  const by = Object.fromEntries(r.options.map((o) => [o.channel, o]));
  assert.equal(by.CARD.provider, 'stripe');
  assert.equal(by.CARD.currency, 'EUR');
  assert.ok(by.CARD.total > 850 && by.CARD.total < 900, `total carte ${by.CARD.total}`);
  assert.equal(by.MOBILE_MONEY.provider, 'cinetpay');
  assert.equal(by.MOBILE_MONEY.currency, 'GNF');
  assert.equal(by.MOBILE_MONEY.fxRate, 1); // monnaie locale : aucune marge de change
  assert.ok(by.MOBILE_MONEY.total >= 8_500_000);
  assert.equal(by.BANK_TRANSFER.available, false);
  assert.equal(by.BANK_TRANSFER.reason, 'bankMissing');
});

test('options : le virement devient disponible quand les coordonnées bancaires sont saisies', async () => {
  const svc = build({ providers: { cinetpay: false, stripe: false, manual: true }, bank: { EUR: { iban: 'FR7612345678901234567890123', accountName: 'Occa’Z Market' } } });
  const r = await svc.options(1_000_000, 'GNF', 'FR');
  const by = Object.fromEntries(r.options.map((o) => [o.channel, o]));
  assert.equal(by.BANK_TRANSFER.available, true);
  assert.equal(by.BANK_TRANSFER.provider, 'manual');
  assert.equal(by.CARD.available, false);
  assert.equal(by.CARD.reason, 'providerMissing');
  assert.equal(by.MOBILE_MONEY.available, false);
});

test('options : sans Stripe, la carte passe par CinetPay en monnaie locale', async () => {
  const svc = build({ providers: { cinetpay: true, stripe: false, manual: true } });
  const r = await svc.options(500_000, 'XOF', 'FR');
  const card = r.options.find((o) => o.channel === 'CARD')!;
  assert.equal(card.provider, 'cinetpay');
  assert.equal(card.currency, 'XOF');
});

test('options : un pays non ouvert au paiement est refusé', async () => {
  const svc = build({ providers: { cinetpay: true, stripe: true, manual: true }, pack: { payFromEnabled: false } });
  await assert.rejects(() => svc.options(100, 'GNF', 'FR'));
});

test('code de remise : bon code accepté, mauvais code compté, blocage après trop d\'essais', async () => {
  const svc = build({ providers: { cinetpay: true, stripe: true, manual: true } });
  let attempts = 0;
  (svc as unknown as { prisma: unknown }).prisma = { order: { update: async () => { attempts++; } } };
  const code = svc.handoverCodeFor('ord1');
  assert.equal(await svc.checkHandover({ id: 'ord1', handoverAttempts: 0 }, code), true);
  assert.equal(await svc.checkHandover({ id: 'ord1', handoverAttempts: 0 }, '000000' === code ? '111111' : '000000'), false);
  assert.equal(attempts, 1);
  assert.equal(await svc.checkHandover({ id: 'ord1', handoverAttempts: 0 }, 'abc'), false);
  await assert.rejects(() => svc.checkHandover({ id: 'ord1', handoverAttempts: 5 }, code));
});
