// Automated accessibility scan (axe-core) of every screen, in light and dark themes and
// in an RTL language, plus keyboard-operation checks. Violations fail the build.

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { launch, startServer, waitFor } from './harness.mjs';
import { dayKey } from '../../extension/src/lib/utils.js';
import { buildSnapshot } from '../../scripts/fixture.mjs';

const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

let ext;
before(async () => { ext = await launch(); });
after(async () => { await ext?.close(); });
beforeEach(async () => {
  await ext.reset();
  await ext.seed(buildSnapshot({ days: 90, seed: 5 }));
});

/** Run axe on the current page. CDP evaluation is not subject to the extension-page CSP. */
async function scan(page, selector = null) {
  await page.evaluate(axeSource);
  const result = await page.evaluate((sel) => axe.run(sel ? document.querySelector(sel) : document, { resultTypes: ['violations'] }), selector);
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical' || v.impact === 'moderate')
    .map((v) => `${v.impact} · ${v.id}: ${v.help}\n      ${v.nodes.slice(0, 4).map((n) => n.target.join(' ')).join('\n      ')}`);
}

const SCREENS = [['overview'], ['sites'], ['insights'], ['settings']];

for (const theme of ['dark', 'light']) {
  for (const [tab] of SCREENS) {
    test(`dashboard › ${tab} (${theme}) has no accessibility violations`, async () => {
      await ext.saveSettings({ theme, language: 'en' });
      const page = await ext.openPage('src/dashboard/dashboard.html');
      await page.waitForSelector('#summaryCards .stat-card');
      await page.click(`.nav-item[data-tab="${tab}"]`);
      await page.waitForSelector(`#tab-${tab}.active`);
      await new Promise((r) => setTimeout(r, 400));                 // charts + async panels
      const violations = await scan(page);
      await page.close();
      assert.deepEqual(violations, [], `\n${violations.join('\n')}`);
    });
  }
}

test('dashboard in an RTL language (Arabic) has no accessibility violations', async () => {
  await ext.saveSettings({ theme: 'dark', language: 'ar' });
  const page = await ext.openPage('src/dashboard/dashboard.html');
  await page.waitForSelector('#summaryCards .stat-card');
  await new Promise((r) => setTimeout(r, 400));                 // the tab fades in; colours are read once it has
  const violations = await scan(page);
  await page.close();
  assert.deepEqual(violations, [], `\n${violations.join('\n')}`);
});

for (const [theme, language] of [['dark', 'en'], ['light', 'he']]) {
  test(`the page shown for a used-up limit, and filled blocking settings (${theme}, ${language})`, async () => {
    const server = await startServer();
    try {
      await ext.seed({ app: 'TimeTrack', version: 6, days: { [dayKey()]: { domains: { localhost: { t: 900, v: 1 } }, hours: new Array(24).fill(0) } } });
      await ext.saveSettings({ theme, language, alwaysAllowed: ['github.com'], blockedHours: [{ days: [0, 1], from: '22:00', to: '07:00', sites: ['example.com'], categories: ['social'], tags: [] }] });
      await ext.run(async (url) => {
        const s = await import(url);
        await s.setSettingsMapEntry('siteLimits', 'localhost', 10);
        await s.setSettingsMapEntry('limitActions', 'site:localhost', 'block');
      }, `${ext.base}src/lib/storage.js`);
      const tab = await ext.browser.newPage();
      await tab.goto(`http://localhost:${server.port}/`, { waitUntil: 'load' }).catch(() => {});
      await waitFor(() => tab.url().endsWith('blocked.html'), { message: 'the block page' });
      await tab.waitForSelector('#extendBtn:not([hidden])');
      await new Promise((r) => setTimeout(r, 400));
      const blocked = await scan(tab);
      await tab.focus('#extendBtn');
      await tab.keyboard.press('Enter');
      await waitFor(() => tab.url().startsWith('http://localhost'), { message: 'the page again, by keyboard alone' });
      await tab.close();
      const page = await ext.openPage('src/dashboard/dashboard.html');
      await page.click('.nav-item[data-tab="settings"]');
      await page.waitForSelector('#limitActions input');
      await new Promise((r) => setTimeout(r, 400));
      const settings = await scan(page, '#blockingPanel');
      await page.close();
      assert.deepEqual([...blocked, ...settings], [], `\n${[...blocked, ...settings].join('\n')}`);
    } finally { await server.close(); }
  });
}

for (const [theme, language] of [['dark', 'en'], ['light', 'he']]) {
  test(`command palette (${theme}, ${language}) opens with Ctrl+K and has no accessibility violations`, async () => {
    await ext.saveSettings({ theme, language });
    const page = await ext.openPage('src/dashboard/dashboard.html');
    await page.waitForSelector('#summaryCards .stat-card');
    await page.keyboard.down('Control');
    await page.keyboard.press('k');
    await page.keyboard.up('Control');
    await page.waitForSelector('#paletteModal:not(.hidden) .palette-item');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'paletteInput', 'focus moves to the search box');
    await new Promise((r) => setTimeout(r, 500));                    // let the open animation finish (mid-fade colours fail contrast)
    const violations = await scan(page, '#paletteModal .palette');   // the dialog itself: the dimmed page behind it is not what is judged
    await page.close();
    assert.deepEqual(violations, [], `\n${violations.join('\n')}`);
  });
}

for (const [theme, language] of [['dark', 'en'], ['light', 'ar']]) {
  test(`welcome steps (${theme}, ${language}) have no accessibility violations`, async () => {
    await ext.saveSettings({ theme, language });
    const page = await ext.openPage('src/dashboard/dashboard.html#welcome');
    await page.waitForSelector('#welcomeModal:not(.hidden)');
    await new Promise((r) => setTimeout(r, 500));                    // let the open animation finish
    const seen = [];
    for (const next of ['#welcomeNext1', '#welcomeNext2', null]) {
      seen.push(...await scan(page, '#welcomeModal .modal-card'));
      if (next) await page.click(next);
    }
    await page.close();
    assert.deepEqual(seen, [], `\n${seen.join('\n')}`);
  });
}

for (const [theme, language] of [['dark', 'en'], ['light', 'he'], ['light', 'ar']]) {
  test(`what's new (${theme}, ${language}) and the popup's update summary have no accessibility violations`, async () => {
    await ext.saveSettings({ theme, language });
    const version = await ext.run(() => chrome.runtime.getManifest().version);
    await ext.run((v) => chrome.storage.local.get('ttt_meta').then(({ ttt_meta: m }) => chrome.storage.local.set({ ttt_meta: { ...m, updateNote: { version: v, from: '2.1.1', at: Date.now() } } })), version);
    const page = await ext.openPage('src/whatsnew/whatsnew.html');
    await page.waitForSelector('#added li');
    const seen = await scan(page);
    await page.close();
    const popup = await ext.openPage('src/popup/popup.html', { viewport: { width: 380, height: 640 } });
    await popup.waitForSelector('#updateCard:not(.hidden) li');
    seen.push(...await scan(popup));
    await popup.close();
    assert.deepEqual(seen, [], `\n${seen.join('\n')}`);
  });
}

test('popup has no accessibility violations', async () => {
  await ext.saveSettings({ language: 'en', dailyLimitMinutes: 600 });   // with a limit row, and site rows with their buttons
  await ext.run(async (url) => {
    const s = await import(url);
    const { dayKey } = await import(url.replace('storage.js', 'utils.js'));
    await s.addTime({ dateKey: dayKey(), domain: 'github.com', seconds: 900, hour: 9 });
  }, `${ext.base}src/lib/storage.js`);
  const page = await ext.openPage('src/popup/popup.html', { viewport: { width: 380, height: 640 } });
  await page.waitForSelector('#todayTotal');
  const violations = await scan(page);
  await page.close();
  assert.deepEqual(violations, [], `\n${violations.join('\n')}`);
});

// ---------------------------------------------------------------- keyboard + ARIA behaviour
async function dashboard() {
  await ext.saveSettings({ language: 'en', theme: 'dark' });
  const page = await ext.openPage('src/dashboard/dashboard.html');
  await page.waitForSelector('#summaryCards .stat-card');
  return page;
}

test('tabs: roles and aria-selected follow the active tab, and arrow keys move between tabs', async () => {
  const page = await dashboard();
  const state = () => page.$$eval('.nav-item', (b) => b.map((x) => `${x.dataset.tab}:${x.getAttribute('role')}:${x.getAttribute('aria-selected')}:${x.tabIndex}`));
  assert.deepEqual(await state(), ['overview:tab:true:0', 'sites:tab:false:-1', 'insights:tab:false:-1', 'settings:tab:false:-1']);

  await page.focus('.nav-item[data-tab="overview"]');
  await page.keyboard.press('ArrowDown');
  await page.waitForSelector('#tab-sites.active');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.tab), 'sites', 'focus moved with the selection');
  await page.keyboard.press('End');
  await page.waitForSelector('#tab-settings.active');
  await page.keyboard.press('ArrowDown');                             // wraps around
  await page.waitForSelector('#tab-overview.active');
  assert.deepEqual(await state(), ['overview:tab:true:0', 'sites:tab:false:-1', 'insights:tab:false:-1', 'settings:tab:false:-1']);
  assert.ok(await page.$eval('#toast', (e) => e.getAttribute('role') === 'status'), 'toasts are announced');
  await page.close();
});

test('site rows are keyboard-operable; the dialog traps focus, closes on Escape and returns focus', async () => {
  const page = await dashboard();
  await page.click('.nav-item[data-tab="sites"]');
  await page.waitForSelector('#sitesBody tr');
  const domain = await page.$eval('#sitesBody tr', (r) => r.dataset.domain);

  await page.focus('#sitesBody tr');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#siteModal:not(.hidden) .modal-card');
  assert.equal(await page.$eval('#siteModal', (m) => m.getAttribute('aria-label')), domain, 'the dialog is named after the site');
  assert.ok(await page.evaluate(() => document.querySelector('#siteModal').contains(document.activeElement)), 'focus moved into the dialog');

  for (let i = 0; i < 25; i++) {                                      // more Tab presses than there are controls
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.querySelector('#siteModal').contains(document.activeElement)), `focus escaped the dialog after ${i + 1} Tabs`);
  }
  await page.keyboard.down('Shift'); await page.keyboard.press('Tab'); await page.keyboard.up('Shift');
  assert.ok(await page.evaluate(() => document.querySelector('#siteModal').contains(document.activeElement)), 'Shift+Tab stays inside too');

  await page.keyboard.press('Escape');
  await page.waitForSelector('#siteModal.hidden');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.domain), domain, 'focus returned to the row that opened it');
  await page.close();
});

test('chip remove buttons are real, named, keyboard-operable buttons', async () => {
  const page = await dashboard();
  await page.click('.nav-item[data-tab="settings"]');
  await page.type('#blacklistDomain', 'keyboard.example.com');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#blacklistList .cat-chip .x');
  const info = await page.$eval('#blacklistList .cat-chip .x', (x) => ({ role: x.getAttribute('role'), label: x.getAttribute('aria-label'), tab: x.tabIndex }));
  assert.deepEqual({ role: info.role, tab: info.tab }, { role: 'button', tab: 0 });
  assert.ok(info.label && info.label !== 'btn.remove', `aria-label is "${info.label}"`);
  await page.focus('#blacklistList .cat-chip .x');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#blacklistList .cat-chip').length === 0);
  assert.equal((await ext.getSettings()).blacklist.length, 0);
  await page.close();
});
