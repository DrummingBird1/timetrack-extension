// Deleting one site's history and taking it back, and history added up by month.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
const storage = await import('../../extension/src/lib/storage.js');
const { byMonth } = await import('../../extension/src/lib/stats.js');

const hours = (map) => Array.from({ length: 24 }, (_, h) => map[h] || 0);
const DAYS = {
  '2026-03-01': { domains: { 'a.com': { t: 100, v: 2, dh: { 9: 60, 10: 40 }, w: 30 }, 'b.com': { t: 50, v: 1, dh: { 9: 50 } } }, hours: hours({ 9: 110, 10: 40 }), bg: { 'a.com': 12, 'c.com': 5 } },
  '2026-03-02': { domains: { 'b.com': { t: 20, v: 1 } }, hours: hours({ 8: 20 }) },
  '2026-03-03': { domains: { 'a.com': { t: 7, v: 1, dh: { 8: 7 } } }, hours: hours({ 8: 7 }) },
};
const SESSIONS = { '2026-03-01': [['a.com', 32400, 60], ['b.com', 32500, 50], ['a.com', 36000, 40]] };
const all = async () => ({ index: await storage.getLocalIndex(), days: await storage.getLocalDays(Object.keys(DAYS)), sessions: await storage.getSessions(Object.keys(DAYS)) });

beforeEach(async () => {
  installChrome();
  await storage.importAll({ app: 'TimeTrack', version: 6, days: DAYS, sessions: SESSIONS }, { mode: 'replace', includeSettings: false });
});

test('deleting a site removes its time, hours, background sound and visits, and nothing else', async () => {
  const removed = await storage.deleteSite('a.com');
  assert.deepEqual(Object.keys(removed.days), ['2026-03-01', '2026-03-03']);
  const { days, sessions } = await all();
  assert.deepEqual(days['2026-03-01'].domains, { 'b.com': DAYS['2026-03-01'].domains['b.com'] });
  assert.deepEqual(days['2026-03-01'].hours, hours({ 9: 50 }));
  assert.deepEqual(days['2026-03-01'].bg, { 'c.com': 5 });
  assert.deepEqual(days['2026-03-02'], DAYS['2026-03-02']);
  assert.deepEqual(days['2026-03-03'].domains, {});
  assert.deepEqual(sessions['2026-03-01'], [['b.com', 32500, 50]]);
});

test('undo puts everything back exactly, and keeps what was recorded in between', async () => {
  const before = await all();
  await storage.restoreSite(await storage.deleteSite('a.com'));
  assert.deepEqual(await all(), before);

  const removed = await storage.deleteSite('a.com');
  await storage.addTime({ dateKey: '2026-03-03', domain: 'a.com', seconds: 10, hour: 8 });
  await storage.restoreSite(removed);
  const day = await storage.getLocalDay('2026-03-03');
  assert.equal(day.domains['a.com'].t, 17);
  assert.equal(day.hours[8], 17);
});

test('an unknown site, or one named like an object member, changes nothing', async () => {
  const before = await all();
  for (const name of ['nowhere.com', 'constructor', '__proto__']) assert.deepEqual((await storage.deleteSite(name)).days, {});
  assert.deepEqual(await all(), before);
});

test('day totals add up by month, in order, across a year boundary', () => {
  assert.deepEqual(byMonth([{ key: '2025-12-30', t: 1 }, { key: '2025-12-31', t: 2 }, { key: '2026-01-01', t: 4 }]), [{ key: '2025-12', t: 3 }, { key: '2026-01', t: 4 }]);
  assert.deepEqual(byMonth([]), []);
});
