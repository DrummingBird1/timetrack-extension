// A check of the packaged extension in a real Firefox, driven through Marionette (Puppeteer can't open
// moz-extension:// pages). Not part of `pnpm test:e2e`: it needs a Firefox, named by hand.
//
//   node tools/firefox-check.mjs <firefox binary> <package folder> [<older package folder>]
//
// A package folder is an unpacked timetrack-firefox-v*.zip. With an older one, its profile is filled first
// and the new package is then installed over it. The folders are copied; a small page that gives the checks
// access to the extension's own modules is added to the copies only.

import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { buildSnapshot } from './fixture.mjs';
import { dayKey } from '../../extension/src/lib/utils.js';

const [binary, current, older] = process.argv.slice(2);
if (!binary || !current) { console.error('usage: node tools/firefox-check.mjs <firefox binary> <package folder> [<older package folder>]'); process.exit(2); }
const ID = 'timetrack@drummingbird1.github.io';
const UUID = '11111111-2222-4333-8444-555555555555';
const BASE = `moz-extension://${UUID}/`;
const PORT = 28000 + Math.floor(Math.random() * 1000);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-firefox-'));
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const SOUND = `<!doctype html><title>sound</title><h1>sound</h1><script>
  const a = new AudioContext(); const o = a.createOscillator(); const g = a.createGain(); g.gain.value = 0.003; o.connect(g).connect(a.destination); o.start();
</script>`;

function withProbe(folder, name) {
  const copy = path.join(work, name);
  fs.cpSync(folder, copy, { recursive: true });
  fs.writeFileSync(path.join(copy, 'tt-check.html'), '<!doctype html><title>check</title><script type="module" src="tt-check.js"></script>');
  fs.writeFileSync(path.join(copy, 'tt-check.js'), `
    import * as storage from './src/lib/storage.js';
    const message = (type, data = {}) => chrome.runtime.sendMessage({ type, ...data });
    const idle = () => chrome.idle.queryState(15);
    const audible = async () => (await chrome.tabs.query({ audible: true })).length;
    const raw = (key) => chrome.storage.local.get(key);
    const put = (items) => chrome.storage.local.set(items);
    const notify = () => chrome.notifications.getAll().then((all) => Object.keys(all));
    const all = { message, idle, audible, raw, put, notify };
    window.ttCall = async (text) => { const [name, args] = JSON.parse(text); try { return JSON.stringify({ value: await (all[name] || storage[name])(...args) }); } catch (e) { return JSON.stringify({ error: String(e?.stack || e) }); } };`);
  return copy;
}

class Marionette {
  static async connect() {
    for (let i = 0; i < 120; i++) {
      try {
        const socket = await new Promise((resolve, reject) => { const s = net.connect(PORT, '127.0.0.1', () => resolve(s)); s.on('error', reject); });
        return new Marionette(socket);
      } catch { await sleep(250); }
    }
    throw new Error('Firefox did not open its control port');
  }
  constructor(socket) {
    this.socket = socket; this.id = 0; this.waiting = new Map(); let buffer = Buffer.alloc(0);
    socket.on('error', () => {});
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const colon = buffer.indexOf(58); if (colon < 0) return;
        const size = Number(buffer.subarray(0, colon)); if (buffer.length < colon + 1 + size) return;
        const data = JSON.parse(buffer.subarray(colon + 1, colon + 1 + size).toString()); buffer = buffer.subarray(colon + 1 + size);
        if (!Array.isArray(data)) continue;
        const [, id, error, result] = data; const { resolve, reject } = this.waiting.get(id); this.waiting.delete(id);
        if (error) reject(new Error(`${error.error}: ${error.message}`)); else resolve(result && 'value' in result ? result.value : result);
      }
    });
  }
  send(name, params = {}) {
    const id = ++this.id; const text = Buffer.from(JSON.stringify([0, id, name, params]));
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); this.socket.write(Buffer.concat([Buffer.from(`${text.length}:`), text])); });
  }
  go(url) { return this.send('WebDriver:Navigate', { url }); }
  script(script, args = []) { return this.send('WebDriver:ExecuteScript', { script, args, newSandbox: false, sandbox: 'default' }); }
  async tab(url) { const { handle } = await this.send('WebDriver:NewWindow', { type: 'tab', focus: true }); await this.use(handle); if (url) await this.go(url); return handle; }
  use(handle) { return this.send('WebDriver:SwitchToWindow', { handle, focus: true }); }
  async chrome(script, args = []) { await this.send('Marionette:SetContext', { value: 'chrome' }); try { return await this.script(script, args); } finally { await this.send('Marionette:SetContext', { value: 'content' }); } }
}

const profile = path.join(work, 'profile'); fs.mkdirSync(profile);
const prefs = {
  'marionette.port': PORT, 'extensions.webextensions.uuids': JSON.stringify({ [ID]: UUID }), 'network.dns.localDomains': 'video.test,quiet.test',
  'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0, 'browser.shell.checkDefaultBrowser': false, 'browser.startup.page': 0,
  'browser.aboutwelcome.enabled': false, 'datareporting.policy.dataSubmissionEnabled': false, 'toolkit.telemetry.enabled': false, 'app.update.enabled': false,
  'network.captive-portal-service.enabled': false, 'network.connectivity-service.enabled': false, 'extensions.getAddons.cache.enabled': false, 'services.settings.server': 'data:,',
};
fs.writeFileSync(path.join(profile, 'user.js'), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));

const server = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(req.headers.host.startsWith('video') ? SOUND : '<!doctype html><title>quiet</title><h1>quiet</h1>'); });
await new Promise((r) => { server.listen(0, '127.0.0.1', () => r(null)); });
const { port } = /** @type {net.AddressInfo} */ (server.address());
const site = (name) => `http://${name}.test:${port}/`;

const firefox = spawn(binary, ['-headless', '-no-remote', '-marionette', '-remote-allow-system-access', '-profile', profile], { stdio: 'ignore' });
const gone = new Promise((r) => { firefox.on('exit', r); });
let failed = 0;
const check = async (name, fn) => { try { const note = await fn(); console.log(`ok    ${name}${note ? `  (${note})` : ''}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e?.message || e).split('\n').slice(0, 12).join('\n      ')}`); } };
const until = async (fn, what, ms = 15000) => { const end = Date.now() + ms; for (;;) { const value = await fn(); if (value) return value; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await sleep(200); } };

try {
  const m = await Marionette.connect();
  await m.send('WebDriver:NewSession', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
  const install = (folder) => m.send('Addon:Install', { path: folder, temporary: true });
  let probe;
  const openProbe = async () => { probe = await m.tab(`${BASE}tt-check.html`); await until(() => m.script('return !!window.wrappedJSObject.ttCall'), 'the check page'); };
  /** Call a storage function, or a helper of the check page, inside the extension. The tab in front stays. */
  const call = async (name, ...args) => {
    const text = await m.send('WebDriver:ExecuteAsyncScript', { script: 'const done = arguments[arguments.length - 1]; window.wrappedJSObject.ttCall(arguments[0]).then((v) => done(v));', args: [JSON.stringify([name, args])], newSandbox: false, sandbox: 'default' });
    const { value, error } = JSON.parse(text); if (error) throw new Error(error); return value;
  };
  const inProbe = async (fn) => { await m.send('WebDriver:SwitchToWindow', { handle: probe, focus: false }); return fn(); };
  const today = () => inProbe(async () => { await call('message', 'flush'); return (await call('getLocalDay', dayKey()))?.domains || {}; });
  const total = (days) => Math.round(Object.values(days).flatMap((d) => Object.values(d.domains)).reduce((a, r) => a + r.t, 0));

  let expected = null;
  if (older) {
    await install(withProbe(older, 'older'));
    await openProbe();
    await call('importAll', buildSnapshot({ days: 120, seed: 9 }), { mode: 'replace' });
    await call('saveSettings', { language: 'en', dailyLimitMinutes: 600 });
    await call('setSettingsMapEntry', 'siteLimits', 'reddit.com', 25);
    await call('saveTag', { name: 'Work', domains: ['github.com'] });
    const snap = await call('exportAll');
    expected = { total: total(snap.days), days: Object.keys(snap.days).length, version: snap.version };
  }
  await install(withProbe(current, 'current'));
  await sleep(3000);                                            // an update closes the extension's own tabs
  const open = await m.send('WebDriver:GetWindowHandles');
  const urls = [];
  for (const handle of open) { await m.use(handle); urls.push(await m.send('WebDriver:GetCurrentURL')); }
  await m.use(open[0]);
  await openProbe();
  const version = JSON.parse(fs.readFileSync(path.join(current, 'manifest.json'), 'utf8')).version;

  if (expected) await check('installing over the older version keeps the history and the settings', async () => {
    const snap = await until(async () => { const s = await call('exportAll'); return s.version >= 6 && s; }, 'the migration');
    const settings = await call('getSettings');
    assert.ok(total(snap.days) >= expected.total && total(snap.days) <= expected.total + 60, `${expected.total} before, ${total(snap.days)} after`);
    assert.ok(Object.keys(snap.days).length >= expected.days);
    assert.deepEqual([settings.dailyLimitMinutes, settings.siteLimits['reddit.com'], settings.tags.Work], [600, 25, ['github.com']]);
    return `${expected.days} days, schema ${expected.version} to ${snap.version}, package ${version}`;
  });

  if (expected) await check('the update opens what\'s new, the popup sums it up, and both carry the four links', async () => {
    assert.ok(urls.some((u) => u.endsWith('/src/whatsnew/whatsnew.html')), `tabs after the update: ${urls.join(', ')}`);
    const note = (await call('getMeta')).updateNote;
    assert.equal(note?.version, version);
    const tab = await m.tab(`${BASE}src/popup/popup.html`);
    await until(() => m.script("return !!document.querySelector('#updateCard:not(.hidden) li')"), 'the summary in the popup');
    const hrefs = await m.script("return [...document.querySelectorAll('a[href]')].map((a) => a.href)");
    for (const l of ['solvaris-website.pages.dev', 'ko-fi.com/idanlights', 'buymeacoffee.com/solvaris', 'patreon.com/c/Solvaris', 'whatsnew.html']) assert.ok(hrefs.some((h) => h.includes(l)), l);
    await m.send('WebDriver:CloseWindow'); await m.use(probe);
    return `from ${note.from}`;
  });

  await call('saveSettings', { language: 'en', dailyLimitMinutes: 0, idleSeconds: 15 });
  await call('message', 'settingsChanged');
  const idle = await call('idle');
  console.log(`note  Firefox reports the machine as "${idle}"`);

  let page;
  await check('a page with sound: the recorded time follows the clock over two ticks', async () => {
    page = await m.tab(site('video'));
    await inProbe(() => until(() => call('audible'), 'Firefox to report the sound'));
    await m.use(page);
    const before = (await today())['video.test'] || { t: 0 };
    const from = performance.now();
    await sleep(75000);
    const real = (performance.now() - from) / 1000;
    const after = (await today())['video.test'];
    const got = after.t - before.t;
    assert.ok(Math.abs(got - real) <= 1.5, `real ${real.toFixed(1)} s, recorded ${got.toFixed(1)} s`);
    return `real ${real.toFixed(1)} s, recorded ${got.toFixed(1)} s, of it watching ${(after.w || 0).toFixed(1)} s`;
  });

  await check('the background page is stopped and the next event continues the count', async () => {
    const stopped = await m.chrome(`const ext = WebExtensionPolicy.getByID(${JSON.stringify(ID)}).extension; return ext.terminateBackground({ ignoreDevToolsAttached: true, disableResetIdleForTest: true }).then(() => ext.backgroundState);`);
    const before = (await inProbe(() => call('getLocalDay', dayKey()))).domains['video.test'].t;
    const from = performance.now();
    await sleep(40000);
    const real = (performance.now() - from) / 1000;
    const got = (await today())['video.test'].t - before;
    assert.ok(got >= real - 2 && got <= real + 32, `real ${real.toFixed(1)} s, recorded ${got.toFixed(1)} s`);
    return `state after stopping: ${stopped}; real ${real.toFixed(1)} s, added ${got.toFixed(1)} s (may include up to a tick from before)`;
  });

  const blockPage = `${BASE}src/blocked/blocked.html`;
  const url = () => m.send('WebDriver:GetCurrentURL');
  const visit = async (name) => { const t = await m.tab(); await m.go(site(name)).catch(() => {}); return t; };
  await check('a limit chosen to block closes the site, and "5 more minutes" opens it', async () => {
    const used = (await today())['video.test'].t;
    await inProbe(async () => {
      await call('setSettingsMapEntry', 'siteLimits', 'video.test', 1);
      await call('setSettingsMapEntry', 'limitActions', 'site:video.test', 'block');
      await call('message', 'settingsChanged');
    });
    const tab = await visit('video');
    await until(async () => (await url()) === blockPage, 'the block page');
    await until(async () => (await m.script('return document.querySelector("#title").textContent')) === 'Time is up', 'the reason');
    await m.script('document.querySelector("#extendBtn").click()');
    await until(async () => (await url()) === site('video'), 'the page again');
    await m.use(tab);
    return `used ${Math.round(used)} s of 60`;
  });

  await check('blocked hours close a site', async () => {
    await inProbe(async () => { await call('saveSettingsKey', 'blockedHours', [{ days: [0, 1, 2, 3, 4, 5, 6], from: '00:00', to: '23:59', sites: ['quiet.test'], categories: [], tags: [] }]); await call('message', 'settingsChanged'); });
    await visit('quiet');
    await until(async () => (await url()) === blockPage, 'the block page');
    await until(async () => (await m.script('return document.querySelector("#title").textContent')) === 'Closed for now', 'the reason');
  });

  await check('every dashboard tab and the popup open without raw keys', async () => {
    await m.tab(`${BASE}src/dashboard/dashboard.html`);
    for (const name of ['overview', 'sites', 'insights', 'settings']) {
      await m.script('document.querySelector(`[data-tab="${arguments[0]}"]`).click()', [name]);
      await sleep(1200);
      const text = await m.script('return document.querySelector(".tab-panel.active, section.active, #tab-" + arguments[0]).innerText', [name]);
      assert.ok(text.length > 100, `${name} is empty`);
      assert.doesNotMatch(text, /\b(set|cat|queue|live|lock|hours|ov|site|ins)\.[a-z]\w+/i, name);
    }
    assert.ok(await m.script('document.querySelector("[data-tab=overview]").click(); document.querySelector("#rangePicker [data-range=\\"365\\"]").click(); return true'));
    await until(() => m.script('return !!document.querySelector("#yearWrap:not(.hidden) #yearMap svg")'), 'the map of the year');
    await m.go(`${BASE}src/popup/popup.html`);
    await until(() => m.script('return !!document.querySelector("#weekChart svg")'), 'the popup');
  });

  await check('a backup made here restores with the same total', async () => {
    await inProbe(async () => {
      const snap = await call('exportAll'); await call('importAll', snap, { mode: 'replace' });
      assert.equal(total((await call('exportAll')).days) >= total(snap.days), true);
    });
  });
  const errors = await m.chrome(`return Services.console.getMessageArray().filter((x) => x instanceof Ci.nsIScriptError && !(x.flags & 1) && String(x.sourceName).includes(${JSON.stringify(UUID)})).map((x) => x.errorMessage + ' ' + x.sourceName + ':' + x.lineNumber);`);
  await check('no errors from the extension in the browser log', () => { assert.deepEqual([...new Set(errors)].filter((e) => !/context (unloaded|is inactive)/.test(e)), []); });        // those come from the pages this check closes
  await m.send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
} catch (e) { failed++; console.error(e); } finally {
  await Promise.race([gone, sleep(8000)]);
  if (firefox.exitCode === null) firefox.kill();
  server.close(); server.closeAllConnections();
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
