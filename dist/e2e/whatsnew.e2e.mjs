// An update from 2.1.1 in the same profile (R-AI-34..36): Chrome installs the new files over the old ones,
// the worker gets onInstalled "update", a what's-new tab opens once, the popup shows a short summary that
// can be closed, and the popup, settings and what's-new page all carry the project and support links.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, waitFor, hasRelease, unpackRelease, EXT_PATH } from './harness.mjs';

const OLD = '9eb3ffb';             // the 2.1.1 release commit (it has no tag of its own)
const LINKS = ['solvaris-website.pages.dev', 'ko-fi.com/idanlights', 'buymeacoffee.com/solvaris', 'patreon.com/c/Solvaris'];
const links = (page, scope = 'body') => page.$$eval(`${scope} a[href]`, (as) => as.map((a) => /** @type {any} */ (a).href));

test('updating from 2.1.1 opens what\'s new once, with a summary in the popup and the four links', { skip: hasRelease(OLD) ? false : 'the 2.1.1 commit is not available here' }, async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-whatsnew-'));
  const extDir = path.join(work, 'ext');
  fs.mkdirSync(extDir);
  unpackRelease(OLD, extDir);
  const ext = await launch({ extPath: extDir, userDataDir: path.join(work, 'profile') });
  try {
    await ext.saveSettings({ language: 'en' });
    const pages = () => ext.browser.targets().filter((t) => t.url().endsWith('/src/whatsnew/whatsnew.html'));

    // The update: the current files are copied over the old ones, and Chrome loads the folder again.
    fs.cpSync(EXT_PATH, extDir, { recursive: true, force: true });
    const id = await ext.browser.installExtension(extDir);
    assert.equal(`chrome-extension://${id}/`, ext.base, 'the same extension, not a second one');
    const target = await waitFor(() => pages()[0], { timeout: 20000, message: 'the what\'s-new tab' });

    const page = await target.page();
    await page.waitForFunction(() => document.querySelector('#added li'));
    assert.match(await page.$eval('#kicker', (e) => e.textContent), /3\.\d+\.\d+/);
    assert.match(await page.$eval('#from', (e) => e.textContent), /2\.1\.1/);
    const pageLinks = await links(page);
    for (const l of [...LINKS, 'CHANGELOG.md']) assert.ok(pageLinks.some((h) => h.includes(l)), `what's new: ${l}`);

    // A reload of the same version is not an update. Reloading closes the extension's own tabs, so none is left.
    await ext.browser.installExtension(extDir);
    await new Promise((r) => setTimeout(r, 2000));
    assert.equal(pages().length, 0, 'no new what\'s-new tab');

    const popup = await ext.openPage('src/popup/popup.html', { viewport: { width: 380, height: 640 } });
    await popup.waitForSelector('#updateCard:not(.hidden) li');
    assert.ok((await popup.$$('#updateLines li')).length >= 3);
    const popupLinks = await links(popup);
    for (const l of [...LINKS, 'whatsnew.html']) assert.ok(popupLinks.some((h) => h.includes(l)), `popup: ${l}`);
    await popup.click('#updateClose');
    await waitFor(() => popup.evaluate(() => chrome.storage.local.get('ttt_meta').then(({ ttt_meta: m }) => m.updateNote?.closed)), { message: 'the card closed and saved' });
    await popup.reload();
    await popup.waitForSelector('#todayTotal');
    assert.equal(await popup.$eval('#updateCard', (e) => e.classList.contains('hidden')), true, 'closed for good');
    assert.ok((await links(popup)).some((h) => h.includes('whatsnew.html')), 'the what\'s-new link stays');

    const dash = await ext.openPage('src/dashboard/dashboard.html');
    await dash.waitForSelector('#summaryCards .stat-card', { timeout: 5000 }).catch(() => {});
    await dash.click('[data-tab="settings"]');
    const settingsLinks = await links(dash, '#tab-settings');
    for (const l of [...LINKS, 'whatsnew.html']) assert.ok(settingsLinks.some((h) => h.includes(l)), `settings: ${l}`);
  } finally {
    await ext.close();
  }
});
