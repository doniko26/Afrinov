import test from 'node:test';
import assert from 'node:assert/strict';
import { ListingType, PriceUnit } from '@prisma/client';
import { draftIssues, draftNudgeKey } from '../src/listings/draft-issues';

const base = { type: ListingType.SALE, imagesCount: 3, minImages: 1, priceRequired: true, priceAmount: 120000, priceUnit: PriceUnit.TOTAL };

test('brouillon complet : aucun blocage', () => assert.deepEqual(draftIssues(base), []));
test('0 photo alors qu’une est exigée', () => assert.deepEqual(draftIssues({ ...base, imagesCount: 0 }), [{ code: 'photos', count: 1 }]));
test('une demande n’a pas besoin de photo', () => assert.deepEqual(draftIssues({ ...base, type: ListingType.WANTED, imagesCount: 0 }), []));
test('prix manquant, sauf « sur devis »', () => {
  assert.deepEqual(draftIssues({ ...base, priceAmount: null }), [{ code: 'price' }]);
  assert.deepEqual(draftIssues({ ...base, priceAmount: null, priceUnit: PriceUnit.ON_QUOTE }), []);
});
test('champ obligatoire vide', () => {
  const r = draftIssues({ ...base, requiredAttributes: [{ key: 'size', label: 'Taille' }], attributes: { size: '' } });
  assert.deepEqual(r, [{ code: 'attribute', attr: 'Taille' }]);
});
test('clé du message selon le premier blocage', () => {
  assert.equal(draftNudgeKey([]).key, 'nudge.draft');
  assert.deepEqual(draftNudgeKey([{ code: 'photos', count: 2 }]), { key: 'nudge.draftPhotos', params: { count: 2 } });
  assert.equal(draftNudgeKey([{ code: 'price' }]).key, 'nudge.draftPrice');
  assert.deepEqual(draftNudgeKey([{ code: 'attribute', attr: 'Taille' }]).params, { attr: 'Taille' });
});
