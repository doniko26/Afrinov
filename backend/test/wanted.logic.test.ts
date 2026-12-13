import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wantedMatchWhere, type WantedInput } from '../src/listings/wanted.logic';

const base: WantedInput = { sellerId: 'u1', countryCode: 'GN', cityId: 'c1', priceUnit: 'PER_MONTH', priceInPivot: 100, attributes: { property_type: 'apartment', rooms: 3 } };
const rules = [
  { key: 'property_type', type: 'SELECT', isRequired: true },
  { key: 'rooms', type: 'NUMBER', isRequired: false },
];
const clauses = (w: WantedInput) => JSON.stringify(wantedMatchWhere(w, ['cat'], ['RENT', 'WANTED'], rules).AND);

test('demande : on ne propose que des offres, jamais d’autres demandes ni les siennes', () => {
  const s = clauses(base);
  assert.ok(s.includes('{"type":{"in":["RENT"]}}'));
  assert.ok(s.includes('{"NOT":{"sellerId":"u1"}}'));
  assert.ok(s.includes('{"countryCode":"GN","cityId":"c1"}'));
});

test('demande : le budget ne compare que des prix de même unité', () => {
  assert.ok(clauses(base).includes('{"priceUnit":"PER_MONTH","priceInPivot":{"lte":100}}'));
  assert.ok(!clauses({ ...base, priceInPivot: null }).includes('lte'));
});

test('demande : seuls les critères obligatoires filtrent, « autre » ne filtre pas', () => {
  assert.ok(clauses(base).includes('{"path":["property_type"],"equals":"apartment"}'));
  assert.ok(!clauses(base).includes('rooms'));
  assert.ok(!clauses({ ...base, attributes: { property_type: 'other' } }).includes('property_type'));
});
