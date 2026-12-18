// The pre-release sweep: every page in several languages without a console error, no horizontal overflow in the
// longest language or at higher zoom, no long task when the popup opens, and no memory growth in the worker
// while the popup is opened again and again.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, waitFor } from './harness.mjs';
import { buildSnapshot } from '../../scripts/fixture.mjs';

let ext;
before(async () => {
  ext = await launch();
  await ext.seed(buildSnapshot({ days: 365, seed: 5 }));
});
after(async () => { await ext?.close(); });

const TABS = ['overview', 'sites', 'insights', 'settings'];

/** Elements wider than the page, or text cut by its own box (overflow hidden) without an ellipsis meant for it. */
const overflowing = () => {
  const out = [];
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + 1) out.push(`page ${doc.scrollWidth} > ${doc.clientWidth}`);
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || !el.getClientRects().length) continue;
    if (s.textOverflow === 'ellipsis') continue;
    if (el.closest('.sr-only') || s.clip !== 'auto' || s.clipPath !== 'none') continue;   // hidden on purpose, for screen readers                       // cut on purpose, with a title or a full text elsewhere
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own && s.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1) out.push(`${el.tagName.toLowerCase()}#${el.id}.${el.className}: ${el.textContent.trim().slice(0, 40)}`);
  }
  return out;
};

for (const lang of ['en', 'he', 'ar', 'ru']) {
  test(`${lang}: every page opens without a console error, and nothing overflows`, async () => {
    await ext.saveSettings({ language: lang });
    await ext.run(async (url) => (await import(url)).saveMeta({ updateNote: { version: '3.0.0', from: '2.1.1', at: Date.now() } }), `${ext.base}src/lib/storage.js`);
    ext.errors.length = 0;

    const popup = await ext.openPage('src/popup/popup.html', { viewport: { width: 420, height: 800 } });
    await popup.waitForSelector('#topList .top-row');
    assert.deepEqual(await popup.evaluate(overflowing), [], `${lang}: popup`);
    await popup.close();

    // 1400, 1120 and 933 CSS pixels: a 1400-pixel window at 100%, 125% and 150% zoom.
    for (const width of [1400, 1120, 933]) {
      const page = await ext.openPage('src/dashboard/dashboard.html', { viewport: { width, height: 900 } });
      for (const tab of TABS) {
        await page.click(`.nav-item[data-tab="${tab}"]`);
        await waitFor(() => page.$eval(`#tab-${tab}`, (e) => e.classList.contains('active')), { message: `${tab} active` });
        assert.deepEqual(await page.evaluate(overflowing), [], `${lang}: ${tab} at ${width} px`);
      }
      await page.close();
    }

    const welcome = await ext.openPage('src/dashboard/dashboard.html#welcome');
    await welcome.waitForSelector('#welcomeModal:not(.hidden)');
    await welcome.close();
    const whatsnew = await ext.openPage('src/whatsnew/whatsnew.html', { viewport: { width: 933, height: 900 } });
    await whatsnew.waitForSelector('#added li');
    assert.deepEqual(await whatsnew.evaluate(overflowing), [], `${lang}: what's new at 150%`);
    await whatsnew.close();
    // The block page is opened only for a tab it blocks (blocking.e2e.mjs, a11y.e2e.mjs check it there): bare, it leaves at once.

    assert.deepEqual(ext.errors, [], `${lang}: console errors`);
  });
}

test('the popup opens without a task over 200 ms, on a year of history', async () => {
  await ext.saveSettings({ language: 'en' });
  const popup = await ext.openPage('src/popup/popup.html', {
    viewport: { width: 420, height: 800 },
    init: () => {
      window.__long = [];
      new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__long.push(Math.round(e.duration)); })
        .observe({ type: 'longtask', buffered: true });
    },
  });
  await popup.waitForSelector('#topList .top-row');
  await new Promise((r) => setTimeout(r, 500));
  const long = await popup.evaluate(() => window.__long);
  assert.ok(long.every((ms) => ms <= 200), `long tasks: ${long.join(', ')} ms`);
  await popup.close();
});

test('opening the popup 20 times does not grow the worker\'s memory', async () => {
  const sw = await ext.browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'));
  const cdp = await sw.createCDPSession();
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize;
  };
  const open = async () => {
    const popup = await ext.openPage('src/popup/popup.html', { viewport: { width: 420, height: 800 } });
    await popup.waitForSelector('#topList .top-row');
    await new Promise((r) => setTimeout(r, 1200));     // a live poll or two
    await popup.close();
  };
  for (let i = 0; i < 3; i++) await open();          // warm up: modules, dictionaries, caches
  const start = await heap();
  for (let i = 0; i < 20; i++) await open();
  const end = await heap();
  await cdp.detach();
  assert.ok(end - start < 1_000_000, `worker heap grew from ${start} to ${end} bytes`);
});
