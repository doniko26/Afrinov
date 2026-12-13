import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Logger } from '@nestjs/common';
import { MailService } from '../src/mail/mail.service';

Logger.overrideLogger(false);
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const i18n = { t: (key: string) => key, has: () => false };
const make = (values: Record<string, unknown>) => new MailService({ get: (k: string) => values[k] } as never, i18n as never);
const gmail = { clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh', user: 'moi@gmail.com' };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

test('développement sans service : affiché en console', async () => {
  const res = await make({ env: 'development' }).send('a@b.co', 'Sujet', 'Code 123456');
  assert.deepEqual(res, { ok: true, provider: 'console' });
});

test('production sans service : échec explicite, jamais un faux succès', async () => {
  const mail = make({ env: 'production' });
  assert.equal((await mail.send('a@b.co', 'Sujet', 'Code 123456')).ok, false);
  assert.equal((await mail.status()).ready, false);
});

test('jeton Gmail expiré : cause reconnue', async () => {
  globalThis.fetch = (async () => json(400, { error: 'invalid_grant' })) as typeof fetch;
  const mail = make({ env: 'production', 'mail.gmail': gmail });
  const res = await mail.send('a@b.co', 'Sujet', 'Code 123456');
  assert.equal(res.ok, false);
  assert.equal(res.problem, 'gmail_token_expired');
  assert.equal((await mail.status(true)).ready, false);
});

test('Gmail en panne : Brevo prend le relais', async () => {
  const calls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    calls.push(String(url));
    if (String(url).includes('oauth2.googleapis.com')) return json(400, { error: 'invalid_grant' });
    return json(201, { messageId: 'x' });
  }) as typeof fetch;
  const res = await make({ env: 'production', 'mail.gmail': gmail, 'mail.brevo': { apiKey: 'k', sender: 'moi@gmail.com' } }).send('a@b.co', 'Sujet', 'Code 123456');
  assert.deepEqual(res, { ok: true, provider: 'brevo' });
  assert.equal(calls.filter((u) => u.includes('oauth2')).length, 1);
});

test('panne passagère : un second essai', async () => {
  let sends = 0;
  globalThis.fetch = (async () => (++sends === 1 ? json(503, {}) : json(201, {}))) as typeof fetch;
  const res = await make({ env: 'production', 'mail.brevo': { apiKey: 'k', sender: 'moi@gmail.com' } }).send('a@b.co', 'Sujet', 'Code 123456');
  assert.equal(res.ok, true);
  assert.equal(sends, 2);
});

test('Brevo : expéditeur non validé détecté', async () => {
  globalThis.fetch = (async () => json(200, { senders: [{ email: 'autre@x.co', active: true }] })) as typeof fetch;
  const status = await make({ env: 'production', 'mail.brevo': { apiKey: 'k', sender: 'moi@gmail.com' } }).status(true);
  assert.equal(status.providers[0].problem, 'brevo_sender_unverified');
});
