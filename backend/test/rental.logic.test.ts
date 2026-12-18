import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daysBetween, overlaps, parseDay, quoteRental, ratesProblem } from '../src/rentals/rental.logic';

const D = (s: string) => parseDay(s)!;

test('dates : format strict et durée en jours (la restitution n’est pas facturée)', () => {
  assert.equal(parseDay('2026-02-30'), null);
  assert.equal(parseDay('24/12/2026'), null);
  assert.equal(daysBetween(D('2026-12-24'), D('2026-12-31')), 7);
  assert.equal(daysBetween(D('2026-12-24'), D('2026-12-25')), 1);
});

test('chevauchement : restitution et remise le même jour ne se chevauchent pas', () => {
  assert.equal(overlaps(D('2026-12-10'), D('2026-12-15'), D('2026-12-15'), D('2026-12-18')), false);
  assert.equal(overlaps(D('2026-12-10'), D('2026-12-15'), D('2026-12-14'), D('2026-12-18')), true);
  assert.equal(overlaps(D('2026-12-10'), D('2026-12-20'), D('2026-12-12'), D('2026-12-14')), true);
});

test('prix : jours seuls', () => {
  const q = quoteRental(3, { perDay: 10_000 });
  assert.deepEqual([q.total, q.weeks, q.months, q.extraDays, q.saving], [30_000, 0, 0, 3, 0]);
});

test('prix : une semaine entamée est facturée en entier quand c’est moins cher', () => {
  const q = quoteRental(6, { perDay: 10_000, perWeek: 50_000 });
  assert.equal(q.total, 50_000);
  assert.equal(q.weeks, 1);
  assert.equal(q.extraDays, 0);
  assert.equal(q.saving, 10_000);
});

test('prix : mélange de mois, de semaines et de jours', () => {
  const rates = { perDay: 10_000, perWeek: 60_000, perMonth: 200_000 };
  const q = quoteRental(40, rates); // 1 mois (30 j) + 10 j = 1 semaine + 3 jours
  assert.equal(q.total, 200_000 + 60_000 + 30_000);
  assert.deepEqual([q.months, q.weeks, q.extraDays], [1, 1, 3]);
  assert.equal(quoteRental(1, rates).total, 10_000);
  assert.equal(quoteRental(7, rates).total, 60_000);
  assert.equal(quoteRental(30, rates).total, 200_000);
  assert.equal(quoteRental(28, rates).total, 200_000); // un mois entamé coûte moins que 4 semaines (240 000)
  assert.equal(quoteRental(21, rates).total, 180_000); // 3 semaines, moins cher qu'un mois entamé
  assert.equal(quoteRental(22, rates).total, 190_000); // 3 semaines + 1 jour
  assert.equal(quoteRental(24, rates).total, 200_000); // 3 semaines + 3 jours (210 000) : le mois entamé est moins cher

});

test('prix : le total ne dépasse jamais le tarif journalier seul et croît avec la durée', () => {
  const rates = { perDay: 15_000, perWeek: 80_000, perMonth: 300_000 };
  let prev = 0;
  for (let d = 1; d <= 120; d++) {
    const q = quoteRental(d, rates);
    assert.ok(q.total <= rates.perDay * d, `jour ${d}`);
    assert.ok(q.total >= prev, `croissance au jour ${d}`);
    assert.equal(q.months * 30 + q.weeks * 7 + q.extraDays >= d, true);
    prev = q.total;
  }
});

test('prix : montants avec décimales sans erreur d’arrondi', () => {
  assert.equal(quoteRental(3, { perDay: 19.99 }).total, 59.97);
});

test('tarifs : contrôle de cohérence', () => {
  const ok = { perDay: 100, perWeek: 600, perMonth: 2000, minDays: 1, maxDays: 90 };
  assert.equal(ratesProblem(ok), null);
  assert.equal(ratesProblem({ ...ok, perDay: 0 }), 'errors.rental.rateInvalid');
  assert.equal(ratesProblem({ ...ok, perWeek: 800 }), 'errors.rental.weekTooHigh');
  assert.equal(ratesProblem({ ...ok, perMonth: 3500 }), 'errors.rental.monthTooHigh');
  assert.equal(ratesProblem({ ...ok, minDays: 10, maxDays: 5 }), 'errors.rental.durationInvalid');
});
