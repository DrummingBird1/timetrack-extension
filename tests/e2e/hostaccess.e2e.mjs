// The optional access to one backup server, in real Chrome, against a server that knows nothing about
// CORS. Headless Chrome cannot answer the permission prompt, so "after the user allowed it" is a
// temporary copy of the extension whose manifest already grants localhost. The prompt itself is
// checked by hand before a release; here the button is checked to ask for exactly the right thing.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXT_PATH, launch, waitFor } from './harness.mjs';
import { startDavServer, USER, PASSWORD, AUTH } from './davserver.mjs';
import { buildSnapshot } from '../../scripts/fixture.mjs';

let dav;
const settings = () => ({ language: 'en', backup: { davUrl: dav.url(), davUser: USER, davPassword: PASSWORD, lastBackup: Date.now(), autoIntervalHours: 168 } });

before(async () => { dav = await startDavServer(); dav.cors = false; });
after(async () => { await dav?.close(); });

test('without access, a server without CORS fails and Settings offers to allow exactly that host', async () => {
  const ext = await launch({ args: ['--ignore-certificate-errors'] });
  try {
    await ext.seed(buildSnapshot({ days: 5, seed: 2 }));
    await ext.saveSettings(settings());
    const result = await ext.message('runBackup');
    assert.equal(result.ok, false);
    assert.match(result.status, /Allow access to this server/);

    const page = await ext.openPage('src/dashboard/dashboard.html#settings');
    await page.waitForSelector('#davAccess:not(.hidden) #davAccessAllow:not(.hidden)');
    assert.match(await page.$eval('#davAccessText', (e) => e.textContent), /localhost/);
    assert.ok(await page.$('#endpointAccess.hidden'), 'no custom endpoint, no row');
    await page.evaluate(() => {
      window.asked = [];
      chrome.permissions.request = async (what) => { window.asked.push(what); return false; };
    });
    await page.click('#davAccessAllow');
    await page.waitForSelector('#toast.show.error');
    assert.deepEqual(await page.evaluate(() => window.asked), [{ origins: ['https://localhost/*'] }]);
    await page.close();
  } finally {
    await ext.close();
  }
});

test('with access to the host, backup, version list and restore work without CORS', async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-hostaccess-'));
  const copy = path.join(work, 'extension');
  fs.cpSync(EXT_PATH, copy, { recursive: true });
  const manifestPath = path.join(copy, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, host_permissions: ['https://localhost/*'] }));
  const ext = await launch({ extPath: copy, args: ['--ignore-certificate-errors'] });
  try {
    dav.reset();
    dav.cors = false;
    const history = buildSnapshot({ days: 5, seed: 2 });       // may hold fewer days: some are left empty, which ones depends on the date
    await ext.seed(history);
    await ext.saveSettings(settings());
    const result = await ext.message('runBackup');
    assert.equal(result.ok, true, result.status);
    assert.equal(dav.files.size, 1);
    assert.equal(dav.seen.find((s) => s.method === 'PUT').auth, AUTH);
    const restored = await ext.run(async (url) => {
      const backup = await import(url);
      const [name] = await backup.listDavVersions();
      return Object.keys((await backup.fetchDavVersion(name)).days).length;
    }, `${ext.base}src/lib/backup.js`);
    assert.equal(restored, Object.keys(history.days).length);

    const page = await ext.openPage('src/dashboard/dashboard.html#settings');
    await page.waitForSelector('#davAccess:not(.hidden)');
    await waitFor(async () => /has access to localhost/.test(await page.$eval('#davAccessText', (e) => e.textContent)), { message: 'the access note' });
    assert.ok(await page.$('#davAccessAllow.hidden'));
    await page.close();
  } finally {
    await ext.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
});
