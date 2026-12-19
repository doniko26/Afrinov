import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AuthService } from '../src/auth/auth.service';

type Calls = { issued: unknown[][]; sent: unknown[][]; cancelled: unknown[][]; created: Record<string, unknown>[]; updated: Record<string, unknown>[]; revoked: string[]; sessions: unknown[][] };

/** AuthService sans base ni réseau : seuls les collaborateurs utilisés par la connexion par code sont simulés. */
function build(opts: { user?: Record<string, unknown> | null; mailReady?: boolean; mailOk?: boolean; codesLastHour?: number; attemptsLastHour?: number; issueError?: { key: string; params?: { seconds: number } } | null; verifyError?: Error | null } = {}) {
  const calls: Calls = { issued: [], sent: [], cancelled: [], created: [], updated: [], revoked: [], sessions: [] };
  const prisma = {
    user: {
      findUnique: async () => opts.user ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => { calls.created.push(data); return { id: 'new1', ...data }; },
      update: async ({ data }: { data: Record<string, unknown> }) => { calls.updated.push(data); return {}; },
    },
    otpCode: { count: async () => opts.codesLastHour ?? 0, aggregate: async () => ({ _sum: { attempts: opts.attemptsLastHour ?? 0 } }) },
    country: { findUnique: async () => null },
  };
  const svc = Object.create(AuthService.prototype) as AuthService & Record<string, unknown>;
  svc['prisma'] = prisma;
  svc['settings'] = { number: async (k: string) => (k === 'auth.otpResendSeconds' ? 60 : 10) };
  svc['mail'] = {
    status: async () => ({ ready: opts.mailReady !== false }),
    sendTemplate: async (...args: unknown[]) => { calls.sent.push(args); return { ok: opts.mailOk !== false }; },
  };
  svc['otp'] = {
    issue: async (...args: unknown[]) => { calls.issued.push(args); if (opts.issueError) throw opts.issueError; return { code: '123456', ttlMinutes: 10 }; },
    cancel: async (...args: unknown[]) => { calls.cancelled.push(args); },
    verify: async () => { if (opts.verifyError) throw opts.verifyError; },
  };
  svc['tokens'] = { revokeAll: async (id: string) => { calls.revoked.push(id); } };
  svc['access'] = { invalidate: () => undefined };
  svc['audit'] = { log: async () => undefined };
  svc['packs'] = { allows: () => true, get: async () => ({}) };
  svc['openSession'] = async (...args: unknown[]) => { calls.sessions.push(args); return { user: { id: args[0] }, tokens: { accessToken: 'a' } }; };
  return { svc, calls };
}

const rejectsKey = (key: string) => (e: unknown) => (e as { key?: string }).key === key;

test('demande de code : compte inconnu → un code part quand même (réponse identique, pas d’énumération)', async () => {
  const { svc, calls } = build({ user: null });
  const res = await svc.requestLoginCode({ email: 'Nouveau@Example.com' }, 'fr');
  assert.deepEqual(res, { sent: true, resendSeconds: 60, ttlMinutes: 10 });
  assert.equal(calls.issued[0][0], 'nouveau@example.com');
  assert.equal(calls.issued[0][2], undefined);
  assert.equal(calls.sent[0][2], 'loginCode');
  assert.deepEqual(calls.sent[0][3], { code: '123456', minutes: 10 });
});

test('demande de code : compte banni ou supprimé → même réponse, mais aucun e-mail', async () => {
  for (const status of ['BANNED', 'DELETED']) {
    const { svc, calls } = build({ user: { id: 'u1', status, locale: 'fr' } });
    const res = await svc.requestLoginCode({ email: 'a@b.co' }, 'fr');
    assert.equal(res.sent, true);
    assert.equal(calls.issued.length, 0);
    assert.equal(calls.sent.length, 0);
  }
});

test('demande de code : e-mail du compte dans sa langue, service d’envoi indisponible, plafond horaire', async () => {
  const known = build({ user: { id: 'u1', status: 'ACTIVE', locale: 'pt' } });
  await known.svc.requestLoginCode({ email: 'a@b.co', locale: 'en' }, 'fr');
  assert.equal(known.calls.sent[0][1], 'pt');
  assert.equal(known.calls.issued[0][2], 'u1');

  await assert.rejects(() => build({ mailReady: false }).svc.requestLoginCode({ email: 'a@b.co' }, 'fr'), rejectsKey('errors.mail.unavailable'));
  await assert.rejects(() => build({ codesLastHour: 10 }).svc.requestLoginCode({ email: 'a@b.co' }, 'fr'), rejectsKey('errors.auth.loginCodeLimit'));
});

test('demande de code : un code vient de partir → pas de nouvel e-mail, temps d’attente restant renvoyé ; envoi raté → code annulé', async () => {
  const recent = build({ issueError: { key: 'errors.auth.resendTooSoon', params: { seconds: 42 } } });
  const res = await recent.svc.requestLoginCode({ email: 'a@b.co' }, 'fr');
  assert.equal(res.resendSeconds, 42);
  assert.equal(recent.calls.sent.length, 0);

  const failed = build({ mailOk: false });
  await assert.rejects(() => failed.svc.requestLoginCode({ email: 'a@b.co' }, 'fr'), rejectsKey('errors.mail.unavailable'));
  assert.equal(failed.calls.cancelled.length, 1);
});

test('vérification : adresse nouvelle → compte créé et déjà vérifié, marqué « nouveau », sans droits d’administration', async () => {
  const { svc, calls } = build({ user: null });
  const res = await svc.verifyLoginCode({ email: 'Awa.Diallo@Example.com', code: '123456', locale: 'fr' }, { ip: '1.1.1.1', userAgent: '' }, 'fr');
  assert.equal(res.isNew, true);
  assert.equal(calls.created[0].email, 'awa.diallo@example.com');
  assert.equal(calls.created[0].status, 'ACTIVE');
  assert.ok(calls.created[0].emailVerifiedAt instanceof Date);
  assert.equal(calls.created[0].displayName, 'awa.diallo');
  assert.equal(calls.created[0].passwordHash, undefined);
  assert.equal(calls.sessions[0][2], null); // pas d'authentification renforcée : jamais l'administration
});

test('vérification : compte vérifié → simple connexion, mot de passe et numéros intacts', async () => {
  const { svc, calls } = build({ user: { id: 'u1', status: 'ACTIVE', emailVerifiedAt: new Date(), suspendedUntil: null, phoneVerifiedAt: null } });
  const res = await svc.verifyLoginCode({ email: 'a@b.co', code: '123456' }, { ip: '1.1.1.1', userAgent: '' }, 'fr');
  assert.equal(res.isNew, false);
  assert.equal(calls.created.length, 0);
  assert.equal(calls.revoked.length, 0);
  assert.equal('passwordHash' in calls.updated[0], false);
});

test('vérification : compte jamais vérifié → le code prouve l’adresse : ancien mot de passe, numéro non vérifié et sessions retirés', async () => {
  const { svc, calls } = build({ user: { id: 'u9', status: 'PENDING_VERIFICATION', emailVerifiedAt: null, suspendedUntil: null, phoneVerifiedAt: null } });
  await svc.verifyLoginCode({ email: 'a@b.co', code: '123456' }, { ip: '1.1.1.1', userAgent: '' }, 'fr');
  assert.deepEqual(calls.revoked, ['u9']);
  assert.equal(calls.updated[0].passwordHash, null);
  assert.equal(calls.updated[0].phone, null);
  assert.equal(calls.updated[0].status, 'ACTIVE');
});

test('vérification : mauvais code, trop d’essais, compte banni ou supprimé → refusé, aucun compte créé', async () => {
  const bad = build({ verifyError: Object.assign(new Error('x'), { key: 'errors.auth.invalidCode' }) });
  await assert.rejects(() => bad.svc.verifyLoginCode({ email: 'a@b.co', code: '000000' }, { ip: '1.1.1.1', userAgent: '' }, 'fr'), rejectsKey('errors.auth.invalidCode'));
  assert.equal(bad.calls.created.length, 0);

  await assert.rejects(() => build({ attemptsLastHour: 15 }).svc.verifyLoginCode({ email: 'a@b.co', code: '123456' }, { ip: '', userAgent: '' }, 'fr'), rejectsKey('errors.auth.loginCodeLimit'));

  for (const status of ['BANNED', 'DELETED']) {
    const { svc, calls } = build({ user: { id: 'u1', status, emailVerifiedAt: new Date(), suspendedUntil: null } });
    await assert.rejects(() => svc.verifyLoginCode({ email: 'a@b.co', code: '123456' }, { ip: '', userAgent: '' }, 'fr'));
    assert.equal(calls.sessions.length, 0);
  }
});
