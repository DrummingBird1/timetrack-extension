// What's new after an update (R-AI-34, R-AI-35, R-AI-36): the notes exist for the shipped version in every
// language, an update opens the page once, and the popup's summary waits until it is closed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { freshStart, settle, sim } from './helpers/browser-sim.js';
import { RELEASES, SUPPORT_LINKS, compareVersions, isUpdate, nextUpdateNote, releaseFor, showUpdateCard, siteUrl } from '../../extension/src/lib/releaseNotes.js';
import { SUPPORTED_LANGS } from '../../extension/src/lib/i18n.js';

const root = new URL('../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const manifest = JSON.parse(read('extension/manifest.json'));

test('the shipped version has notes of its own, in every language, with a short summary', () => {
  const release = releaseFor(manifest.version);
  assert.equal(release?.version, manifest.version, 'add an entry to RELEASES for every version, patches too');
  assert.ok(release.summary.length >= 3 && release.summary.length <= 5);
  for (const lang of SUPPORTED_LANGS) {
    const strings = JSON.parse(read(`extension/src/lib/locales/${lang}.json`));
    for (const r of RELEASES) for (const key of [r.name, ...r.summary, ...r.added, ...r.changed, ...r.fixed]) assert.ok(strings[key], `${lang}: ${key}`);
  }
});

test('versions compare by number, and a patch without notes shows the release before it', () => {
  assert.equal(compareVersions('3.0.10', '3.0.9'), 1);
  assert.equal(compareVersions('3.0', '3.0.0'), 0);
  assert.equal(releaseFor('3.0.1')?.version, '3.0.0');
  assert.equal(releaseFor('1.0.0'), null);
});

test('only a real update counts, and the summary stays until it is closed', () => {
  assert.equal(isUpdate({ reason: 'update', previousVersion: '2.1.1' }, '3.0.0'), true);
  assert.equal(isUpdate({ reason: 'update', previousVersion: '3.0.0' }, '3.0.0'), false, 'a reload during development');
  assert.equal(isUpdate({ reason: 'install' }, '3.0.0'), false);
  assert.equal(isUpdate({ reason: 'update', previousVersion: '3.0.1' }, '3.0.0'), false, 'a downgrade');
  // A patch without notes of its own shows the same notes: a card closed for them stays closed.
  assert.deepEqual(nextUpdateNote({ version: '3.0.0', closed: true }, '3.0.0', '3.0.1', 5), { version: '3.0.1', from: '3.0.0', at: 5, closed: true });
  assert.deepEqual(nextUpdateNote({ version: '3.0.0' }, '3.0.0', '3.0.1', 5), { version: '3.0.1', from: '3.0.0', at: 5 });
  assert.deepEqual(nextUpdateNote({ version: '2.1.1', closed: true }, '2.1.1', '3.0.0', 5), { version: '3.0.0', from: '2.1.1', at: 5 }, 'new notes show again');
  assert.deepEqual(nextUpdateNote(undefined, '2.1.1', '3.0.0', 5), { version: '3.0.0', from: '2.1.1', at: 5 });
  assert.equal(isUpdate({ reason: 'chrome_update', previousVersion: '2.1.1' }, '3.0.0'), false);
  assert.equal(showUpdateCard({ version: '3.0.0' }, '3.0.0'), true);
  assert.equal(showUpdateCard({ version: '3.0.0', closed: true }, '3.0.0'), false);
  assert.equal(showUpdateCard({ version: '2.1.1' }, '3.0.0'), false, 'an older note is not shown again');
});

test('the four links: the project page and three ways to support it, plain and without parameters', () => {
  assert.deepEqual(SUPPORT_LINKS.map(([, url]) => url), ['https://ko-fi.com/solvaris1', 'https://buymeacoffee.com/solvaris', 'https://www.patreon.com/c/Solvaris']);
  assert.equal(siteUrl('en'), 'https://solvaris-website.pages.dev/projects/timetrack/');
  assert.equal(siteUrl('he'), 'https://solvaris-website.pages.dev/he/projects/timetrack/');
  for (const page of ['extension/src/popup/popup.html', 'extension/src/dashboard/dashboard.html']) {
    const html = read(page);
    for (const url of ['solvaris-website.pages.dev/projects/timetrack/', ...SUPPORT_LINKS.map(([, u]) => u), 'whatsnew/whatsnew.html']) assert.ok(html.includes(url), `${page}: ${url}`);
    assert.doesNotMatch(html, /\?(utm|ref)=/);
  }
});

test('an update opens the what\'s-new page once; installing and reloading the same version do not', async () => {
  await freshStart(new Date(2026, 11, 18, 10));
  const fire = async (details) => { await chrome.runtime.onInstalled.fire(details); await settle(); };
  await fire({ reason: 'update', previousVersion: '3.0.0' });
  assert.deepEqual(sim.created, []);
  await fire({ reason: 'update', previousVersion: '2.1.1' });
  assert.deepEqual(sim.created, ['chrome-extension://sim/src/whatsnew/whatsnew.html']);
  const { ttt_meta: meta } = await chrome.storage.local.get('ttt_meta');
  assert.deepEqual([meta.updateNote.version, meta.updateNote.from], ['3.0.0', '2.1.1']);
  sim.created.length = 0;
  await fire({ reason: 'install' });
  assert.ok(sim.created.every((url) => url.endsWith('#welcome')), 'a first install opens the welcome instead');
});
