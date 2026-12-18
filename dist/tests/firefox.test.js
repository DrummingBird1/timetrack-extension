// What differs in Firefox: the package that build-firefox.mjs makes, the consent Firefox requires
// before anything is sent, and notifications without buttons. None of this runs a real Firefox: what
// Firefox itself does here was observed in Firefox 156 and copied into the stand-ins.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { firefoxEntries } from '../build-firefox.mjs';

const entries = firefoxEntries();
const file = (name) => entries.find((e) => e.name === name).data.toString('utf8');
const firefox = JSON.parse(file('manifest.json'));
const chromeManifest = JSON.parse(fs.readFileSync(new URL('../../extension/manifest.json', import.meta.url), 'utf8'));

// A chrome.* stand-in that can be switched between the two manifests.
let manifest = chromeManifest;
let granted = [];
let sent = [];
const store = {};
const area = (data) => ({
  get: async (keys) => (keys == null ? { ...data } : Object.fromEntries([keys].flat().filter((k) => k in data).map((k) => [k, data[k]]))),
  set: async (patch) => Object.assign(data, patch),
  remove: async (keys) => { for (const k of [keys].flat()) delete data[k]; },
});
globalThis.chrome = /** @type {any} */ ({
  runtime: { getManifest: () => manifest, getURL: (p) => `moz-extension://x/${p}` },
  permissions: { getAll: async () => ({ permissions: [], origins: [], data_collection: granted }), contains: async () => false },
  storage: { local: area(store), session: area({}), sync: { ...area({}), set: async (patch) => { sent.push(patch); } } },
});
globalThis.fetch = /** @type {any} */ (async (url, init) => { sent.push({ url, init }); return { ok: true, status: 200, text: async () => '' }; });

await import('./helpers/node-locales.js');   // the UI strings come from disk, not through fetch()
const { dataTypesFor, hasDataConsent, usesDataConsent } = await import('../../extension/src/lib/dataConsent.js');
const { request } = await import('../../extension/src/lib/backup/request.js');
const { backupToSync } = await import('../../extension/src/lib/backup.js');
const { openGoogleSync } = await import('../../extension/src/lib/sync/googleSync.js');
const { checkLimits } = await import('../../extension/src/worker/notifications.js');

beforeEach(() => { manifest = firefox; granted = []; sent = []; });

test('the Firefox manifest: an event page, an add-on id, and no Chrome-only keys', () => {
  assert.deepEqual(firefox.background, { scripts: ['background.js'], type: 'module' });
  assert.equal(firefox.minimum_chrome_version, undefined);
  assert.equal(firefox.optional_permissions, undefined, 'favicon is Chrome only');
  assert.ok(firefox.web_accessible_resources.every((r) => !('use_dynamic_url' in r)));
  assert.equal(firefox.browser_specific_settings.gecko.id, 'timetrack@drummingbird1.github.io');
  assert.equal(firefox.browser_specific_settings.gecko.strict_min_version, '140.0');
  assert.equal(firefox.browser_specific_settings.gecko_android.strict_min_version, '142.0'); // data_collection_permissions there
  assert.deepEqual(firefox.permissions, chromeManifest.permissions, 'no permission is added for Firefox');
});

test('data collection: nothing required at install; what can be sent is optional', () => {
  assert.deepEqual(firefox.browser_specific_settings.gecko.data_collection_permissions,
    { required: ['none'], optional: ['browsingActivity', 'authenticationInfo'] });
});

test('every UI language is reworded: nothing in the Firefox package says Google Sync', () => {
  for (const lang of ['he', 'en', 'ar', 'ru', 'es', 'fr']) {
    const strings = JSON.parse(file(`src/lib/locales/${lang}.json`));
    const original = JSON.parse(fs.readFileSync(new URL(`../../extension/src/lib/locales/${lang}.json`, import.meta.url), 'utf8'));
    assert.deepEqual(Object.keys(strings), Object.keys(original));
    assert.deepEqual(Object.entries(strings).filter(([, text]) => /Google/.test(text)).map(([key]) => key), [], lang);
    for (const [key, text] of Object.entries(strings)) {
      const slots = (s) => (s.match(/\{[a-zA-Z]+\}/g) || []).sort();
      assert.deepEqual(slots(text), slots(original[key]), `${lang}: ${key} placeholders`);
    }
  }
});

test('Chrome has no data consent: nothing is asked and nothing is blocked', async () => {
  manifest = chromeManifest;
  assert.equal(usesDataConsent(), false);
  assert.equal(await hasDataConsent(['browsingActivity', 'authenticationInfo']), true);
  await request('https://dav.example/x.json', { method: 'PUT', body: '{}' });
  assert.equal(sent.length, 1);
});

test('Firefox without consent: no request leaves, to a server or to browser sync', async () => {
  const noConsent = { code: 'NO_CONSENT' };
  await assert.rejects(request('https://dav.example/x.json', { method: 'PUT', body: '{}' }), noConsent);
  await assert.rejects(backupToSync({ force: true }), noConsent);
  await assert.rejects(openGoogleSync(), noConsent);
  assert.deepEqual(sent, []);
});

test('credentials need their own consent', async () => {
  granted = ['browsingActivity'];
  await request('https://dav.example/x.json', { method: 'GET', headers: {} });
  assert.equal(sent.length, 1);
  await assert.rejects(request('https://dav.example/x.json', { method: 'GET', headers: { Authorization: 'Basic eDp5' } }), { code: 'NO_CONSENT' });
  assert.equal(sent.length, 1);
  granted = ['browsingActivity', 'authenticationInfo'];
  await request('https://dav.example/x.json', { method: 'GET', headers: { Authorization: 'Basic eDp5' } });
  assert.equal(sent.length, 2);
});

test('consent that cannot be read counts as not given', async () => {
  const getAll = chrome.permissions.getAll;
  chrome.permissions.getAll = async () => { throw new Error('no'); };
  assert.equal(await hasDataConsent(['browsingActivity']), false);
  chrome.permissions.getAll = getAll;
});

test('the types asked for follow what is set up to send', () => {
  const types = (backup, channels = {}) => dataTypesFor({ backup, merge: { channels } });
  assert.deepEqual(types({}), []);
  assert.deepEqual(types({ localEnabled: true }), [], 'a folder on this computer sends nothing');
  assert.deepEqual(types({ syncEnabled: true }), ['browsingActivity']);
  assert.deepEqual(types({}, { sync: true }), ['browsingActivity']);
  assert.deepEqual(types({ davUrl: 'https://d.example/' }), ['browsingActivity']);
  assert.deepEqual(types({ davUrl: 'https://d.example/', davUser: 'u' }), ['browsingActivity', 'authenticationInfo']);
  assert.deepEqual(types({ endpointUrl: 'https://e.example/', endpointToken: 't' }), ['browsingActivity', 'authenticationInfo']);
  assert.deepEqual(types({ davUser: 'left over' }), []);
});

test('notifications: where buttons are refused, as in Firefox, the notification is shown without them', async () => {
  const shown = [];
  // What real Firefox 156 does: it has onButtonClicked, and throws on a notification with buttons.
  chrome.notifications = /** @type {any} */ ({
    onButtonClicked: { addListener() {} },
    create: (id, options) => {
      if ('buttons' in options) throw new Error('Type error for parameter options (Property "buttons" is unsupported by Firefox)');
      shown.push({ id, options });
    },
  });
  const day = { domains: { 'example.com': { t: 3600, v: 1 } }, hours: new Array(24).fill(0) };
  const { dayKey } = await import('../../extension/src/lib/utils.js');
  store[`ttt_day_${dayKey()}`] = day;
  store.ttt_index = [dayKey()];
  const { DEFAULT_SETTINGS } = await import('../../extension/src/lib/storage.js');
  await checkLimits({ ...DEFAULT_SETTINGS, notifyLimits: true, dailyLimitMinutes: 30, language: 'en' }, 'example.com');
  assert.equal(shown.length, 1, 'the limit notification is shown');
  assert.equal(shown[0].options.buttons, undefined);
  assert.match(shown[0].id, /^daily:/);
});

test('notifications: where buttons work, as in Chrome, the limit notification keeps its snooze button', async () => {
  const shown = [];
  chrome.notifications = /** @type {any} */ ({ create: (id, options) => shown.push(options) });
  delete store.ttt_notified;
  for (const key of Object.keys(store)) if (/notified/i.test(key)) delete store[key];
  const { DEFAULT_SETTINGS } = await import('../../extension/src/lib/storage.js');
  await checkLimits({ ...DEFAULT_SETTINGS, notifyLimits: true, dailyLimitMinutes: 30, language: 'en' }, 'example.com');
  assert.equal(shown.length, 1);
  assert.equal(shown[0].buttons.length, 1);
});

test('the worker starts even without the button event', () => {
  const source = fs.readFileSync(new URL('../../extension/background.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /onButtonClicked\.addListener/);
});

test('consent is only ever requested from the Settings screen', () => {
  const root = new URL('../../extension/', import.meta.url);
  const users = fs.readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith('.js'))
    .filter((f) => /\brequestDataConsent\b/.test(fs.readFileSync(new URL(f.replace(/\\/g, '/'), root), 'utf8')))
    .map((f) => f.replace(/\\/g, '/')).sort();
  assert.deepEqual(users, ['src/dashboard/dataConsent.js', 'src/lib/dataConsent.js']);
});
