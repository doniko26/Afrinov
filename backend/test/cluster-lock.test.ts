import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ClusterLockService } from '../src/prisma/cluster-lock.service';

// Verrou entre instances : une seule exécute la tâche ; l'erreur de la tâche remonte ; une base injoignable n'exécute rien.

function fakePrisma(locked: boolean | 'down') {
  return {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      if (locked === 'down') throw new Error('base injoignable');
      const tx = { $queryRaw: async () => [{ locked }] };
      return fn(tx);
    },
  };
}

test('verrou obtenu : la tâche s’exécute et sa valeur est renvoyée', async () => {
  const lock = new ClusterLockService(fakePrisma(true) as never);
  let runs = 0;
  const out = await lock.runExclusive('t', async () => { runs++; return 42; });
  assert.deepEqual(out, { ran: true, value: 42 });
  assert.equal(runs, 1);
});

test('verrou déjà pris par une autre instance : la tâche ne s’exécute pas', async () => {
  const lock = new ClusterLockService(fakePrisma(false) as never);
  let runs = 0;
  const out = await lock.runExclusive('t', async () => { runs++; });
  assert.deepEqual(out, { ran: false });
  assert.equal(runs, 0);
});

test('une erreur dans la tâche remonte à l’appelant (le planificateur la journalise)', async () => {
  const lock = new ClusterLockService(fakePrisma(true) as never);
  await assert.rejects(() => lock.runExclusive('t', async () => { throw new Error('boum'); }), /boum/);
});

test('base injoignable : la tâche ne s’exécute pas et rien ne plante', async () => {
  const lock = new ClusterLockService(fakePrisma('down') as never);
  let runs = 0;
  const out = await lock.runExclusive('t', async () => { runs++; });
  assert.deepEqual(out, { ran: false });
  assert.equal(runs, 0);
});
