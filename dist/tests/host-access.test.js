// The optional access to one backup server: asked only for the address the user configured, given
// back when no target uses it any more, and suggested when a request fails without it.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
await import('./helpers/node-locales.js');
const i18n = await import('../../extension/src/lib/i18n.js');
await i18n.setLang('en');
const access = await import('../../extension/src/lib/hostAccess.js');
const storage = await import('../../extension/src/lib/storage.js');
const backup = await import('../../extension/src/lib/backup.js');

let granted;
let asked;
function installPermissions() {
  granted = new Set();
  asked = [];
  globalThis.chrome.permissions = {
    contains: async ({ origins }) => origins.every((o) => granted.has(o)),
    request: async ({ origins }) => { asked.push(origins); origins.forEach((o) => granted.add(o)); return true; },
    getAll: async () => ({ origins: [...granted], permissions: [] }),
    remove: async ({ origins }) => { origins.forEach((o) => granted.delete(o)); return true; },
  };
}
const realFetch = globalThis.fetch;
beforeEach(() => { installChrome(); installPermissions(); });
afterEach(() => { globalThis.fetch = realFetch; });

test('the pattern names one https host, without port, path or credentials', () => {
  assert.equal(access.originPattern('https://cloud.example.com:8443/remote.php/dav/files/me/'), 'https://cloud.example.com/*');
  assert.equal(access.originPattern('  HTTPS://Cloud.Example.COM/x '), 'https://cloud.example.com/*');
  for (const bad of ['http://cloud.example.com/', 'https://', 'not a url', '', undefined, 'https://*/x']) {
    assert.equal(access.originPattern(bad), null, String(bad));
  }
});

test('access is requested for exactly that pattern, and never for an unusable address', async () => {
  assert.equal(await access.requestHostAccess('https://dav.example:444/a/'), true);
  assert.deepEqual(asked, [['https://dav.example/*']]);
  assert.equal(await access.requestHostAccess('http://dav.example/'), false);
  assert.equal(asked.length, 1);
});

test('a grant is kept while WebDAV or the custom server uses the host, and given back after', async () => {
  granted = new Set(['https://a.example/*', 'https://b.example/*', 'https://old.example/*']);
  await access.releaseUnusedHostAccess({ davUrl: 'https://a.example/dav/', endpointUrl: 'https://b.example/hook' });
  assert.deepEqual([...granted].sort(), ['https://a.example/*', 'https://b.example/*']);
  await access.releaseUnusedHostAccess({ davUrl: '', endpointUrl: '' });
  assert.equal(granted.size, 0);
});

const offline = () => { globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); }; };

test('a request that fails without access suggests allowing it; with access it does not', async () => {
  offline();
  await storage.saveSettings({ backup: { davUrl: 'https://dav.example/tt/' } });
  await assert.rejects(() => backup.listDavVersions(), { message: i18n.t('bk.networkNoAccess') });
  granted.add('https://dav.example/*');
  await assert.rejects(() => backup.listDavVersions(), { message: i18n.t('bk.network') });
  assert.equal(asked.length, 0, 'running a backup never asks for permission');
});

test('where there is no permissions API the plain message is used', async () => {
  offline();
  delete globalThis.chrome.permissions;
  await assert.rejects(() => backup.backupToEndpoint('https://hook.example/in', ''), { message: i18n.t('bk.network') });
});
