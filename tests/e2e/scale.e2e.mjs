// How does the extension behave with years of history? Seeds ~3 years of synthetic
// browsing (see scripts/fixture.mjs) and times the operations a user actually waits
// on. Thresholds are deliberately generous — they catch pathological regressions,
// while the printed numbers are what to compare when deciding on optimisations
// (e.g. whether pre-aggregated rollups are worth their complexity).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, waitFor } from './harness.mjs';
import { buildSnapshot, describe } from '../../scripts/fixture.mjs';

let ext;
let snapshot;
before(async () => {
  ext = await launch();
  snapshot = buildSnapshot({ days: 1095, seed: 7 });
});
after(async () => { await ext?.close(); });

const ms = (n) => `${Math.round(n)}ms`;

test('3 years of history: storage, dashboard and backup stay responsive', async (t) => {
  const info = describe(snapshot);
  t.diagnostic(`fixture: ${info.days} days, ${info.domainDays} domain-day records, ${(info.bytes / 1024).toFixed(0)} KB JSON`);

  // --- import through the extension's own code path
  let t0 = Date.now();
  await ext.seed(snapshot);
  const importMs = Date.now() - t0;

  // --- raw read of the whole history (what 'All' and the all-history Sites toggle do)
  const readMs = await ext.run(async (url) => {
    const s = await import(url);
    const t = performance.now();
    const idx = await s.getIndex();
    await s.getDays(idx);
    return performance.now() - t;
  }, `${ext.base}src/lib/storage.js`);

  const bytes = await ext.run(async () => chrome.storage.local.getBytesInUse(null));

  // --- dashboard: initial paint on the default 7-day range, then the 'All' range
  const page = await ext.openPage('src/dashboard/dashboard.html');
  await page.waitForSelector('#summaryCards .stat-card');

  const html7 = await page.$eval('#summaryCards', (e) => e.innerHTML);
  t0 = Date.now();
  await page.click('#rangePicker [data-range="all"]');
  await waitFor(async () => (await page.$eval('#summaryCards', (e) => e.innerHTML)) !== html7, { timeout: 30000, message: "the 'All' range to render" });
  await page.waitForSelector('#trendChart svg');
  const allRangeMs = Date.now() - t0;

  await page.click('.nav-item[data-tab="sites"]');
  await page.waitForSelector('#tab-sites.active');
  t0 = Date.now();
  await page.click('#siteAllHistory');
  await waitFor(async () => (await page.$$eval('#sitesBody tr', (r) => r.length)) > 20, { timeout: 30000, message: 'all-history sites table' });
  const sitesAllMs = Date.now() - t0;

  await page.click('.nav-item[data-tab="insights"]');
  t0 = Date.now();
  await page.waitForSelector('#tab-insights.active #heatmap svg');
  const insightsMs = Date.now() - t0;

  // --- cloud backup of the full history (trim + chunk + write)
  await ext.saveSettings({ backup: { syncEnabled: true } });
  t0 = Date.now();
  const backup = await ext.message('runBackup');
  const backupMs = Date.now() - t0;

  t.diagnostic([
    `import ${ms(importMs)}`,
    `read-all ${ms(readMs)}`,
    `'All' range paint ${ms(allRangeMs)}`,
    `sites all-history ${ms(sitesAllMs)}`,
    `insights ${ms(insightsMs)}`,
    `cloud backup ${ms(backupMs)} (${backup.status})`,
    `storage ${(bytes / 1024).toFixed(0)} KB`,
  ].join(' · '));

  assert.equal(backup.ok, true, `cloud backup should succeed with 3 years of data: ${backup.status}`);
  assert.ok(allRangeMs < 8000, `'All' range took ${ms(allRangeMs)}`);
  assert.ok(sitesAllMs < 8000, `all-history Sites took ${ms(sitesAllMs)}`);
  assert.ok(readMs < 5000, `reading the full history took ${ms(readMs)}`);
  assert.ok(backupMs < 20000, `cloud backup took ${ms(backupMs)}`);
  assert.deepEqual(ext.errors, []);
  await page.close();
});

test('two other devices with two years each: reading everything combined stays responsive and adds up', async (t) => {
  await ext.reset();
  await ext.seed(snapshot);
  const peers = [buildSnapshot({ days: 730, seed: 11 }), buildSnapshot({ days: 730, seed: 12 })];
  const total = (days) => Object.values(days).reduce((sum, d) => sum + Object.values(d.domains).reduce((a, r) => a + r.t, 0), 0);
  const url = `${ext.base}src/lib/storage.js`;
  await ext.saveSettings({ retentionDays: 0 });

  const applied = await ext.run(async (u, others) => {
    const s = await import(u);
    const started = performance.now();
    let n = 0;
    for (let i = 0; i < others.length; i++) {
      const days = Object.fromEntries(Object.entries(others[i].days).map(([k, d]) => [k, { ...d, seq: 1 }]));
      n += (await s.applyRemote(`peer-${i}-device`, { name: `Peer ${i}`, days })).applied;
    }
    return { n, ms: performance.now() - started };
  }, url, peers);

  const read = await ext.run(async (u) => {
    const s = await import(u);
    const sum = (days) => Object.values(days).reduce((a, d) => a + Object.values(d.domains).reduce((x, r) => x + r.t, 0), 0);
    let started = performance.now();
    const combined = await s.getDays(await s.getIndex());
    const allMs = performance.now() - started;
    const week = (await s.getIndex()).slice(-7);
    started = performance.now();
    await s.getDays(week);
    const weekMs = performance.now() - started;
    return { allMs, weekMs, combined: sum(combined), local: sum(await s.getLocalDays(await s.getLocalIndex())) };
  }, url);

  t.diagnostic(`applied ${applied.n} remote days in ${ms(applied.ms)} · combined read-all ${ms(read.allMs)} · one week ${ms(read.weekMs)}`);
  const everything = total(snapshot.days) + peers.reduce((sum, p) => sum + total(p.days), 0);
  assert.ok(Math.abs(read.local - total(snapshot.days)) < 1, 'local data is untouched');
  // the three histories are independent, so almost nothing in them may be mistaken for a shared record
  assert.ok(read.combined <= everything + 1 && read.combined > everything * 0.995, `combined ${read.combined} of ${everything}`);
  assert.ok(read.allMs < 8000, `reading everything combined took ${ms(read.allMs)}`);
  assert.ok(read.weekMs < 1000, `reading a week took ${ms(read.weekMs)}`);
  assert.deepEqual(ext.errors, []);
});

test('10 years of heavy history: the popup and "All" still open quickly', async (t) => {
  await ext.reset();
  await ext.saveSettings({ language: 'en', retentionDays: 0 });
  await ext.seed(buildSnapshot({ days: 3650, seed: 4, domainsPerDay: [20, 45] }));
  const popup = await ext.openPage('src/popup/popup.html');
  await popup.waitForSelector('#weekChart svg');
  const popupMs = await popup.evaluate(() => performance.now());      // since the page began to load
  const page = await ext.openPage('src/dashboard/dashboard.html');
  await page.waitForSelector('#trendChart svg');
  const allMs = await page.evaluate(async () => {
    const started = performance.now();
    /** @type {any} */ (document.querySelector('#rangePicker [data-range="all"]')).click();
    while (!document.querySelector('#yearWrap:not(.hidden) #yearMap svg')) await new Promise((r) => setTimeout(r, 10));
    return performance.now() - started;
  });
  t.diagnostic(`popup ${ms(popupMs)} · 'All' ${ms(allMs)}`);
  assert.ok(popupMs < 2000, `the popup took ${ms(popupMs)}`);
  assert.ok(allMs < 6000, `'All' took ${ms(allMs)}`);
  assert.deepEqual(ext.errors, []);
});
