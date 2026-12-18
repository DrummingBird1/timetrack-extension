// Other devices' data: kept apart from this device's, added only when read, safe to apply twice,
// and handled correctly by every operation that deletes, renames, exports or restores.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
const storage = await import('../../extension/src/lib/storage.js');
const { verifySnapshot } = await import('../../extension/src/lib/integrity.js');

beforeEach(() => { installChrome(); });

const dayAgo = (n) => {
  const d = new Date(Date.now() - n * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const TODAY = dayAgo(0);
const PEER = '11111111-aaaa-4bbb-8ccc-000000000001';
const PEER2 = '22222222-aaaa-4bbb-8ccc-000000000002';
const record = (domains, seq = 100) => {
  const hours = new Array(24).fill(0);
  const out = {};
  for (const [d, t] of Object.entries(domains)) { out[d] = { t, v: 1, dh: { 9: t } }; hours[9] += t; }
  return { domains: out, hours, seq };
};
const apply = (id, days, extra = {}) => storage.applyRemote(id, { name: 'Laptop', days, ...extra });
const timeOf = async (domain, key = TODAY) => (await storage.getDay(key))?.domains[domain]?.t || 0;
const localTimeOf = async (domain, key = TODAY) => (await storage.getLocalDay(key))?.domains[domain]?.t || 0;
const remoteKeys = async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith('ttt_remote_')).sort();
const mine = (domain = 'a.com', seconds = 100.5, key = TODAY) => storage.addTime({ dateKey: key, domain, seconds, hour: 9 });

test('with no other device, combined reads equal local reads', async () => {
  await mine();
  assert.deepEqual(await storage.getDay(TODAY), await storage.getLocalDay(TODAY));
  assert.deepEqual(await storage.getDays([TODAY, '2001-01-01']), await storage.getLocalDays([TODAY, '2001-01-01']));
  assert.deepEqual(await storage.getIndex(), await storage.getLocalIndex());
  assert.deepEqual(await remoteKeys(), []);
});

test('another device\'s time shows in reads and never touches local data', async () => {
  await mine();
  await apply(PEER, { [TODAY]: record({ 'a.com': 50.2, 'b.com': 30.1 }), [dayAgo(3)]: record({ 'c.com': 70.7 }) });
  assert.ok(Math.abs(await timeOf('a.com') - 150.7) < 0.01);
  assert.equal(await localTimeOf('a.com'), 100.5);
  assert.equal(await localTimeOf('b.com'), 0);
  assert.deepEqual(await storage.getIndex(), [dayAgo(3), TODAY]);
  assert.deepEqual(await storage.getLocalIndex(), [TODAY]);
  await mine('a.com', 10);                                    // the tracker keeps adding to the local record only
  assert.equal(await localTimeOf('a.com'), 110.5);
});

test('applying the same update again changes nothing; an older version never replaces a newer one', async () => {
  await apply(PEER, { [TODAY]: record({ 'a.com': 80.5 }, 200) });
  await apply(PEER, { [TODAY]: record({ 'a.com': 80.5 }, 200) });
  await apply(PEER, { [TODAY]: record({ 'a.com': 20.5 }, 150) });
  assert.equal(await timeOf('a.com'), 80.5);
  await apply(PEER, { [TODAY]: record({ 'a.com': 90.5 }, 300) });
  assert.equal(await timeOf('a.com'), 90.5);
});

test('at the same version, the copy with the hourly detail wins', async () => {
  const bare = { domains: { 'a.com': { t: 80.5, v: 1 } }, hours: record({ 'a.com': 80.5 }).hours, seq: 200 };
  await apply(PEER, { [TODAY]: bare });
  await apply(PEER, { [TODAY]: record({ 'a.com': 80.5 }, 200) });
  assert.ok((await storage.getDay(TODAY)).domains['a.com'].dh);
  await apply(PEER, { [TODAY]: bare });
  assert.ok((await storage.getDay(TODAY)).domains['a.com'].dh, 'the bare copy does not take it away again');
});

test('a day the device no longer lists is deleted only when it is a deletion, not a trimmed window', async () => {
  const [old, recent, kept] = [dayAgo(40), dayAgo(2), dayAgo(1)];
  await apply(PEER, { [old]: record({ 'a.com': 1.5 }), [recent]: record({ 'a.com': 2.5 }), [kept]: record({ 'a.com': 3.5 }) });
  await apply(PEER, {}, { listed: { [kept]: 100 }, coverageFrom: dayAgo(10), seq: 500 });
  assert.deepEqual(await storage.getIndex(), [old, kept], 'older than the covered window stays; the deleted day goes');
});

test('a day newer than the list that omits it is not deleted', async () => {
  await apply(PEER, { [TODAY]: record({ 'a.com': 5.5 }, 900) });
  await apply(PEER, {}, { listed: {}, coverageFrom: '', seq: 500 });
  assert.equal(await timeOf('a.com'), 5.5);
});

test('days older than this device keeps are not stored', async () => {
  await storage.saveSettings({ retentionDays: 30 });
  await apply(PEER, { [dayAgo(45)]: record({ 'a.com': 1.5 }), [TODAY]: record({ 'a.com': 2.5 }) });
  assert.deepEqual(await storage.getIndex(), [TODAY]);
});

test('hostile input: bad ids, bad days and bad records are refused or dropped', async () => {
  for (const id of ['', '../x', 'a_b_c', 'x'.repeat(200), '__proto__']) {
    await assert.rejects(() => apply(id, {}), (e) => e.code === 'BAD_PEER', JSON.stringify(id));
  }
  await apply(PEER, {
    'not-a-day': record({ 'a.com': 1 }),
    '2026-02-31': record({ 'a.com': 1 }),
    [TODAY]: { domains: { '<img>': { t: 5, v: 1 }, 'ok.com': { t: 5.5, v: 1 }, 'neg.com': { t: -3 } }, hours: 'nope', seq: 10 },
    [dayAgo(1)]: { domains: {}, hours: [], seq: 'x' },
  });
  assert.deepEqual(Object.keys((await storage.getDay(TODAY)).domains), ['ok.com']);
  assert.deepEqual(await storage.getIndex(), [TODAY]);
  await storage.applyRemote(PEER2, { name: '<script>'.repeat(30), days: {} });
  assert.ok((await storage.getMergeState()).peers[PEER2].name.length <= 40);
});

test('this device and its former ids are never counted as another device', async () => {
  await mine();
  const own = await storage.getDeviceId();
  assert.equal((await apply(own, { [TODAY]: record({ 'a.com': 99.5 }) })).skipped, 'self');
  const fresh = await storage.adoptNewDeviceId();
  assert.notEqual(fresh, own);
  assert.equal((await apply(own, { [TODAY]: record({ 'a.com': 99.5 }) })).skipped, 'self');
  assert.equal(await timeOf('a.com'), 100.5);
});

test('declaring "that was this computer" drops what had been cached under that id', async () => {
  await apply(PEER, { [TODAY]: record({ 'a.com': 99.5 }) });
  await storage.addAncestor(PEER);
  assert.deepEqual(await remoteKeys(), []);
  assert.equal((await apply(PEER, { [TODAY]: record({ 'a.com': 99.5 }) })).skipped, 'self');
});

test('at most ten other devices', async () => {
  for (let i = 0; i < 10; i++) await apply(`device-${i}-aaaa`, { [TODAY]: record({ 'a.com': 1.5 + i }) });
  await assert.rejects(() => apply('device-10-aaaa', {}), (e) => e.code === 'TOO_MANY_PEERS');
});

test('removing a device deletes its data and keeps it away; archiving keeps its history', async () => {
  await apply(PEER, { [TODAY]: record({ 'a.com': 10.5 }) });
  await apply(PEER2, { [TODAY]: record({ 'b.com': 20.5 }) });
  await storage.setPeerState(PEER2, 'archived');
  await storage.removePeer(PEER);
  assert.equal(await timeOf('a.com'), 0);
  assert.equal(await timeOf('b.com'), 20.5);
  assert.equal((await apply(PEER, { [TODAY]: record({ 'a.com': 10.5 }) })).skipped, 'ignored');
});

// ------------------------------------------------------------ what other operations do
test('retention prunes this device\'s copy of other devices too', async () => {
  await storage.saveSettings({ retentionDays: 0 });
  await apply(PEER, { [dayAgo(100)]: record({ 'a.com': 1.5 }), [TODAY]: record({ 'a.com': 2.5 }) });
  assert.equal(await storage.countPrunable(30), 1);
  await storage.pruneOld(30);                          // nothing local to prune: the cache still is
  assert.deepEqual(await storage.getIndex(), [TODAY]);
});

test('"delete all data" removes other devices\' data and turns merge off, so it can\'t come back', async () => {
  await mine();
  await apply(PEER, { [TODAY]: record({ 'a.com': 10.5 }) });
  await storage.saveSettings({ merge: { enabled: true } });
  const former = await storage.getDeviceId();
  await storage.adoptNewDeviceId();
  await storage.clearAllData();
  assert.deepEqual(await remoteKeys(), []);
  assert.deepEqual((await storage.getMergeState()).peers, {});
  assert.deepEqual(await storage.getIndex(), []);
  assert.equal((await storage.getSettings()).merge.enabled, false);
  assert.ok((await storage.getMeta()).ancestors.includes(former), 'former ids are still known as ours');
});

test('merging two sites also renames them in other devices\' data when read, without rewriting it', async () => {
  await mine('old.com', 100.5);
  await apply(PEER, { [TODAY]: record({ 'old.com': 50.2, 'new.com': 5.1 }) });
  await storage.mergeDomainAlias('old.com', 'new.com');
  const day = await storage.getDay(TODAY);
  assert.deepEqual(Object.keys(day.domains), ['new.com']);
  assert.ok(Math.abs(day.domains['new.com'].t - 155.8) < 0.01);
  const [key] = await remoteKeys();
  assert.ok('old.com' in (await chrome.storage.local.get(key))[key].domains, 'the cache is as the device sent it');
});

test('history that both devices had before a site merge is still counted once', async () => {
  await mine('old.com', 723.4);
  const shared = await storage.getLocalDay(TODAY);
  await apply(PEER, { [TODAY]: { ...structuredClone(shared), seq: 5 } });
  await storage.mergeDomainAlias('old.com', 'new.com');
  assert.ok(Math.abs(await timeOf('new.com') - 723.4) < 0.01);
});

test('an export keeps this device\'s days apart from the others\', and a restore puts each back where it was', async () => {
  await mine();
  await apply(PEER, { [TODAY]: record({ 'b.com': 30.5 }, 70) });
  const snapshot = JSON.parse(JSON.stringify(await storage.exportAll()));
  assert.deepEqual(Object.keys(snapshot.days[TODAY].domains), ['a.com']);
  assert.deepEqual(Object.keys(snapshot.remote[PEER].days[TODAY].domains), ['b.com']);
  assert.equal(snapshot.remote[PEER].name, 'Laptop');
  assert.equal((await verifySnapshot(snapshot, storage.DEFAULT_SETTINGS)).checksum, 'match');
  const tampered = structuredClone(snapshot);
  tampered.remote[PEER].days[TODAY].domains['b.com'].t += 1;
  assert.equal((await verifySnapshot(tampered, storage.DEFAULT_SETTINGS)).checksum, 'mismatch');

  await storage.clearAllData();
  await storage.importAll(snapshot, { mode: 'replace' });
  assert.deepEqual(Object.keys((await storage.getLocalDay(TODAY)).domains), ['a.com'], 'never into local data');
  assert.equal(await timeOf('b.com'), 30.5);
  assert.equal((await storage.getMergeState()).peers[PEER].state, 'archived', 'restored, not receiving updates');
  await storage.importAll(snapshot, { mode: 'merge' });
  assert.equal(await timeOf('b.com'), 30.5, 'importing again adds nothing');
});

test('the sync copy and the undo copy carry only this device\'s data', async () => {
  await mine();
  await apply(PEER, { [TODAY]: record({ 'b.com': 30.5 }) });
  assert.equal((await storage.exportAll({ remote: false })).remote, undefined);
  await storage.importAll({ app: 'TimeTrack', days: { [dayAgo(1)]: record({ 'z.com': 9.5 }) } }, { mode: 'replace' });
  const undo = (await chrome.storage.local.get('ttt_prev_snapshot')).ttt_prev_snapshot.snapshot;
  assert.equal(undo.remote, undefined);
  assert.equal(await timeOf('b.com'), 30.5, 'a replace changes local data only');
});

test('where this device syncs never comes from a backup file', async () => {
  await storage.saveSettings({ merge: { enabled: false, deviceName: 'Mine' } });
  await storage.importAll({ app: 'TimeTrack', days: {}, settings: { merge: { enabled: true, deviceName: 'Theirs', channels: { dav: true } } } }, { mode: 'merge' });
  const { merge } = await storage.getSettings();
  assert.equal(merge.enabled, false);
  assert.equal(merge.deviceName, 'Mine');
});

test('restored history of other devices is kept even when a restored setting would prune it', async () => {
  await storage.saveSettings({ retentionDays: 0 });
  await apply(PEER, { [dayAgo(200)]: record({ 'a.com': 5.5 }) });
  const snapshot = JSON.parse(JSON.stringify(await storage.exportAll()));
  snapshot.settings.retentionDays = 30;
  delete snapshot.integrity;
  await storage.clearAllData();
  const result = await storage.importAll(snapshot, { mode: 'merge', includeSettings: true });
  assert.equal(result.retentionRelaxed, true);
  assert.equal((await storage.getSettings()).retentionDays, 0);
  assert.deepEqual(await storage.getIndex(), [dayAgo(200)]);
});

// ------------------------------------------------------------ the rule that protects local data
test('no code that writes data reads the combined view', () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../extension/src/lib');
  const writers = ['storage/days.js', 'storage/logs.js', 'storage/maintenance.js', 'storage/transfer.js', 'storage/migrations.js', 'storage/remote.js',
    ...fs.readdirSync(path.join(root, 'backup')).map((f) => `backup/${f}`)];
  for (const file of writers) {
    const code = fs.readFileSync(path.join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '');
    assert.doesNotMatch(code, /from '\.{1,2}\/(storage\/)?combined\.js'/, `${file} imports the combined view`);
    assert.doesNotMatch(code, /(?<![\w.])(getDay|getDays|getIndex)\s*\(/, `${file} reads through the combined view; use getLocal*`);
  }
});
