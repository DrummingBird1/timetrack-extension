// A person's own categories and scores, and the queue of uncategorized sites, in a real browser.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { launch, waitFor } from './harness.mjs';
import { dayKey } from '../../extension/src/lib/utils.js';

const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
let ext;
before(async () => { ext = await launch(); });
after(async () => { await ext?.close(); });
beforeEach(async () => {
  await ext.reset();
  await ext.saveSettings({ language: 'en' });
  const site = (t) => ({ t, v: 1 });
  await ext.seed({ app: 'TimeTrack', version: 6, days: { [dayKey()]: {
    domains: { 'github.com': site(3600), 'youtube.com': site(3600), 'garden-shop.com': site(1800), 'zzqx.com': site(900) }, hours: new Array(24).fill(0) } } });
});

const text = (page, sel) => page.$eval(sel, (e) => e.textContent.trim());
const open = async (tab) => {
  const page = await ext.openPage('src/dashboard/dashboard.html');
  await page.waitForSelector('#summaryCards .stat-card');
  await page.click(`.nav-item[data-tab="${tab}"]`);
  return page;
};
async function scan(page, selector) {
  await new Promise((r) => setTimeout(r, 400));                 // colours are read once the tab has faded in
  await page.evaluate(axeSource);
  const result = await page.evaluate((sel) => axe.run(document.querySelector(sel), { resultTypes: ['violations'] }), selector);
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

test('a category of one\'s own: create, use in every list, rename, delete', async () => {
  const page = await open('settings');
  await page.waitForSelector('#ownCats .own-cat');
  await page.type('#newCatName', 'My work');
  await page.select('#newCatScore', '1');
  await page.click('#newCatAdd');
  await waitFor(async () => Object.values((await ext.getSettings()).customCategories)[0]?.name === 'My work');
  const [id] = Object.keys((await ext.getSettings()).customCategories);
  for (const list of ['#catSelect', '#budgetCat']) {
    await waitFor(() => page.$eval(list, (s, v) => [...s.options].some((o) => o.value === v && o.text === 'My work'), id));
  }
  assert.deepEqual(await scan(page, '#ownCats'), []);

  await page.click('.nav-item[data-tab="sites"]');
  await page.waitForSelector('tr[data-domain="youtube.com"]');
  await page.click('tr[data-domain="youtube.com"] .dom');
  await page.waitForSelector('#detailCategory select');
  await page.select('#detailCategory select', id);
  await waitFor(async () => (await text(page, '#siteModalCard .cat-text').catch(() => '')) === 'My work');
  assert.deepEqual(await scan(page, '#detailCategory'), []);
  await page.keyboard.press('Escape');

  await page.click('.nav-item[data-tab="settings"]');
  await page.$eval('#ownCats input[type="text"]', (e) => { /** @type {any} */ (e).value = 'Job'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await waitFor(async () => (await ext.getSettings()).customCategories[id].name === 'Job');
  await waitFor(() => page.$eval('#catList', (e) => /youtube\.com → Job/.test(e.textContent)));
  await page.$eval('#ownCats button', (e) => /** @type {any} */ (e).click());
  await waitFor(async () => !Object.keys((await ext.getSettings()).customCategories).length);
  assert.deepEqual((await ext.getSettings()).categoryMap, {});
  await page.close();
  assert.deepEqual(ext.errors, []);
});

test('the queue: one click takes the suggestion, a number key picks a category, and the score is explained', async () => {
  const page = await open('sites');
  await page.waitForSelector('#queueList .queue-row');
  assert.equal((await page.$$('.queue-row')).length, 2);
  assert.match(await text(page, '#queueEffect'), /^45 m \(27% of the time shown\).*Focus score now: 50/);
  assert.deepEqual(await scan(page, '#queuePanel'), []);
  assert.equal(await text(page, '.queue-row .chip-check.on'), 'Suggested: Shopping');
  await page.click('.queue-row .chip-check.on');
  await waitFor(async () => (await ext.getSettings()).categoryMap['garden-shop.com'] === 'shopping');
  await waitFor(async () => /garden-shop\.com: Shopping\. Focus score went from 50 to 41/.test(await text(page, '#toast')));
  // Keyboard only: focus has moved to the next row.
  await waitFor(() => page.evaluate(() => document.activeElement?.closest('.queue-row')?.getAttribute('aria-label') === 'zzqx.com'));
  await page.keyboard.press('1');
  await waitFor(async () => (await ext.getSettings()).categoryMap['zzqx.com'] === 'productivity');
  await waitFor(() => page.$eval('#queuePanel', (e) => e.classList.contains('hidden')));
  await page.close();
  assert.deepEqual(ext.errors, []);
});
