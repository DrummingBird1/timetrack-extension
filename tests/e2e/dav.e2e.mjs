// WebDAV backup against a REAL HTTPS server, called by the real extension in Chrome: the browser does
// the CORS preflight, sends the Basic auth header and enforces the same-origin rules, which no Node
// mock can show. The server is local (self-signed certificate, accepted only because this test starts
// Chrome with --ignore-certificate-errors); it speaks just enough WebDAV: PUT, GET, DELETE, PROPFIND.
//
// What this cannot prove: how a particular product (Nextcloud, ownCloud, a reverse proxy) is configured.
// It shows the extension works against a server that allows the cross-origin requests the settings
// text lists, and fails clearly against one that does not.

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './harness.mjs';
import { startDavServer, USER, PASSWORD, AUTH } from './davserver.mjs';
import { buildSnapshot } from '../../scripts/fixture.mjs';

let ext;
let dav;

before(async () => {
  dav = await startDavServer();
  ext = await launch({ args: ['--ignore-certificate-errors'] });
});
after(async () => {
  await ext?.close();
  await dav?.close();
});
beforeEach(async () => {
  dav.reset();
  await ext.reset();
  await ext.seed(buildSnapshot({ days: 20, seed: 3 }));
  await ext.saveSettings({ language: 'en', backup: { davUrl: dav.url(), davUser: USER, davPassword: PASSWORD, davKeep: 2,
    // the worker's own hourly auto-backup must not race these tests: pretend one just ran
    lastBackup: Date.now(), autoIntervalHours: 168 } });
});

const backupLib = () => `${ext.base}src/lib/backup.js`;

test('a backup goes out as a new file, through a real CORS preflight, with Basic auth', async () => {
  const result = await ext.message('runBackup');
  assert.equal(result.ok, true, result.status);
  const put = dav.seen.find((s) => s.method === 'PUT');
  assert.ok(put, 'the server received a PUT');
  assert.equal(put.auth, AUTH);
  assert.match(put.origin, /^chrome-extension:\/\//);
  assert.ok(dav.seen.some((s) => s.method === 'OPTIONS'), 'Chrome sent a CORS preflight first');
  const [name] = [...dav.files.keys()];
  assert.match(name, /^timetrack-backup-\d{4}-\d{2}-\d{2}-\d{6}-[0-9a-f]{8}\.json$/);
  const snap = JSON.parse(dav.files.get(name));
  assert.equal(snap.app, 'TimeTrack');
  assert.ok(snap.integrity && snap.integrity.days > 0, 'carries its checksum block');
  assert.equal(JSON.stringify(snap).includes(PASSWORD), false, 'the WebDAV password is not in the backup');
});

test('versions of this install beyond "keep" are deleted, other files stay, and a hostile listing entry is never requested', async () => {
  await ext.message('runBackup');
  const id = /-([0-9a-f]{8})\.json$/.exec([...dav.files.keys()][0])[1];
  dav.files.clear();
  const older = [`timetrack-backup-2020-01-01-080000-${id}.json`, `timetrack-backup-2020-01-02-080000-${id}.json`];
  const foreign = ['timetrack-backup-2019-01-01-0800.json', 'timetrack-backup-2019-01-01-080000-00000000.json'];
  for (const name of [...older, ...foreign]) dav.files.set(name, '{}');
  const result = await ext.message('runBackup');
  assert.equal(result.ok, true, result.status);
  assert.ok(!dav.files.has(older[0]), 'the oldest of ours was removed (keep = 2)');
  assert.ok(dav.files.has(older[1]));
  for (const name of foreign) assert.ok(dav.files.has(name), `${name} is not ours to delete`);
  assert.equal(dav.files.size, 4);
  assert.ok(!dav.seen.some((s) => /secret/.test(s.path)), 'the odd href in the listing was ignored');
});

test('the versions list and a restore from one version work end to end', async () => {
  await ext.message('runBackup');
  const { names, day } = await ext.run(async (url) => {
    const b = await import(url);
    const names = await b.listDavVersions();
    const snap = await b.fetchDavVersion(names[0]);
    return { names, day: Object.keys(snap.days).sort()[0] };
  }, backupLib());
  assert.equal(names.length, 1);
  assert.match(day, /^\d{4}-\d{2}-\d{2}$/);
});

test('a wrong password is reported with the HTTP status, nothing is stored', async () => {
  await ext.saveSettings({ backup: { davPassword: 'wrong' } });
  const result = await ext.message('runBackup');
  assert.equal(result.ok, false);
  assert.match(result.status, /401/);
  assert.equal(dav.files.size, 0);
});

test('a server without CORS headers fails with a clear message instead of hanging', async () => {
  dav.cors = false;
  const result = await ext.message('runBackup');
  assert.equal(result.ok, false);
  assert.match(result.status, /CORS|server|network/i);
  // Not asserted: whether the file reached the server. Chrome caches a successful preflight for a few seconds, so after
  // the earlier tests it may send the PUT anyway and only then refuse to hand the response to the extension. What matters
  // is that the extension reports failure instead of treating an unreadable response as success.
});
