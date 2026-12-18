// Device sync in real Chrome: two separate browsers with the real extension and its real service
// worker, sharing a local HTTPS WebDAV server. For the folder channel the browser's private file
// system (OPFS) stands in for a picked folder, which no automated test can choose: it shows that the
// worker can use a saved handle, also after it was restarted. What it can NOT show is whether Chrome
// still lets the worker into a real picked folder after the browser restarts; that is checked by hand.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './harness.mjs';
import { startDavServer, USER, PASSWORD } from './davserver.mjs';
import { buildSnapshot } from '../../scripts/fixture.mjs';

let dav;
let a;
let b;
before(async () => {
  dav = await startDavServer();
  const args = ['--ignore-certificate-errors'];
  [a, b] = [await launch({ args }), await launch({ args })];
});
after(async () => { await a?.close(); await b?.close(); await dav?.close(); });

const storageUrl = (ext) => `${ext.base}src/lib/storage.js`;
const configure = (ext, name, channels, backup = {}) => ext.saveSettings({
  language: 'en', merge: { enabled: true, channels, deviceName: name },
  backup: { davUrl: channels.dav ? dav.url() : '', davUser: USER, davPassword: PASSWORD, lastBackup: Date.now(), autoIntervalHours: 168, ...backup },
});
const track = (ext, domain, seconds) => ext.run(async (url, d, s) => {
  const storage = await import(url);
  const { dayKey } = await import(url.replace('storage.js', 'utils.js'));
  await storage.addTime({ dateKey: dayKey(), domain: d, seconds: s, hour: 9 });
}, storageUrl(ext), domain, seconds);
const today = (ext, domain) => ext.run(async (url, d) => {
  const storage = await import(url);
  const { dayKey } = await import(url.replace('storage.js', 'utils.js'));
  const read = async (get) => Math.round(((await get(dayKey()))?.domains[d]?.t || 0) * 10) / 10;
  return { combined: await read(storage.getDay), local: await read(storage.getLocalDay) };
}, storageUrl(ext), domain);
const syncOk = async (ext) => {
  const result = await ext.message('syncNow');
  assert.equal(result.ok, true, JSON.stringify(result));
  return result;
};

test('two browsers see each other through WebDAV, encrypted, without touching each other\'s local data', async () => {
  const secured = { encrypt: true, passphrase: 'a long shared passphrase' };
  await configure(a, 'Desk', { dav: true }, secured);
  await configure(b, 'Laptop', { dav: true }, secured);
  await track(a, 'shared-site.example', 100.5);
  await track(b, 'shared-site.example', 40.2);
  await a.run(async (url) => (await import(url)).saveTag({ name: 'Work', domains: ['shared-site.example'] }), storageUrl(a));

  for (const ext of [a, b, a, b]) await syncOk(ext);

  assert.deepEqual(await today(a, 'shared-site.example'), { combined: 140.7, local: 100.5 });
  assert.deepEqual(await today(b, 'shared-site.example'), { combined: 140.7, local: 40.2 });
  assert.deepEqual((await b.getSettings()).tags, { Work: ['shared-site.example'] });
  for (const [name, text] of dav.files) {
    assert.match(name, /^timetrack-dev-/);
    assert.ok(!/shared-site|Desk|Laptop/.test(text), `${name} is readable`);
  }
  const status = await b.message('syncStatus');
  assert.deepEqual(status.peers.map((p) => [p.name, p.state, p.days]), [['Desk', 'active', 1]]);
  assert.deepEqual([...a.errors, ...b.errors], []);
});

/** The files of one browser's private folder, copied into the other's, as a folder-sync service would. */
const readFolder = (ext) => ext.run(async () => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('tt-sync', { create: true });
  const out = {};
  for await (const [name, entry] of dir.entries()) out[name] = await (await entry.getFile()).text();
  return out;
});
const writeFolder = (ext, content) => ext.run(async (files) => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('tt-sync', { create: true });
  for (const [name, text] of Object.entries(files)) {
    const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await writable.write(text);
    await writable.close();
  }
}, content);
const useFolder = (ext) => ext.run(async (url) => {
  const local = await import(url);
  const root = await navigator.storage.getDirectory();
  await root.removeEntry('tt-sync', { recursive: true }).catch(() => {});
  await local.saveFolderHandle(await root.getDirectoryHandle('tt-sync', { create: true }), local.SYNC_FOLDER);
}, `${ext.base}src/lib/localbackup.js`);

test('folder channel: the service worker uses the saved folder, also after it has been restarted', async () => {
  for (const ext of [a, b]) {
    await ext.reset();
    await useFolder(ext);
  }
  await configure(a, 'Desk', { folder: true });
  await configure(b, 'Laptop', { folder: true });
  await track(a, 'folder-site.example', 10.5);
  await track(b, 'folder-site.example', 20.5);

  const relay = async (from, to) => writeFolder(to, await readFolder(from));
  await syncOk(a);
  await relay(a, b);
  await syncOk(b);
  await relay(b, a);
  await syncOk(a);
  assert.equal((await today(a, 'folder-site.example')).combined, 31);
  assert.equal((await today(b, 'folder-site.example')).combined, 31);

  await a.restartWorker();                     // a fresh worker has to load the handle again
  await track(b, 'folder-site.example', 5.5);
  await syncOk(b);
  await relay(b, a);
  await syncOk(a);
  assert.equal((await today(a, 'folder-site.example')).combined, 36.5);
});

// Google's delivery between signed-in devices cannot run in a test: the items are carried across by
// hand. What Chrome itself enforces (the quotas, per item and in total) is real here.
const syncItems = (ext) => ext.run(() => chrome.storage.sync.get(null));
const deliver = async (from, to) => {
  const items = await syncItems(from);
  await to.run(async (all) => {
    const stale = Object.keys(await chrome.storage.sync.get(null)).filter((k) => !(k in all));
    if (stale.length) await chrome.storage.sync.remove(stale);
    await chrome.storage.sync.set(all);
  }, items);
};

test('Google Sync: a heavy history and the cloud backup share the real quota of Chrome, and the other browser reads it', async (t) => {
  for (const ext of [a, b]) {
    await ext.reset();
    await ext.run(() => chrome.storage.sync.clear());
  }
  const secured = { encrypt: true, passphrase: 'a long shared passphrase' };
  await configure(a, 'Desk', { sync: true }, { ...secured, syncEnabled: true });
  await configure(b, 'Laptop', { sync: true }, secured);
  await a.seed(buildSnapshot({ days: 1095, seed: 7, endDate: new Date() }));
  await a.saveSettings({ retentionDays: 0 });
  await track(a, 'google-sync-site.example', 100.5);
  await track(b, 'google-sync-site.example', 40.2);

  const backup = await a.message('runBackup');
  assert.equal(backup.ok, true, backup.status);
  await syncOk(a);
  await deliver(a, b);
  await syncOk(b);
  await deliver(b, a);
  await syncOk(a);

  const usage = await a.run(async () => {
    const all = await chrome.storage.sync.get(null);
    const bytes = (prefix) => chrome.storage.sync.getBytesInUse(Object.keys(all).filter((k) => k.startsWith(prefix)));
    return { total: await chrome.storage.sync.getBytesInUse(null), merge: await bytes('ttm1_'), backup: await bytes('ttt_sync_') };
  });
  const days = await b.run(async (url) => Object.keys((await (await import(url)).getMergeState()).remoteIndex).length, storageUrl(b));
  t.diagnostic(`sync area: ${usage.total} bytes (device sync ${usage.merge}, backup ${usage.backup}); the other browser got ${days} days of 3 years`);
  assert.ok(usage.total <= 102400);
  assert.ok(usage.merge <= 48 * 1024);
  assert.ok(days >= 8, `only ${days} days arrived`);
  assert.equal((await today(b, 'google-sync-site.example')).combined, 140.7);
  assert.equal((await today(a, 'google-sync-site.example')).combined, 140.7);
  assert.deepEqual([...a.errors, ...b.errors], []);
});
