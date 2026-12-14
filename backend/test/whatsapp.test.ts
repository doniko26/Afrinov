import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { sameWhatsappNumber } from '../src/common/utils/text.util';
import { WhatsappService } from '../src/whatsapp/whatsapp.service';

const service = (cfg: Record<string, string>, enabled = true, mode = 'user_sends') =>
  new WhatsappService(
    { get: () => ({ businessNumber: '', phoneNumberId: '', token: '', appSecret: '', verifyToken: '', template: '', apiUrl: 'http://x', ...cfg }) } as never,
    { get: async () => mode, bool: async () => enabled } as never,
  );
const full = { businessNumber: '221770000000', phoneNumberId: '1', token: 't', appSecret: 's', verifyToken: 'v' };

test('le numéro vu par WhatsApp doit être celui saisi', () => {
  assert.ok(sameWhatsappNumber('+224620000000', '224620000000'));
  assert.ok(!sameWhatsappNumber('+224620000000', '224620000001'));
  assert.ok(!sameWhatsappNumber('+224620000000', ''));
  // Côte d'Ivoire et Bénin : ancien numéro à 8 chiffres encore connu de WhatsApp
  assert.ok(sameWhatsappNumber('+2250701020304', '22501020304'));
  assert.ok(sameWhatsappNumber('+2290197000000', '22997000000'));
  // hors de ces deux pays, aucune tolérance
  assert.ok(!sameWhatsappNumber('+2210701020304', '22101020304'));
});

test("non configuré : la vérification n'est jamais exigée, même activée", async () => {
  assert.equal(await service({}).required(), false);
  assert.equal(await service(full).required(), true);
  assert.equal(await service(full, false).required(), false);
  assert.deepEqual(service(full).missing('business_sends'), ['WHATSAPP_TEMPLATE']);
});

test('signature Meta obligatoire', () => {
  const body = Buffer.from('{"a":1}');
  const good = `sha256=${createHmac('sha256', 's').update(body).digest('hex')}`;
  assert.ok(service(full).checkSignature(body, good));
  assert.ok(!service(full).checkSignature(body, 'sha256=00'));
  assert.ok(!service(full).checkSignature(body, undefined));
  assert.ok(!service({}).checkSignature(body, good));
});
