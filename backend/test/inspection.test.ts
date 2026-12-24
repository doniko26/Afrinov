import { test } from 'node:test';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import { DepositStatus, InspectionPhase, OrderKind, OrderStatus } from '@prisma/client';
import { zonesFor, ALL_ZONES, canAddPhotos, suggestedPhase } from '../src/orders/inspection.logic';
import { StorageService } from '../src/storage/storage.service';
import { InspectionsService } from '../src/orders/inspections.service';
import { signPrivateDoc, thumbKeyOf, verifyPrivateDoc } from '../src/storage/private-doc';

const rental = { kind: OrderKind.RENTAL, status: OrderStatus.ACCEPTED, completedAt: null, depositStatus: null };

test('état des lieux : entrée puis sortie, fermé quand la caution est arrêtée', () => {
  assert.equal(canAddPhotos(rental, InspectionPhase.IN), true);
  assert.equal(canAddPhotos(rental, InspectionPhase.OUT), false);
  const done = { ...rental, status: OrderStatus.COMPLETED, completedAt: new Date() };
  assert.equal(canAddPhotos(done, InspectionPhase.IN), true);
  assert.equal(canAddPhotos({ ...done, completedAt: new Date(Date.now() - 3 * 86_400_000) }, InspectionPhase.IN), false);
  assert.equal(canAddPhotos({ ...done, depositStatus: DepositStatus.DISPUTED }, InspectionPhase.OUT), true);
  assert.equal(canAddPhotos({ ...done, depositStatus: DepositStatus.SETTLED }, InspectionPhase.OUT), false);
  assert.equal(canAddPhotos({ ...rental, kind: OrderKind.PURCHASE }, InspectionPhase.IN), false);
});

test('photos privées : liens signés, pièces d’identité toujours exclues', () => {
  const secret = 'secret-de-test-assez-long';
  for (const [key, ok] of [['private/inspections/o1/a.webp', true], ['private/identity/u1/a.webp', false], ['private/inspections/../identity/a.webp', false]] as const) {
    const { expires, sig } = signPrivateDoc(key, secret);
    assert.equal(verifyPrivateDoc(key, expires, sig, secret), ok, key);
  }
});

test('état des lieux : un tiers ne voit rien, une photo ancienne ne se retire plus', async () => {
  const order = { id: 'o1', reference: 'CMD-1', buyerId: 'tenant', sellerId: 'owner', ...rental, listing: { title: 'Studio' } };
  const photo = { id: 'p1', orderId: 'o1', authorId: 'tenant', phase: InspectionPhase.IN, key: 'private/inspections/o1/a.webp', createdAt: new Date(Date.now() - 3_600_000) };
  const prisma = {
    order: { findFirst: async () => order },
    orderInspectionPhoto: { findMany: async () => [photo], findFirst: async () => photo },
  };
  const service = new InspectionsService(prisma as never, { signedImageUrl: (k: string) => `signed:${k}` } as never, {} as never, {} as never);
  const user = (id: string, permissions: string[] = []) => ({ id, roles: [], permissions }) as never;
  await assert.rejects(service.list(user('intrus'), 'o1'));
  const staff = await service.list(user('staff', ['orders.view_all']), 'o1');
  assert.equal(staff.canAdd.IN, false);
  const mine = await service.list(user('tenant'), 'o1');
  assert.equal(mine.photos[0].by, 'TENANT');
  assert.equal(mine.photos[0].thumbUrl, 'signed:private/inspections/o1/a_thumb.webp');
  assert.equal(mine.photos[0].removable, false);
  await assert.rejects(service.remove(user('tenant'), 'o1', 'p1'));
});

test('état des lieux : à la remise des clés on propose l’entrée, à la fin la sortie', () => {
  const start = new Date('2026-01-10T10:00:00Z');
  const after = (hours: number) => new Date(start.getTime() + hours * 3_600_000);
  const done = { ...rental, status: OrderStatus.COMPLETED, completedAt: start };
  assert.equal(suggestedPhase(rental, null, null), InspectionPhase.IN);
  // un mois : entrée à la remise, sortie le dernier jour
  assert.equal(suggestedPhase(done, start, after(720), after(1).getTime()), InspectionPhase.IN);
  assert.equal(suggestedPhase(done, start, after(720), after(700).getTime()), InspectionPhase.OUT);
  // deux heures : entrée d'abord, sortie à mi-parcours
  assert.equal(suggestedPhase(done, start, after(2), after(0.2).getTime()), InspectionPhase.IN);
  assert.equal(suggestedPhase(done, start, after(2), after(1.5).getTime()), InspectionPhase.OUT);
  // durée inconnue : les 48 h d'entrée, puis la sortie
  assert.equal(suggestedPhase(done, start, null, after(5).getTime()), InspectionPhase.IN);
  assert.equal(suggestedPhase(done, start, null, after(72).getTime()), InspectionPhase.OUT);
  assert.equal(suggestedPhase({ ...done, depositStatus: DepositStatus.CLAIMED }, start, after(720), after(1).getTime()), InspectionPhase.OUT);
});

test('état des lieux : un bail de deux ans garde ses photos, une location finie depuis longtemps non', async () => {
  const completedAt = new Date(Date.now() - 400 * 86_400_000);
  const order = (periods: number) => ({ depositStatus: null, status: OrderStatus.COMPLETED, completedAt, handoverAt: completedAt, deliveredAt: null, rentalEndsAt: null, periods, listing: { priceUnit: 'PER_MONTH' } });
  const deleted: string[] = [];
  const prisma = {
    orderInspectionPhoto: {
      findMany: async () => [{ id: 'long', key: 'k1', order: order(24) }, { id: 'court', key: 'k2', order: order(1) }],
      delete: async ({ where }: { where: { id: string } }) => void deleted.push(where.id),
    },
  };
  const service = new InspectionsService(prisma as never, { deleteImage: async () => {} } as never, {} as never, {} as never);
  assert.equal(await service.purge(), 1);
  assert.deepEqual(deleted, ['court']);
});

test('photos d’état des lieux : miniature créée, ancienne photo sans miniature encore lisible, tout est supprimé', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'edl-'));
  const values: Record<string, string> = { 'storage.driver': 'local', 'storage.privateUploadDir': dir, 'jwt.accessSecret': 'secret-de-test-assez-long' };
  const storage = new StorageService({ get: (k: string) => values[k] } as never);
  const jpeg = await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#888888' } }).jpeg().toBuffer();
  const key = await storage.savePrivatePhoto(jpeg, 'inspections/o1');
  const thumb = await sharp(await storage.readPrivate(thumbKeyOf(key))).metadata();
  assert.deepEqual([thumb.width, thumb.height], [360, 360]);
  const signed = signPrivateDoc(thumbKeyOf(key), values['jwt.accessSecret']);
  await storage.delete(thumbKeyOf(key)); // comme une photo enregistrée avant les miniatures
  const full = await sharp(await storage.readSignedDocument(thumbKeyOf(key), signed.expires, signed.sig)).metadata();
  assert.equal(full.width, 1200);
  await storage.deleteImage(await storage.savePrivatePhoto(jpeg, 'inspections/o2'));
  assert.deepEqual(await readdir(join(dir, 'private/inspections/o2')), []);
  await rm(dir, { recursive: true, force: true });
});

test('zones selon le bien loué ; une zone étrangère au bien n’est pas enregistrée', async () => {
  assert.ok(zonesFor('locations', 'immobilier').includes('KITCHEN'));
  assert.ok(zonesFor('location-vehicules', 'vehicules').includes('FRONT'));
  assert.ok(!zonesFor('terrains', 'immobilier').includes('KITCHEN'));
  assert.ok(zonesFor(undefined, undefined).every((z) => ALL_ZONES.includes(z)));
  const saved: (string | null)[] = [];
  const order = { id: 'o1', reference: 'CMD1', buyerId: 'b', sellerId: 's', kind: 'RENTAL', status: 'ACCEPTED', completedAt: null, depositStatus: null, periods: 1, rentalEndsAt: null, handoverAt: null, deliveredAt: null, listing: { title: 'Villa', priceUnit: 'PER_MONTH', category: { slug: 'locations', parent: { slug: 'immobilier' } } } };
  const prisma = {
    order: { findFirst: async () => order },
    orderInspectionPhoto: { count: async () => 1, create: async ({ data }: { data: { zone: string | null } }) => void saved.push(data.zone), findMany: async () => [] },
  };
  const service = new InspectionsService(prisma as never, { savePrivatePhoto: async () => 'private/inspections/o1/a.webp' } as never, {} as never, { emitToUsers: () => {} } as never);
  const user = { id: 'b', roles: [], permissions: [] } as never;
  const file = { buffer: Buffer.from('x') } as never;
  await service.add(user, 'o1', 'IN', file, 'KITCHEN');
  const res = await service.add(user, 'o1', 'IN', file, 'FRONT');
  assert.deepEqual(saved, ['KITCHEN', null]);
  assert.ok(res.zones.includes('KITCHEN'));
});
