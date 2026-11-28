// Combining one day from several devices (pure). Time from different devices adds up; the same
// history that reached two devices (a restore, a copied profile) must be counted once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combineDay } from '../../extension/src/lib/merge.js';

/** A day record: { domain: [t, v, dh?] }. hours[] is derived from dh unless given. */
function day(domains, hours) {
  const out = { domains: {}, hours: new Array(24).fill(0) };
  for (const [name, [t, v = 1, dh]] of Object.entries(domains)) {
    out.domains[name] = dh ? { t, v, dh } : { t, v };
    for (const [h, s] of Object.entries(dh || {})) out.hours[Number(h)] += s;
  }
  if (hours) for (const [h, s] of Object.entries(hours)) out.hours[Number(h)] = s;
  return out;
}
const rec = (combined, domain) => combined.domains[domain];
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.11, `${a} is not ${b}`);

test('with no other device the local record comes back untouched', () => {
  const local = day({ 'a.com': [12.345, 2, { 9: 12.345 }] });
  assert.equal(combineDay(local, []), local);
  assert.equal(combineDay(null, []), null);
});

test('time from different devices adds up, per site, per hour and for visits', () => {
  const a = day({ 'a.com': [100.3, 2, { 9: 100.3 }], 'b.com': [50.1, 1, { 10: 50.1 }] });
  const b = day({ 'a.com': [40.2, 1, { 9: 40.2 }] });
  const out = combineDay(a, [b]);
  close(rec(out, 'a.com').t, 140.5);
  assert.equal(rec(out, 'a.com').v, 3);
  close(rec(out, 'a.com').dh[9], 140.5);
  close(out.hours[9], 140.5);
  close(out.hours[10], 50.1);
});

test('the same history on two devices counts once, even after rounding to tenths', () => {
  const original = day({ 'a.com': [723.4567, 4, { 9: 123.4567, 14: 600 }] });
  const published = day({ 'a.com': [723.5, 4, { 9: 123.5, 14: 600 }] });
  const out = combineDay(original, [published]);
  close(rec(out, 'a.com').t, 723.5);
  assert.equal(rec(out, 'a.com').v, 4);
  close(out.hours[9], 123.5);
  close(out.hours[14], 600);
});

test('large whole-second history (a CSV imported on both) counts once', () => {
  const csv = day({ 'a.com': [3600, 5] }, { 9: 3600 });
  const out = combineDay(csv, [structuredClone(csv)]);
  assert.equal(rec(out, 'a.com').t, 3600);
  assert.equal(out.hours[9], 3600);
});

test('small round values that two devices can reach on their own still add up', () => {
  const visitOnly = combineDay(day({ 'a.com': [0, 1] }), [day({ 'a.com': [0, 1] })]);
  assert.equal(rec(visitOnly, 'a.com').v, 2);
  const capped = day({ 'a.com': [120, 1, { 9: 120 }] });             // the worker's segment cap
  const out = combineDay(capped, [structuredClone(capped)]);
  assert.equal(rec(out, 'a.com').t, 240);
  assert.equal(out.hours[9], 240);
});

test('a copy without the hourly detail (the sync channel) matches the detailed one', () => {
  const detailed = day({ 'a.com': [723.5, 4, { 9: 123.5, 14: 600 }] });
  const bare = day({ 'a.com': [723.5, 4] }, { 9: 123.5, 14: 600 });
  for (const out of [combineDay(detailed, [bare]), combineDay(bare, [detailed])]) {
    close(rec(out, 'a.com').t, 723.5);
    assert.ok(rec(out, 'a.com').dh, 'the detail is kept');
    close(out.hours[9], 123.5);
    close(out.hours[14], 600);
  }
});

test('on the day a profile was copied, the hours both share count once and later ones add up', () => {
  const a = day({ 'a.com': [450.6, 3, { 9: 123.4, 15: 327.2 }] });
  const b = day({ 'a.com': [183.9, 2, { 9: 123.4, 18: 60.5 }] });
  const out = combineDay(a, [b]);
  close(rec(out, 'a.com').t, 450.6 + 60.5);
  close(out.hours[9], 123.4);
  close(out.hours[15], 327.2);
  close(out.hours[18], 60.5);
});

test('the result does not depend on which device is which, and combining twice is the same as once', () => {
  const days = [
    day({ 'a.com': [723.4, 4, { 9: 123.4, 14: 600 }], 'b.com': [10.2, 1, { 8: 10.2 }] }),
    day({ 'a.com': [723.4, 4, { 9: 123.4, 14: 600 }], 'c.com': [90.7, 1, { 20: 90.7 }] }),
    day({ 'a.com': [55.5, 1, { 9: 55.5 }] }),
  ];
  const results = [[0, 1, 2], [1, 0, 2], [2, 1, 0], [2, 0, 1]].map(([first, ...rest]) => combineDay(days[first], rest.map((i) => days[i])));
  for (const other of results.slice(1)) assert.deepEqual(other, results[0]);
  close(rec(results[0], 'a.com').t, 723.4 + 55.5);
  const before = JSON.stringify(days);
  combineDay(days[0], days.slice(1));
  assert.equal(JSON.stringify(days), before, 'the inputs are never changed');
});

test('two identical rows from the same device are not folded into each other', () => {
  const a = day({ 'a.com': [500.5, 1, { 9: 500.5 }], 'b.com': [500.5, 1, { 9: 500.5 }] });
  const out = combineDay(a, [day({ 'x.com': [1.5] })]);
  close(rec(out, 'a.com').t, 500.5);
  close(rec(out, 'b.com').t, 500.5);
});
