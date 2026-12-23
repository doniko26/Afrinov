import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateDocKey, signPrivateDoc, verifyPrivateDoc } from '../src/storage/private-doc';
import { StorageService } from '../src/storage/storage.service';

const SECRET = 'secret-de-test-assez-long';
const KEY = 'private/applications/abc123/0f8e.pdf';

test('clés autorisées : seulement les PDF privés de CV et de candidatures', () => {
  assert.equal(isPrivateDocKey(KEY), true);
  assert.equal(isPrivateDocKey('private/cv/u1/x.pdf'), true);
  assert.equal(isPrivateDocKey('private/identity/u1/x.webp'), false); // pièces d'identité : jamais par ce chemin
  assert.equal(isPrivateDocKey('private/cv/../identity/x.pdf'), false);
  assert.equal(isPrivateDocKey('cv/u1/x.pdf'), false); // ancien fichier public
  assert.equal(isPrivateDocKey('https://x/y.pdf'), false);
});

test('lien signé : valide, falsifié, expiré, autre fichier', () => {
  const now = Date.now();
  const { expires, sig } = signPrivateDoc(KEY, SECRET, now);
  assert.equal(verifyPrivateDoc(KEY, expires, sig, SECRET, now + 60_000), true);
  assert.equal(verifyPrivateDoc(KEY, expires, sig.replace(/.$/, sig.endsWith('0') ? '1' : '0'), SECRET, now), false);
  assert.equal(verifyPrivateDoc('private/applications/autre/0f8e.pdf', expires, sig, SECRET, now), false);
  assert.equal(verifyPrivateDoc(KEY, expires + 1, sig, SECRET, now), false); // échéance modifiée
  assert.equal(verifyPrivateDoc(KEY, expires, sig, 'autre-secret', now), false);
  assert.equal(verifyPrivateDoc(KEY, expires, sig, SECRET, now + 3 * 3600 * 1000), false); // expiré
  assert.equal(verifyPrivateDoc(KEY, expires, 'zz', SECRET, now), false);
  assert.equal(verifyPrivateDoc(KEY, expires, sig, '', now), false); // pas de secret : rien n'est valide
});

test('StorageService : une clé privée devient un lien signé, jamais une URL publique', () => {
  const cfg = { get: (k: string) => ({ 'storage.driver': 'local', publicApiUrl: 'https://api-market.occaz.sarl', apiPrefix: 'api/v1', 'jwt.accessSecret': SECRET, 'storage.privateUploadDir': '/tmp/pv-test', 'storage.uploadDir': '/tmp/up-test' } as Record<string, string>)[k] };
  const storage = new StorageService(cfg as never);
  const url = storage.documentUrl(KEY)!;
  assert.match(url, /^https:\/\/api-market\.occaz\.sarl\/api\/v1\/files\/doc\?k=/);
  const q = new URL(url).searchParams;
  assert.equal(q.get('k'), KEY);
  assert.equal(verifyPrivateDoc(q.get('k')!, Number(q.get('e')), q.get('s')!, SECRET), true);
  assert.equal(storage.keyFromUrl(KEY), KEY); // la base stocke la clé : suppression et comparaison fonctionnent
  assert.equal(storage.documentUrl(null), null);
});

test('StorageService : PDF privé enregistré hors du dossier public, relu par lien signé, refus sans signature', async () => {
  const fs = await import('node:fs/promises');
  const dir = await fs.mkdtemp('/tmp/pdf-priv-');
  const cfg = { get: (k: string) => ({ 'storage.driver': 'local', publicApiUrl: 'http://x', apiPrefix: 'api/v1', 'jwt.accessSecret': SECRET, 'storage.privateUploadDir': `${dir}/private`, 'storage.uploadDir': `${dir}/public` } as Record<string, string>)[k] };
  const storage = new StorageService(cfg as never);
  const pdf = Buffer.from('%PDF-1.4 contenu');
  const key = await storage.savePrivatePdf(pdf, 'applications/l1');
  assert.ok(isPrivateDocKey(key));
  await assert.rejects(fs.access(`${dir}/public/${key}`)); // rien dans le dossier servi publiquement
  const q = new URL(storage.documentUrl(key)!).searchParams;
  assert.deepEqual(await storage.readSignedDocument(key, Number(q.get('e')), q.get('s')!), pdf);
  await assert.rejects(storage.readSignedDocument(key, Number(q.get('e')), '0'.repeat(64)));
  await assert.rejects(storage.savePrivatePdf(Buffer.from('pas un pdf'), 'cv/u1')); // signature du fichier vérifiée
});
