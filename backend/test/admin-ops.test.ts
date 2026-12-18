import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { csvCell, toCsv } from '../src/common/utils/csv.util';
import { systemAlerts, type SystemSnapshot } from '../src/admin/system.logic';
import { ExportsService } from '../src/admin/exports.service';

test('csv : séparateur « ; », guillemets doublés, BOM, CRLF', () => {
  const out = toCsv(['a', 'b'], [['x;y', 'dit "oui"'], [1, null]]);
  assert.ok(out.startsWith('\uFEFFa;b\r\n'));
  assert.ok(out.includes('"x;y";"dit ""oui"""\r\n'));
  assert.ok(out.endsWith('1;\r\n'));
});

test('csv : valeurs spéciales (dates, booléens, vide)', () => {
  assert.equal(csvCell(true), 'oui');
  assert.equal(csvCell(false), 'non');
  assert.equal(csvCell(undefined), '');
  assert.equal(csvCell(new Date('2026-12-18T10:00:00Z')), '2026-12-18T10:00:00.000Z');
  assert.equal(csvCell(0), '0');
});

test('csv : protection contre l\'injection de formules Excel', () => {
  assert.equal(csvCell('=HYPERLINK("http://x")'), '"\'=HYPERLINK(""http://x"")"');
  assert.equal(csvCell('+33612345678'), "'+33612345678");
  assert.equal(csvCell('@cmd'), "'@cmd");
  assert.equal(csvCell(-5), '-5'); // un nombre négatif n'est pas une formule
});

test('export : période AAAA-MM-JJ, valeurs invalides ignorées', () => {
  const r = ExportsService.range('2026-12-01', '2026-12-18')!;
  assert.equal(r.gte!.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(r.lte!.toISOString(), '2026-12-18T23:59:59.999Z');
  assert.equal(ExportsService.range('hier', '18/12/2026'), undefined);
  assert.ok(ExportsService.range('2026-12-01', undefined)!.gte);
});

const ok: SystemSnapshot = { dbUp: true, dbLatencyMs: 40, rssMb: 200, serverErrors24h: 0, schedulerEnabled: true, listingsPending: 0, reportsOpen: 0, identityPending: 0 };

test('supervision : rien à signaler', () => {
  assert.deepEqual(systemAlerts(ok), []);
});

test('supervision : base en panne, lenteur, mémoire, erreurs, files', () => {
  assert.deepEqual(systemAlerts({ ...ok, dbUp: false }), ['db_down']);
  assert.deepEqual(systemAlerts({ ...ok, dbLatencyMs: 2000 }), ['db_slow']);
  assert.deepEqual(systemAlerts({ ...ok, rssMb: 480 }), ['memory_high']);
  assert.deepEqual(systemAlerts({ ...ok, serverErrors24h: 25 }), ['errors_high']);
  assert.deepEqual(systemAlerts({ ...ok, schedulerEnabled: false }), ['scheduler_off']);
  assert.deepEqual(systemAlerts({ ...ok, listingsPending: 30, reportsOpen: 15, identityPending: 20 }), ['backlog_listings', 'backlog_reports', 'backlog_identity']);
});
