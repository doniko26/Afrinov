import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { OtpService } from '../src/auth/otp.service';
import { TokenService } from '../src/auth/token.service';
import { clientIp } from '../src/common/utils/request-context';
import configuration from '../src/config/configuration';
import { ListingsService } from '../src/listings/listings.service';
import { OrdersService } from '../src/orders/orders.service';
import { UsersService } from '../src/users/users.service';

test("adresse du client : l'en-tête X-Forwarded-For inventé par le client est ignoré", () => {
  delete process.env.RENDER;
  const req = { headers: { 'x-forwarded-for': '6.6.6.6', 'cf-connecting-ip': '7.7.7.7' }, ip: '10.0.0.1' };
  assert.equal(clientIp(req as never), '10.0.0.1');
  process.env.RENDER = 'true';
  assert.equal(clientIp(req as never), '7.7.7.7');
  delete process.env.RENDER;
});

test('code à 6 chiffres : plus aucun essai quand la limite est atteinte, même avec le bon code', async () => {
  const prisma = {
    otpCode: {
      findFirst: async () => ({ id: '1', attempts: 4, expiresAt: new Date(Date.now() + 60_000), codeHash: 'x' }),
      updateMany: async () => ({ count: 0 }), // une autre requête a pris le dernier essai
    },
  };
  const otp = new OtpService(prisma as never, {} as never, { get: () => 'pepper' } as never);
  await assert.rejects(() => otp.verify('a@b.c', 'EMAIL_VERIFICATION' as never, '000000'), (e: { key?: string }) => Boolean(e.key?.endsWith('tooManyAttempts')));
});

test('annonce suspendue : impossible de l’archiver pour la remettre ensuite en ligne', async () => {
  const prisma = { listing: { findFirst: async () => ({ id: 'l', sellerId: 'u', status: 'SUSPENDED' }) } };
  const svc = new ListingsService(prisma as never, ...(Array(20).fill({}) as never[]) as [never]);
  await assert.rejects(() => svc.archive({ id: 'u' } as never, 'l'), (e: { key?: string }) => Boolean(e.key?.endsWith('invalidStatus')));
});

test('commande terminée : l’administration ne peut plus changer son état', async () => {
  const prisma = { order: { findFirst: async () => ({ id: 'o', status: 'COMPLETED' }) } };
  const svc = new (OrdersService as unknown as new (...a: unknown[]) => OrdersService)(prisma, ...Array(20).fill({ registerHandler: () => undefined, get: () => '' }));
  await assert.rejects(() => svc.adminSetStatus({ id: 'a' } as never, 'o', 'CANCELLED' as never), (e: { key?: string }) => Boolean(e.key?.endsWith('invalidTransition')));
});

test('suppression de compte refusée tant que de l’argent ou une commande est en cours', async () => {
  const prisma = { order: { count: async () => 1 }, deliveryRequest: { count: async () => 0 } };
  const svc = new (UsersService as unknown as new (...a: unknown[]) => UsersService)(prisma, ...Array(10).fill({}));
  await assert.rejects(() => svc.deleteMe('u'), (e: { key?: string }) => Boolean(e.key?.endsWith('hasActiveOrders')));
});

/** Garde appelée avec un jeton donné : renvoie les droits accordés à la requête. */
async function rightsFor(payload: { sub: string; mfa?: boolean }, admin2fa = true) {
  const req: { headers: Record<string, string>; user?: { roles: string[]; permissions: string[] } } = { headers: { authorization: 'Bearer x' } };
  const state = { id: 'a', status: 'ACTIVE', emailVerified: true, roles: ['SUPER_ADMIN'], permissions: ['users.view'] };
  const guard = new JwtAuthGuard(
    { getAllAndOverride: () => false } as never,
    { verifyAsync: async () => payload } as never,
    { get: async () => state, isStaff: () => true } as never,
    { bool: async () => false } as never,
    { get: () => admin2fa } as never,
  );
  await guard.canActivate({ getType: () => 'http', getHandler: () => 0, getClass: () => 0, switchToHttp: () => ({ getRequest: () => req }) } as never);
  return req.user!;
}

test('administrateur sans code e-mail : aucun rôle ni permission', async () => {
  assert.deepEqual((await rightsFor({ sub: 'a' })).permissions, []);
  assert.deepEqual((await rightsFor({ sub: 'a' })).roles, []);
  assert.deepEqual((await rightsFor({ sub: 'a', mfa: true })).permissions, ['users.view']);
  assert.deepEqual((await rightsFor({ sub: 'a' }, false)).permissions, ['users.view']); // secours ADMIN_2FA=false
});

test('session administrateur de plus de 30 jours : un nouveau code est exigé', async () => {
  let revoked = false;
  const prisma = {
    session: {
      findUnique: async () => ({ userId: 'a', family: 'f', mfaAt: new Date(Date.now() - 31 * 86_400_000), expiresAt: new Date(Date.now() + 60_000), user: { status: 'ACTIVE' } }),
      updateMany: async () => { revoked = true; return { count: 1 }; },
    },
  };
  const tokens = new TokenService(prisma as never, {} as never, { get: () => undefined } as never);
  await assert.rejects(() => tokens.rotate('r', {}), (e: { key?: string }) => Boolean(e.key?.endsWith('invalidRefresh')));
  assert.ok(revoked);
});

test('réglages e-mail : des guillemets collés par erreur sont ignorés', () => {
  const saved = { ...process.env };
  Object.assign(process.env, { SMTP_HOST: '""', MAIL_FROM: '"Occa’Z Market <a@b.c>"', BREVO_API_KEY: " 'xkeysib-1' " });
  const { mail } = configuration();
  process.env = saved;
  assert.equal(mail.host, '');
  assert.equal(mail.from, 'Occa’Z Market <a@b.c>');
  assert.equal(mail.brevo.apiKey, 'xkeysib-1');
});
