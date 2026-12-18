import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ListingsService } from '../src/listings/listings.service';

// Les pages « ville + catégorie » du plan du site : une annonce compte aussi pour les catégories parentes, jamais de page vide.
test('plan du site : combinaisons ville + catégorie avec cumul sur les catégories parentes', async () => {
  const prisma = {
    listing: {
      groupBy: async () => [
        { countryCode: 'GN', cityId: 'c1', categoryId: 'leaf-a', _count: { _all: 3 } },
        { countryCode: 'GN', cityId: 'c1', categoryId: 'leaf-b', _count: { _all: 2 } },
        { countryCode: 'GN', cityId: 'gone', categoryId: 'leaf-a', _count: { _all: 9 } }, // ville supprimée : ignorée
      ],
    },
    city: { findMany: async () => [{ id: 'c1', slug: 'conakry', name: 'Conakry' }] },
  };
  const categories = {
    ancestors: async (id: string) => (id === 'leaf-a' ? [{ slug: 'vehicules' }, { slug: 'voitures' }] : [{ slug: 'vehicules' }, { slug: 'motos' }]),
  };
  const svc = Object.create(ListingsService.prototype) as ListingsService & Record<string, unknown>;
  svc['prisma'] = prisma;
  svc['categories'] = categories;
  const rows = await svc.sitemapCombos();
  const by = Object.fromEntries(rows.map((r) => [r.category, r.count]));
  assert.equal(by['vehicules'], 5);
  assert.equal(by['voitures'], 3);
  assert.equal(by['motos'], 2);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.cc === 'gn' && r.city === 'conakry'));
  assert.equal(rows[0].category, 'vehicules'); // trié par nombre d'annonces décroissant
});
