// Limits that block, blocked hours and the rule lock in a real browser.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { launch, startServer, waitFor } from './harness.mjs';
import { dayKey } from '../../extension/src/lib/utils.js';

let ext; let server; let site;
before(async () => { ext = await launch(); server = await startServer(); site = `http://localhost:${server.port}/`; });
after(async () => { await ext.close(); await server.close(); });
beforeEach(() => ext.reset());

const BLOCK = () => `${ext.base}src/blocked/blocked.html`;
/** Today already has `seconds` on localhost. */
const usedToday = (seconds) => ext.seed({ app: 'TimeTrack', version: 6, days: { [dayKey()]: { domains: { localhost: { t: seconds, v: 1 } }, hours: new Array(24).fill(0) } } });
const raw = (patch) => ext.run(async (p) => {
  const { ttt_settings = {} } = /** @type {any} */ (await chrome.storage.local.get('ttt_settings'));
  await chrome.storage.local.set({ ttt_settings: { ...ttt_settings, ...p } });
}, { language: 'en', ...patch });
const visit = async () => {
  const tab = await ext.browser.newPage();
  await tab.goto(site, { waitUntil: 'load' }).catch(() => {});
  return tab;
};
const onBlockPage = (tab) => waitFor(() => tab.url() === BLOCK(), { message: 'the block page' });
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.trim());

test('a limit chosen to block closes the site; "5 more minutes" opens it', async () => {
  await usedToday(700);
  await raw({ siteLimits: { localhost: 10 } });
  const dash = await ext.openPage('src/dashboard/dashboard.html#settings');
  await dash.click('[data-tab="settings"]');
  await dash.waitForSelector('#limitActions input');
  assert.match(await text(dash, '#limitActions'), /localhost · 10 m/);
  let tab = await visit();
  assert.equal(tab.url(), site, 'a limit only notifies until it is chosen');
  await tab.close();

  await dash.bringToFront();
  await dash.$eval('#limitActions input', (e) => /** @type {any} */ (e).click());
  await waitFor(async () => (await ext.getSettings()).limitActions['site:localhost'] === 'block');
  tab = await visit();
  await onBlockPage(tab);
  await waitFor(async () => (await text(tab, '#title').catch(() => '')) === 'Time is up');
  assert.match(await text(tab, '#msg'), /localhost: today's limit is 10 m/);
  assert.equal(await tab.$eval('#endBtn', (e) => /** @type {any} */ (e).hidden), true);
  await tab.click('#extendBtn');
  await waitFor(() => tab.url() === site, { message: 'the page again' });
  await tab.close(); await dash.close();
  assert.deepEqual(ext.errors, []);
});

test('blocked hours: added on the screen, they close an open tab; removing them opens it', async () => {
  await raw({});
  const tab = await visit();
  const dash = await ext.openPage('src/dashboard/dashboard.html');
  await dash.click('[data-tab="settings"]');
  await dash.waitForSelector('#hoursDays input');
  await dash.evaluate(() => {
    document.querySelectorAll('#hoursDays input').forEach((i) => /** @type {any} */ (i).click());
    const now = new Date();
    const at = (m) => new Date(now.getTime() + m * 60000).toTimeString().slice(0, 5);
    /** @type {any} */ (document.querySelector('#hoursFrom')).value = at(-5);
    /** @type {any} */ (document.querySelector('#hoursTo')).value = at(60);
    /** @type {any} */ (document.querySelector('#hoursSites')).value = 'localhost';
    /** @type {any} */ (document.querySelector('#hoursAdd')).click();
  });
  await onBlockPage(tab);
  await waitFor(async () => (await text(tab, '#title').catch(() => '')) === 'Closed for now');
  assert.match(await text(dash, '#hoursList'), /localhost · every day/);
  await dash.$eval('#hoursList .x', (b) => /** @type {any} */ (b).click());      // the list may be redrawn right now
  await waitFor(() => tab.url() === site, { message: 'the page again' });
  await tab.close(); await dash.close();
  assert.deepEqual(ext.errors, []);
});

test('with the rule lock, removing a limit waits on the screen, and can be given up', async () => {
  await raw({ siteLimits: { localhost: 10 }, limitActions: { 'site:localhost': 'block' }, lock: { delay: '1h' } });
  const dash = await ext.openPage('src/dashboard/dashboard.html');
  await dash.click('[data-tab="settings"]');
  await dash.waitForSelector('#limitActions input');
  await dash.$eval('#limitActions input', (e) => /** @type {any} */ (e).click());
  await dash.waitForSelector('#pendingList .pending-row');
  assert.match(await text(dash, '#pendingList'), /localhost · removed\s*Takes effect/);
  await waitFor(() => dash.$eval('#limitActions input', (e) => /** @type {any} */ (e).checked), { message: 'the box shows the rule that still holds' });
  await waitFor(async () => /The lock is on/.test(await text(dash, '#toast')));
  const popup = await ext.openPage('src/popup/popup.html');
  await popup.waitForSelector('#pendingNote:not(.hidden)');
  await dash.bringToFront();
  await dash.$eval('#pendingList button', (b) => /** @type {any} */ (b).click());      // the list may be redrawn right now
  await waitFor(() => dash.$eval('#pendingBlock', (e) => e.classList.contains('hidden')));
  assert.equal((await ext.getSettings()).limitActions['site:localhost'], 'block');
  await popup.close(); await dash.close();
  assert.deepEqual(ext.errors, []);
});

test('with the rule lock, a change waiting from elsewhere does not wipe a number being typed', async () => {
  await raw({ siteLimits: { localhost: 10 }, limitActions: { 'site:localhost': 'block' }, lock: { delay: '1h' } });
  const dash = await ext.openPage('src/dashboard/dashboard.html');
  await dash.click('[data-tab="settings"]');
  await dash.waitForSelector('#setDailyGoal');
  await dash.$eval('#setDailyGoal', (e) => { /** @type {any} */ (e).focus(); /** @type {any} */ (e).value = ''; });
  await dash.keyboard.type('47');
  // Another page loosens a rule: it waits, and the waiting list changes under this page.
  await ext.run(async (url) => (await import(url)).removeSettingsMapEntry('limitActions', 'site:localhost'), `${ext.base}src/lib/storage.js`);
  await waitFor(async () => /The lock is on/.test(await text(dash, '#toast')));
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(await dash.$eval('#setDailyGoal', (e) => /** @type {any} */ (e).value), '47', 'the half-typed value is kept');
  await dash.$eval('#setDailyGoal', (e) => /** @type {any} */ (e).blur());   // leaving the field saves it and lets the page catch up
  await waitFor(async () => (await ext.getSettings()).dailyGoalMinutes === 47);
  await waitFor(() => dash.$eval('#pendingList', (e) => /localhost/.test(e.textContent)), { message: 'the waiting change is shown once the field is left' });
  await dash.close();
  assert.deepEqual(ext.errors, []);
});

test('a focus session outlives the service worker', async () => {
  await raw({ focus: { blockDomains: ['localhost'], blockCategories: [], mode: 'block', defaultMinutes: 25 } });
  await ext.message('startFocus', { minutes: 25 });
  await ext.restartWorker();
  await ext.run(() => chrome.storage.session.clear());
  assert.equal((await ext.message('getFocus')).active, true);
  const tab = await visit();
  await onBlockPage(tab);
  await ext.message('stopFocus');
  await waitFor(() => tab.url() === site, { message: 'the page again' });
  await tab.close();
});

test('a restored block page still knows its site, and a subdomain is blocked as the site it is counted under', async () => {
  await usedToday(700);
  await raw({ siteLimits: { localhost: 10 }, limitActions: { 'site:localhost': 'block' } });
  const tab = await visit();
  await onBlockPage(tab);
  await tab.waitForFunction(() => document.querySelector('#domain').textContent === 'localhost');
  await ext.run(() => chrome.storage.session.clear());                    // what closing the browser does
  await tab.reload();
  await tab.waitForFunction(() => document.querySelector('#title').textContent === 'Time is up');
  assert.equal(await text(tab, '#domain'), 'localhost');
  await tab.close();

  const dash = await ext.openPage('src/dashboard/dashboard.html');
  await dash.click('[data-tab="settings"]');
  await dash.waitForSelector('#allowedDomain');
  await dash.$eval('#allowedDomain', (e) => { /** @type {any} */ (e).value = 'web.example.com'; });
  await dash.$eval('#allowedAdd', (e) => /** @type {any} */ (e).click());
  await waitFor(async () => (await ext.getSettings()).alwaysAllowed[0] === 'example.com');
  await dash.close();
  assert.deepEqual(ext.errors, []);
});
