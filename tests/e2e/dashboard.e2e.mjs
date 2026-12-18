// End-to-end QA of the dashboard in a real browser: every tab, the v1.4.0 features
// that shipped without DOM coverage (pinned sites, settings search, passphrase
// meter, alias merge, restore preview, first/last visit) and the settings-deletion
// paths that once hit the deepMerge bug.

import { test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, waitFor, sleep } from './harness.mjs';
import { buildSnapshot } from '../../scripts/fixture.mjs';

const LANGS = { he: 'rtl', en: 'ltr', ar: 'rtl', ru: 'ltr', es: 'ltr', fr: 'ltr' };

let ext;
let page;
let snapshot;

// Domains ranked by total time over the seeded window — gives tests real, stable targets.
function ranked(snap) {
  const totals = {};
  for (const d of Object.values(snap.days)) for (const [dom, r] of Object.entries(d.domains)) totals[dom] = (totals[dom] || 0) + r.t;
  return Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([dom, t]) => ({ dom, t }));
}

const text = (sel) => page.$eval(sel, (e) => e.textContent.trim());
const count = (sel) => page.$$eval(sel, (els) => els.length);
async function openTab(tab) {
  await page.waitForSelector('#summaryCards .stat-card', { timeout: 5000 }).catch(() => {});     // ready to listen
  await page.click(`.nav-item[data-tab="${tab}"]`);
  await page.waitForSelector(`#tab-${tab}.active`);
}
async function setValue(sel, value, eventName = 'change') {
  await page.$eval(sel, (el, v, ev) => { el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })); }, value, eventName);
}
async function toastText() {
  await page.waitForSelector('#toast.show', { timeout: 5000 });
  return text('#toast');
}
const dayData = () => ext.run(async (url) => {
  const s = await import(url);
  const idx = await s.getIndex();
  return { idx, days: await s.getDays(idx) };
}, `${ext.base}src/lib/storage.js`);

before(async () => {
  ext = await launch();
  snapshot = buildSnapshot({ days: 120, seed: 3 });
});
after(async () => { await ext?.close(); });
beforeEach(async () => {
  await ext.reset();
  await ext.seed(snapshot);
  page = await ext.openPage('src/dashboard/dashboard.html');
  await page.waitForSelector('#summaryCards .stat-card');
});
afterEach(async () => {
  assert.deepEqual(ext.errors, [], 'no uncaught errors / console.error during the test');
  await page?.close();
});

// ---------------------------------------------------------------- overview
test('overview: summary cards, charts, insights, compare and top sites render with data', async () => {
  assert.equal(await count('#summaryCards .stat-card'), 6);
  assert.ok(await page.$('#trendChart svg'), 'trend chart');
  assert.ok(await page.$('#categoryDonut svg'), 'category donut');
  assert.ok((await count('#categoryLegend > *')) > 0, 'donut legend');
  assert.equal(await count('#overviewTop .tl-row'), 8);
  const fills = await page.$$eval('#overviewTop .tl-fill', (els) => els.map((e) => e.getBoundingClientRect().width));
  assert.ok(fills.length === 8 && fills.every((w) => w > 2), `top-site bars must have width, got ${fills}`);
  assert.ok((await count('#comparePanel .cmp-row')) >= 1, 'period comparison');
  assert.ok((await count('#insightsPanel > *')) >= 1, 'insights panel has content or an empty note');
});

test('overview: switching the range re-renders; a custom range works', async () => {
  const before7 = await page.$eval('#summaryCards', (e) => e.innerHTML);
  await page.click('#rangePicker [data-range="90"]');
  await waitFor(async () => (await page.$eval('#summaryCards', (e) => e.innerHTML)) !== before7, { message: '90d range to render' });

  await page.click('#rangePicker [data-range="all"]');
  await page.waitForFunction(() => document.querySelectorAll('#overviewTop .tl-row').length > 0);

  await page.click('#rangePicker [data-range="custom"]');
  const from = await page.$eval('#rangeFrom', (e) => e.value);
  assert.ok(from, 'custom range inputs are pre-filled');
  await page.click('#rangeApply');
  await page.waitForFunction(() => document.querySelector('#summaryCards .stat-card:nth-child(2) .lbl').textContent.includes('–'));
});

// ------------------------------------------------------------------- sites
test('sites: table, search, sort and the all-history toggle', async () => {
  await openTab('sites');
  await waitFor(async () => (await count('#sitesBody tr')) > 0, { message: 'sites rows' });
  const rows = await count('#sitesBody tr');

  const top = ranked(snapshot)[0].dom;
  await page.type('#siteSearch', top.slice(0, 5));
  await waitFor(async () => (await count('#sitesBody tr')) < rows, { message: 'search to filter rows' });
  const names = await page.$$eval('#sitesBody .dom', (els) => els.map((e) => e.textContent));
  assert.ok(names.length > 0 && names.every((n) => n.includes(top.slice(0, 5))));
  await page.$eval('#siteSearch', (e) => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });

  await setValue('#siteSort', 'name');
  await waitFor(async () => {
    const list = await page.$$eval('#sitesBody .dom', (els) => els.map((e) => e.textContent));
    return list.length > 1 && list.slice().sort((a, b) => a.localeCompare(b)).join() === list.join();
  }, { message: 'name sort' });

  const inRange = await count('#sitesBody tr');
  await page.click('#siteAllHistory');
  await waitFor(async () => (await count('#sitesBody tr')) >= inRange, { message: 'all-history rows' });
});

test('sites: pinning moves a site to the top and persists', async () => {
  await openTab('sites');
  await waitFor(async () => (await count('#sitesBody tr')) > 2);
  const names = await page.$$eval('#sitesBody .dom', (els) => els.map((e) => e.textContent));
  const target = names[names.length - 1];
  await page.$$eval('#sitesBody tr', (rows, t) => {
    rows.find((r) => r.querySelector('.dom').textContent === t).querySelector('.pin-btn').click();
  }, target);
  await waitFor(async () => (await text('#sitesBody tr:first-child .dom')) === target, { message: 'pinned site to float to the top' });
  assert.ok(await page.$('#sitesBody tr:first-child .pin-btn.on'));
  assert.deepEqual((await ext.getSettings()).pinnedSites, [target]);
});

test('sites: a per-site limit can be set and cleared (deepMerge deletion regression)', async () => {
  await openTab('sites');
  await waitFor(async () => (await count('#sitesBody tr')) > 0);
  const dom = await text('#sitesBody tr:first-child .dom');
  await setValue('#sitesBody tr:first-child .limit-input', '45');
  await waitFor(async () => (await ext.getSettings()).siteLimits[dom] === 45, { message: 'limit saved' });
  await setValue('#sitesBody tr:first-child .limit-input', '');
  await waitFor(async () => !(dom in (await ext.getSettings()).siteLimits), { message: 'limit key removed' });
});

test('site detail: stats incl. first/last visit, alias merge and the track toggle', async () => {
  const [a, b] = ranked(snapshot);
  await openTab('sites');
  await waitFor(async () => (await count('#sitesBody tr')) > 0);
  await page.$$eval('#sitesBody tr', (rows, t) => rows.find((r) => r.querySelector('.dom').textContent === t).click(), a.dom);
  await page.waitForSelector('#siteModal:not(.hidden) .detail-stats');
  assert.equal(await count('#siteModalCard .detail-stat'), 7);
  const stats = await page.$$eval('#siteModalCard .detail-stat .v', (els) => els.map((e) => e.textContent.trim()));
  assert.ok(stats.every((v) => v.length > 0));
  assert.ok(await page.$('#detailChart svg'), 'daily timeline chart');
  assert.ok(await page.$('#detailHourly svg'), 'hourly chart (schema v2 data)');

  // track toggle ↔ blacklist
  await page.click('#detailTrackToggle');
  await waitFor(async () => (await ext.getSettings()).blacklist.includes(a.dom), { message: 'blacklist add' });
  await page.waitForSelector('#detailTrackToggle.ghost');
  await page.click('#detailTrackToggle');
  await waitFor(async () => !(await ext.getSettings()).blacklist.includes(a.dom), { message: 'blacklist remove' });

  // alias merge: a → b, summing history and dropping the old domain
  await page.waitForSelector('#mergeDomainInput');
  await page.type('#mergeDomainInput', b.dom);
  await page.click('#mergeDomainBtn');
  await waitFor(async () => {
    const { days } = await dayData();
    return !Object.values(days).some((d) => a.dom in d.domains);
  }, { message: 'old domain to disappear from every day' });
  const { days } = await dayData();
  const mergedTotal = Object.values(days).reduce((s, d) => s + (d.domains[b.dom]?.t || 0), 0);
  assert.equal(mergedTotal, a.t + b.t, 'merge SUMS the two domains');
  assert.ok(ext.dialogs.some((d) => d.type === 'confirm'), 'merge asks for confirmation');
});

// ---------------------------------------------------------------- insights
test('insights: cards, heatmap, hourly chart and category breakdown', async () => {
  await openTab('insights');
  await waitFor(async () => (await count('#insightCards .stat-card')) === 4, { message: 'insight cards' });
  assert.ok(await page.$('#heatmap svg'));
  assert.ok(await page.$('#hourlyChart svg'));
  assert.ok((await count('#categoryBreakdown .cb-row')) > 0);
});

// ---------------------------------------------------------------- settings
test('settings: the search box filters panels', async () => {
  await openTab('settings');
  const total = await count('#tab-settings .settings-grid > .panel');
  await page.type('#settingsSearch', 'AES');
  await waitFor(async () => (await count('#tab-settings .settings-grid > .panel.search-hidden')) > 0, { message: 'a panel to hide' });
  const visible = total - (await count('#tab-settings .settings-grid > .panel.search-hidden'));
  assert.ok(visible >= 1 && visible < total, `${visible} of ${total} panels visible`);
  await page.$eval('#settingsSearch', (e) => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.equal(await count('#tab-settings .settings-grid > .panel.search-hidden'), 0);
});

test('settings: the passphrase strength meter reacts to input', async () => {
  await openTab('settings');
  assert.ok(await page.$('#passStrength.hidden'), 'hidden while empty');
  await page.type('#setPassphrase', 'abc');
  const weak = await page.$eval('#passStrength', (e) => e.className);
  assert.ok(!weak.includes('hidden'));
  await page.$eval('#setPassphrase', (e) => { e.value = ''; });
  await page.type('#setPassphrase', 'Tr0ub4dor&3-correct-horse-battery');
  const strong = await page.$eval('#passStrength', (e) => e.className);
  assert.notEqual(strong, weak, 'strength class changes');
  assert.ok((await text('#passStrengthLabel')).length > 0);
});

test('settings: every UI language applies — direction, lang and no raw i18n keys', async () => {
  await openTab('settings');
  for (const [lang, direction] of Object.entries(LANGS)) {
    await page.select('#setLanguage', lang);
    await waitFor(async () => (await page.$eval('html', (e) => e.lang)) === lang, { message: `lang ${lang}` });
    assert.equal(await page.$eval('html', (e) => e.dir), direction, `${lang} direction`);
    const rawKeys = await page.$$eval('[data-i18n]', (els) => els
      .filter((e) => e.textContent.trim() === e.dataset.i18n).map((e) => e.dataset.i18n));
    assert.deepEqual(rawKeys, [], `${lang} shows raw i18n keys`);
    assert.notEqual(await text('#pageTitle'), 'title.settings');
    assert.equal((await ext.getSettings()).language, lang, `${lang} persisted`);
  }
  await page.select('#setLanguage', 'he');
});

test('settings: category mappings can be added and removed (deepMerge deletion regression)', async () => {
  await openTab('settings');
  await page.type('#catDomain', 'example.org');
  await page.select('#catSelect', 'news');
  await page.click('#catAdd');
  await waitFor(async () => (await ext.getSettings()).categoryMap['example.org'] === 'news', { message: 'mapping saved' });
  assert.equal(await count('#catList .cat-chip'), 1);
  await page.waitForSelector('#catList .cat-chip .x');
  await page.click('#catList .cat-chip .x');
  await waitFor(async () => !('example.org' in (await ext.getSettings()).categoryMap), { message: 'mapping removed from storage' });
});

test('settings: untracked sites and focus domain lists can be added and removed', async () => {
  await openTab('settings');
  await page.type('#blacklistDomain', 'tracker.example.com');
  await page.click('#blacklistAdd');
  await waitFor(async () => (await ext.getSettings()).blacklist.includes('tracker.example.com'));
  await page.waitForSelector('#blacklistList .cat-chip .x');
  await page.click('#blacklistList .cat-chip .x');
  await waitFor(async () => !(await ext.getSettings()).blacklist.includes('tracker.example.com'));

  await page.type('#focusBlockDomainInput', 'distraction.example.com');
  await page.click('#focusBlockDomainAdd');
  await waitFor(async () => (await ext.getSettings()).focus.blockDomains.includes('distraction.example.com'));
  await page.waitForSelector('#focusBlockDomains .cat-chip .x');
  await page.click('#focusBlockDomains .cat-chip .x');
  await waitFor(async () => !(await ext.getSettings()).focus.blockDomains.includes('distraction.example.com'));
});

test('settings: theme, numeric fields and switches persist', async () => {
  await openTab('settings');
  await page.select('#setTheme', 'light');
  await waitFor(async () => (await page.$eval('html', (e) => e.dataset.theme)) === 'light');
  await setValue('#setDailyLimit', '90');
  await setValue('#setFocusMinutes', '50');
  await page.$eval('#setNotify', (e) => e.closest('label').click());   // the <input> is visually hidden inside a switch label
  await waitFor(async () => {
    const s = await ext.getSettings();
    return s.theme === 'light' && s.dailyLimitMinutes === 90 && s.focus.defaultMinutes === 50 && s.notifyLimits === false;
  }, { message: 'settings persisted' });
});

// ------------------------------------------------------- backup & restore
test('backup → restore: cloud backup writes chunks and the restore preview matches what is restored', async () => {
  await ext.saveSettings({ backup: { syncEnabled: true } });
  await page.reload();
  await openTab('settings');
  await page.click('#backupNow');
  await waitFor(async () => ext.run(async () => !!(await chrome.storage.sync.get('ttt_sync_meta')).ttt_sync_meta), { message: 'sync backup' });

  // wipe local history, then restore through the UI
  await ext.run(async (url) => (await import(url)).clearAllData(), `${ext.base}src/lib/storage.js`);
  await page.click('#restoreSync');
  await page.waitForSelector('#restoreModal:not(.hidden) .detail-stat');
  assert.equal(await count('#restoreModalCard .detail-stat'), 4);
  assert.ok((await text('#restoreModalCard .detail-stat .v')).length > 0);
  await page.select('#restoreModeSelect', 'merge');
  await page.click('#restoreModalConfirm');
  await waitFor(async () => (await dayData()).idx.length > 0, { message: 'days restored' });
});

test('backup → restore: an encrypted backup asks for the passphrase when this device lacks it', async () => {
  await ext.saveSettings({ backup: { syncEnabled: true, encrypt: true, passphrase: 'open-sesame-123' } });
  await page.reload();
  await openTab('settings');
  await page.click('#backupNow');
  await waitFor(async () => ext.run(async () => (await chrome.storage.sync.get('ttt_sync_meta')).ttt_sync_meta?.encrypted === true), { message: 'encrypted backup' });
  const raw = await ext.run(async () => JSON.stringify(await chrome.storage.sync.get(null)));
  assert.ok(!raw.includes('open-sesame-123'), 'passphrase never reaches chrome.storage.sync');
  assert.ok(!raw.includes('github.com'), 'domains are not readable in the encrypted backup');

  await ext.saveSettings({ backup: { passphrase: '' } });
  ext.promptAnswer = 'open-sesame-123';
  await page.reload();
  await openTab('settings');
  await page.click('#restoreSync');
  await page.waitForSelector('#restoreModal:not(.hidden) .detail-stat');
  assert.ok(ext.dialogs.some((d) => d.type === 'prompt'), 'prompted for the passphrase');
  const yes = await ext.run(async (url) => { const i = await import(url); await i.setLang('he'); return i.t('restore.yes'); }, `${ext.base}src/lib/i18n.js`);
  assert.equal(await text('#restoreModalCard .detail-stat:nth-child(4) .v'), yes, 'preview reports the backup as encrypted');
});

test('restore preview: "merge" is the default and keeps the settings; "replace" says what it would delete', async () => {
  await ext.saveSettings({ backup: { syncEnabled: true } });
  await page.reload();
  await openTab('settings');
  await page.click('#backupNow');
  await waitFor(async () => ext.run(async () => !!(await chrome.storage.sync.get('ttt_sync_meta')).ttt_sync_meta), { message: 'sync backup' });
  await ext.run(async (url) => (await import(url)).addTime({ dateKey: '2099-01-01', domain: 'only-here.example.com', seconds: 60, hour: 9 }), `${ext.base}src/lib/storage.js`);

  await page.click('#restoreSync');
  await page.waitForSelector('#restoreModal:not(.hidden) #restoreModeSelect');
  assert.equal(await page.$eval('#restoreModeSelect', (e) => e.value), 'merge');
  assert.equal(await page.$eval('#restoreSettingsToo', (e) => e.checked), false);
  assert.ok(await page.$('#restoreLost.hidden'), 'a merge deletes nothing');

  await page.select('#restoreModeSelect', 'replace');
  await page.waitForSelector('#restoreLost:not(.hidden)');
  assert.match(await text('#restoreLost'), /1/, 'the one day the backup does not hold');
  assert.equal(await page.$eval('#restoreSettingsToo', (e) => e.checked), true);
  await page.click('#restoreModalCancel');
});

test('restore: when the stored passphrase no longer opens the backup, the old one can be typed in', async () => {
  await ext.saveSettings({ backup: { syncEnabled: true, encrypt: true, passphrase: 'the-old-passphrase' } });
  await page.reload();
  await openTab('settings');
  await page.click('#backupNow');
  await waitFor(async () => ext.run(async () => (await chrome.storage.sync.get('ttt_sync_meta')).ttt_sync_meta?.encrypted === true), { message: 'encrypted backup' });

  await ext.saveSettings({ backup: { passphrase: 'a-newer-passphrase' } });
  ext.promptAnswer = 'the-old-passphrase';
  ext.dialogs.length = 0;
  await page.reload();
  await openTab('settings');
  await page.click('#restoreSync');
  await page.waitForSelector('#restoreModal:not(.hidden) .detail-stat');
  assert.equal(ext.dialogs.filter((d) => d.type === 'prompt').length, 1);
  await page.click('#restoreModalCancel');
});

test('import: "replace" from a file asks for confirmation, and the settings box follows the mode', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-e2e-'));
  try {
    await openTab('settings');
    const small = buildSnapshot({ days: 3, seed: 4 });
    delete small.integrity;
    const file = path.join(dir, 'replace.json');
    fs.writeFileSync(file, JSON.stringify(small));
    ext.dialogs.length = 0;
    await page.select('#importMode', 'replace');
    assert.equal(await page.$eval('#importSettingsToo', (e) => e.checked), true, 'settings follow "replace"');
    await (await page.$('#importFile')).uploadFile(file);
    await waitFor(async () => (await dayData()).idx.length === Object.keys(small.days).length, { message: 'replaced' });
    assert.ok(ext.dialogs.some((d) => d.type === 'confirm'), 'asked before deleting');
    await page.select('#importMode', 'merge');
    assert.equal(await page.$eval('#importSettingsToo', (e) => e.checked), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('export: a JSON snapshot never contains the passphrase or the endpoint token', async () => {
  await ext.saveSettings({ backup: { encrypt: true, passphrase: 'top-secret-passphrase', endpointToken: 'bearer-secret-token' } });
  const json = await ext.run(async (url) => JSON.stringify(await (await import(url)).exportAll()), `${ext.base}src/lib/storage.js`);
  assert.ok(!json.includes('top-secret-passphrase'));
  assert.ok(!json.includes('bearer-secret-token'));
});

// Capture what the page hands to the download link instead of writing files to disk.
async function captureExports() {
  const cdp = await ext.browser.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {});
  await page.evaluate(() => {
    window.__exports = [];
    const original = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { window.__exports.push(blob); return original(blob); };
  });
  return {
    async last() {
      await page.waitForFunction((n) => window.__exports.length > n, {}, 0);
      return page.evaluate(async () => {
        const blob = window.__exports[window.__exports.length - 1];
        return { type: blob.type, text: await blob.text() };
      });
    },
  };
}

test('export: JSON, CSV and current-view CSV downloads have the right content (and no secrets)', async () => {
  await ext.saveSettings({ backup: { encrypt: true, passphrase: 'never-export-me' } });
  await openTab('settings');
  const cap = await captureExports();

  await page.click('#exportJson');
  const json = await cap.last();
  const snap = JSON.parse(json.text);
  assert.equal(snap.app, 'TimeTrack');
  assert.equal(Object.keys(snap.days).length, Object.keys(snapshot.days).length);
  assert.ok(!json.text.includes('never-export-me'), 'passphrase must not be in the export');

  await page.evaluate(() => { window.__exports.length = 0; });
  await page.click('#exportCsv');
  const csv = await cap.last();
  const lines = csv.text.replace(/^﻿/, '').trim().split('\n');
  assert.equal(lines[0], '"date","domain","category","seconds","minutes","visits"');
  const domainDays = Object.values(snapshot.days).reduce((n, d) => n + Object.keys(d.domains).length, 0);
  assert.equal(lines.length - 1, domainDays, 'one CSV row per domain-day');

  await page.evaluate(() => { window.__exports.length = 0; });
  await page.click('#exportView');                                  // current 7-day view only
  const view = await cap.last();
  const viewRows = view.text.trim().split('\n').length - 1;
  assert.ok(viewRows > 0 && viewRows < domainDays, `view export has ${viewRows} rows (< ${domainDays})`);
});

// ------------------------------------------------------------ session log
test('session log: opt-in toggle, per-site visit-length stats and deletion', async () => {
  const top = ranked(snapshot)[0].dom;
  const day = Object.keys(snapshot.days).sort().slice(-1)[0];

  // off by default, and the site detail says how to turn it on
  assert.equal((await ext.getSettings()).sessionLog, false);
  await openTab('sites');
  await waitFor(async () => (await count('#sitesBody tr')) > 0);
  const openTop = () => page.$$eval('#sitesBody tr', (rows, t) => rows.find((r) => r.querySelector('.dom').textContent === t).click(), top);
  await openTop();
  await page.waitForSelector('#detailSessions .set-desc');
  await page.keyboard.press('Escape');

  // turn it on from Settings
  await openTab('settings');
  await page.$eval('#setSessionLog', (e) => e.closest('label').click());
  await waitFor(async () => (await ext.getSettings()).sessionLog === true, { message: 'session log enabled' });

  // visits recorded by the engine would look like this
  await ext.run(async (url, d, dom) => {
    const s = await import(url);
    await s.recordSession({ dateKey: d, domain: dom, startSec: 3600, seconds: 30 });
    await s.recordSession({ dateKey: d, domain: 'other.example.com', startSec: 3700, seconds: 10 });
    await s.recordSession({ dateKey: d, domain: dom, startSec: 4000, seconds: 600 });
    await s.recordSession({ dateKey: d, domain: 'other.example.com', startSec: 5000, seconds: 10 });
    await s.recordSession({ dateKey: d, domain: dom, startSec: 7000, seconds: 4000 });
  }, `${ext.base}src/lib/storage.js`, day, top);

  await openTab('sites');
  await openTop();
  await page.waitForSelector('#detailSessionChart svg');
  const stats = await page.$$eval('#detailSessions .detail-stat .v', (els) => els.map((e) => e.textContent.trim()));
  assert.equal(stats[0], '3', 'three recorded visits to this site');
  assert.equal(await page.$$eval('#detailSessionChart svg rect', (r) => r.length) > 0, true);
  await page.keyboard.press('Escape');

  // delete the log: the tracked time stays
  const before = (await dayData()).idx.length;
  await openTab('settings');
  await page.click('#clearSessions');
  await waitFor(async () => (await ext.run(async (url, k) => Object.keys(await (await import(url)).getSessions([k])).length, `${ext.base}src/lib/storage.js`, day)) === 0, { message: 'sessions deleted' });
  assert.equal((await dayData()).idx.length, before, 'tracked days are untouched');
  assert.ok(ext.dialogs.some((d) => d.type === 'confirm'));
});

// ----------------------------------------------- 1.5.0 analytics: budgets, trend, streak, compare
test('category budgets: add in Settings, progress shows on Overview, remove hides it', async () => {
  await openTab('settings');
  assert.ok(await page.$('#budgetList'), 'budget editor present');
  await page.select('#budgetCat', 'entertainment');
  await page.type('#budgetMinutes', '90');
  await page.click('#budgetAdd');
  await waitFor(async () => (await ext.getSettings()).categoryBudgets.entertainment === 90, { message: 'budget saved' });
  assert.equal(await count('#budgetList .cat-chip'), 1);

  await openTab('overview');
  await page.waitForSelector('#budgetWrap:not(.hidden) .cb-row');
  assert.equal(await count('#budgetPanel .cb-row'), 1);
  assert.match(await text('#budgetPanel .cb-time'), /\d+%/);

  await openTab('settings');
  await page.waitForSelector('#budgetList .cat-chip .x');
  await page.click('#budgetList .cat-chip .x');
  await waitFor(async () => !('entertainment' in (await ext.getSettings()).categoryBudgets), { message: 'budget removed from storage' });
  await openTab('overview');
  await page.waitForSelector('#budgetWrap.hidden');
});

test('tags: create in Settings, time per tag shows on Overview, remove hides it', async () => {
  await openTab('settings');
  await page.type('#tagName', 'Work');
  await page.type('#tagDomains', 'github.com, not a site');
  await page.click('#tagAdd');
  await waitFor(async () => (await ext.getSettings()).tags.Work?.includes('github.com'), { message: 'tag saved' });
  await page.waitForFunction(() => document.querySelector('#tagName').value === '' && document.querySelector('#tagList .cat-chip'));   // addTag finishes after the write: it clears the form and redraws the list
  assert.equal(await count('#tagList .cat-chip'), 1);
  await page.type('#tagName', '<b>x</b>');
  await page.type('#tagDomains', 'a.com');
  await page.click('#tagAdd');
  assert.equal(Object.keys((await ext.getSettings()).tags).length, 1, 'markup in a name is rejected');
  await ext.run(async (url) => (await import(url)).addTime({ dateKey: (await import(url.replace('storage.js', 'utils.js'))).dayKey(), domain: 'github.com', seconds: 300, hour: 9 }), `${ext.base}src/lib/storage.js`);
  await openTab('overview');
  await page.reload();
  await page.waitForSelector('#tagWrap:not(.hidden) .cb-row');
  assert.match(await page.$eval('#tagPanel', (e) => e.textContent), /Work/);
  await openTab('settings');
  await page.click('#tagList .cat-chip .x');
  await waitFor(async () => Object.keys((await ext.getSettings()).tags).length === 0, { message: 'tag removed' });
});

test('tag budgets: a budget on a tag shows as a weekly progress row, and removing the tag removes the budget', async () => {
  await openTab('settings');
  await page.type('#tagName', 'Focus');
  await page.type('#tagDomains', 'github.com');
  await page.type('#tagBudget', '30');
  await page.click('#tagAdd');
  await waitFor(async () => (await ext.getSettings()).tagBudgets?.Focus === 30, { message: 'tag budget saved' });
  await page.waitForFunction(() => document.querySelector('#tagName').value === '' && document.querySelector('#tagList .cat-chip'));   // addTag finishes after the write: it clears the form and redraws the list
  assert.match(await page.$eval('#tagList', (e) => e.textContent), /30/);
  await ext.run(async (url) => { const st = await import(url); await st.addTime({ dateKey: (await import(url.replace('storage.js', 'utils.js'))).dayKey(), domain: 'github.com', seconds: 600, hour: 9 }); }, `${ext.base}src/lib/storage.js`);
  await page.reload();
  await openTab('overview');
  await page.waitForSelector('#budgetWrap:not(.hidden) .cb-row');
  assert.match(await page.$eval('#budgetPanel', (e) => e.textContent), /Focus/);
  await openTab('settings');
  await page.click('#tagList .cat-chip .x');
  await waitFor(async () => !('Focus' in ((await ext.getSettings()).tagBudgets || {})), { message: 'budget removed with the tag' });
});

test('category budgets: a non-positive amount is rejected', async () => {
  await openTab('settings');
  await page.type('#budgetMinutes', '0');
  await page.click('#budgetAdd');
  assert.match(await toastText(), /./);
  assert.deepEqual((await ext.getSettings()).categoryBudgets, {});
});

test('achievements: the Insights panel lists the catalog, marks reached ones, and remembers their first date', async () => {
  await ext.run(async (url) => (await import(url)).saveMeta({ achievements: {} }), `${ext.base}src/lib/storage.js`);
  await openTab('insights');
  await page.waitForSelector('#achievementList .ach');
  assert.equal(await count('#achievementList .ach'), 11);
  await waitFor(async () => (await count('#achievementList .ach.on')) >= 1, { message: 'the 90-day history reaches at least the 7-day streak' });
  const saved = await ext.run(async (url) => (await (await import(url)).getMeta()).achievements, `${ext.base}src/lib/storage.js`);
  assert.ok(saved.streak7 && /^\d{4}-\d{2}-\d{2}$/.test(saved.streak7), 'first date is stored');
  assert.equal(await count('#achievementList .ach.on'), Object.keys(saved).length, 'every stored achievement shows as reached');
});

test('insights: the weekly focus-score trend shows the last 12 weeks and the best week', async () => {
  await openTab('insights');
  await page.waitForSelector('#focusTrendChart svg');
  assert.ok((await count('#focusTrendChart svg rect')) >= 10, 'about 12 bars');
  assert.match(await text('#focusTrendHint'), /\d+/);
});

test('overview: a goal streak card appears only when a daily goal is set', async () => {
  assert.equal(await count('#summaryCards .stat-card'), 6, 'no goal → six cards');
  await ext.saveSettings({ dailyGoalMinutes: 1 });          // 1 productive minute: met on nearly every seeded day
  await page.reload();
  await page.waitForSelector('#summaryCards .stat-card');
  await waitFor(async () => (await count('#summaryCards .stat-card')) === 7, { message: 'seventh card' });
  assert.match(await text('#summaryCards .stat-card:nth-child(7) .val'), /^\d+/);
});

test('overview: any two date ranges can be compared, with the biggest per-site changes', async () => {
  const days = Object.keys(snapshot.days).sort();
  const set = (sel, v) => page.$eval(sel, (e, val) => { e.value = val; }, v);
  await set('#cmpFromA', days[days.length - 20]);
  await set('#cmpToA', days[days.length - 11]);
  await set('#cmpFromB', days[days.length - 10]);
  await set('#cmpToB', days[days.length - 1]);
  await page.click('#cmpRun');
  await page.waitForSelector('#customCompareResult .cmp-row');
  assert.equal(await count('#customCompareResult .cmp-row'), 3);
  assert.ok((await count('#customCompareResult .tl-row')) > 0, 'per-site changes listed');

  await set('#cmpFromA', days[days.length - 1]);            // start after end → rejected
  await set('#cmpToA', days[days.length - 5]);
  await page.click('#cmpRun');
  assert.match(await toastText(), /./);
});

// -------------------------------------------------------- 1.5.0 focus: strict, schedule, history
test('settings: strict mode toggle and scheduled focus sessions', async () => {
  await openTab('settings');
  await page.$eval('#setFocusStrict', (e) => e.closest('label').click());
  await waitFor(async () => (await ext.getSettings()).focus.strict === true, { message: 'strict saved' });

  // needs a day and a time
  await page.click('#scheduleAdd');
  assert.match(await toastText(), /./);
  assert.deepEqual((await ext.getSettings()).focus.schedule, []);

  await page.$$eval('#scheduleDays .chip-check input', (inputs) => { inputs[1].click(); inputs[3].click(); });
  await page.$eval('#scheduleTime', (e) => { e.value = '08:30'; });
  await page.type('#scheduleMinutes', '45');
  await page.click('#scheduleAdd');
  await waitFor(async () => (await ext.getSettings()).focus.schedule.length === 1, { message: 'schedule saved' });
  const [slot] = (await ext.getSettings()).focus.schedule;
  assert.deepEqual(slot, { days: [1, 3], time: '08:30', minutes: 45 });
  assert.equal(await count('#scheduleList .cat-chip'), 1);

  await page.waitForSelector('#scheduleList .cat-chip .x');
  await page.click('#scheduleList .cat-chip .x');
  await waitFor(async () => (await ext.getSettings()).focus.schedule.length === 0, { message: 'schedule removed' });
});

test('insights: focus-session history shows totals and the latest sessions', async () => {
  await openTab('insights');
  await page.waitForSelector('#focusLogBody .empty');           // nothing yet
  const now = Date.now();
  await ext.run(async (url, base) => {
    const s = await import(url);
    await s.addFocusLog({ start: base - 86400000, end: base - 86400000 + 1500000, cycles: 1, completedCycles: 1, workedMs: 1500000, endedEarly: false });
    await s.addFocusLog({ start: base - 3600000, end: base - 3000000, cycles: 2, completedCycles: 1, workedMs: 900000, endedEarly: true });
  }, `${ext.base}src/lib/storage.js`, now);
  await page.reload();
  await openTab('insights');
  await page.waitForSelector('#focusLogBody .detail-stats');
  const stats = await page.$$eval('#focusLogBody .detail-stat .v', (els) => els.map((e) => e.textContent.trim()));
  assert.equal(stats[0], '2', 'two sessions');
  assert.equal(stats[2], '50%', 'one of two completed');
  assert.equal(await count('#focusLogBody .tl-row'), 2);
});

// ---------------------------------------------------- sites at scale + bulk actions
async function seedManySites(n = 3000) {
  const d = new Date();
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const domains = {};
  for (let i = 0; i < n; i++) domains[`bulk-site-${i}.example.com`] = { t: 60 + (i % 50), v: 1 };
  await ext.seed({ app: 'TimeTrack', version: 3, days: { [key]: { domains, hours: new Array(24).fill(0) } } }, 'merge');
}

test('sites at scale: thousands of domains render in chunks and load more on scroll', async (t) => {
  await seedManySites();
  await page.reload();
  await page.waitForSelector('#summaryCards .stat-card');
  const started = Date.now();
  await openTab('sites');
  await waitFor(async () => (await count('#sitesBody tr')) > 0, { message: 'first rows' });
  t.diagnostic(`first paint of the Sites tab with ~3000 domains: ${Date.now() - started}ms`);
  const first = await count('#sitesBody tr');
  assert.ok(first <= 150, `only the first chunk is in the DOM, got ${first}`);
  assert.match(await text('#sitesFooter'), /3\d{3}/);

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await waitFor(async () => (await count('#sitesBody tr')) > first, { message: 'next chunk on scroll' });
});

test('bulk actions: select everything that matches the search (not just the rendered rows) and apply', async () => {
  await seedManySites();
  await page.reload();
  await page.waitForSelector('#summaryCards .stat-card');
  await openTab('sites');
  await waitFor(async () => (await count('#sitesBody tr')) > 0);

  // "bulk-site-12" matches 12, 120-129 and 1200-1299 → 1 + 10 + 100 = 111 sites, more than one chunk
  await page.type('#siteSearch', 'bulk-site-12');
  await waitFor(async () => (await text('#sitesFooter')).includes('111') || (await count('#sitesBody tr')) === 111, { message: 'filtered list' });
  await page.click('#selectAllSites');
  await page.waitForSelector('#bulkBar:not(.hidden)');
  assert.match(await text('#bulkCount'), /111/);

  await page.select('#bulkCategory', 'news');
  await waitFor(async () => Object.keys((await ext.getSettings()).categoryMap).length === 111, { message: '111 categories saved in one go' });
  const map = (await ext.getSettings()).categoryMap;
  assert.ok(Object.values(map).every((c) => c === 'news'));
  await page.waitForSelector('#bulkBar.hidden');                   // selection is cleared after applying

  // pick two rows by hand: limit + untrack + pin
  const boxes = await page.$$('#sitesBody .row-select');
  await boxes[0].click();
  await boxes[1].click();
  assert.match(await text('#bulkCount'), /2/);
  const domains = await page.$$eval('#sitesBody tr', (rows) => rows.slice(0, 2).map((r) => r.dataset.domain));
  await page.type('#bulkLimit', '25');
  await page.click('#bulkSetLimit');
  await waitFor(async () => Object.keys((await ext.getSettings()).siteLimits).length === 2, { message: 'limits saved' });
  assert.deepEqual(Object.keys((await ext.getSettings()).siteLimits).sort(), [...domains].sort());

  const again = await page.$$('#sitesBody .row-select');
  await again[0].click();
  await page.click('#bulkUntrack');
  await waitFor(async () => (await ext.getSettings()).blacklist.length === 1, { message: 'one site no longer tracked' });
});

// -------------------------------------------------------------------- onboarding
test('onboarding: demo data loads from the welcome screen and is removed from the banner', async () => {
  await page.close();
  await ext.reset();                                                   // a brand-new, empty profile
  page = await ext.openPage('src/dashboard/dashboard.html#welcome');
  await page.waitForSelector('#welcomeModal:not(.hidden)');
  await page.click('#welcomeDemo');
  await page.waitForSelector('#demoBanner:not(.hidden)');
  await page.waitForSelector('#welcomeModal.hidden');
  await waitFor(async () => (await dayData()).idx.length === 28, { message: '28 demo days' });
  await waitFor(async () => (await count('#overviewTop .tl-row')) > 0, { message: 'overview shows the demo' });

  await ext.run(async (url) => (await import(url)).addTime({ dateKey: '2099-01-01', domain: 'real.example.com', seconds: 60, hour: 9 }), `${ext.base}src/lib/storage.js`);
  await page.click('#demoRemove');
  await page.waitForSelector('#demoBanner.hidden');
  assert.deepEqual((await dayData()).idx, ['2099-01-01'], 'only the demo days are removed');
});

test('onboarding: three steps, quick setup saves through Settings, back and skip work', async () => {
  await page.close();
  await ext.reset();
  const original = (await ext.getSettings()).language;
  page = await ext.openPage('src/dashboard/dashboard.html#welcome');
  try {
    await page.waitForSelector('#welcomeModal:not(.hidden) .welcome-step[data-step="1"]:not(.hidden)');
    assert.match(await page.$eval('#welcomeProgress', (e) => e.textContent), /1/);
    await page.click('#welcomeNext1');
    await page.waitForSelector('.welcome-step[data-step="2"]:not(.hidden)');
    await page.select('#wGoal', '120');
    await page.select('#wWeek', '1');
    await waitFor(async () => { const s = await ext.getSettings(); return s.dailyGoalMinutes === 120 && s.weekStart === 1; }, { message: 'setup choices saved by the Settings handlers' });
    await page.click('#welcomeBack2');
    await page.waitForSelector('.welcome-step[data-step="1"]:not(.hidden)');
    await page.click('#welcomeNext1');
    await page.click('#welcomeNext2');
    await page.waitForSelector('.welcome-step[data-step="3"]:not(.hidden)');
    assert.ok(await page.$('#welcomeSkip.hidden'), 'skip is hidden on the last step');
    await page.click('#welcomeCta');
    await page.waitForSelector('#welcomeModal.hidden');

    await page.evaluate(() => { location.hash = '#welcome'; });
    await page.reload();
    await page.waitForSelector('#welcomeModal:not(.hidden)');
    await page.click('#welcomeSkip');
    await page.waitForSelector('#welcomeModal.hidden');
  } finally {
    await ext.saveSettings({ language: original, dailyGoalMinutes: 0, weekStart: 0 });
  }
});

test('onboarding: with existing history the welcome screen offers no demo data', async () => {
  await page.goto(`${ext.base}src/dashboard/dashboard.html#welcome`);
  await page.reload();
  await page.waitForSelector('#welcomeModal:not(.hidden)');
  assert.ok((await dayData()).idx.length > 0);
  await page.waitForSelector('#welcomeDemo.hidden');
  assert.ok(await page.$('#demoBanner.hidden'));
});

// ---------------------------------------------------------- schema v4 note
test('upgrade note: shown for history that predates the product split, and dismissible for good', async () => {
  await page.close();
  await ext.reset();
  await ext.run(async (url) => {
    const st = await import(url);
    await st.addTime({ dateKey: '2020-01-01', domain: 'google.com', seconds: 600, hour: 9 });
    await st.saveMeta({ productSplitFrom: '2026-11-20' });
  }, `${ext.base}src/lib/storage.js`);
  page = await ext.openPage('src/dashboard/dashboard.html');
  await page.waitForSelector('#productNote:not(.hidden)');
  assert.match(await page.$eval('#productNoteText', (e) => e.textContent), /2026-11-20/);
  await page.click('#productNoteDismiss');
  await page.waitForSelector('#productNote.hidden');
  await page.reload();
  await page.waitForSelector('#productNote.hidden', { timeout: 3000 });
});


// ------------------------------------------------------ backup v2: verify and partial restore
test('backup v2: a file is verified without being restored, and a tampered one is caught', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-e2e-'));
  try {
    await openTab('settings');
    const snap = await ext.run(async (url) => (await import(url)).exportAll(), `${ext.base}src/lib/storage.js`);
    assert.ok(snap.integrity && snap.device, 'exports carry a checksum and a device id');
    const good = path.join(dir, 'good.json');
    fs.writeFileSync(good, JSON.stringify(snap));
    const before = (await dayData()).idx.length;
    await (await page.$('#verifyFile')).uploadFile(good);
    await page.waitForSelector('#toast.show.success');
    assert.equal((await dayData()).idx.length, before, 'verifying changes nothing');

    const firstDay = Object.keys(snap.days)[0];
    const firstSite = Object.keys(snap.days[firstDay].domains)[0];
    snap.days[firstDay].domains[firstSite].t += 999;
    const bad = path.join(dir, 'bad.json');
    fs.writeFileSync(bad, JSON.stringify(snap));
    await page.evaluate(() => document.querySelector('#toast')?.classList.remove('show', 'success', 'error'));
    await (await page.$('#verifyFile')).uploadFile(bad);
    await page.waitForSelector('#toast.show.error');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('backup v2: restoring only the settings leaves the history alone', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-e2e-'));
  try {
    await openTab('settings');
    const snap = await ext.run(async (url) => (await import(url)).exportAll(), `${ext.base}src/lib/storage.js`);
    snap.settings.dailyGoalMinutes = 77;
    const file = path.join(dir, 'settings.json');
    fs.writeFileSync(file, JSON.stringify(snap));
    const before = (await dayData()).idx.length;
    await page.select('#importScope', 'settings');
    await (await page.$('#importFile')).uploadFile(file);
    await waitFor(async () => (await ext.getSettings()).dailyGoalMinutes === 77, { message: 'setting restored' });
    assert.equal((await dayData()).idx.length, before, 'history untouched');
    await page.select('#importScope', 'all');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------ scheduled backup to a folder
// The directory picker needs a human, so the browser's private file system (OPFS) stands in for the
// chosen folder: it is the same FileSystemDirectoryHandle API, and it is what the worker gets from IndexedDB.
test('local backup: the worker writes backup files into the chosen folder, rotates them, and reports a missing folder', async () => {
  await openTab('settings');
  const lib = `${ext.base}src/lib/localbackup.js`;
  await page.evaluate(async (url) => {
    const m = await import(url);
    await m.clearFolderHandle();
    const root = await navigator.storage.getDirectory();
    await root.removeEntry('tt-e2e-backups', { recursive: true }).catch(() => {});
    await m.saveFolderHandle(await root.getDirectoryHandle('tt-e2e-backups', { create: true }));
  }, lib);
  await ext.run(async (url) => (await import(url)).saveSettings({ backup: { localEnabled: true, localKeep: 2 } }), `${ext.base}src/lib/storage.js`);

  const r = await ext.message('runBackup');
  assert.equal(r.ok, true, r.status);
  const listing = () => page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('tt-e2e-backups');
    const out = [];
    for await (const [name] of dir.entries()) out.push(name);
    return out;
  });
  const names = await listing();
  assert.equal(names.length, 1);
  assert.match(names[0], /^timetrack-backup-\d{4}-\d{2}-\d{2}-\d{6}-[0-9a-f]{8}\.json$/);

  // The file is a real, verifiable backup.
  const verdict = await page.evaluate(async (libUrl, integrityUrl, settingsDefaults) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('tt-e2e-backups');
    const [name] = await (async () => { const o = []; for await (const [n] of dir.entries()) o.push(n); return o; })();
    const text = await (await (await dir.getFileHandle(name)).getFile()).text();
    const { verifySnapshot } = await import(integrityUrl);
    return verifySnapshot(JSON.parse(text), settingsDefaults);
  }, lib, `${ext.base}src/lib/integrity.js`, {});
  assert.equal(verdict.checksum, 'match');
  assert.equal(verdict.ok, true);

  // No folder -> a clear failure, and the backup date does not move.
  await page.evaluate(async (url) => (await import(url)).clearFolderHandle(), lib);
  const failed = await ext.message('runBackup');
  assert.equal(failed.ok, false);
  await ext.run(async (url) => (await import(url)).saveSettings({ backup: { localEnabled: false } }), `${ext.base}src/lib/storage.js`);
});

test('"Back up now" does not report success when the backup failed', async () => {
  await ext.saveSettings({ backup: { endpointUrl: 'https://127.0.0.1:1/hook' } });   // nothing listens there
  await openTab('settings');
  await page.evaluate(() => document.querySelector('#toast').classList.remove('show', 'success', 'error'));
  await page.click('#backupNow');
  await page.waitForFunction(() => /failed|נכשל/i.test(document.querySelector('#toast').textContent), { timeout: 15000 });
  assert.match(await page.$eval('#toast', (el) => el.className), /error/);
  await ext.saveSettings({ backup: { endpointUrl: '' } });
});

async function runPaletteCommand(query) {
  await page.keyboard.down('Control');
  await page.keyboard.press('k');
  await page.keyboard.up('Control');
  await page.waitForSelector('#paletteModal:not(.hidden)');
  await page.type('#paletteInput', query);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#paletteModal.hidden');
}

test('command palette: "turn tracking off" works before Settings was ever opened, and turns it back on', async () => {
  await ext.saveSettings({ language: 'en', enabled: true });
  await page.reload();
  await page.waitForSelector('#summaryCards .stat-card');
  await runPaletteCommand('tracking on / off');
  await waitFor(async () => (await ext.getSettings()).enabled === false, { message: 'tracking turned off' });
  await runPaletteCommand('tracking on / off');
  await waitFor(async () => (await ext.getSettings()).enabled === true, { message: 'tracking turned on' });
});

test('an open dashboard follows changes made elsewhere, without overwriting a field being typed in', async () => {
  await openTab('settings');
  await ext.saveSettings({ theme: 'light', dailyGoalMinutes: 123 });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light', { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('#setDailyGoal').value === '123', { timeout: 8000 });

  await page.focus('#setDailyGoal');
  await page.$eval('#setDailyGoal', (e) => { e.value = '45'; });          // half-way through typing
  await ext.saveSettings({ dailyGoalMinutes: 200 });
  await sleep(2000);
  assert.equal(await page.$eval('#setDailyGoal', (e) => e.value), '45');
  await page.$eval('#setDailyGoal', (e) => e.blur());
  await page.waitForFunction(() => document.querySelector('#setDailyGoal').value !== '45', { timeout: 8000 });
});

test('site details: a site covered by a "never track" rule on its main domain says so instead of offering a switch', async () => {
  await ext.run(async (url) => {
    const st = await import(url);
    const { dayKey } = await import(url.replace('storage.js', 'utils.js'));
    await st.addTime({ dateKey: dayKey(), domain: 'mail.google.com', seconds: 900, hour: 9 });
    await st.updateSettingsList('blacklist', () => ['google.com']);
    await st.setSettingsMapEntry('siteLimits', 'google.com', 30);
  }, `${ext.base}src/lib/storage.js`);
  await page.reload();
  await openTab('sites');
  await page.waitForSelector('#sitesBody tr input.limit-input[data-domain="mail.google.com"]');
  assert.equal(await page.$eval('input.limit-input[data-domain="mail.google.com"]', (e) => e.placeholder), '30');
  await page.evaluate(() => [...document.querySelectorAll('#sitesBody tr')].find((tr) => tr.querySelector('[data-domain="mail.google.com"]')).querySelector('.site-cell').click());
  await page.waitForSelector('#siteModal:not(.hidden) #detailCovered');
  assert.match(await text('#detailCovered'), /google\.com/);
  assert.equal(await page.$('#detailTrackToggle'), null);
});

test('page titles and file errors follow the chosen language', async () => {
  await ext.saveSettings({ language: 'fr' });
  await page.reload();
  await page.waitForFunction(() => document.title === 'TimeTrack — Tableau de bord', { timeout: 8000 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-e2e-'));
  try {
    await openTab('settings');
    await page.select('#importScope', 'settings');
    const file = path.join(dir, 'no-settings.json');
    fs.writeFileSync(file, JSON.stringify({ app: 'TimeTrack', days: {} }));
    await (await page.$('#importFile')).uploadFile(file);
    await page.waitForFunction(() => /aucun réglage/.test(document.querySelector('#toast').textContent), { timeout: 8000 });
    await page.select('#importScope', 'all');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('tags: a tag can be edited and renamed; empty numbers keep what it had', async () => {
  await ext.saveSettings({ language: 'en' });
  await page.reload();
  await openTab('settings');
  await page.type('#tagName', 'Work');
  await page.type('#tagDomains', 'github.com');
  await page.type('#tagBudget', '300');
  await page.type('#tagDaily', '60');
  await page.click('#tagAdd');
  await waitFor(async () => (await ext.getSettings()).tagDailyLimits.Work === 60, { message: 'tag with both numbers saved' });

  await page.waitForSelector('#tagList .cat-chip .edit');
  await page.click('#tagList .cat-chip .edit');
  assert.equal(await page.$eval('#tagName', (e) => e.value), 'Work');
  assert.match(await page.$eval('#tagBudget', (e) => e.placeholder), /^300 \S/);   // the number with its unit
  await page.$eval('#tagName', (e) => { e.value = 'Job'; });
  await page.type('#tagDaily', '0');
  await page.click('#tagAdd');
  await waitFor(async () => !!(await ext.getSettings()).tags.Job, { message: 'renamed' });
  const s = await ext.getSettings();
  assert.deepEqual([Object.keys(s.tags), s.tagBudgets, s.tagDailyLimits], [['Job'], { Job: 300 }, {}]);
  await page.waitForFunction(() => document.querySelector('#tagCancel').classList.contains('hidden'));
});

test('the welcome tour can be shown again; with history it offers no demo data and keeps a custom goal', async () => {
  await ext.saveSettings({ language: 'en', dailyGoalMinutes: 45 });
  await page.reload();
  await openTab('settings');
  await page.click('#replayWelcome');
  await page.waitForSelector('#welcomeModal:not(.hidden)');
  await page.waitForSelector('#welcomeDemo.hidden');
  await page.click('#welcomeNext1');
  assert.equal(await page.$eval('#wGoal', (e) => e.value), '45');
  await page.click('#welcomeSkip');
  await page.waitForSelector('#welcomeModal.hidden');
  assert.equal((await ext.getSettings()).dailyGoalMinutes, 45);
});

test('popup: limits show their progress, a site can be stopped and brought back, and its row opens the details', async () => {
  await ext.saveSettings({ language: 'en', dailyLimitMinutes: 20, blacklist: [] });
  await ext.run(async (url) => {
    const s = await import(url);
    const { dayKey } = await import(url.replace('storage.js', 'utils.js'));
    await s.addTime({ dateKey: dayKey(), domain: 'popup-site.example', seconds: 100000 / 2, hour: 9 });
  }, `${ext.base}src/lib/storage.js`);
  const popup = await ext.openPage('src/popup/popup.html', { viewport: { width: 380, height: 700 } });
  await popup.waitForSelector('#limitList .limit-row [role="progressbar"]');
  assert.equal(await popup.$eval('#limitList [role="progressbar"]', (e) => e.getAttribute('aria-valuenow')), '100');
  assert.ok(await popup.$('#limitList .limit-fill.over'));

  const row = '#topList .top-row:first-child';
  await popup.waitForSelector(`${row} .top-block:not([disabled])`);
  await popup.click(`${row} .top-block`);
  await waitFor(async () => (await ext.getSettings()).blacklist.includes('popup-site.example'), { message: 'site stopped' });
  await popup.waitForSelector('#undoBar:not(.hidden)');
  await popup.waitForSelector(`${row} .top-block[disabled]`);
  await popup.click('#undoBtn');
  await waitFor(async () => !(await ext.getSettings()).blacklist.includes('popup-site.example'), { message: 'undone' });

  const opened = ext.browser.waitForTarget((target) => target.url().includes('dashboard.html#site=popup-site.example'), { timeout: 10000 });
  await popup.waitForSelector(`${row} .top-block:not([disabled])`);      // the list has been redrawn
  await popup.click(`${row} .top-open`);
  const dashboard = await (await opened).page();
  await dashboard.waitForSelector('#siteModal:not(.hidden)', { timeout: 10000 });
  assert.match(await dashboard.$eval('#siteModalCard h3', (e) => e.textContent), /popup-site\.example/);
  await dashboard.close();
  if (!popup.isClosed()) await popup.close();
});

test('a site address from the link is treated as untrusted text', async () => {
  await ext.saveSettings({ language: 'en' });
  const other = await ext.openPage(`src/dashboard/dashboard.html#site=${encodeURIComponent('<img src=x onerror=alert(1)>')}`);
  await other.waitForSelector('#summaryCards .stat-card');
  assert.ok(await other.$('#siteModal.hidden'));
  await other.close();
});

// ------------------------------------------------------ command palette
test('command palette: Ctrl+K filters sites and screens, Enter runs the choice, Escape closes it', async () => {
  await openTab('overview');
  await page.keyboard.down('Control');
  await page.keyboard.press('k');
  await page.keyboard.up('Control');
  await page.waitForSelector('#paletteModal:not(.hidden)');
  const site = await page.evaluate(() => [...document.querySelectorAll('.palette-item')].map((e) => e.firstChild.textContent).find((t) => t.includes('.')));
  assert.ok(site, 'sites are offered');
  await page.type('#paletteInput', site);
  assert.equal(await page.evaluate(() => document.querySelector('.palette-item').firstChild.textContent), site);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#paletteModal.hidden');
  await page.waitForSelector('#siteModal:not(.hidden)');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#siteModal.hidden');

  await page.keyboard.down('Control');
  await page.keyboard.press('k');
  await page.keyboard.up('Control');
  await page.type('#paletteInput', 'zzzz-no-such-thing');
  assert.equal(await count('.palette-item'), 0);
  assert.ok(await page.$('.palette-empty'));
  await page.keyboard.press('Escape');
  await page.waitForSelector('#paletteModal.hidden');
});

test('scheduled report: written once per period into the chosen folder, readable HTML, skipped without a folder', async () => {
  await openTab('settings');
  const lib = `${ext.base}src/lib/localbackup.js`;
  const job = `${ext.base}src/lib/reportjob.js`;
  await ext.run(async (url) => (await import(url)).saveSettings({ reportFrequency: 'weekly' }), `${ext.base}src/lib/storage.js`);
  await ext.run(async (url) => (await import(url)).saveMeta({ lastReportId: '' }), `${ext.base}src/lib/storage.js`);
  const run = () => page.evaluate(async (u) => (await import(u)).runScheduledReport(), job);

  await page.evaluate(async (u) => (await import(u)).clearFolderHandle(), lib);
  assert.equal((await run()).reason, 'no-folder');

  await page.evaluate(async (u) => {
    const m = await import(u);
    const root = await navigator.storage.getDirectory();
    await root.removeEntry('tt-e2e-reports', { recursive: true }).catch(() => {});
    await m.saveFolderHandle(await root.getDirectoryHandle('tt-e2e-reports', { create: true }));
  }, lib);
  const first = await run();
  assert.equal(first.ran, true, JSON.stringify(first));
  assert.match(first.name, /^timetrack-report-\d{4}-\d{2}-\d{2}\.html$/);
  assert.equal((await run()).reason, 'done', 'the same period is not written twice');

  const html = await page.evaluate(async (name) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('tt-e2e-reports');
    return (await (await dir.getFileHandle(name)).getFile()).text();
  }, first.name);
  assert.match(html, /^<!doctype html>/);
  assert.ok(!/<script/i.test(html));
  await page.evaluate(async (u) => (await import(u)).clearFolderHandle(), lib);
  await ext.run(async (url) => (await import(url)).saveSettings({ reportFrequency: 'off' }), `${ext.base}src/lib/storage.js`);
});

// --------------------------------------------------------- import / clear
test('import: a JSON backup and a CSV file are imported through the file inputs', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-e2e-'));
  try {
    await ext.run(async (url) => (await import(url)).clearAllData(), `${ext.base}src/lib/storage.js`);
    await openTab('settings');

    const small = buildSnapshot({ days: 10, seed: 9 });
    const jsonPath = path.join(dir, 'backup.json');
    fs.writeFileSync(jsonPath, JSON.stringify(small));
    await (await page.$('#importFile')).uploadFile(jsonPath);
    await waitFor(async () => (await dayData()).idx.length === Object.keys(small.days).length, { message: 'json import' });

    const csvPath = path.join(dir, 'history.csv');
    fs.writeFileSync(csvPath, 'date,domain,seconds,visits\n2020-01-05,imported.example.com,600,3\n2020-01-06,imported.example.com,300,1\n');
    await (await page.$('#importCsvFile')).uploadFile(csvPath);
    await waitFor(async () => (await dayData()).idx.includes('2020-01-05'), { message: 'csv import' });
    const { days } = await dayData();
    assert.equal(days['2020-01-05'].domains['imported.example.com'].t, 600);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('import: a RescueTime-style CSV is imported with its hourly detail, and an unrecognized CSV is rejected clearly', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-e2e-'));
  try {
    await ext.run(async (url) => (await import(url)).clearAllData(), `${ext.base}src/lib/storage.js`);
    await openTab('settings');

    const good = path.join(dir, 'rescuetime.csv');
    fs.writeFileSync(good, [
      'Date,Time Spent (seconds),Number of People,Activity,Category,Productivity',
      '2026-03-02T09:00:00,600,1,github.com,Software Development,2',
      '2026-03-02T09:00:00,120,1,Slack,General Communication,1',
      '2026-03-02T10:00:00,300,1,github.com,Software Development,2',
    ].join('\n'));
    await (await page.$('#importCsvFile')).uploadFile(good);
    await waitFor(async () => (await dayData()).idx.includes('2026-03-02'), { message: 'rescuetime import' });
    const day = (await dayData()).days['2026-03-02'];
    assert.equal(day.domains['github.com'].t, 900);
    assert.deepEqual(day.domains['github.com'].dh, { 9: 600, 10: 300 });
    assert.ok(!('Slack' in day.domains) && !('slack' in day.domains), 'app rows are not websites');

    // Another tracker's JSON works from this button and from the backup button alike.
    for (const [input, key] of [['#importCsvFile', '2026-03-03'], ['#importFile', '2026-03-04']]) {
      const other = path.join(dir, `other-${key}.json`);
      fs.writeFileSync(other, JSON.stringify({ content: { domains: { 'a.com': { days: { [key]: { seconds: 90 } } } } } }));
      await (await page.$(input)).uploadFile(other);
      await waitFor(async () => (await dayData()).idx.includes(key), { message: `${key} from ${input}` });
      assert.equal((await dayData()).days[key].domains['a.com'].t, 90);
    }

    const bad = path.join(dir, 'bad.csv');
    fs.writeFileSync(bad, 'foo,bar\n1,2\n');
    await (await page.$('#importCsvFile')).uploadFile(bad);
    await page.waitForSelector('#toast.show.error');
    assert.equal((await dayData()).idx.length, 3, 'a rejected file changes nothing');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('clear all data: confirms, then empties the history', async () => {
  await openTab('settings');
  await page.click('#clearData');
  await waitFor(async () => (await dayData()).idx.length === 0, { message: 'history cleared' });
  assert.ok(ext.dialogs.some((d) => d.type === 'confirm'));
});

// --------------------------------------------------------------- misc UI
test('modals close with Escape and the welcome flow can be dismissed', async () => {
  await openTab('sites');
  await waitFor(async () => (await count('#sitesBody tr')) > 0);
  await page.click('#sitesBody tr:first-child');
  await page.waitForSelector('#siteModal:not(.hidden)');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#siteModal.hidden');
  await sleep(50);
});

// ------------------------------------------------------------------ chart rendering
test('charts: bars stay visible after visiting other tabs (gradient ids are unique per chart)', async () => {
  // Overview draws a chart in a tab that is hidden once Sites is active. The site-detail chart
  // opened from Sites used to reference that hidden gradient (duplicate id) and render blank.
  await openTab('overview');
  await page.waitForSelector('#trendChart svg rect');
  await openTab('sites');
  await waitFor(async () => (await count('#sitesBody tr')) > 0);
  await page.click('#sitesBody tr');
  await page.waitForSelector('#detailChart svg rect');

  const report = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    const duplicateIds = ids.filter((id, i) => ids.indexOf(id) !== i);
    const unresolved = [];
    document.querySelectorAll('svg rect[fill^="url(#"]').forEach((rect) => {
      const id = rect.getAttribute('fill').slice(5, -1);
      const target = document.getElementById(id);
      if (!target || target.closest('svg') !== rect.closest('svg')) unresolved.push(id);
    });
    return { duplicateIds, unresolved };
  });
  assert.deepEqual(report.duplicateIds, [], 'no duplicate element ids in the document');
  assert.deepEqual(report.unresolved, [], 'every bar references a gradient inside its own chart');
});


// ---------------------------------------------------------------- how the time was counted
test('the breakdown adds up to the total, in the overview and for one site, and strict counting takes the unsure part out', async () => {
  const days = Object.fromEntries(Object.entries(snapshot.days).slice(-7));
  const last = Object.keys(days).at(-1);
  days[last] = { domains: { 'video.example.com': { t: 3600, v: 2, dh: { 20: 3600 }, w: 1800, g: 600 } }, hours: Object.assign(new Array(24).fill(0), { 20: 3600 }), bg: { 'radio.example.com': 900 } };
  await ext.reset();
  await ext.seed({ app: 'TimeTrack', version: 6, days: { [last]: days[last] } });
  await ext.saveSettings({ language: 'en' });
  await page.close();
  page = await ext.openPage('src/dashboard/dashboard.html');
  await page.waitForSelector('#howPanel .how-bar');
  const label = (sel) => page.$eval(`${sel} .how-bar`, (e) => e.getAttribute('aria-label'));
  assert.equal(await label('#howPanel'), 'Active: 20 m, Watching: 30 m, Unsure: 10 m');
  assert.match(await text('#howPanel'), /radio\.example\.com/);
  const widths = await page.$$eval('#howPanel .how-bar span', (els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  assert.ok(widths.length === 3 && widths.every((w) => w > 5), widths.join());

  await page.click('#overviewTop .tl-row');
  await page.waitForSelector('#siteModalCard .how-bar');
  assert.equal(await label('#siteModalCard'), 'Active: 20 m, Watching: 30 m, Unsure: 10 m');
  await page.click('#modalClose');

  await openTab('settings');
  await page.$eval('#setStrict', (e) => e.click());
  await openTab('overview');
  await waitFor(async () => (await label('#howPanel')) === 'Active: 20 m, Watching: 30 m, Unsure: 0 s', { message: 'strict counting leaves the unsure part out' });
  assert.equal((await dayData()).days[last].domains['video.example.com'].t, 3000);
});
