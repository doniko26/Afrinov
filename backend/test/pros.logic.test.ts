import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canHire,
  canRespond,
  cleanList,
  completeness,
  composeBio,
  isOwnRequestPhoto,
  nextAvgResponse,
  rankScore,
  requestReference,
  responseRate,
  type RankInput,
} from '../src/pros/pros.logic';

const base: RankInput = {
  featured: false, availability: 'AVAILABLE_NOW', ratingAvg: 4.5, ratingCount: 10, responseRate: 0.9, avgResponseMinutes: 45,
  hiredCount: 4, yearsExperience: 8, identityVerified: true, photos: 4, sameCity: true, lastActiveDaysAgo: 1,
};

test('completeness : fiche vide = 0, publication impossible', () => {
  const c = completeness({});
  assert.equal(c.score, 0);
  assert.equal(c.canPublish, false);
  assert.ok(c.missing.includes('trade') && c.missing.includes('about'));
});

test('completeness : le minimum publiable est atteint sans les options', () => {
  const c = completeness({
    primaryTradeId: 't1',
    headline: 'Plombier sanitaire et chauffage',
    about: 'Plombier depuis dix ans, installation, dépannage et rénovation de salles de bain à Dakar.',
    cityId: 'c1',
    skills: ['Soudure', 'Pose de sanitaires'],
  });
  assert.equal(c.canPublish, true);
  assert.ok(c.score >= 50 && c.score < 100);
  assert.ok(c.missing.includes('photos'));
});

test('completeness : fiche complète = 100', () => {
  const c = completeness({
    primaryTradeId: 't', headline: 'Menuisier ébéniste', about: 'x'.repeat(80), cityId: 'c', yearsExperience: 5,
    skills: ['a', 'b'], services: ['c'], photos: 5, experiences: 2, certifications: 1, priceFrom: 5000, priceUnit: 'DAY',
    whatsapp: '+221770000000', languages: ['fr'], avatar: true,
  });
  assert.equal(c.score, 100);
  assert.deepEqual(c.missing, []);
});

test('completeness : sur devis suffit pour la rubrique tarif', () => {
  assert.ok(!completeness({ priceUnit: 'QUOTE' }).missing.includes('price'));
  assert.ok(completeness({ priceUnit: 'HOUR', priceFrom: 0 }).missing.includes('price'));
});

test('rankScore : disponible et bien noté devant occupé', () => {
  assert.ok(rankScore(base) > rankScore({ ...base, availability: 'BUSY' }));
});

test('rankScore : un seul avis 5★ ne bat pas 40 avis à 4,7', () => {
  assert.ok(rankScore({ ...base, ratingAvg: 4.7, ratingCount: 40 }) > rankScore({ ...base, ratingAvg: 5, ratingCount: 1 }));
});

test('rankScore : la mise en avant et la ville comptent', () => {
  assert.ok(rankScore({ ...base, featured: true }) > rankScore(base));
  assert.ok(rankScore(base) > rankScore({ ...base, sameCity: false }));
});

test('responseRate : neutre avant 3 demandes, puis proportionnel', () => {
  assert.equal(responseRate(0, 0), 0.8);
  assert.equal(responseRate(2, 0), 0.8);
  assert.equal(responseRate(10, 5), 0.5);
  assert.equal(responseRate(4, 9), 1);
});

test('nextAvgResponse : moyenne glissante', () => {
  assert.equal(nextAvgResponse(null, 0, 30), 30);
  assert.equal(nextAvgResponse(30, 1, 90), 60);
  assert.equal(nextAvgResponse(60, 2, 0), 40);
});

test('transitions : réponse et embauche', () => {
  assert.equal(canRespond('SENT'), true);
  assert.equal(canRespond('QUOTED'), true);
  assert.equal(canRespond('DECLINED'), false);
  assert.equal(canRespond('HIRED'), false);
  assert.equal(canHire('ACCEPTED'), true);
  assert.equal(canHire('SENT'), false);
  assert.equal(canHire('NOT_RETAINED'), false);
});

test('cleanList : espaces, doublons, plafond', () => {
  assert.deepEqual(cleanList(['  Soudure ', 'soudure', '', 'Carrelage', 'Peinture'], 2), ['Soudure', 'Carrelage']);
  assert.deepEqual(cleanList(undefined, 5), []);
  assert.equal(cleanList(['x'.repeat(200)], 1, 10)[0].length, 10);
});

test('composeBio : ignore les phrases vides', () => {
  assert.equal(composeBio(['Bonjour.', '', false, undefined, ' Merci. ']), 'Bonjour. Merci.');
});

test('requestReference : format PR-XXXXXX sans caractères ambigus', () => {
  for (let i = 0; i < 50; i++) assert.match(requestReference(), /^PR-[A-HJ-NP-Z2-9]{6}$/);
});

test('isOwnRequestPhoto : seulement le dossier du client', () => {
  assert.equal(isOwnRequestPhoto('https://cdn.x/uploads/pro-requests/u1/a.webp', 'u1'), true);
  assert.equal(isOwnRequestPhoto('https://cdn.x/uploads/pro-requests/u2/a.webp', 'u1'), false);
  assert.equal(isOwnRequestPhoto('https://evil.example/a.png', 'u1'), false);
});
