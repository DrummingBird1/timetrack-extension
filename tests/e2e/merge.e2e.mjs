// Device sync as a person uses it: two real browsers, the Devices screen, and a local HTTPS WebDAV
// server between them. The tests build on each other, like one afternoon of setting things up.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launch, waitFor, sleep } from './harness.mjs';
import { startDavServer, USER, PASSWORD } from './davserver.mjs';
import { buildSnapshot } from '../../scripts/fixture.mjs';

const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const ARGS = ['--ignore-certificate-errors'];

let dav;
let a;
let b;
const profiles = [];
const profile = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-profile-')); profiles.push(dir); return dir; };
let profileA;

before(async () => {
  dav = await startDavServer();
  profileA = profile();
  a = await launch({ args: ARGS, userDataDir: profileA });
  b = await launch({ args: ARGS });
  for (const [ext, name] of [[a, 'Desk'], [b, 'Laptop']]) {
    await ext.saveSettings({
      language: 'en', theme: 'light', merge: { deviceName: name },
      backup: { davUrl: dav.url(), davUser: USER, davPassword: PASSWORD, encrypt: true, passphrase: 'a long shared passphrase' },
    });
  }
});
after(async () => {
  await a?.close();
  await b?.close();
  await dav?.close();
  for (const dir of profiles) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const storageUrl = (ext) => `${ext.base}src/lib/storage.js`;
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
const call = (ext, fn, ...args) => ext.run(async (url, name, list) => (await import(url))[name](...list), storageUrl(ext), fn, args);
const filesOf = (id) => [...dav.files.keys()].filter((n) => n.includes(id));

const settingsPage = async (ext) => {
  const page = await ext.openPage('src/dashboard/dashboard.html#settings');
  await page.waitForSelector('#tab-settings.active');
  await sleep(300);                                         // the panel fills itself in after the first paint
  return page;
};
/** The Devices screen has finished what it was asked to do. */
const idle = (page) => waitFor(() => page.evaluate(() => !document.querySelector('#devBusy').textContent && !document.querySelector('#devSyncNow').disabled), { timeout: 30000, message: 'the Devices panel to finish' });
const visible = (page, selector) => page.$eval(selector, (el) => !el.classList.contains('hidden'));
const click = (page, selector) => page.$eval(selector, (el) => el.click());
const text = (page, selector) => page.$eval(selector, (el) => el.textContent.replace(/\s+/g, ' ').trim());
const syncNow = async (page) => { await click(page, '#devSyncNow'); await sleep(100); await idle(page); };

async function scan(page, selector) {
  await page.evaluate(axeSource);
  const result = await page.evaluate((sel) => axe.run(document.querySelector(sel), { resultTypes: ['violations'] }), selector);
  return result.violations.filter((v) => v.impact !== 'minor').map((v) => `${v.id}: ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`);
}

/** Open "Connect…" with WebDAV chosen and wait for the preview. */
async function openPreview(page) {
  if (!(await page.$eval('#devChanDav', (el) => el.checked))) await click(page, '#devChanDav');
  await sleep(200);
  await click(page, '#devConnect');
  await page.waitForSelector('#restoreModal:not(.hidden) #devDialogConfirm', { timeout: 30000 });
  await idle(page);
}
async function confirmPreview(page) {
  await click(page, '#devDialogConfirm');
  await waitFor(() => visible(page, '#devSyncNow'), { timeout: 30000, message: 'to be connected' });
  await idle(page);
}

test('connecting: the preview shows what the other computer would bring, and both then show the sum', async () => {
  await track(a, 'shared-site.example', 100.5);
  await track(b, 'shared-site.example', 40.2);
  await call(a, 'saveTag', { name: 'Work', domains: ['shared-site.example'] });
  await call(b, 'setSettingsMapEntry', 'categoryMap', 'shared-site.example', 'news');

  const first = await settingsPage(a);
  assert.equal(await visible(first, '#devSyncNow'), false);
  await openPreview(first);
  assert.match(await text(first, '#restoreModalCard'), /No other device found yet/);
  await confirmPreview(first);
  assert.equal(dav.files.size > 0, true);

  const second = await settingsPage(b);
  const before = dav.files.size;
  await openPreview(second);
  const preview = await text(second, '#restoreModalCard');
  assert.match(preview, /Desk/);
  assert.match(preview, /Days: 1 /);
  assert.match(preview, /New tags that will appear here: Work/);
  assert.equal(dav.files.size, before, 'the preview wrote nothing');
  assert.equal((await b.getSettings()).merge.enabled, false);
  assert.deepEqual(await today(b, 'shared-site.example'), { combined: 40.2, local: 40.2 });
  await sleep(500);                                         // the dialog fades in; colours are read once it has
  assert.deepEqual(await scan(second, '#restoreModal'), []);
  await confirmPreview(second);

  await syncNow(first);
  assert.deepEqual(await today(a, 'shared-site.example'), { combined: 140.7, local: 100.5 });
  assert.deepEqual(await today(b, 'shared-site.example'), { combined: 140.7, local: 40.2 });
  assert.deepEqual((await b.getSettings()).tags, { Work: ['shared-site.example'] });
  await waitFor(async () => /Laptop.*Updating/.test(await text(first, '#devPeers')), { message: 'the Laptop row' });
  assert.match(await text(first, '#devicesNote'), /Includes your other devices · as of/);
  for (const [name, body] of dav.files) assert.ok(!/shared-site|Desk|Laptop/.test(body), `${name} is readable`);

  // Syncing again and again adds nothing and uploads nothing.
  const snapshot = [...dav.files];
  for (const page of [first, second, first]) await syncNow(page);
  assert.deepEqual([...dav.files], snapshot);
  assert.equal((await today(a, 'shared-site.example')).combined, 140.7);

  for (const theme of ['light', 'dark']) {
    await a.saveSettings({ theme });
    const page = await settingsPage(a);
    await page.waitForSelector('#devPeers .device-row');
    assert.deepEqual(await scan(page, '#devicesPanel'), [], theme);
    await page.close();
  }
  const popup = await a.openPage('src/popup/popup.html');
  await waitFor(async () => /Includes your other devices/.test(await text(popup, '#devicesNote')), { message: 'the popup note' });
  await popup.close();
  await first.close();
  await second.close();
  assert.deepEqual([...a.errors, ...b.errors], []);
});

test('a limit set on one computer counts the time of both', async () => {
  await b.saveSettings({ dailyLimitMinutes: 3 });
  const popupLimit = async () => {
    const popup = await b.openPage('src/popup/popup.html');
    await popup.waitForSelector('#limitList li');
    const line = await text(popup, '#limitList');
    await popup.close();
    return line;
  };
  const before = await popupLimit();
  await track(a, 'shared-site.example', 60.3);
  const first = await settingsPage(a);
  const second = await settingsPage(b);
  await syncNow(first);
  await syncNow(second);
  assert.equal((await today(b, 'shared-site.example')).combined, 201);
  const after = await popupLimit();
  const spent = Number(await b.run(async (url) => {
    const { dayKey } = await import(url.replace('storage.js', 'utils.js'));
    return Object.values((await (await import(url)).getDay(dayKey())).domains).reduce((sum, r) => sum + r.t, 0);
  }, storageUrl(b)));
  assert.ok(spent >= 180, 'only with both computers is the 3 minute limit crossed');
  assert.ok((await today(b, 'shared-site.example')).local < 180);
  assert.notEqual(after, before);
  assert.ok(after.includes('3 m 21 s / 3 m'), after);          // 201 seconds, from both computers
  assert.equal((await a.getSettings()).dailyLimitMinutes, 0, 'the limit stays where it was set');
  await first.close();
  await second.close();
});

test('tags renamed and deleted on one computer follow on the other', async () => {
  const first = await settingsPage(a);
  const second = await settingsPage(b);
  await call(b, 'saveTag', { name: 'Deep work', previousName: 'Work', domains: ['shared-site.example', 'docs.example'] });
  await call(a, 'saveTag', { name: 'Fun', domains: ['games.example'] });
  for (const page of [second, first, second]) await syncNow(page);
  const expected = { 'Deep work': ['docs.example', 'shared-site.example'], Fun: ['games.example'] };
  assert.deepEqual((await a.getSettings()).tags, expected);
  assert.deepEqual((await b.getSettings()).tags, expected);
  await call(a, 'removeTag', 'Fun');
  for (const page of [first, second, first]) await syncNow(page);
  assert.deepEqual(Object.keys((await a.getSettings()).tags), ['Deep work']);
  assert.deepEqual(Object.keys((await b.getSettings()).tags), ['Deep work']);
  await first.close();
  await second.close();
});

test('history restored on the second computer is counted once', async () => {
  await track(a, 'restored-site.example', 723.4);
  const full = await a.run(async (url) => JSON.parse(JSON.stringify(await (await import(url)).exportAll({ remote: false }))), storageUrl(a));
  await b.seed({ ...full, integrity: undefined }, 'merge');
  const first = await settingsPage(a);
  const second = await settingsPage(b);
  for (const page of [first, second, first]) await syncNow(page);
  assert.equal((await today(a, 'restored-site.example')).combined, 723.4);
  assert.equal((await today(b, 'restored-site.example')).combined, 723.4);
  await first.close();
  await second.close();
});

test('a copied browser profile gets an identity of its own, and nothing is counted twice', async () => {
  const original = await call(a, 'getDeviceId');
  await a.close();
  const copied = profile();
  fs.cpSync(profileA, copied, { recursive: true });
  a = await launch({ args: ARGS, userDataDir: profileA });
  const c = await launch({ args: ARGS, userDataDir: copied });
  try {
    assert.equal(await call(c, 'getDeviceId'), original, 'the copy starts with the same identity');
    await track(a, 'after-copy.example', 30.5);
    await track(c, 'after-copy.example', 40.5);
    for (const ext of [a, c, a, c, a]) {
      const result = await ext.message('syncNow');
      assert.equal(result.ok, true, JSON.stringify(result));
    }
    const ids = [await call(a, 'getDeviceId'), await call(c, 'getDeviceId')];
    assert.notEqual(ids[0], ids[1]);
    assert.equal((await today(a, 'after-copy.example')).combined, 71);
    assert.equal((await today(c, 'after-copy.example')).combined, 71);
    assert.equal((await today(a, 'restored-site.example')).combined, 723.4, 'shared history once');
    await c.message('syncDisconnect', { keepOthers: false });
  } finally {
    await c.close();
  }
});

test('the preview can leave a computer out, and it can be added again', async () => {
  await b.message('syncDisconnect', { keepOthers: false });
  const second = await settingsPage(b);
  await openPreview(second);
  const choices = await second.$$eval('[data-choice]', (list) => list.map((el) => [el.getAttribute('aria-label'), el.value]));
  assert.ok(choices.length >= 1);
  for (let i = 0; i < choices.length; i++) await second.select(`[data-choice="${i}"]`, 'ignore');
  await confirmPreview(second);
  assert.equal((await today(b, 'after-copy.example')).combined, (await today(b, 'after-copy.example')).local);
  await waitFor(async () => /Desk.*Not included/.test(await text(second, '#devPeers')), { message: 'an ignored row' });
  const deskId = await call(a, 'getDeviceId');
  await a.message('syncNow');
  await click(second, `#devPeers [data-act="readd"][data-id="${deskId}"]`);
  await sleep(100);
  await idle(second);
  const own = async (ext) => (await today(ext, 'after-copy.example')).local;
  assert.equal((await today(b, 'after-copy.example')).combined, await own(a) + await own(b));
  await second.close();
});

test('stopping, resuming and removing a computer', async () => {
  const second = await settingsPage(b);
  const deskId = await call(a, 'getDeviceId');
  const row = `#devPeers .device-row[data-peer="${deskId}"]`;
  const act = async (name) => { await click(second, `${row} [data-act="${name}"]`); await sleep(100); await idle(second); };
  await second.waitForSelector(row);
  await act('stop');
  await waitFor(async () => /History kept, no updates/.test(await text(second, row)), { message: 'stopped' });
  const held = (await today(b, 'after-copy.example')).combined;
  await track(a, 'after-copy.example', 10);
  await a.message('syncNow');
  await syncNow(second);
  assert.equal((await today(b, 'after-copy.example')).combined, held);
  await act('resume');
  assert.equal((await today(b, 'after-copy.example')).combined, held + 10);

  b.dismiss = () => true;                                   // "Remove" is cancelled: nothing happens
  await act('remove');
  assert.equal((await today(b, 'after-copy.example')).combined, held + 10);
  b.dismiss = null;
  await act('remove');
  assert.equal((await today(b, 'after-copy.example')).combined, (await today(b, 'after-copy.example')).local);
  await act('readd');
  assert.equal((await today(b, 'after-copy.example')).combined, held + 10);
  await second.close();
});

test('every language shows the connected screen without a raw key', async () => {
  for (const language of ['he', 'ar', 'ru', 'es', 'fr', 'en']) {
    await b.saveSettings({ language });
    const page = await settingsPage(b);
    await page.waitForSelector('#devPeers .device-row');
    const shown = `${await text(page, '#devicesPanel')} ${await text(page, '#devicesNote')}`;
    assert.ok(!/devices\.[a-z]|\{\w+\}|\[object/.test(shown), `${language}: ${shown}`);
    if (language === 'he') assert.deepEqual(await scan(page, '#devicesPanel'), []);
    await page.close();
  }
});

test('disconnecting through the screen: files go, and the other computer keeps the history', async () => {
  const deskId = await call(a, 'getDeviceId');
  await a.message('syncNow');
  await b.message('syncNow');
  const total = (await today(b, 'after-copy.example')).combined;
  const first = await settingsPage(a);
  await click(first, '#devDisconnect');
  await first.waitForSelector('#restoreModal:not(.hidden) #devKeepOthers');
  await click(first, '#devKeepOthers');                     // don't keep the others here
  await click(first, '#devDialogConfirm');
  await waitFor(() => visible(first, '#devConnect'), { timeout: 30000, message: 'to be disconnected' });
  assert.equal((await today(a, 'after-copy.example')).combined, (await today(a, 'after-copy.example')).local);
  assert.deepEqual(filesOf(deskId).map((n) => n.replace(/^.*-(\w+)\.json$/, '$1')), ['manifest']);
  await b.message('syncNow');
  assert.equal((await today(b, 'after-copy.example')).combined, total);
  const second = await settingsPage(b);
  await waitFor(async () => /Desk.*History kept, no updates/.test(await text(second, '#devPeers')), { message: 'archived row' });
  await first.close();
  await second.close();
});

test('delete all data on a synced computer removes its files, and nothing comes back', async () => {
  const laptopId = await call(b, 'getDeviceId');
  assert.ok(filesOf(laptopId).length > 1);
  const second = await settingsPage(b);
  await click(second, '#clearData');
  await waitFor(() => visible(second, '#devConnect'), { timeout: 30000, message: 'sync to be off' });
  assert.ok(b.dialogs.some((d) => /delete this computer's files from the sync channels/i.test(d.message)));
  assert.deepEqual(filesOf(laptopId).map((n) => n.replace(/^.*-(\w+)\.json$/, '$1')), ['manifest']);
  await sleep(500);
  await b.message('syncNow');
  assert.deepEqual(await today(b, 'after-copy.example'), { combined: 0, local: 0 });
  assert.deepEqual(await call(b, 'getIndex'), []);
  assert.equal(await visible(second, '#devPeersBlock'), false);
  await second.close();
  assert.deepEqual([...a.errors, ...b.errors], []);
});

// ---- the questions asked before anything could be counted twice, and Google Sync ----
const choose = async (page, selector, name, content) => {
  const file = path.join(profile(), name);
  fs.writeFileSync(file, content);
  await (await page.$(selector)).uploadFile(file);
  await sleep(1200);
};
const asked = (ext, pattern) => ext.dialogs.filter((d) => pattern.test(d.message)).length;
const backupFile = (ext) => ext.run(async (url) => JSON.stringify(await (await import(url)).exportAll({ remote: false })), storageUrl(ext));

async function freshPair() {
  dav.reset();
  for (const [ext, name] of [[a, 'Desk'], [b, 'Laptop']]) {
    await ext.reset();
    await ext.saveSettings({ language: 'en', merge: { deviceName: name }, backup: { davUrl: dav.url(), davUser: USER, davPassword: PASSWORD } });
  }
}

test('importing a synced computer\'s backup, or a CSV while paired, asks first; Cancel imports nothing', async () => {
  await freshPair();
  await track(a, 'desk-only.example', 50.5);
  for (const ext of [a, b]) await ext.saveSettings({ merge: { enabled: true, channels: { dav: true } } });
  for (const ext of [a, b, a]) assert.equal((await ext.message('syncNow')).ok, true);

  const page = await settingsPage(b);
  b.dismiss = (message) => /already synced with this computer|synced with others/.test(message);
  await choose(page, '#importFile', 'desk.json', await backupFile(a));
  assert.equal(asked(b, /backup of Desk, which is already synced/), 1);
  assert.deepEqual(await today(b, 'desk-only.example'), { combined: 50.5, local: 0 });

  const day = await a.run(async (url) => (await import(url.replace('storage.js', 'utils.js'))).dayKey(), storageUrl(a));
  const csv = `date,domain,seconds\n${day},csv-site.example,100\n`;
  await choose(page, '#importCsvFile', 'a.csv', csv);
  assert.equal(asked(b, /CSV exported here already includes all of them/), 1);
  assert.deepEqual(await today(b, 'csv-site.example'), { combined: 0, local: 0 });

  b.dismiss = null;
  await choose(page, '#importCsvFile', 'b.csv', csv);
  assert.equal((await today(b, 'csv-site.example')).local, 100);
  await page.close();
});

test('restoring a synced install\'s backup into an empty one asks whether it was the same computer', async () => {
  for (const same of [false, true]) {
    await freshPair();
    await track(a, 'old-install.example', 70.5);
    await a.saveSettings({ merge: { enabled: true, channels: { dav: true } } });
    const writer = await call(a, 'getDeviceId');
    const page = await settingsPage(b);
    b.dismiss = same ? null : (message) => /Was it this computer/.test(message);
    await choose(page, '#importFile', 'old.json', await backupFile(a));
    assert.equal(asked(b, /Was it this computer/), 1);
    assert.equal((await today(b, 'old-install.example')).local, 70.5);
    const former = await b.run(async (url) => (await (await import(url)).getMeta()).ancestors || [], storageUrl(b));
    assert.equal(former.includes(writer), same);
    await page.close();
    b.dismiss = null;
    b.dialogs.length = 0;
  }
});

test('Google Sync says that the cloud backup gets shorter, and writes the shorter one before syncing', async () => {
  await freshPair();
  await a.saveSettings({ retentionDays: 0, backup: { syncEnabled: true, autoIntervalHours: 168 } });
  await a.seed(buildSnapshot({ days: 1095, seed: 7, endDate: new Date() }));
  assert.equal((await a.message('runBackup')).ok, true);
  const backupDays = () => a.run(async () => (await chrome.storage.sync.get('ttt_sync_meta')).ttt_sync_meta?.days || 0);
  const full = await backupDays();
  const page = await settingsPage(a);

  a.dismiss = (message) => /Google Sync gives the extension little room/.test(message);
  await click(page, '#devChanSync');
  await click(page, '#devConnect');
  await sleep(800);
  assert.equal((await a.getSettings()).merge.enabled, false, 'Cancel connects nothing');
  assert.equal(await backupDays(), full);

  a.dismiss = null;
  await click(page, '#devConnect');
  await page.waitForSelector('#restoreModal:not(.hidden) #devDialogConfirm', { timeout: 30000 });
  await idle(page);
  await confirmPreview(page);
  const shorter = await backupDays();
  assert.ok(shorter > 0 && shorter < full, `${full} -> ${shorter}`);
  const status = await a.message('syncStatus');
  assert.equal(status.channels.sync.error, '', status.channels.sync.message);
  assert.ok(status.channels.sync.lastOk > 0);
  await page.close();
  assert.deepEqual([...a.errors, ...b.errors], []);
});
