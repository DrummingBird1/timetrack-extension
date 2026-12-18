// History is never deleted because of a wrong clock, a default nobody chose, or an old backup's default.

import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
const storage = await import('../../extension/src/lib/storage.js');
const { dayKey, addDays } = await import('../../extension/src/lib/utils.js');

const DAY = 86_400_000;
const realNow = Date.now;
const start = new Date(2026, 5, 15, 12).getTime();
let clock = start;
beforeEach(() => { installChrome(); clock = start; Date.now = () => clock; });
after(() => { Date.now = realNow; });

const record = () => ({ domains: { 'a.com': { t: 600, v: 2 } }, hours: new Array(24).fill(0) });
const ago = (n) => dayKey(addDays(new Date(start), -n));
const PEER = '11111111-2222-4333-8444-555555555555';

async function seed({ daysAgo = [0, 1, 5, 20], settings = {}, meta = {} } = {}) {
  const keys = daysAgo.map(ago).sort();
  await chrome.storage.local.set({
    ttt_meta: { version: 5, firstDay: keys[0], installedAt: 1, ...meta },
    ttt_index: keys,
    ttt_settings: { language: 'en', ...settings },
    ...Object.fromEntries(keys.map((k) => [`ttt_day_${k}`, record()])),
  });
}
const index = () => storage.getLocalIndex();

// ---------------------------------------------------------------- the clock
test('a clock that jumps 400 days ahead deletes nothing, and says so', async () => {
  await seed({ meta: { version: storage.SCHEMA_VERSION } });
  await storage.observeClock();
  clock += 400 * DAY;
  await storage.observeClock();
  assert.equal(await storage.pruneOld(90), 0);
  assert.equal((await index()).length, 4);
  assert.equal((await storage.retentionState({ retentionDays: 90 })).held, 'clock');
});

test('the clock going back to normal resumes deleting by itself', async () => {
  await seed({ daysAgo: [0, 1, 120], meta: { version: storage.SCHEMA_VERSION } });
  await storage.observeClock();
  clock += 400 * DAY;
  await storage.observeClock();
  await storage.pruneOld(90);
  clock = start + DAY;
  await storage.observeClock();
  assert.equal(await storage.pruneOld(90), 1, 'only the day that is really old');
  assert.deepEqual(await index(), [ago(1), ago(0)]);
});

test('after a long absence deleting waits until the date is confirmed', async () => {
  await seed({ daysAgo: [0, 60], meta: { version: storage.SCHEMA_VERSION } });
  await storage.observeClock();
  clock += 50 * DAY;
  await storage.observeClock();
  assert.equal(await storage.pruneOld(90), 0);
  await storage.confirmClock();
  assert.equal(await storage.pruneOld(90), 1);
});

test('a clock set back and corrected later is not a jump', async () => {
  await seed({ daysAgo: [0, 120], meta: { version: storage.SCHEMA_VERSION } });
  await storage.observeClock();
  clock -= 3000 * DAY;                                   // an empty CMOS battery
  await storage.observeClock();
  assert.equal(await storage.pruneOld(90), 0);
  clock = start + 2 * DAY;
  await storage.observeClock();
  assert.equal(await storage.pruneOld(90), 1);
});

test('the cache of other devices is not pruned or refused by a wrong clock either', async () => {
  await seed({ settings: { retentionDays: 90 }, meta: { version: storage.SCHEMA_VERSION } });
  await storage.observeClock();
  await storage.applyRemote(PEER, { name: 'Laptop', days: { [ago(3)]: { ...record(), seq: 1 } } });
  clock += 400 * DAY;
  await storage.observeClock();
  await storage.pruneOld(90);
  await storage.applyRemote(PEER, { name: 'Laptop', days: { [ago(2)]: { ...record(), seq: 2 } } });
  assert.deepEqual(Object.keys((await storage.getMergeState()).remoteIndex).sort(), [ago(3), ago(2)]);
});

// ---------------------------------------------------------------- the default
test('a new install keeps everything', async () => {
  assert.equal((await storage.getSettings()).retentionDays, 0);
});

test('upgrading with the old default of 365 deletes nothing until the person has answered', async () => {
  await seed({ daysAgo: [0, 10, 400], settings: { retentionDays: 365 } });
  await storage.migrate();
  await storage.observeClock();
  assert.equal(await storage.pruneOld(365), 0);
  assert.equal((await index()).length, 3);
  assert.equal((await storage.retentionState(await storage.getSettings())).held, 'ask');

  await storage.answerRetention(365);
  assert.equal(await storage.pruneOld(365), 1, 'they chose to go on deleting');
});

test('"keep everything" is the other answer, and it is final', async () => {
  await seed({ daysAgo: [0, 400], settings: { retentionDays: 365 } });
  await storage.migrate();
  await storage.answerRetention(0);
  const settings = await storage.getSettings();
  assert.equal(settings.retentionDays, 0);
  assert.equal((await storage.retentionState(settings)).held, '');
  assert.equal(await storage.pruneOld(settings.retentionDays), 0);
});

test('a retention somebody clearly chose goes on without a question', async () => {
  await seed({ daysAgo: [0, 10, 100], settings: { retentionDays: 90 } });
  await storage.migrate();
  await storage.observeClock();
  assert.equal(await storage.pruneOld(90), 1);
});

test('upgrading while the clock is wrong: the last recorded day is what the date is measured against', async () => {
  await seed({ daysAgo: [0, 10, 20], settings: { retentionDays: 90 } });
  clock += 400 * DAY;
  await storage.migrate();
  await storage.observeClock();
  assert.equal(await storage.pruneOld(90), 0);
});

test("restoring an old backup's settings does not bring its 365-day default back", async () => {
  await seed({ meta: { version: storage.SCHEMA_VERSION } });
  const old = { app: 'TimeTrack', version: 5, days: { [ago(3)]: record() }, settings: { retentionDays: 365, theme: 'dark' } };
  await storage.importAll(old, { mode: 'merge', includeSettings: true });
  assert.equal((await storage.getSettings()).theme, 'dark');
  assert.equal((await storage.getSettings()).retentionDays, 0);
  await storage.importSettingsOnly({ ...old, settings: { retentionDays: 180 } });
  assert.equal((await storage.getSettings()).retentionDays, 180, 'a value somebody chose is restored');
});

test('days deleted by retention stay outside what this device speaks for, also after it is turned off', async () => {
  await seed({ daysAgo: [0, 1, 120], meta: { version: storage.SCHEMA_VERSION } });
  await storage.observeClock();
  await storage.pruneOld(90);
  const { coverage } = await storage.retentionState({ retentionDays: 0 });
  assert.equal(coverage, ago(90), 'or other devices would delete their copy of those days');
});
