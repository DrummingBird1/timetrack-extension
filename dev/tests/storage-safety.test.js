// Data writes that happen at the same moment (the worker commits while the dashboard merges, imports
// or deletes), list settings, safe migrations, and "delete all data" leaving nothing behind.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
const storage = await import('../../extension/src/lib/storage.js');

beforeEach(() => { installChrome(); });

const DAY = '2026-03-01';
const commit = (domain, seconds, dateKey = DAY) => storage.addTime({ dateKey, domain, seconds, hour: 9 });
const total = async (domain, dateKey = DAY) => (await storage.getDay(dateKey))?.domains[domain]?.t || 0;
const local = async (key) => (await chrome.storage.local.get(key))[key];

/** Fails instead of hanging when two locked operations wait on each other. */
const withinTime = (promise, what) => Promise.race([
  promise,
  new Promise((_, reject) => { setTimeout(() => reject(new Error(`deadlock? ${what} never finished`)), 3000).unref(); }),
]);

// ------------------------------------------------------------ concurrent writes
test('commits that arrive together are all counted', async () => {
  await Promise.all(Array.from({ length: 20 }, () => commit('a.com', 10)));
  assert.equal(await total('a.com'), 200);
});

test('new days committed together all reach the index', async () => {
  const keys = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04'];
  await Promise.all(keys.map((k) => commit('a.com', 10, k)));
  assert.deepEqual(await storage.getIndex(), keys);
});

test('meta writes that arrive together keep every field', async () => {
  await Promise.all([storage.saveMeta({ a: 1 }), storage.saveMeta({ b: 2 }), storage.saveMeta({ c: 3 })]);
  const meta = await storage.getMeta();
  assert.deepEqual([meta.a, meta.b, meta.c], [1, 2, 3]);
});

test('a commit during a domain merge is not lost', async () => {
  await commit('old.com', 100);
  await commit('new.com', 50);
  await Promise.all([storage.mergeDomainAlias('old.com', 'new.com'), commit('new.com', 7)]);
  assert.equal(await total('new.com'), 157);
  assert.equal(await total('old.com'), 0);
});

test('a commit during a merge import is not lost', async () => {
  await commit('a.com', 100);
  const snapshot = await storage.exportAll();
  await Promise.all([storage.importAll(snapshot, { mode: 'merge' }), commit('b.com', 7)]);
  assert.equal(await total('a.com'), 100);
  assert.equal(await total('b.com'), 7);
});

test('"delete all data" cannot be undone by a commit that was already running', async () => {
  await commit('a.com', 100);
  await Promise.all([commit('a.com', 5), storage.clearAllData()]);
  assert.equal(await total('a.com'), 0, 'the old 100 seconds must not be written back');
});

test('focus history entries added together are all kept', async () => {
  await Promise.all([1, 2, 3, 4, 5].map((start) => storage.addFocusLog({ start, end: start + 1, workedMs: 60000 })));
  assert.equal((await storage.getFocusLog()).length, 5);
});

test('every composite operation finishes (no lock waits on itself)', async () => {
  const yesterday = new Date(Date.now() - 86400000);
  const recent = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  await commit('a.com', 100, recent);
  await commit('a.com', 100, '2020-01-01');
  const snapshot = await withinTime(storage.exportAll(), 'exportAll');
  await storage.saveMeta({ demoDays: ['2020-01-01'] });
  await withinTime(storage.importAll(snapshot, { mode: 'replace' }), 'replace import over demo data');
  await withinTime(storage.undoLastReplace(), 'undo');
  await withinTime(storage.pruneOld(30), 'prune');
  await withinTime(storage.removeDays([recent]), 'removeDays');
  await withinTime(storage.mergeDomainAlias('a.com', 'b.com'), 'merge domain');
  await withinTime(storage.clearAllData(), 'clear all');
  await withinTime(storage.migrate(), 'migrate');
});

// ------------------------------------------------------------ list settings and tags
test('two edits of a list setting made together both survive', async () => {
  await Promise.all([
    storage.updateSettingsList('blacklist', (list) => [...list, 'a.com']),
    storage.updateSettingsList('blacklist', (list) => [...list, 'b.com']),
    storage.updateSettingsList('focus.blockDomains', (list) => [...list, 'c.com']),
  ]);
  const settings = await storage.getSettings();
  assert.deepEqual([...settings.blacklist].sort(), ['a.com', 'b.com']);
  assert.deepEqual(settings.focus.blockDomains, ['c.com']);
  assert.equal(settings.focus.mode, 'block', 'the rest of the focus settings are untouched');
  await assert.rejects(() => storage.updateSettingsList('theme', (list) => list), /list setting/);
});

test('merging two domains also renames them inside tags', async () => {
  await commit('old.com', 100);
  await storage.setSettingsMapEntry('tags', 'work', ['old.com', 'other.com']);
  await storage.setSettingsMapEntry('tags', 'both', ['old.com', 'new.com']);
  await storage.mergeDomainAlias('old.com', 'new.com');
  const { tags } = await storage.getSettings();
  assert.deepEqual(tags.work, ['new.com', 'other.com']);
  assert.deepEqual(tags.both, ['new.com']);
});

// ------------------------------------------------------------ migrations
const OLD = { domains: { 'a.com': { t: 600, v: 2 } }, hours: new Array(24).fill(0) };
const NEWER = { domains: { 'a.com': { t: 9999, v: 9 } }, hours: new Array(24).fill(0) };
const secretSettings = { language: 'he', backup: { passphrase: 'top-secret' } };

async function profile({ version, day, snapshot }) {
  await chrome.storage.local.set({
    ttt_meta: { version, firstDay: DAY, installedAt: 1 },
    ttt_index: [DAY],
    [`ttt_day_${DAY}`]: day,
    ttt_settings: secretSettings,
    ...(snapshot ? { ttt_migration_backup: snapshot } : {}),
  });
}
const snapshotOf = (fromVersion, extra = {}) => ({
  fromVersion, at: 1, ...extra,
  data: { ttt_meta: { version: fromVersion }, ttt_index: [DAY], [`ttt_day_${DAY}`]: OLD, ttt_settings: secretSettings },
});

test('a successful migration leaves no copy of the old data (and its secrets) behind', async () => {
  await profile({ version: 3, day: OLD });
  const result = await storage.migrate();
  assert.equal(result.snapshot, true);
  assert.equal(await local('ttt_migration_backup'), undefined);
});

test('the copy left over by a 2.0 upgrade is deleted, never restored over newer data', async () => {
  await profile({ version: 4, day: NEWER, snapshot: snapshotOf(3) });
  await storage.migrate();
  assert.deepEqual(await local(`ttt_day_${DAY}`), NEWER, 'time tracked since the upgrade stays');
  assert.equal(await local('ttt_migration_backup'), undefined);
});

test('a migration that was cut off halfway starts again from its snapshot', async () => {
  await profile({ version: 3, day: { domains: {}, hours: [] }, snapshot: snapshotOf(3, { pending: true }) });
  let seen;
  await storage.migrate({ target: 4, migrations: [{ to: 4, run: async () => { seen = await local(`ttt_day_${DAY}`); } }] });
  assert.deepEqual(seen, OLD, 'the step runs on the untouched data, not on the half-migrated one');
  assert.equal(await local('ttt_migration_backup'), undefined);
});

test('after a failed migration is rolled back, its snapshot cannot be restored again later', async () => {
  await profile({ version: 3, day: OLD });
  await assert.rejects(storage.migrate({ target: 4, migrations: [{ to: 4, run: async () => { throw new Error('boom'); } }] }), /boom/);
  assert.deepEqual(await local(`ttt_day_${DAY}`), OLD);
  assert.equal(await local('ttt_migration_backup'), undefined);
});

// ------------------------------------------------------------ delete all, demo
test('"delete all data" leaves no old copy, no notification history and no achievements', async () => {
  await commit('a.com', 100);
  await chrome.storage.local.set({
    ttt_migration_backup: snapshotOf(3),
    ttt_notified: { 'site:x': 1 },
    ttt_backup_state: { dav: { where: 'x', enabledAt: 1, lastOk: 2, days: 40, ok: true, line: 'WebDAV: saved timetrack-backup-x' } },
  });
  await chrome.storage.session.set({ ttt_snoozed: { 'site:x': 1 } });
  await storage.saveMeta({ achievements: { first: DAY }, lastReportStatus: 'ok:report.html', lastReportId: 'w1', lastWeeklySummary: 5, installedAt: 42, deviceId: 'id-1' });
  await storage.saveSettings({ backup: { lastBackupStatus: '✅ saved', lastBackup: 123 } });
  await storage.clearAllData();

  for (const key of ['ttt_migration_backup', 'ttt_notified']) assert.equal(await local(key), undefined, key);
  assert.deepEqual(await chrome.storage.session.get('ttt_snoozed'), {});
  const meta = await storage.getMeta();
  for (const key of ['achievements', 'lastReportStatus', 'lastReportId', 'lastWeeklySummary']) assert.ok(!meta[key], key);
  assert.equal(meta.installedAt, 42, 'facts about the install stay');
  assert.equal(meta.deviceId, 'id-1');
  assert.equal((await storage.getSettings()).backup.lastBackupStatus, '');
  const target = (await local('ttt_backup_state')).dav;
  assert.ok(!target.line, 'the old result line is gone');
  assert.equal(target.days, 40, 'the shrink guard keeps protecting the stored versions');
});

test('demo days never leave the device in an export or a backup', async () => {
  await commit('real.com', 100, '2026-03-01');
  await commit('demo.com', 100, '2026-02-01');
  await storage.recordSession({ dateKey: '2026-02-01', domain: 'demo.com', startSec: 1, seconds: 60 });
  await storage.saveMeta({ demoDays: ['2026-02-01'] });
  const snapshot = await storage.exportAll();
  assert.deepEqual(Object.keys(snapshot.days), ['2026-03-01']);
  assert.doesNotMatch(JSON.stringify(snapshot), /demo\.com/, 'the demo site appears nowhere in the file');
  assert.equal(snapshot.integrity.days, 1);
  assert.ok(!snapshot.meta.demoDays?.length);
});

test('updateMeta edits a field from its current value, even when two edits arrive together', async () => {
  const add = (id) => storage.updateMeta((meta) => ({ achievements: { ...meta.achievements, [id]: DAY } }));
  await Promise.all([add('one'), add('two')]);
  assert.deepEqual(Object.keys((await storage.getMeta()).achievements).sort(), ['one', 'two']);
});
