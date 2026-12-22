import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as argon2 from 'argon2';
import { isPlaceholderEmail, isWeakPin, placeholderEmail, realEmail } from '../src/common/utils/pin.util';
import { PhoneAuthService } from '../src/phone/phone-auth.service';
import { PhoneChallengeService } from '../src/phone/phone-challenge.service';
import { hashToken } from '../src/common/utils/crypto.util';

const key = (k: string) => (e: unknown) => (e as { key?: string }).key === k;

test('codes secrets trop faciles refusés, bons codes acceptés', () => {
  for (const weak of ['000000', '111111', '123456', '654321', '121212', '123123', '112233', '696969', '12345', '1234567', 'abcdef']) assert.ok(isWeakPin(weak), weak);
  for (const good of ['482915', '730264', '159048', '804713']) assert.ok(!isWeakPin(good), good);
});

test("adresse de remplacement : jamais montrée, jamais écrite", () => {
  const p = placeholderEmail('+224 615 53 02 00');
  assert.equal(p, 'p224615530200@phone.occaz.invalid');
  assert.ok(isPlaceholderEmail(p));
  assert.ok(isPlaceholderEmail('P224@PHONE.OCCAZ.INVALID'));
  assert.ok(!isPlaceholderEmail('awa@example.com'));
  assert.equal(realEmail(p), null);
  assert.equal(realEmail('awa@example.com'), 'awa@example.com');
  assert.equal(realEmail(null), null);
});

// ---------------------------------------------------------------- connexion / inscription / réinitialisation
type Row = Record<string, unknown>;
function buildAuth(opts: { user?: Row | null; proof?: Row | null } = {}) {
  const calls = { failed: [] as unknown[][], updates: [] as Row[], created: [] as Row[], sessions: [] as string[], revoked: [] as string[], consumed: [] as string[], mails: [] as unknown[][] };
  const prisma = {
    country: { findUnique: async () => ({ code: 'GN', dialCode: '+224', currencyCode: 'GNF', phoneRegex: null }) },
    user: {
      findUnique: async () => opts.user ?? null,
      findUniqueOrThrow: async () => opts.user,
      create: async ({ data }: { data: Row }) => { calls.created.push(data); return { id: 'new1', ...data }; },
      update: async ({ data }: { data: Row }) => { calls.updates.push(data); return {}; },
    },
  };
  const svc = Object.create(PhoneAuthService.prototype) as PhoneAuthService & Record<string, unknown>;
  svc['prisma'] = prisma;
  svc['challenges'] = {
    resolve: async (_c: string, phone: string) => ({ country: { code: 'GN' }, phone: `+224${phone.replace(/\D/g, '')}` }),
    requireProof: async () => { if (!opts.proof) throw Object.assign(new Error('x'), { key: 'errors.auth.challengeInvalid' }); return opts.proof; },
    consume: async (id: string) => { calls.consumed.push(id); },
  };
  svc['auth'] = {
    recordFailedLogin: async (...a: unknown[]) => { calls.failed.push(a); },
    assertCanSignIn: () => undefined,
    openSession: async (id: string) => { calls.sessions.push(id); return { user: { id }, tokens: { accessToken: 'a' } }; },
  };
  svc['tokens'] = { revokeAll: async (id: string) => { calls.revoked.push(id); } };
  svc['access'] = { invalidate: () => undefined };
  svc['audit'] = { log: async () => undefined };
  svc['packs'] = { allows: () => true, get: async () => ({}) };
  svc['users'] = { me: async () => ({}) };
  return { svc, calls };
}
const meta = { ip: '1.1.1.1', userAgent: 'test' };

test('connexion : bon code secret → session ; mauvais → échec compté', async () => {
  const pinHash = await argon2.hash('482915', { type: argon2.argon2id });
  const user = { id: 'u1', pinHash, phoneVerifiedAt: new Date(), status: 'ACTIVE', failedLoginCount: 2, lockedUntil: null, suspendedUntil: null };
  const ok = buildAuth({ user });
  const res = await ok.svc.login({ countryCode: 'GN', phone: '620000000', pin: '482915' }, meta);
  assert.deepEqual(ok.calls.sessions, ['u1']);
  assert.equal((res as { user: { id: string } }).user.id, 'u1');

  const ko = buildAuth({ user });
  await assert.rejects(() => ko.svc.login({ countryCode: 'GN', phone: '620000000', pin: '111222' }, meta), key('errors.auth.invalidPin'));
  assert.deepEqual(ko.calls.failed, [['u1', 2]]);
  assert.equal(ko.calls.sessions.length, 0);
});

test('connexion : compte inconnu, sans code secret ou numéro non vérifié → même message', async () => {
  const hash = await argon2.hash('482915', { type: argon2.argon2id });
  for (const user of [null, { id: 'u', pinHash: null, phoneVerifiedAt: new Date(), status: 'ACTIVE' }, { id: 'u', pinHash: hash, phoneVerifiedAt: null, status: 'ACTIVE' }, { id: 'u', pinHash: hash, phoneVerifiedAt: new Date(), status: 'DELETED' }]) {
    const { svc, calls } = buildAuth({ user });
    await assert.rejects(() => svc.login({ countryCode: 'GN', phone: '620000000', pin: '482915' }, meta), key('errors.auth.invalidPin'));
    assert.equal(calls.sessions.length, 0);
  }
});

test('connexion : compte verrouillé → refus sans tester le code', async () => {
  const pinHash = await argon2.hash('482915', { type: argon2.argon2id });
  const { svc, calls } = buildAuth({ user: { id: 'u1', pinHash, phoneVerifiedAt: new Date(), status: 'ACTIVE', failedLoginCount: 0, lockedUntil: new Date(Date.now() + 600_000) } });
  await assert.rejects(() => svc.login({ countryCode: 'GN', phone: '620000000', pin: '482915' }, meta), key('errors.auth.accountLocked'));
  assert.equal(calls.sessions.length, 0);
});

test('inscription : sans preuve WhatsApp ou avec un code faible → refus', async () => {
  const noProof = buildAuth({ proof: null });
  await assert.rejects(() => noProof.svc.register({ challengeId: 'c1', pin: '482915', displayName: 'Awa' }, meta, 'fr'), key('errors.auth.challengeInvalid'));
  assert.equal(noProof.calls.created.length, 0);
  const weak = buildAuth({ proof: { id: 'c1', phone: '+224620000000', countryCode: 'GN', locale: 'fr' } });
  await assert.rejects(() => weak.svc.register({ challengeId: 'c1', pin: '123456', displayName: 'Awa' }, meta, 'fr'), key('errors.auth.pinWeak'));
  await assert.rejects(() => weak.svc.register({ challengeId: 'c1', pin: '12ab56', displayName: 'Awa' }, meta, 'fr'), key('errors.auth.pinInvalid'));
  assert.equal(weak.calls.created.length, 0);
});

test('inscription : numéro prouvé + code secret → compte actif, numéro vérifié, adresse de remplacement, preuve consommée', async () => {
  const { svc, calls } = buildAuth({ user: null, proof: { id: 'c1', phone: '+224620000000', countryCode: 'GN', locale: 'fr' } });
  const res = await svc.register({ challengeId: 'c1', pin: '482915', displayName: ' Awa ' }, meta, 'fr');
  const data = calls.created[0];
  assert.equal(data.email, 'p224620000000@phone.occaz.invalid');
  assert.equal(data.phone, '+224620000000');
  assert.equal(data.status, 'ACTIVE');
  assert.equal(data.displayName, 'Awa');
  assert.ok(data.phoneVerifiedAt instanceof Date);
  assert.ok(await argon2.verify(String(data.pinHash), '482915'));
  assert.notEqual(data.pinHash, '482915');
  assert.deepEqual(calls.consumed, ['c1']);
  assert.deepEqual(calls.sessions, ['new1']);
  assert.equal((res as { isNew: boolean }).isNew, true);
});

test('inscription : numéro déjà confirmé sur un compte → refus', async () => {
  const { svc, calls } = buildAuth({ user: { id: 'x', phoneVerifiedAt: new Date(), status: 'ACTIVE' }, proof: { id: 'c1', phone: '+224620000000', countryCode: 'GN', locale: 'fr' } });
  await assert.rejects(() => svc.register({ challengeId: 'c1', pin: '482915', displayName: 'Awa' }, meta, 'fr'), key('errors.auth.phoneTaken'));
  assert.equal(calls.created.length, 0);
  assert.equal(calls.consumed.length, 0);
});

test('nouveau code secret : preuve consommée, verrou levé, tous les appareils déconnectés', async () => {
  const user = { id: 'u1', phone: '+224620000000', phoneVerifiedAt: new Date(), status: 'ACTIVE', suspendedUntil: null };
  const { svc, calls } = buildAuth({ user, proof: { id: 'c2', phone: '+224620000000', countryCode: 'GN', locale: 'fr' } });
  await svc.reset({ challengeId: 'c2', pin: '730264' }, meta);
  const data = calls.updates[0];
  assert.equal(data.failedLoginCount, 0);
  assert.equal(data.lockedUntil, null);
  assert.ok(await argon2.verify(String(data.pinHash), '730264'));
  assert.deepEqual(calls.consumed, ['c2']);
  assert.deepEqual(calls.revoked, ['u1']);
  assert.deepEqual(calls.sessions, ['u1']);
});

test('définir son code depuis le profil : ancien code exigé s’il existe', async () => {
  const pinHash = await argon2.hash('482915', { type: argon2.argon2id });
  const user = { id: 'u1', phone: '+224620000000', phoneVerifiedAt: new Date(), pinHash, failedLoginCount: 0, lockedUntil: null };
  const a = buildAuth({ user });
  a.svc['prisma'] = { ...(a.svc['prisma'] as object), session: { updateMany: async () => ({ count: 0 }) } };
  await assert.rejects(() => a.svc.setPin('u1', { pin: '730264' }), key('errors.auth.wrongPin'));
  await assert.rejects(() => a.svc.setPin('u1', { pin: '730264', currentPin: '000111' }), key('errors.auth.wrongPin'));
  assert.equal(a.calls.failed.length, 2);
  const res = await a.svc.setPin('u1', { pin: '730264', currentPin: '482915' });
  assert.equal(res.success, true);
  assert.equal(a.calls.updates.length, 1);
});

test('ajout d’une adresse : refusée si le compte en a déjà une, si elle est réservée ou prise', async () => {
  const phoneOnly = { id: 'u1', email: 'p224620000000@phone.occaz.invalid', locale: 'fr' };
  const withEmail = buildAuth({ user: { id: 'u1', email: 'awa@example.com' } });
  await assert.rejects(() => withEmail.svc.addEmail('u1', { email: 'b@example.com' }, 'fr'), key('errors.auth.emailAlready'));
  const reserved = buildAuth({ user: phoneOnly });
  await assert.rejects(() => reserved.svc.addEmail('u1', { email: 'x@phone.occaz.invalid' }, 'fr'), key('errors.auth.emailInvalid'));
  const taken = buildAuth({ user: phoneOnly });
  const prismaTaken = taken.svc['prisma'] as { user: { findUnique: () => Promise<Row> } };
  prismaTaken.user.findUnique = async () => ({ id: 'other' });
  await assert.rejects(() => taken.svc.addEmail('u1', { email: 'awa@example.com' }, 'fr'), key('errors.auth.emailTaken'));
});

// ---------------------------------------------------------------- preuve WhatsApp avant compte
function buildChallenges(c: Row | null) {
  const calls = { replies: [] as string[], updates: [] as Row[], asked: 0 };
  const svc = Object.create(PhoneChallengeService.prototype) as PhoneChallengeService & Record<string, unknown>;
  svc['pepper'] = 'p';
  svc['logger'] = { log: () => undefined };
  svc['prisma'] = {
    phoneChallenge: { findFirst: async () => c, update: async ({ data }: { data: Row }) => { calls.updates.push(data); return {}; } },
    user: { findUnique: async () => null },
  };
  svc['settings'] = { get: async () => 'support@occaz.sarl' };
  svc['i18n'] = { t: (k: string) => k };
  svc['whatsapp'] = {
    reply: async (_to: unknown, body: string) => { calls.replies.push(body); return true; },
    askContact: async () => { calls.asked++; return true; },
  };
  return { svc, calls };
}
const challenge = (extra: Row = {}) => ({ id: 'c1', purpose: 'SIGNUP', phone: '+224620000000', locale: 'fr', verifiedAt: null, consumedAt: null, expiresAt: new Date(Date.now() + 600_000), senderId: null, mismatchPhone: null, codeHash: hashToken('ARD-ABC234', 'p'), ...extra });

test('WhatsApp : le bon numéro prouve la création du compte', async () => {
  const { svc, calls } = buildChallenges(challenge());
  assert.equal(await svc.onCode({ phone: '224620000000' }, 'ARD-ABC234'), true);
  assert.ok(calls.updates[0].verifiedAt instanceof Date);
  assert.deepEqual(calls.replies, ['whatsapp.signupVerified']);
});

test('WhatsApp : nouveau code secret → message dédié', async () => {
  const { svc, calls } = buildChallenges(challenge({ purpose: 'RESET' }));
  await svc.onCode({ phone: '224620000000' }, 'ARD-ABC234');
  assert.deepEqual(calls.replies, ['whatsapp.resetVerified']);
});

test("WhatsApp : écrit depuis un autre numéro → rien n'est prouvé, le numéro vu est gardé pour proposition", async () => {
  const { svc, calls } = buildChallenges(challenge());
  await svc.onCode({ phone: '224699999999' }, 'ARD-ABC234');
  assert.equal(calls.updates[0].verifiedAt, undefined);
  assert.equal(calls.updates[0].mismatchPhone, '+224699999999');
  assert.deepEqual(calls.replies, ['whatsapp.wrongNumber']);
});

test('WhatsApp : code inconnu → pas pour nous ; expiré → message ; déjà prouvé → silence ; sans numéro → demande de contact', async () => {
  assert.equal(await buildChallenges(null).svc.onCode({ phone: '1' }, 'ARD-ZZZZZZ'), false);
  const expired = buildChallenges(challenge({ expiresAt: new Date(Date.now() - 1000) }));
  assert.equal(await expired.svc.onCode({ phone: '224620000000' }, 'ARD-ABC234'), true);
  assert.deepEqual(expired.calls.replies, ['whatsapp.expired']);
  const done = buildChallenges(challenge({ verifiedAt: new Date() }));
  await done.svc.onCode({ phone: '224620000000' }, 'ARD-ABC234');
  assert.equal(done.calls.replies.length, 0);
  const noPhone = buildChallenges(challenge());
  await noPhone.svc.onCode({ senderId: 'wa-1' }, 'ARD-ABC234');
  assert.equal(noPhone.calls.asked, 1);
  assert.equal(noPhone.calls.updates[0].senderId, 'wa-1');
});
