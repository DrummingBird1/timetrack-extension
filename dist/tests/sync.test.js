// The sync engine with several simulated installs: each has its own storage, and they share only a
// fake WebDAV server (or a fake folder). Runs the real storage, merge, shared-settings, format and
// encryption code.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
await import('./helpers/node-locales.js');
const i18n = await import('../../extension/src/lib/i18n.js');
await i18n.setLang('en');
const storage = await import('../../extension/src/lib/storage.js');
const engine = await import('../../extension/src/lib/sync/engine.js');
const { setSyncFolderLoader } = await import('../../extension/src/lib/sync/channels.js');
const { parseName, decodeFile } = await import('../../extension/src/lib/sync/format.js');

const BASE = 'https://dav.example/tt/';
const realFetch = globalThis.fetch;
let files;           // name -> text
let log;             // ['PUT name', ...]
let failOn;          // (method, name) => true makes that request fail

const reply = (status, body = '') => ({ ok: status >= 200 && status < 300, status, text: async () => body });
beforeEach(() => {
  files = new Map();
  log = [];
  failOn = () => false;
  globalThis.fetch = async (url, init = {}) => {
    const method = init.method || 'GET';
    const name = decodeURIComponent(url.slice(BASE.length));
    log.push(`${method} ${name}`);
    if (failOn(method, name)) return reply(500);
    if (method === 'PUT') { files.set(name, init.body); return reply(201); }
    if (method === 'DELETE') { files.delete(name); return reply(204); }
    if (method === 'GET') return files.has(name) ? reply(200, files.get(name)) : reply(404);
    return reply(207, `<d:multistatus xmlns:d="DAV:">${[...files.keys()].map((n) => `<d:response><d:href>/tt/${encodeURIComponent(n)}</d:href></d:response>`).join('')}</d:multistatus>`);
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

const dayAgo = (n) => {
  const d = new Date(Date.now() - n * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const TODAY = dayAgo(0);

/** An install with its own storage, configured to sync through the fake server. */
async function device(name, { channels = { dav: true }, backup = {}, from } = {}) {
  installChrome();
  const store = globalThis.chrome;
  if (from) {                                       // a copied browser profile
    for (const [k, v] of from.store.storage.local._store) store.storage.local._store.set(k, structuredClone(v));
  }
  const d = {
    store,
    async on(run) { globalThis.chrome = store; return run(); },
    sync: (opts) => d.on(() => engine.syncNow({ force: true, ...opts })),
    track: (domain, seconds, key = TODAY) => d.on(() => storage.addTime({ dateKey: key, domain, seconds, hour: 9 })),
    time: (domain, key = TODAY) => d.on(async () => Math.round(((await storage.getDay(key))?.domains[domain]?.t || 0) * 10) / 10),
    id: () => d.on(() => storage.getDeviceId()),
    peers: () => d.on(async () => (await storage.getMergeState()).peers),
  };
  if (!from) await d.on(() => storage.saveSettings({ language: 'en', merge: { enabled: true, channels, deviceName: name }, backup: { davUrl: BASE, ...backup } }));
  return d;
}
async function ok(d, opts) {
  const result = await d.sync(opts);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result;
}
const settle = async (...devices) => { for (let i = 0; i < 2; i++) for (const d of devices) await ok(d); };
const puts = () => log.filter((l) => l.startsWith('PUT')).map((l) => l.slice(4));

test('two devices see the sum of both, and syncing again changes nothing and uploads nothing', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 100.5);
  await b.track('a.com', 40.2);
  await b.track('b.com', 9.1, dayAgo(40));
  await settle(a, b);
  for (const d of [a, b]) {
    assert.equal(await d.time('a.com'), 140.7);
    assert.equal(await d.time('b.com', dayAgo(40)), 9.1);
  }
  assert.equal((await a.peers())[await b.id()].name, 'Laptop');
  log.length = 0;
  await settle(a, b);
  assert.deepEqual(puts(), [], 'nothing changed, so nothing is uploaded');
  assert.ok(!log.some((l) => /^GET .*\d{4}-\d{2}\.json$/.test(l)), 'unchanged months are not downloaded again');
  assert.equal(await a.time('a.com'), 140.7);
});

test('only the month that changed is uploaded, and the manifest goes last', async () => {
  const a = await device('Desk');
  await a.track('a.com', 10.5, dayAgo(45));
  await a.track('a.com', 10.5);
  await ok(a);
  await a.track('a.com', 5.5);
  log.length = 0;
  await ok(a);
  const parts = puts().map((name) => parseName(name).part);
  assert.deepEqual(parts, [TODAY.slice(0, 7), 'manifest']);
});

test('if a month fails to upload, the old manifest stays and nothing half-written is read', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 10.5);
  await settle(a, b);
  await a.track('a.com', 20.5);
  failOn = (method, name) => method === 'PUT' && /\d{4}-\d{2}\.json$/.test(name);
  assert.equal((await a.sync()).ok, false);
  failOn = () => false;
  await ok(b);
  assert.equal(await b.time('a.com'), 10.5);
  await ok(a);
  await ok(b);
  assert.equal(await b.time('a.com'), 31);
});

test('a month that does not match the manifest is left for later, and what was cached stays', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 10.5);
  await settle(a, b);
  await a.track('a.com', 20.5);
  await ok(a);
  const aId = await a.id();
  const name = [...files.keys()].find((n) => n.includes(aId) && /\d{4}-\d{2}\.json$/.test(n));
  const good = files.get(name);
  files.set(name, `${good} `);                    // as if still being copied: not what the manifest lists
  const result = await b.sync();
  assert.equal(result.channels.dav.peerErrors[aId], 'HASH_MISMATCH');
  assert.equal(await b.time('a.com'), 10.5);
  files.set(name, good);
  await ok(b);
  assert.equal(await b.time('a.com'), 31);
});

test('a deleted day disappears on the other device too', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 10.5, dayAgo(3));
  await a.track('a.com', 11.5);
  await settle(a, b);
  await a.on(() => storage.removeDays([dayAgo(3)]));
  await settle(a, b);
  assert.equal(await b.time('a.com', dayAgo(3)), 0);
  assert.equal(await b.time('a.com'), 11.5);
});

test('demo data is never published', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('demo.com', 10.5, dayAgo(2));
  await a.on(() => storage.saveMeta({ demoDays: [dayAgo(2)] }));
  await settle(a, b);
  assert.equal(await b.time('demo.com', dayAgo(2)), 0);
});

test('tags and categories travel too; limits stay where they were set', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.on(() => storage.saveTag({ name: 'Work', domains: ['a.com'], weekly: 100 }));
  await b.on(() => storage.setSettingsMapEntry('categoryMap', 'b.com', 'news'));
  await settle(a, b);
  const s = await b.on(() => storage.getSettings());
  assert.deepEqual([s.tags, s.categoryMap, s.tagBudgets], [{ Work: ['a.com'] }, { 'b.com': 'news' }, {}]);
});

test('history both devices already had (a restored backup) is counted once', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 723.4);
  const snapshot = await a.on(async () => JSON.parse(JSON.stringify(await storage.exportAll())));
  await b.on(() => storage.importAll(snapshot, { mode: 'merge', includeSettings: false }));
  await settle(a, b);
  assert.equal(await a.time('a.com'), 723.4);
  assert.equal(await b.time('a.com'), 723.4);
});

// ------------------------------------------------------------ encryption
const secured = { backup: { encrypt: true, passphrase: 'correct horse battery' } };

test('with encryption, no file reveals a site, a device name or a category', async () => {
  const [a, b] = [await device('SecretDesk', secured), await device('Laptop', secured)];
  await a.track('very-private.example', 10.5);
  await a.on(() => storage.setSettingsMapEntry('categoryMap', 'very-private.example', 'social'));
  await settle(a, b);
  assert.equal(await b.time('very-private.example'), 10.5);
  for (const [name, text] of files) {
    assert.ok(!/very-private|SecretDesk|social/.test(text), name);
    assert.ok(JSON.parse(text).ct, `${name} is an encrypted envelope`);
  }
});

test('"encrypt" without a passphrase publishes and reads nothing', async () => {
  const a = await device('Desk', { backup: { encrypt: true, passphrase: '' } });
  await a.track('a.com', 10.5);
  const result = await a.sync();
  assert.equal(result.ok, false);
  assert.equal(result.channels.dav.error, 'NEEDS_PASSPHRASE');
  assert.deepEqual(puts(), []);
});

test('with encryption on, a readable file from another device is refused', async () => {
  const [a, b] = [await device('Desk', secured), await device('Plain')];
  await b.track('planted.com', 999.5);
  await ok(b);
  const bId = await b.id();
  const result = await a.sync();
  assert.equal(result.channels.dav.peerErrors[bId], 'PLAINTEXT_REJECTED');
  assert.equal(await a.time('planted.com'), 0);
});

test('a wrong passphrase is reported for that device and keeps what was cached', async () => {
  const [a, b] = [await device('Desk', secured), await device('Laptop', secured)];
  await a.track('a.com', 10.5);
  await settle(a, b);
  await b.on(() => storage.saveSettings({ backup: { passphrase: 'another passphrase' } }));
  await a.track('a.com', 20.5);
  await ok(a);
  const result = await b.sync();
  assert.equal(result.channels.dav.peerErrors[await a.id()], 'BAD_PASSPHRASE');
  assert.equal(await b.time('a.com'), 10.5);
});

test('changing the passphrase publishes everything again under the new one', async () => {
  const [a, b] = [await device('Desk', secured), await device('Laptop', secured)];
  await a.track('a.com', 10.5, dayAgo(45));
  await a.track('a.com', 10.5);
  await settle(a, b);
  for (const d of [a, b]) await d.on(() => storage.saveSettings({ backup: { passphrase: 'the new passphrase' } }));
  log.length = 0;
  await ok(a);
  assert.equal(puts().filter((n) => /\d{4}-\d{2}\.json$/.test(n)).length, 2);
  await ok(b);
});

// ------------------------------------------------------------ identity
test('a copied profile gets a new identity, and shared history is not counted twice', async () => {
  const a = await device('Desk');
  await a.track('a.com', 723.4, dayAgo(5));
  await ok(a);
  const copy = await device('Desk', { from: a });
  const original = await a.id();
  await a.track('a.com', 30.5);
  await copy.track('a.com', 40.5);
  await ok(a);
  await ok(copy);
  await settle(a, copy);
  const ids = [await a.id(), await copy.id()];
  assert.notEqual(ids[0], ids[1]);
  assert.ok(!ids.includes(original), 'both left the shared id');
  for (const d of [a, copy]) {
    assert.equal(await d.time('a.com', dayAgo(5)), 723.4);
    assert.equal(await d.time('a.com'), 71);
    assert.ok(!Object.hasOwn(await d.peers(), original), 'the orphaned files are never summed');
  }
});

test('an out-of-date copy of your own manifest (a slow folder) is not taken for a copied profile', async () => {
  const a = await device('Desk');
  await a.track('a.com', 10.5);
  await ok(a);
  const manifest = [...files.keys()].find((n) => n.endsWith('-manifest.json'));
  const old = files.get(manifest);
  await a.track('a.com', 10.5);
  await ok(a);
  const id = await a.id();
  files.set(manifest, old);
  await ok(a);
  assert.equal(await a.id(), id);
});

// ------------------------------------------------------------ hostile and broken input
test('junk, conflict copies, mismatched and newer files are ignored without harm', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await b.track('b.com', 5.5);
  await ok(b);
  const real = [...files.keys()].find((n) => n.endsWith('-manifest.json'));
  files.set("timetrack-dev-" + await b.id() + "-manifest (conflicted copy).json", 'x');
  files.set('timetrack-dev-evil-device-1-manifest.json', files.get(real));          // another id than its content
  files.set('timetrack-dev-junk-device-2-manifest.json', 'not json');
  const { packJSON } = await import('../../extension/src/lib/compress.js');
  files.set('timetrack-dev-newer-device-3-manifest.json', JSON.stringify(await packJSON({ kind: 'tt-merge', fmt: 2, device: { id: 'newer-device-3' } })));
  files.set('holiday.jpg', 'x');
  const result = await a.sync();
  const errors = result.channels.dav.peerErrors;
  assert.deepEqual([errors['evil-device-1'], errors['junk-device-2'], errors['newer-device-3']], ['BAD_FILE', 'BAD_FILE', 'NEWER_FORMAT']);
  assert.equal(result.channels.dav.strays, 1);
  assert.equal(await a.time('b.com'), 5.5, 'the good device still came through');
  assert.deepEqual(Object.keys(await a.peers()), [await b.id()]);
  assert.ok(files.has('holiday.jpg'));
});

// ------------------------------------------------------------ guards and lifecycle
test('a history that shrank to under half is not published until confirmed', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  for (let i = 1; i <= 20; i++) await a.track('a.com', 10.5 + i, dayAgo(i));
  await settle(a, b);
  await a.on(async () => storage.removeDays((await storage.getLocalIndex()).slice(0, 15)));
  const held = await a.sync();
  assert.equal(held.channels.dav.error, 'SYNC_SHRINK');
  await ok(b);
  assert.equal((await b.on(() => storage.getIndex())).length, 20);
  await ok(a, { confirmShrink: true });
  await ok(b);
  assert.equal((await b.on(() => storage.getIndex())).length, 5);
});

test('after "delete all data", turning sync on again asks before the emptied history reaches the others', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  for (let i = 1; i <= 20; i++) await a.track('a.com', 10.5 + i, dayAgo(i));
  await settle(a, b);
  const id = await a.id();
  await a.on(() => storage.clearAllData());
  assert.equal((await a.sync()).ran, false, 'delete all switched sync off');
  await a.on(() => storage.saveSettings({ merge: { enabled: true, channels: { dav: true } } }));
  const result = await a.sync();
  assert.equal(result.channels.dav.error, 'SYNC_SHRINK');
  assert.equal(await a.id(), id, 'its own old files are still recognised as its own');
});

test('unpublishing removes this device\'s files; others keep the history they had and stop expecting more', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 10.5);
  await settle(a, b);
  const aId = await a.id();
  const result = await a.on(() => engine.unpublish());
  assert.deepEqual(result, { dav: { ok: true } });
  assert.deepEqual([...files.keys()].filter((n) => n.includes(aId)).map((n) => parseName(n).part), ['manifest']);
  await ok(b);
  assert.equal(await b.time('a.com'), 10.5);
  assert.equal((await b.peers())[aId].state, 'archived');
});

test('a device restored from a backup starts updating again when it is heard from', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 10.5);
  await settle(a, b);
  const snapshot = await b.on(async () => JSON.parse(JSON.stringify(await storage.exportAll())));
  const fresh = await device('Replacement');
  await fresh.on(() => storage.importAll(snapshot, { mode: 'merge', includeSettings: false }));
  const aId = await a.id();
  assert.equal((await fresh.peers())[aId].state, 'archived');
  await a.track('a.com', 5.5);
  await ok(a);
  await ok(fresh);
  assert.equal((await fresh.peers())[aId].state, 'active');
  assert.equal(await fresh.time('a.com'), 16);
});

test('a failing channel backs off, and does not hold the other back', async () => {
  const dir = fakeFolder();
  setSyncFolderLoader(async () => dir);
  const a = await device('Desk', { channels: { dav: true, folder: true } });
  await a.track('a.com', 10.5);
  failOn = () => true;
  const first = await a.on(() => engine.syncNow());
  assert.equal(first.channels.dav.ok, false);
  assert.equal(first.channels.folder.ok, true);
  log.length = 0;
  const second = await a.on(() => engine.syncNow());
  assert.equal(second.channels.dav, undefined, 'not retried before its time');
  assert.deepEqual(log, []);
});

test('switched off, nothing is contacted', async () => {
  const a = await device('Desk');
  await a.on(() => storage.saveSettings({ merge: { enabled: false } }));
  assert.equal((await a.sync()).ran, false);
  assert.deepEqual(log, []);
});

test('the scheduled check runs only when the interval has passed', async () => {
  const a = await device('Desk');
  await a.track('a.com', 10.5);
  assert.equal((await a.on(() => engine.maybeSync())).ran, true);
  assert.equal((await a.on(() => engine.maybeSync())).ran, false);
});

// ------------------------------------------------------------ the folder channel
function fakeFolder(permission = 'granted') {
  const content = new Map();
  const dir = {
    content,
    permission,
    queryPermission: async () => dir.permission,
    async getFileHandle(name, { create = false } = {}) {
      if (!content.has(name) && !create) throw Object.assign(new Error('missing'), { name: 'NotFoundError' });
      if (!content.has(name)) content.set(name, '');
      return {
        getFile: async () => ({ size: content.get(name).length, text: async () => content.get(name) }),
        createWritable: async () => { let buf = ''; return { write: async (s) => { buf += s; }, close: async () => { content.set(name, buf); }, abort: async () => {} }; },
      };
    },
    async *entries() { for (const name of [...content.keys()]) yield [name, { kind: 'file' }]; },
    async removeEntry(name) { content.delete(name); },
  };
  return dir;
}

test('devices sync through a shared folder', async () => {
  const dir = fakeFolder();
  setSyncFolderLoader(async () => dir);
  const [a, b] = [await device('Desk', { channels: { folder: true } }), await device('Laptop', { channels: { folder: true } })];
  await a.track('a.com', 10.5);
  await b.track('a.com', 20.5);
  await settle(a, b);
  assert.equal(await a.time('a.com'), 31);
  assert.deepEqual(log, [], 'no network');
  const [name] = [...dir.content.keys()].filter((n) => n.endsWith('-manifest.json'));
  assert.equal((await decodeFile(dir.content.get(name), { cipher: null, requireEncrypted: false })).kind, 'tt-merge');
});

test('a folder the browser no longer lets the worker use is reported, not silently skipped', async () => {
  const dir = fakeFolder('prompt');
  setSyncFolderLoader(async () => dir);
  const a = await device('Desk', { channels: { folder: true } });
  const result = await a.sync();
  assert.equal(result.channels.folder.error, 'NEEDS_PERMISSION');
  // It names the sync folder, and the choice that survives a browser restart.
  assert.match(result.channels.folder.message, /^Sync folder:.*Allow on every visit/);
  setSyncFolderLoader(async () => null);
  assert.equal((await a.sync()).channels.folder.error, 'NO_FOLDER');
  const status = await a.on(() => engine.syncStatus());
  assert.equal(status.channels.folder.error, 'NO_FOLDER');
  assert.ok(status.channels.folder.message);
});

// ------------------------------------------------------------ before connecting
const stored = (d) => d.on(async () => JSON.stringify(await chrome.storage.local.get(null)));

test('the preview says what each device would bring, and changes nothing', async () => {
  const a = await device('Desk');
  await a.track('a.com', 723.4, dayAgo(3));
  await a.track('b.com', 50.5);
  await a.on(() => storage.saveTag({ name: 'Work', domains: ['a.com'] }));
  await a.on(() => storage.setSettingsMapEntry('categoryMap', 'a.com', 'news'));
  await ok(a);

  const b = await device('Laptop');
  await b.on(() => storage.saveSettings({ merge: { enabled: false, channels: { dav: false } } }));
  await b.track('a.com', 723.4, dayAgo(3));                // the same history, as after a restore
  await b.on(() => storage.saveTag({ name: 'Work', domains: ['c.com'] }));
  await b.on(() => storage.saveTag({ name: 'Home', domains: ['d.com'] }));
  await b.on(() => storage.setSettingsMapEntry('categoryMap', 'a.com', 'social'));
  await b.id();
  const before = await stored(b);
  log.length = 0;

  const preview = await b.on(() => engine.previewSync({ dav: true }));

  assert.deepEqual(preview.channels, { dav: { ok: true } });
  assert.deepEqual(preview.peers, [{
    id: await a.id(), name: 'Desk', state: 'new', days: 2, from: dayAgo(3), to: TODAY, seconds: 774, sharedRecords: 1, error: '',
  }]);
  assert.deepEqual(preview.categoryConflicts, [{ domain: 'a.com', mine: 'social', theirs: 'news', theirsName: '' }]);
  assert.deepEqual(preview.tagsCombined, ['Work']);
  assert.deepEqual(preview.tagsAdded, []);
  assert.equal(await stored(b), before, 'nothing was stored');
  assert.deepEqual(log.filter((l) => /^(PUT|DELETE)/.test(l)), [], 'nothing was written to the channel');
});

test('the preview reports a channel or a device it cannot read', async () => {
  const [a, b] = [await device('Desk', secured), await device('Plain')];
  await a.track('a.com', 10.5);
  await ok(a);
  const unreadable = await b.on(() => engine.previewSync({ dav: true }));
  assert.equal(unreadable.peers[0].error, 'NEEDS_PASSPHRASE');
  failOn = () => true;
  const down = await b.on(() => engine.previewSync({ dav: true }));
  assert.equal(down.channels.dav.ok, false);
  assert.ok(down.channels.dav.message);
});

test('a device ignored before the first sync is never read in', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 10.5);
  await ok(a);
  const aId = await a.id();
  await b.on(() => storage.ignorePeer(aId, 'Desk'));
  await ok(b);
  assert.equal(await b.time('a.com'), 0);
  assert.equal((await b.peers())[aId].state, 'ignored');
  await b.on(() => storage.forgetPeer(aId));                 // "add again"
  await ok(b);
  assert.equal(await b.time('a.com'), 10.5);
});

// ------------------------------------------------------------ leaving
test('disconnecting stops this device and can keep or drop what the others brought', async () => {
  for (const keepOthers of [true, false]) {
    files.clear();
    const [a, b] = [await device('Desk'), await device('Laptop')];
    await a.track('a.com', 10.5);
    await b.track('a.com', 20.5);
    await settle(a, b);
    const aId = await a.id();
    const result = await b.on(() => engine.disconnect({ keepOthers }));
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal((await b.on(() => storage.getSettings())).merge.enabled, false);
    assert.equal(await b.time('a.com'), keepOthers ? 31 : 20.5);
    assert.equal((await b.peers())[aId]?.state, keepOthers ? 'archived' : undefined);
    const bId = await b.id();
    assert.deepEqual([...files.keys()].filter((n) => n.includes(bId)).map((n) => parseName(n).part), ['manifest']);
  }
});

test('a disconnect that cannot reach a channel changes nothing, unless forced', async () => {
  const a = await device('Desk');
  await a.track('a.com', 10.5);
  await ok(a);
  failOn = () => true;
  const refused = await a.on(() => engine.disconnect({}));
  assert.equal(refused.ok, false);
  assert.equal((await a.on(() => storage.getSettings())).merge.enabled, true);
  await a.on(() => engine.disconnect({ force: true }));
  assert.equal((await a.on(() => storage.getSettings())).merge.enabled, false);
});

test('a device that reconnects is followed again by the others, without anyone pressing anything', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 10.5);
  await settle(a, b);
  await a.on(() => engine.disconnect({}));
  await settle(b);
  await settle(b);                                          // reading the goodbye twice changes nothing
  const aId = await a.id();
  assert.equal((await b.peers())[aId].state, 'archived');
  await a.on(() => storage.saveSettings({ merge: { enabled: true, channels: { dav: true } } }));
  await a.track('a.com', 5.5);
  await ok(a);
  await ok(b);
  assert.equal((await b.peers())[aId].state, 'active');
  assert.equal(await b.time('a.com'), 16);
});

test('updates the user stopped stay stopped, also when that device reconnects', async () => {
  const [a, b] = [await device('Desk'), await device('Laptop')];
  await a.track('a.com', 10.5);
  await settle(a, b);
  const aId = await a.id();
  await b.on(() => storage.setPeerState(aId, 'archived'));
  await a.on(() => engine.disconnect({}));
  await ok(b);
  await a.on(() => storage.saveSettings({ merge: { enabled: true, channels: { dav: true } } }));
  await a.track('a.com', 5.5);
  await ok(a);
  await ok(b);
  assert.equal((await b.peers())[aId].state, 'archived');
  assert.equal(await b.time('a.com'), 10.5);
});

test('leaving one of two channels removes the files there and does not stop the others\' updates', async () => {
  const dir = fakeFolder();
  setSyncFolderLoader(async () => dir);
  const both = { channels: { dav: true, folder: true } };
  const [a, b] = [await device('Desk', both), await device('Laptop', both)];
  await a.track('a.com', 10.5);
  await settle(a, b);
  const result = await a.on(() => engine.leaveChannel('dav'));
  assert.equal(result.ok, true, JSON.stringify(result));
  const aId = await a.id();
  assert.deepEqual([...files.keys()].filter((n) => n.includes(aId)), []);
  assert.equal((await a.on(() => storage.getSettings())).merge.channels.dav, false);
  await a.track('a.com', 5.5);
  await ok(a);
  await ok(b);
  assert.equal((await b.peers())[aId].state, 'active');
  assert.equal(await b.time('a.com'), 16);
});

test('every message that asks for folder access again says which choice lasts after a restart', async () => {
  const fs = await import('node:fs');
  const read = (lang) => JSON.parse(fs.readFileSync(new URL(`../../extension/src/lib/locales/${lang}.json`, import.meta.url), 'utf8'));
  const asking = ['set.localDesc', 'local.needsPermission', 'bk.localPermission', 'devices.folderPerm', 'devices.folderBlocked', 'report.status.needsPermission'];
  // Chrome's own button, as it reads in the two languages it was checked in.
  for (const [lang, choice] of [['en', 'Allow on every visit'], ['he', 'לאפשר בכל ביקור']]) {
    for (const key of asking) assert.ok(read(lang)[key]?.includes(choice), `${lang} ${key} does not say "${choice}"`);
  }
});
