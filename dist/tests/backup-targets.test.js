// Several backup targets at once: each one has its own state, so a target that keeps failing never
// re-runs (and never re-rotates) the healthy ones. Plus the rules that protect stored versions and
// keep a backup from leaving the device in the wrong form. Fake WebDAV server and endpoint, fake clock.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
await import('./helpers/node-locales.js');
const i18n = await import('../../extension/src/lib/i18n.js');
await i18n.setLang('he');
const storage = await import('../../extension/src/lib/storage.js');
const backup = await import('../../extension/src/lib/backup.js');
const { writeBackupToFolder, BACKUP_FILE } = await import('../../extension/src/lib/localbackup.js');

const DAV = 'https://dav.example/tt/';
const HOOK = 'https://hook.example/in';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const START = Date.UTC(2026, 5, 1, 12);

const realFetch = globalThis.fetch;
const realNow = Date.now;
let clock;
let files;        // WebDAV: name -> body
let calls;        // [{ method, url, init }]
let hookStatus;

const reply = (status, body = '') => ({ ok: status >= 200 && status < 300, status, text: async () => body });

function installServers() {
  files = new Map();
  calls = [];
  hookStatus = 200;
  globalThis.fetch = async (url, init = {}) => {
    const method = init.method || 'GET';
    calls.push({ method, url, init });
    if (url === HOOK) return reply(hookStatus);
    const name = decodeURIComponent(url.slice(DAV.length));
    if (method === 'PUT') { files.set(name, init.body); return reply(201); }
    if (method === 'DELETE') { files.delete(name); return reply(204); }
    if (method === 'GET') return files.has(name) ? reply(200, files.get(name)) : reply(404);
    const xml = `<d:multistatus xmlns:d="DAV:">${[...files.keys()].map((n) => `<d:response><d:href>/tt/${n}</d:href></d:response>`).join('')}</d:multistatus>`;
    return reply(207, xml);
  };
}

const sent = (method, url) => calls.filter((c) => c.method === method && c.url.startsWith(url));

async function seed(days = 1) {
  for (let i = 1; i <= days; i++) {
    await storage.addTime({ dateKey: `2026-05-${String(i).padStart(2, '0')}`, domain: 'a.com', seconds: 600, hour: 9 });
  }
}

/** The worker's hourly check, `hours` times, one simulated hour apart. */
async function hourlyRuns(hours) {
  for (let h = 0; h < hours; h++) {
    await backup.runAutoBackup();
    clock += HOUR;
  }
}

beforeEach(() => {
  installChrome();
  installServers();
  clock = START;
  Date.now = () => clock;
});
afterEach(() => { globalThis.fetch = realFetch; Date.now = realNow; });

test('a target that keeps failing does not make the healthy ones run again', async () => {
  await seed();
  await storage.saveSettings({ backup: { davUrl: DAV, endpointUrl: HOOK, davKeep: 10 } });
  hookStatus = 500;
  await hourlyRuns(12);
  assert.equal(sent('PUT', DAV).length, 1, 'WebDAV is due once a day, whatever the endpoint does');
});

test('a failing target backs off instead of retrying every hour', async () => {
  await seed();
  await storage.saveSettings({ backup: { endpointUrl: HOOK } });
  hookStatus = 500;
  await hourlyRuns(24);
  const tries = sent('POST', HOOK).length;
  assert.ok(tries >= 3 && tries <= 6, `expected a handful of spaced attempts in 24 hours, got ${tries}`);
});

test('"Back up now" runs every target immediately, whatever the schedule or backoff says', async () => {
  await seed();
  await storage.saveSettings({ backup: { davUrl: DAV, endpointUrl: HOOK } });
  hookStatus = 500;
  await backup.runAutoBackup();
  const r = await backup.runAutoBackup({ force: true });
  assert.equal(r.ok, false);
  assert.equal(sent('PUT', DAV).length, 2);
  assert.equal(sent('POST', HOOK).length, 2);
});

test('the status keeps every target, and a recovered target clears its warning', async () => {
  await seed();
  await storage.saveSettings({ backup: { davUrl: DAV, endpointUrl: HOOK } });
  hookStatus = 500;
  await backup.runAutoBackup();
  let status = (await storage.getSettings()).backup.lastBackupStatus;
  assert.ok(status.startsWith('⚠️'), status);
  hookStatus = 200;
  clock += 2 * HOUR;
  await backup.runAutoBackup();                      // only the endpoint is due now
  status = (await storage.getSettings()).backup.lastBackupStatus;
  assert.ok(status.startsWith('✅'), status);
  assert.match(status, /timetrack-backup-/, 'the WebDAV result is still listed');
});

test('staleness is per target: a failing one is reported, a newly added one gets its full grace period', async () => {
  await seed();
  await storage.saveSettings({ backupWarnDays: 3, backup: { davUrl: DAV } });
  await backup.runAutoBackup();
  clock += 30 * DAY;
  await backup.runAutoBackup();                      // WebDAV is healthy again today
  await storage.saveSettings({ backup: { endpointUrl: HOOK } });
  hookStatus = 500;
  await backup.runAutoBackup();
  const installedAt = START - 400 * DAY;
  const read = async () => backup.backupStaleDays(await storage.getSettings(), installedAt, clock, await backup.getBackupState());
  assert.equal(await read(), 0, 'added today: not stale on the first day');
  for (let d = 0; d < 4; d++) { clock += DAY; await backup.runAutoBackup(); }
  assert.equal(await read(), 4, 'the endpoint has now failed for four days although WebDAV works');
});

test('backup files carry seconds and the install id, and rotation only deletes this install\'s own files', async () => {
  await seed();
  await storage.saveSettings({ backup: { davUrl: DAV, davKeep: 1 } });
  const legacy = 'timetrack-backup-2020-01-01-0800.json';
  const otherDevice = 'timetrack-backup-2020-01-02-080000-deadbeef.json';
  files.set(legacy, '{}');
  files.set(otherDevice, '{}');
  const first = await backup.backupToDav();
  clock += DAY;
  const second = await backup.backupToDav();
  assert.match(first.name, /^timetrack-backup-\d{4}-\d{2}-\d{2}-\d{6}-[0-9a-f]{8}\.json$/);
  assert.ok(BACKUP_FILE.test(legacy), 'old names can still be listed and restored');
  assert.deepEqual([...files.keys()].sort(), [legacy, otherDevice, second.name].sort());
});

test('an automatic WebDAV backup that lost most of its days is refused; a forced one deletes nothing', async () => {
  await seed(20);
  await storage.saveSettings({ backup: { davUrl: DAV, davKeep: 1 } });
  await backup.runAutoBackup();
  const [good] = [...files.keys()];
  await storage.clearAllData();
  await seed(2);
  clock += 2 * DAY;
  const auto = await backup.runAutoBackup();
  assert.equal(auto.ok, false);
  assert.deepEqual([...files.keys()], [good], 'nothing uploaded, nothing deleted');
  clock += HOUR;
  const forced = await backup.runAutoBackup({ force: true });
  assert.equal(forced.ok, true);
  assert.equal(files.size, 2);
  assert.ok(files.has(good), 'the good version survives the forced backup');
});

test('"encrypt" without a passphrase sends nothing at all, on every network target', async () => {
  await seed();
  await storage.saveSettings({ backup: { encrypt: true, passphrase: '', davUrl: DAV, endpointUrl: HOOK, syncEnabled: true } });
  const r = await backup.runAutoBackup({ force: true });
  assert.equal(r.ok, false);
  assert.equal(calls.filter((c) => c.method === 'PUT' || c.method === 'POST').length, 0);
  assert.deepEqual(await chrome.storage.sync.get(null), {});
  await assert.rejects(() => backup.backupToEndpoint(HOOK, ''), (e) => e.code === 'NEEDS_PASSPHRASE');
});

test('requests never follow redirects and never send the browser\'s cookies', async () => {
  await seed();
  await storage.saveSettings({ backup: { davUrl: DAV, endpointUrl: HOOK, davKeep: 1 } });
  await backup.runAutoBackup({ force: true });
  assert.ok(calls.length >= 3);
  for (const c of calls) {
    assert.equal(c.init.redirect, 'error', `${c.method} ${c.url}`);
    assert.equal(c.init.credentials, 'omit', `${c.method} ${c.url}`);
  }
});

test('a timeout while the body is downloading is reported as a timeout, not as a damaged backup', async () => {
  await storage.saveSettings({ backup: { davUrl: DAV } });
  const timeout = () => { throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }); };
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => timeout() });
  const expected = i18n.t('bk.timeout', { n: 30 });
  await assert.rejects(() => backup.fetchDavVersion('timetrack-backup-2026-03-01-0800.json'), { message: expected });
  await assert.rejects(() => backup.listDavVersions(), { message: expected });
});

test('a failed local write is aborted and leaves no file behind; an older backup is untouched', async () => {
  const files = new Map([['timetrack-backup-2026-01-01-0800.json', 'good']]);
  let aborted = false;
  const dir = {
    async getFileHandle(name, { create = false } = {}) {
      if (!files.has(name)) {
        if (!create) throw Object.assign(new Error('missing'), { name: 'NotFoundError' });
        files.set(name, '');
      }
      return {
        async createWritable() {
          return {
            async write() { throw new Error('disk full'); },
            async close() { files.set(name, 'partial'); },
            async abort() { aborted = true; },
          };
        },
      };
    },
    async *entries() { for (const name of [...files.keys()]) yield [name, { kind: 'file' }]; },
    async removeEntry(name) { files.delete(name); },
  };
  await assert.rejects(() => writeBackupToFolder(dir, '{}', { keep: 1, deviceId: 'abcdef12-0000' }), /disk full/);
  assert.ok(aborted, 'the writable stream is aborted, not closed');
  assert.deepEqual([...files], [['timetrack-backup-2026-01-01-0800.json', 'good']]);
});
