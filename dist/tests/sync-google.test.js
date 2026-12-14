// Device sync over Google Sync: about 100 KB shared with the cloud backup, measured by the real rules.
// Several fake browsers share one storage.sync area, as signed-in devices do.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';
import { makeSyncArea, storedBytes, SYNC_LIMITS } from './helpers/sync-area-mock.js';
import { buildSnapshot } from '../tools/fixture.mjs';

installChrome();
await import('./helpers/node-locales.js');
await (await import('../../extension/src/lib/i18n.js')).setLang('en');
const storage = await import('../../extension/src/lib/storage.js');
const engine = await import('../../extension/src/lib/sync/engine.js');
const backup = await import('../../extension/src/lib/backup.js');

let clock = Date.now();
const realNow = Date.now;
let area;
beforeEach(() => {
  clock = realNow();
  Date.now = () => clock;
  area = makeSyncArea();
});

const DAY = 86_400_000;
const dayAgo = (n) => {
  const d = new Date(clock - n * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function device(name, settings = {}) {
  installChrome();
  const store = globalThis.chrome;
  store.storage.sync = area;
  const d = {
    async on(run) { globalThis.chrome = store; return run(); },
    sync: (opts) => d.on(() => engine.syncNow({ force: true, ...opts })),
    track: (domain, seconds, daysBack = 0) => d.on(() => storage.addTime({ dateKey: dayAgo(daysBack), domain, seconds, hour: 9 })),
    time: (domain, daysBack = 0) => d.on(async () => Math.round(((await storage.getDay(dayAgo(daysBack)))?.domains[domain]?.t || 0) * 10) / 10),
    id: () => d.on(() => storage.getDeviceId()),
    daysFrom: (id) => d.on(async () => Object.values((await storage.getMergeState()).remoteIndex).filter((ids) => ids.includes(id)).length),
    /** A history of `days` days in the shape of real browsing (see tools/fixture.mjs). */
    history: (days, seed) => d.on(() => storage.importAll(buildSnapshot({ days, seed, endDate: new Date(clock) }), { mode: 'merge', includeSettings: false })),
  };
  await d.on(() => storage.saveSettings({ language: 'en', retentionDays: 0, merge: { enabled: true, channels: { sync: true }, deviceName: name }, ...settings }));
  return d;
}
async function ok(d, opts) {
  const result = await d.sync(opts);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result;
}
const round = async (...devices) => { for (let i = 0; i < 2; i++) for (const d of devices) await ok(d); clock += 61_000; };
const bytes = (prefix) => [...area._store].filter(([k]) => k.startsWith(prefix)).reduce((sum, [k, v]) => sum + storedBytes(k, v), 0);

test('two signed-in devices add up through Google Sync, without hourly detail', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 100.5);
  await b.track('a.com', 40.2);
  await a.on(() => storage.saveTag({ name: 'Work', domains: ['a.com'] }));
  await round(a, b);
  assert.equal(await a.time('a.com'), 140.7);
  assert.equal(await b.time('a.com'), 140.7);
  assert.deepEqual((await b.on(() => storage.getSettings())).tags, { Work: ['a.com'] });
  const cached = await b.on(async () => Object.entries(await chrome.storage.local.get(null)).find(([k]) => k.startsWith('ttt_remote_'))[1]);
  assert.equal(cached.domains['a.com'].dh, undefined);
  assert.equal(cached.hours[9], 100.5, 'the hours of the day travel');
});

test('four heavy devices, encrypted, next to a cloud backup: everything fits the real quotas', async () => {
  const secured = { backup: { encrypt: true, passphrase: 'a long shared passphrase', syncEnabled: true } };
  const devices = [];
  for (let i = 0; i < 4; i++) {
    const d = await device(`Device ${i}`, secured);
    await d.history(200, 20 + i);
    devices.push(d);
  }
  await round(...devices);
  const stored = await devices[0].on(() => backup.backupToSync({ force: true }));
  assert.ok(stored.days > 0);
  clock += 61_000;
  await round(...devices);
  assert.ok(await area.getBytesInUse() <= SYNC_LIMITS.total);
  assert.ok(bytes('ttm1_') <= 48 * 1024, `merge used ${bytes('ttm1_')} bytes`);
  for (const [i, reader] of devices.entries()) {
    for (const [j, writer] of devices.entries()) {
      if (i === j) continue;
      const got = await reader.daysFrom(await writer.id());
      assert.ok(got >= 8, `device ${i} has only ${got} days of device ${j}`);
    }
  }
  // what did arrive is whole: another device's last full day has every site it recorded
  // (not simply yesterday: the fixture leaves some days empty, and which ones depends on today's date)
  const [first, second] = devices;
  const secondId = await second.id();
  const day = (await second.on(() => storage.getLocalIndex())).filter((key) => key < dayAgo(0)).at(-1);
  const theirs = (await second.on(() => storage.getLocalDays([day])))[day];
  const mine = await first.on(async () => Object.values(await chrome.storage.local.get(`ttt_remote_${secondId}_${day}`))[0]);
  assert.deepEqual(Object.keys(mine.domains).sort(), Object.keys(theirs.domains).sort());
});

test('only the newest days that fit are published, and days already received are kept when the window moves on', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.history(365, 5);
  await round(a, b);
  const aId = await a.id();
  const first = await b.daysFrom(aId);
  assert.ok(first >= 8 && first < 200, `a window of ${first} days`);
  const oldest = await b.on(async () => Object.keys((await storage.getMergeState()).remoteIndex).sort()[0]);
  // seven more devices share the room, so every window gets shorter
  const others = [await device('Third'), await device('Fourth'), await device('Fifth'), await device('Sixth'), await device('Seventh'), await device('Eighth'), await device('Ninth')];
  for (const [i, d] of others.entries()) { await d.track(`x${i}.com`, 5.5); await ok(d); clock += 61_000; }
  await a.track('a.com', 12.5);
  clock += 11 * 60_000;
  await ok(a);
  await ok(b);
  assert.ok(await b.daysFrom(aId) >= first, 'nothing already received was dropped');
  assert.ok((await b.on(() => storage.getIndex())).includes(oldest));
});

test('a deleted day inside the window is deleted on the other device', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 10.5, 3);
  await a.track('a.com', 11.5);
  await round(a, b);
  await a.on(() => storage.removeDays([dayAgo(3)]));
  clock += 11 * 60_000;
  await round(a, b);
  assert.equal(await b.time('a.com', 3), 0);
});

test('when not even eight days fit, nothing is published and it says so', async () => {
  const a = await device('Desk');
  const big = Array.from({ length: 30 }, (_, i) => ({ domain: `site-${i}`, i }));
  for (let day = 0; day < 10; day++) {
    await a.on(async () => {
      const domains = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`s${i}-${(i * 7919 + day * 31) % 99991}-${big[i % 30].domain}.example`, { t: 60 + ((i * 131 + day) % 3000) + 0.3, v: 1 }]));
      await storage.importAll({ app: 'TimeTrack', days: { [dayAgo(day)]: { domains, hours: new Array(24).fill(1) } } }, { mode: 'merge' });
    });
  }
  const result = await a.sync();
  assert.equal(result.channels.sync.error, 'SYNC_NO_ROOM');
  assert.ok(result.channels.sync.message);
  assert.equal([...area._store.keys()].filter((k) => k.startsWith('ttm1_')).length, 0);
});

test('unforced syncs publish at most every ten minutes', async () => {
  const a = await device('Desk');
  await a.track('a.com', 10.5);
  await a.on(() => engine.syncNow());
  const before = JSON.stringify([...area._store]);
  await a.track('a.com', 10.5);
  clock += 6 * 60_000;
  await a.on(() => storage.saveSettings({ merge: { intervalMinutes: 5 } }));
  await a.on(() => engine.syncNow());
  assert.equal(JSON.stringify([...area._store]), before);
  clock += 6 * 60_000;
  await a.on(() => engine.syncNow());
  assert.notEqual(JSON.stringify([...area._store]), before);
});

test('items that have not all arrived yet are left for later', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.history(40, 9);
  await ok(a);
  const month = [...area._store.keys()].find((k) => /^ttm1_.*_\d{4}-\d{2}_0$/.test(k));
  const held = area._store.get(month);
  area._store.delete(month);
  const result = await b.sync();
  assert.equal(result.channels.sync.peerErrors[await a.id()], 'HASH_MISMATCH');
  area._store.set(month, held);
  await ok(b);
  assert.ok(await b.daysFrom(await a.id()) > 0);
});

test('unpublishing removes only this device\'s items, and leaves the cloud backup alone', async () => {
  const [a, b] = [await device('Desk', { backup: { syncEnabled: true } }), await device('Laptop')];
  await a.track('a.com', 10.5);
  await b.track('b.com', 10.5);
  await round(a, b);
  await a.on(() => backup.backupToSync({ force: true }));
  const backupKeys = [...area._store.keys()].filter((k) => k.startsWith('ttt_sync_'));
  const aId = await a.id();
  await a.on(() => engine.unpublish());
  const keys = [...area._store.keys()];
  assert.deepEqual(keys.filter((k) => k.includes(aId) && !k.includes('_manifest_')), []);
  assert.deepEqual(keys.filter((k) => k.startsWith('ttt_sync_')).sort(), backupKeys.sort());
});

test('the cloud backup makes room for device sync, and keeps all of it when sync is not used', async () => {
  const a = await device('Desk', { merge: { enabled: false } });
  await a.history(730, 3);
  const alone = await a.on(() => backup.backupToSync({ force: true }));
  const aloneBytes = bytes('ttt_sync_');
  assert.ok(aloneBytes > 60_000, `${aloneBytes}`);
  await a.on(() => storage.saveSettings({ merge: { enabled: true, channels: { sync: true } } }));
  clock += 61_000;
  const shared = await a.on(() => backup.backupToSync({ force: true }));
  assert.ok(bytes('ttt_sync_') <= 102400 - 48 * 1024, `${bytes('ttt_sync_')}`);
  assert.ok(shared.days < alone.days);
  await ok(a);
  await a.on(() => storage.clearAllData());
  await a.on(() => backup.restoreFromSync({ mode: 'replace' }));
  assert.equal((await a.on(() => storage.getLocalIndex())).length, shared.days);
});

test.after(() => { Date.now = realNow; });
