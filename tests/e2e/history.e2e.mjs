// A year of history at a glance, and deleting one site's history with undo, in a real browser.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { launch, waitFor } from './harness.mjs';
import { buildSnapshot } from '../../scripts/fixture.mjs';

const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
let ext;
before(async () => {
  ext = await launch();
  await ext.reset();
  await ext.saveSettings({ language: 'en', retentionDays: 0 });
  await ext.seed(buildSnapshot({ days: 500, seed: 3 }));
});
after(async () => { await ext?.close(); });

const violations = async (page, selector) => {
  await page.evaluate(axeSource);
  const r = await page.evaluate((sel) => axe.run(document.querySelector(sel), { resultTypes: ['violations'] }), selector);
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
};

test('a long range is drawn by month, with a map of the last 12 months; a short one stays daily', async () => {
  const page = await ext.openPage('src/dashboard/dashboard.html');
  await page.waitForSelector('#trendChart svg');
  assert.ok(await page.$('#yearWrap.hidden'), 'no year map for a week');
  await page.click('#rangePicker [data-range="365"]');
  await page.waitForSelector('#yearWrap:not(.hidden) #yearMap svg');
  assert.equal(await page.$$eval('#yearMap rect', (r) => r.length), 365);
  assert.match(await page.$eval('#trendHint', (e) => e.textContent), /per month/);
  const fits = await page.$eval('#yearMap', (box) => box.querySelector('svg').getBoundingClientRect().width <= box.getBoundingClientRect().width + 1);
  assert.ok(fits, 'the map fits its panel');
  assert.deepEqual(await violations(page, '#yearWrap'), []);
  assert.equal(await page.$('#summaryCards .delta'), null, '500 days of history cannot be compared with a whole previous year');
  await page.click('#rangePicker [data-range="30"]');
  await page.waitForSelector('#yearWrap.hidden');
  assert.match(await page.$eval('#trendHint', (e) => e.textContent), /per day/);
  assert.ok(await page.$('#summaryCards .delta'), 'the previous 30 days are covered');
  assert.deepEqual(ext.errors, []);
  await page.close();
});

test('deleting a site from its card removes it everywhere, and Undo brings it back', async () => {
  const page = await ext.openPage('src/dashboard/dashboard.html');
  await page.waitForSelector('#trendChart svg');
  await page.click('#rangePicker [data-range="all"]');
  await page.click('.nav-item[data-tab="sites"]');
  await page.waitForSelector('#sitesBody tr .dom');
  const site = await page.$eval('#sitesBody tr .dom', (e) => e.textContent);
  const time = () => ext.run(async (url, d) => {
    const s = await import(url);
    return Object.values(await s.getDays(await s.getIndex())).reduce((a, day) => a + (day.domains[d]?.t || 0), 0);
  }, `${ext.base}src/lib/storage.js`, site);
  const before = await time();
  assert.ok(before > 0);
  await page.click('#sitesBody tr .dom');
  await page.waitForSelector('#siteModal:not(.hidden) #detailDelete');
  await page.click('#detailDelete');
  await page.waitForSelector('#detailUndo');
  assert.equal(await time(), 0);
  assert.deepEqual(await violations(page, '#siteModal'), []);
  await page.click('#detailUndo');
  await waitFor(async () => Math.abs((await time()) - before) < 0.01, { message: 'the history is back' });
  assert.deepEqual(ext.errors, []);
  await page.close();
});
