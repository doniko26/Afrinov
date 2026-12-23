import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REFRESH_REUSE_GRACE_SECONDS, TokenService } from '../src/auth/token.service';

// Rotation du jeton de rafraîchissement : une réponse perdue sur le réseau ne doit pas déconnecter l'utilisateur ;
// une vraie réutilisation tardive (vol présumé) coupe toujours toute la chaîne.

function build(session: Record<string, unknown>, liveInFamily = 1) {
  const calls = { updated: 0, revokedFamily: 0, created: 0 };
  const prisma = {
    session: {
      findUnique: async () => ({ id: 's1', userId: 'u1', family: 'f', mfaAt: null, expiresAt: new Date(Date.now() + 60_000), user: { id: 'u1', email: 'a@b.c', status: 'ACTIVE' }, ...session }),
      update: async () => { calls.updated++; return {}; },
      updateMany: async () => { calls.revokedFamily++; return { count: 1 }; },
      count: async () => liveInFamily,
      create: async () => { calls.created++; return {}; },
    },
  };
  const jwt = { signAsync: async () => 'access' };
  const tokens = new TokenService(prisma as never, jwt as never, { get: () => undefined } as never);
  return { tokens, calls };
}

const ago = (s: number) => new Date(Date.now() - s * 1000);

test('jeton jamais utilisé : rotation normale (ancien jeton remplacé, nouveau délivré)', async () => {
  const { tokens, calls } = build({ replacedAt: null, revokedAt: null });
  const out = await tokens.rotate('r', {});
  assert.equal(out.tokens.accessToken, 'access');
  assert.equal(calls.updated, 1);
  assert.equal(calls.created, 1);
});

test('ancien jeton rejoué quelques secondes après (réponse perdue) : nouveau jeton, personne n’est déconnecté', async () => {
  const { tokens, calls } = build({ replacedAt: ago(5), revokedAt: ago(5) });
  const out = await tokens.rotate('r', {});
  assert.ok(out.tokens.refreshToken);
  assert.equal(calls.revokedFamily, 0);
  assert.equal(calls.updated, 0); // déjà remplacé : rien à remplacer une seconde fois
  assert.equal(calls.created, 1);
});

test('ancien jeton rejoué bien après la marge : vol présumé, toute la chaîne est révoquée', async () => {
  const { tokens, calls } = build({ replacedAt: ago(REFRESH_REUSE_GRACE_SECONDS + 30), revokedAt: ago(REFRESH_REUSE_GRACE_SECONDS + 30) });
  await assert.rejects(() => tokens.rotate('r', {}), (e: { key?: string }) => Boolean(e.key?.endsWith('invalidRefresh')));
  assert.equal(calls.revokedFamily, 1);
  assert.equal(calls.created, 0);
});

test('dans la marge mais chaîne déjà révoquée (déconnexion entre-temps) : refusé', async () => {
  const { tokens, calls } = build({ replacedAt: ago(5), revokedAt: ago(5) }, 0);
  await assert.rejects(() => tokens.rotate('r', {}), (e: { key?: string }) => Boolean(e.key?.endsWith('invalidRefresh')));
  assert.equal(calls.created, 0);
});

test('jeton révoqué par une déconnexion (jamais remplacé) : refusé même tout de suite', async () => {
  const { tokens, calls } = build({ replacedAt: null, revokedAt: ago(2) });
  await assert.rejects(() => tokens.rotate('r', {}), (e: { key?: string }) => Boolean(e.key?.endsWith('invalidRefresh')));
  assert.equal(calls.created, 0);
});
