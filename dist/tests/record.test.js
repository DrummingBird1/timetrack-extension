// How one site's day is added up, merged, validated, exchanged and shown strictly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maxRecords, partsOf, strictDay, sumRecords, withParts } from '../../extension/src/lib/record.js';
import { cleanDay } from '../../extension/src/lib/snapshot.js';
import { combineDay } from '../../extension/src/lib/merge.js';
import { fromWire, toWire } from '../../extension/src/lib/sync/format.js';

const hours = (map = {}) => Object.assign(new Array(24).fill(0), map);
const REC = { t: 100.5, v: 2, dh: { 9: 60.5, 10: 40 }, w: 30.2, g: 20 };
const DAY = { domains: { 'a.com': REC, 'b.com': { t: 5, v: 1 } }, hours: hours({ 9: 65.5, 10: 40 }), bg: { 'c.com': 12.3 } };

test('the parts never exceed the total, and add up to it', () => {
  assert.deepEqual(withParts({ t: 10, v: 1 }, 8, 8), { t: 10, v: 1, w: 8, g: 2 });
  assert.deepEqual(withParts({ t: 10, v: 1 }, 0, 0), { t: 10, v: 1 });
  const { active, watching, unsure } = partsOf(REC);
  assert.ok(Math.abs(active + watching + unsure - REC.t) < 1e-9);
});

test('merging two sites sums the parts; importing the same file again does not', () => {
  assert.deepEqual(sumRecords(REC, REC), { t: 201, v: 4, dh: { 9: 121, 10: 80 }, w: 60.4, g: 40 });
  assert.deepEqual(maxRecords(REC, REC), REC);
  assert.deepEqual(maxRecords({ t: 0, v: 0 }, REC), REC);
});

test('strict counting removes the unsure part from the total, the hours and the day', () => {
  const day = strictDay(DAY);
  assert.equal(day.domains['a.com'].t, 80.5);
  assert.equal(day.domains['a.com'].g, undefined);
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum(day.domains['a.com'].dh) - 80.5) < 1e-9);
  assert.ok(Math.abs(sum(day.hours) - 85.5) < 1e-9);
  assert.equal(DAY.domains['a.com'].t, 100.5, 'the stored record is untouched');
  const plain = { domains: { 'b.com': { t: 5, v: 1 } }, hours: hours() };
  assert.equal(strictDay(plain), plain);
});

test('an imported day keeps valid parts and drops nonsense', () => {
  assert.deepEqual(cleanDay(DAY).day, DAY);
  const bad = cleanDay({ domains: { 'a.com': { t: 10, v: 1, w: 999, g: 'x' } }, hours: hours(), bg: { '<b>': 5, 'c.com': -1 } }).day;
  assert.deepEqual(bad, { domains: { 'a.com': { t: 10, v: 1, w: 10 } }, hours: hours() });
});

test('devices exchange the parts, and a 2.1 reader still finds what it knows', () => {
  const wire = JSON.parse(JSON.stringify(toWire(DAY)));
  assert.deepEqual(fromWire(wire, 7), { ...DAY, seq: 7 });
  assert.deepEqual(wire.d['a.com'].slice(0, 3), [100.5, 2, { 9: 60.5, 10: 40 }]);
  const noHours = fromWire(toWire({ domains: { 'a.com': { t: 10, v: 1, w: 4 } }, hours: hours() }), 1);
  assert.deepEqual(noHours.domains['a.com'], { t: 10, v: 1, w: 4, g: 0 });
});

test('two devices add up, and a copied history is counted once with its parts', () => {
  const other = { domains: { 'a.com': { t: 50, v: 1, w: 50 } }, hours: hours(), bg: { 'c.com': 7 } };
  const both = combineDay(DAY, [other]);
  assert.equal(both.domains['a.com'].t, 150.5);
  assert.equal(both.domains['a.com'].w, 80.2);
  assert.equal(both.bg['c.com'].toFixed(1), '19.3');
  const copied = combineDay(DAY, [structuredClone(DAY)]);
  assert.deepEqual(copied.domains['a.com'], REC);
  assert.deepEqual(copied.bg, DAY.bg);
});
