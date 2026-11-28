// Restoring: a backup is checked before it touches anything, settings come back only when asked and
// only for what the backup actually holds, and "undo" puts back everything the replace changed.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
await import('./helpers/node-locales.js');
await (await import('../../extension/src/lib/i18n.js')).setLang('en');
const storage = await import('../../extension/src/lib/storage.js');
const backup = await import('../../extension/src/lib/backup.js');
const { verifySnapshot } = await import('../../extension/src/lib/integrity.js');
const { packJSON } = await import('../../extension/src/lib/compress.js');

beforeEach(() => { installChrome(); });

const dayAgo = (n) => {
  const d = new Date(Date.now() - n * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
async function seed(count, domainsPerDay = 1) {
  for (let i = 1; i <= count; i++) {
    for (let j = 0; j < domainsPerDay; j++) {
      await storage.addTime({ dateKey: dayAgo(i), domain: `site${j}-${(i * 7919 + j * 104729) % 99991}.example.com`, seconds: 60 + ((i * 31 + j * 17) % 900), hour: (i + j) % 24 });
    }
  }
}
const copy = (value) => JSON.parse(JSON.stringify(value));
const verify = (snapshot) => verifySnapshot(snapshot, storage.DEFAULT_SETTINGS);
const readSync = () => backup.peekSync();

async function fullSnapshot() {
  await seed(3);
  await storage.saveSettings({ sessionLog: true, dailyGoalMinutes: 45 });
  await storage.recordSession({ dateKey: dayAgo(1), domain: 'a.example.com', startSec: 10, seconds: 60 });
  await storage.addFocusLog({ start: 1, end: 2, cycles: 1, completedCycles: 1, workedMs: 60000, endedEarly: false });
  return copy(await storage.exportAll());
}

// ------------------------------------------------------------ checksums
test('the checksum covers sessions, focus history and settings, not only the days', async () => {
  const good = await fullSnapshot();
  assert.equal((await verify(good)).checksum, 'match');
  const tamper = {
    days: (s) => { Object.values(Object.values(s.days)[0].domains)[0].t += 1; },
    sessions: (s) => { Object.values(s.sessions)[0][0][2] += 1; },
    focusLog: (s) => { s.focusLog[0].workedMs += 1; },
    settings: (s) => { s.settings.dailyGoalMinutes = 999; },
  };
  for (const [part, change] of Object.entries(tamper)) {
    const bad = copy(good);
    change(bad);
    assert.equal((await verify(bad)).checksum, 'mismatch', part);
  }
});

test('a backup written by 2.0 (days-only checksum) still verifies', async () => {
  const old = await fullSnapshot();
  delete old.integrity.restSha;
  assert.equal((await verify(old)).checksum, 'match');
});

test('a sync copy that had to leave days out carries the checksum of what it holds', async () => {
  await seed(400, 40);
  const result = await backup.backupToSync();
  assert.ok(result.trimmed > 0, 'the fixture must be too big for sync');
  const preview = await readSync();
  assert.equal(preview.checksum, 'match');
  await storage.clearAllData();
  await backup.restoreFromSync({ mode: 'replace' });
  assert.equal((await storage.getIndex()).length, result.days);
});

test('a trimmed sync copy made by 2.0 is "cannot verify", not "damaged"', async () => {
  const snapshot = await fullSnapshot();
  delete snapshot.integrity.restSha;
  delete snapshot.integrity.days;
  snapshot.integrity = { days: 999, seconds: 1, sha: 'the-checksum-of-the-full-history' };
  const json = JSON.stringify(await packJSON(snapshot));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  const sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  await chrome.storage.sync.set({ ttt_sync_0: json, ttt_sync_meta: { chunks: 1, ts: 1, trimmed: 5, days: 3, gzip: true, sha } });
  assert.equal((await readSync()).checksum, 'none');
  await backup.restoreFromSync({ mode: 'merge' });
});

test('a damaged backup changes nothing unless the user insists', async () => {
  const snapshot = await fullSnapshot();
  Object.values(Object.values(snapshot.days)[0].domains)[0].t += 500;
  await storage.clearAllData();
  await storage.addTime({ dateKey: dayAgo(9), domain: 'mine.com', seconds: 100, hour: 9 });
  for (const run of [
    () => storage.importAll(snapshot, { mode: 'replace' }),
    () => storage.importAll(snapshot, { mode: 'merge' }),
    () => storage.importSettingsOnly(snapshot),
  ]) {
    await assert.rejects(run, (e) => e.code === 'CHECKSUM');
    assert.deepEqual(await storage.getIndex(), [dayAgo(9)]);
    assert.equal((await storage.getSettings()).dailyGoalMinutes, 45);
  }
  await storage.importAll(snapshot, { mode: 'merge', allowDamaged: true });
  assert.equal((await storage.getIndex()).length, 4);
});

// ------------------------------------------------------------ settings
const oldBackup = (settings) => ({ app: 'TimeTrack', version: 2, days: { [dayAgo(2)]: { domains: { 'a.com': { t: 60, v: 1 } }, hours: new Array(24).fill(0) } }, settings });

async function localSettings() {
  await storage.saveSettings({ dailyGoalMinutes: 30, reportFrequency: 'weekly', focus: { strict: true, defaultMinutes: 50 } });
  await storage.setSettingsMapEntry('tags', 'work', ['local.com']);
  await storage.setSettingsMapEntry('siteLimits', 'local.com', 15);
}

for (const [name, restore] of [
  ['a full restore', (s) => storage.importAll(s, { mode: 'merge', includeSettings: true })],
  ['a settings-only restore', (s) => storage.importSettingsOnly(s)],
]) {
  test(`${name} changes only the settings the backup holds`, async () => {
    await localSettings();
    await restore(oldBackup({ dailyGoalMinutes: 120, siteLimits: { 'file.com': 5 }, focus: { defaultMinutes: 20 } }));
    const s = await storage.getSettings();
    assert.equal(s.dailyGoalMinutes, 120);
    assert.deepEqual(s.siteLimits, { 'file.com': 5 }, 'a map the backup holds replaces the local one');
    assert.equal(s.focus.defaultMinutes, 20);
    assert.deepEqual(s.tags, { work: ['local.com'] }, 'a 1.x backup knows nothing about tags: keep them');
    assert.equal(s.reportFrequency, 'weekly');
    assert.equal(s.focus.strict, true);
  });
}

test('restoring a cloud copy with "merge" leaves the settings alone unless asked', async () => {
  await seed(2);
  await storage.saveSettings({ dailyGoalMinutes: 10 });
  await backup.backupToSync();
  await storage.saveSettings({ dailyGoalMinutes: 77 });
  await backup.restoreFromSync({ mode: 'merge' });
  assert.equal((await storage.getSettings()).dailyGoalMinutes, 77);
  await backup.restoreFromSync({ mode: 'merge', includeSettings: true });
  assert.equal((await storage.getSettings()).dailyGoalMinutes, 10);
});

// ------------------------------------------------------------ undo
test('undo puts back the settings that the replace changed', async () => {
  await seed(2);
  await localSettings();
  await storage.importAll(oldBackup({ dailyGoalMinutes: 120, siteLimits: { 'file.com': 5 } }), { mode: 'replace', includeSettings: true });
  await storage.undoLastReplace();
  const s = await storage.getSettings();
  assert.equal(s.dailyGoalMinutes, 30);
  assert.deepEqual(s.siteLimits, { 'local.com': 15 });
  assert.equal((await storage.getIndex()).length, 2);
});

test('undo leaves later settings changes alone when the replace did not touch settings', async () => {
  await seed(2);
  await storage.saveSettings({ dailyGoalMinutes: 30 });
  await storage.importAll(oldBackup({ dailyGoalMinutes: 120 }), { mode: 'replace', includeSettings: false });
  await storage.saveSettings({ dailyGoalMinutes: 55 });
  await storage.undoLastReplace();
  assert.equal((await storage.getSettings()).dailyGoalMinutes, 55);
});

test('undo restores a retention that the replace had switched off', async () => {
  await seed(2);
  await storage.saveSettings({ retentionDays: 90 });
  const ancient = { app: 'TimeTrack', version: 4, days: { '2020-01-01': { domains: { 'a.com': { t: 60, v: 1 } }, hours: new Array(24).fill(0) } } };
  const result = await storage.importAll(ancient, { mode: 'replace', includeSettings: false });
  assert.equal(result.retentionRelaxed, true);
  await storage.undoLastReplace();
  assert.equal((await storage.getSettings()).retentionDays, 90);
});

test('a replace says beforehand how many days of this device it would delete', async () => {
  await seed(5);
  await storage.saveMeta({ demoDays: [dayAgo(5)] });
  assert.equal(await storage.countDaysLostByReplace([dayAgo(1), dayAgo(2), '2001-01-01']), 2);
});
