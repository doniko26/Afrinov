import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import sharp from 'sharp';
import { computeTrust, trustLevel } from '../src/trust/trust.logic';
import { isSuspiciousLowPrice, median } from '../src/moderation/price-check.logic';
import { hammingDistance, hashBands, perceptualHash, PHOTO_MATCH_MAX_DISTANCE } from '../src/moderation/image-hash';

const NOW = new Date('2026-12-18T12:00:00Z');
const base = { identityVerified: false, phoneVerified: false, emailVerified: false, proShopVerified: false, ratingAvg: 0, ratingCount: 0, createdAt: NOW };

test('trust : nouveau compte sans rien = 0, niveau NEW, 3 pistes à remplir', () => {
  const t = computeTrust(base, NOW);
  assert.equal(t.score, 0);
  assert.equal(t.level, 'NEW');
  assert.deepEqual(t.todo, ['identity', 'phone', 'email']);
});

test('trust : identité + téléphone + e-mail = 50, ancienneté et activité s\'ajoutent', () => {
  const v = { ...base, identityVerified: true, phoneVerified: true, emailVerified: true };
  assert.equal(computeTrust(v, NOW).score, 50);
  const old = computeTrust({ ...v, createdAt: new Date('2026-01-01T00:00:00Z'), lastSeenAt: new Date('2026-12-17T00:00:00Z') }, NOW);
  assert.ok(old.score > 50 && old.signals.includes('seniority') && old.signals.includes('active'));
  assert.deepEqual(old.todo, []);
});

test('trust : plafonné à 100, jamais négatif', () => {
  const max = computeTrust({ ...base, identityVerified: true, phoneVerified: true, emailVerified: true, proShopVerified: true, ratingAvg: 5, ratingCount: 50, createdAt: new Date('2020-01-01'), lastSeenAt: NOW }, NOW);
  assert.equal(max.score, 100);
  assert.equal(max.level, 'EXCELLENT');
  const bad = computeTrust({ ...base, ratingAvg: 1, ratingCount: 20 }, NOW);
  assert.equal(bad.score, 0);
});

test('trust : un seul avis pèse peu, 5 avis excellents pèsent plein', () => {
  const one = computeTrust({ ...base, ratingAvg: 5, ratingCount: 1 }, NOW).score;
  const five = computeTrust({ ...base, ratingAvg: 5, ratingCount: 5 }, NOW).score;
  assert.equal(five, 20);
  assert.ok(one > 0 && one < five);
});

test('trust : mauvaise note retire des points', () => {
  const v = { ...base, identityVerified: true };
  assert.ok(computeTrust({ ...v, ratingAvg: 1.5, ratingCount: 10 }, NOW).score < computeTrust(v, NOW).score);
});

test('trust : seuils de niveau', () => {
  assert.equal(trustLevel(24), 'NEW');
  assert.equal(trustLevel(25), 'GROWING');
  assert.equal(trustLevel(50), 'TRUSTED');
  assert.equal(trustLevel(75), 'EXCELLENT');
});

test('prix suspect : exige assez de comparables et un prix < 25 % de la médiane', () => {
  const comps = [100, 110, 120, 130, 140, 150, 160, 170];
  assert.equal(median(comps), 135);
  assert.equal(isSuspiciousLowPrice(20, comps), true);
  assert.equal(isSuspiciousLowPrice(60, comps), false);
  assert.equal(isSuspiciousLowPrice(20, comps.slice(0, 5)), false); // pas assez de références
  assert.equal(isSuspiciousLowPrice(null, comps), false);
  assert.equal(isSuspiciousLowPrice(0, comps), false);
});

async function photo(seed: number, size = 640): Promise<Buffer> {
  // image synthétique avec des zones de luminosité différentes selon la graine
  const w = size, h = Math.round(size * 0.75);
  const rects = Array.from({ length: 6 }, (_, i) => {
    const x = ((seed * (i + 3) * 37) % 70) / 100 * w, y = ((seed * (i + 5) * 53) % 70) / 100 * h;
    const l = (seed * (i + 7) * 29) % 255;
    return `<rect x="${x}" y="${y}" width="${w * 0.35}" height="${h * 0.35}" fill="rgb(${l},${(l * 2) % 255},${(l * 3) % 255})"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#888"/>${rects}</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
}

test('empreinte photo : la même photo recompressée / réduite reste très proche, une autre photo est loin', async () => {
  const a = await photo(3);
  const resized = await sharp(a).resize(320).jpeg({ quality: 60 }).toBuffer();
  const other = await photo(11);
  const ha = (await perceptualHash(a))!;
  const hr = (await perceptualHash(resized))!;
  const ho = (await perceptualHash(other))!;
  assert.equal(ha.length, 16);
  assert.ok(hammingDistance(ha, hr) <= PHOTO_MATCH_MAX_DISTANCE, `distance ${hammingDistance(ha, hr)}`);
  assert.ok(hammingDistance(ha, ho) > PHOTO_MATCH_MAX_DISTANCE, `distance ${hammingDistance(ha, ho)}`);
});

test('empreinte photo : tranches — deux empreintes à ≤ 3 bits partagent au moins une tranche', () => {
  const a = '0123456789abcdef';
  const flipped = (BigInt(`0x${a}`) ^ 0b10100001n).toString(16).padStart(16, '0'); // 3 bits dans la dernière tranche
  assert.equal(hammingDistance(a, flipped), 3);
  const shared = hashBands(a).filter((b) => hashBands(flipped).includes(b));
  assert.ok(shared.length >= 1);
});

test('empreinte photo : fichier illisible → null', async () => {
  assert.equal(await perceptualHash(Buffer.from('pas une image')), null);
});
