// Is the number right? Real Chrome, a real page that plays sound, and the test's own clock next to it.
// TT_TRUTH_SECONDS sets how long the first part runs (default 75; use 300 before a release).
//
// chrome.idle reports the machine the test runs on: with someone at the keyboard the time is "active", with
// nobody there it is "watching" because the page plays sound. Either way every second counts. A locked
// screen counts nothing, by design, so the tests skip there.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { launch, sleep, waitFor } from './harness.mjs';
import { dayKey } from '../../extension/src/lib/utils.js';

const SECONDS = Number(process.env.TT_TRUTH_SECONDS) || 75;
const PAGE = `<!doctype html><title>sound</title><h1>sound</h1><script>
  const audio = new AudioContext(); const tone = audio.createOscillator(); const volume = audio.createGain();
  volume.gain.value = 0.003; tone.connect(volume).connect(audio.destination); tone.start();
</script>`;

// No ext.reset() here: it also clears the mark that says "the browser has not been closed since", which
// nothing does in real use. Every launch has a fresh profile anyway.
async function setup(t, userDataDir) {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(req.headers.host.startsWith('video') ? PAGE : '<!doctype html><title>quiet</title><h1>quiet</h1>');
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', () => r(null)); });
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const start = () => launch({ userDataDir, sound: true, args: ['--autoplay-policy=no-user-gesture-required', '--host-resolver-rules=MAP *.test 127.0.0.1'] });
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  return { start, url: (site) => `http://${site}:${port}/` };
}

const locked = (ext) => ext.run(async () => (await chrome.idle.queryState(15)) === 'locked');
/** Seconds recorded per site today (and yesterday, for a run across midnight). */
async function recorded(ext) {
  await ext.message('flush');
  return ext.run(async (url, keys) => {
    const s = await import(url);
    const out = {};
    for (const day of Object.values(await s.getLocalDays(keys))) for (const [site, r] of Object.entries(day.domains)) out[site] = (out[site] || 0) + r.t;
    return out;
  }, `${ext.base}src/lib/storage.js`, [dayKey(new Date(Date.now() - 86400000)), dayKey()]);
}
async function visit(ext, url) {
  const page = await ext.browser.newPage();
  await page.goto(url);
  await page.bringToFront();
  return page;
}

test(`${SECONDS} seconds on a page with sound are recorded as ${SECONDS}, through a worker restart`, { timeout: (SECONDS + 120) * 1000 }, async (t) => {
  const { start, url } = await setup(t);
  const ext = await start();
  try {
    await ext.saveSettings({ language: 'en', idleSeconds: 15 });
    if (await locked(ext)) return t.skip('the screen is locked');
    await visit(ext, url('video.test'));
    assert.ok(await waitFor(() => ext.run(async () => (await chrome.tabs.query({ active: true })).some((tab) => tab.audible)), { message: 'Chrome to report the sound' }));
    const before = (await recorded(ext))['video.test'] || 0;
    const from = performance.now();
    await sleep((SECONDS * 1000) / 3);
    assert.ok(await ext.restartWorker(), 'the worker really stopped');
    await sleep((SECONDS * 1000 * 2) / 3);
    if (await locked(ext)) return t.skip('the screen was locked during the run');
    const real = (performance.now() - from) / 1000;
    const got = (await recorded(ext))['video.test'] - before;
    t.diagnostic(`real ${real.toFixed(1)} s, recorded ${got.toFixed(1)} s`);
    assert.ok(Math.abs(got - real) <= Math.max(1, real * 0.01), `real ${real.toFixed(1)} s, recorded ${got.toFixed(1)} s`);
  } finally { await ext.close(); }
});

test('two windows: only the one in front counts, and the total never passes the clock', { timeout: 120000 }, async (t) => {
  const { start, url } = await setup(t);
  const ext = await start();
  try {
    await ext.saveSettings({ language: 'en', idleSeconds: 60 });
    if (await locked(ext)) return t.skip('the screen is locked');
    const from = performance.now();
    await visit(ext, url('video.test'));
    await sleep(10000);
    await ext.run(async (u) => { await chrome.windows.create({ url: u, focused: true }); }, url('video2.test'));
    await sleep(10000);
    const times = await recorded(ext);
    const real = (performance.now() - from) / 1000;
    const total = Object.values(times).reduce((a, b) => a + b, 0);
    t.diagnostic(JSON.stringify({ real, times }));
    assert.ok(total <= real + 0.5, `recorded ${total} of ${real}`);
    assert.ok(times['video2.test'] >= 8, 'the window in front counts');
    assert.ok(times['video.test'] >= 8 && times['video.test'] <= 13, `the one behind stopped: ${times['video.test']}`);
  } finally { await ext.close(); }
});

test('closing the browser loses at most 30 seconds, and the time it was closed is not counted', { timeout: 180000 }, async (t) => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-truth-'));
  const { start, url } = await setup(t, profile);
  let ext = await start();
  try {
    await ext.saveSettings({ language: 'en', idleSeconds: 60 });
    if (await locked(ext)) return t.skip('the screen is locked');
    await visit(ext, url('video.test'));
    const from = performance.now();
    await sleep(40000);
    const used = (performance.now() - from) / 1000;
    await ext.close();                                              // no flush: what a person does
    await sleep(20000);
    ext = await start();
    const got = (await recorded(ext))['video.test'] || 0;
    t.diagnostic(`used ${used.toFixed(1)} s, recorded ${got.toFixed(1)} s`);
    assert.ok(got >= used - 30, `used ${used}, recorded ${got}`);
    // When it closed is unknown, up to one tick after the last commit, so the middle (15 s) is credited.
    assert.ok(got <= used + 15, `used ${used}, recorded ${got}`);
  } finally {
    await ext.close();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
});

test('a limit chosen to block closes the open page within 2 seconds of running out', { timeout: 90000 }, async (t) => {
  const { start, url } = await setup(t);
  const ext = await start();
  try {
    if (await locked(ext)) return t.skip('the screen is locked');
    await ext.saveSettings({ language: 'en' });
    await ext.seed({ app: 'TimeTrack', version: 6, days: { [dayKey()]: { domains: { 'video.test': { t: 48, v: 1 } }, hours: new Array(24).fill(0) } } });
    await ext.run(async (u) => { const s = await import(u); await s.setSettingsMapEntry('siteLimits', 'video.test', 1); await s.setSettingsMapEntry('limitActions', 'site:video.test', 'block'); }, `${ext.base}src/lib/storage.js`);
    await ext.message('settingsChanged');
    const page = await visit(ext, url('video.test'));
    const from = performance.now();
    await waitFor(() => page.url().endsWith('/src/blocked/blocked.html'), { timeout: 45000, message: 'the block page' });
    const took = (performance.now() - from) / 1000;
    const used = (await recorded(ext))['video.test'];
    t.diagnostic(`12 s were left; closed after ${took.toFixed(1)} s with ${used.toFixed(1)} of 60 s used`);
    assert.ok(used >= 59.5 && used <= 62, `closed at ${used} s`);
  } finally { await ext.close(); }
});
