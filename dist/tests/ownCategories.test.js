// One person's own categories and scores: how they change the numbers, travel between devices and
// backups, and go away again without leaving rules behind.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
const storage = await import('../../extension/src/lib/storage.js');
const cat = await import('../../extension/src/lib/categories.js');
const stats = await import('../../extension/src/lib/stats.js');
const { splitChange } = await import('../../extension/src/lib/commitment.js');
const { sanitizeSettings } = await import('../../extension/src/lib/snapshot.js');
const { DEFAULT_SETTINGS } = storage;

beforeEach(() => { installChrome(); });

const WORK = 'c_00000001';
const own = { [WORK]: { name: 'My work', color: '#112233', score: 1 } };
const agg = (times) => Object.fromEntries(Object.entries(times).map(([domain, t]) => [domain, { domain, t, v: 1 }]));
const score = (times, settings) => stats.focusScore(stats.byCategory(agg(times), cat.categoryTable(settings)));

test('a category of one\'s own sets colour and score; a deleted one is as if never chosen', () => {
  const settings = { categoryMap: { 'youtube.com': WORK }, customCategories: own };
  const [row] = stats.byCategory(agg({ 'youtube.com': 600 }), cat.categoryTable(settings));
  assert.deepEqual([row.key, row.color, row.good, row.bad], [WORK, '#112233', 600, 0]);
  assert.equal(cat.categorize('youtube.com', cat.categoryTable({ categoryMap: { 'youtube.com': WORK } })), 'entertainment', 'back to the built-in category');
  assert.deepEqual(cat.categoryOrder({ customCategories: own }).slice(-2), [WORK, 'other']);
});

test('the score of a built-in category and of one site can be changed', () => {
  const half = { 'github.com': 100, 'youtube.com': 100 };
  assert.equal(score(half, {}), 50);
  assert.equal(score(half, { scoreOverrides: { 'cat:entertainment': 0 } }), 75);
  assert.equal(score(half, { scoreOverrides: { 'site:youtube.com': 1 } }), 100);
  assert.equal(score({ 'music.youtube.com': 1 }, { scoreOverrides: { 'site:youtube.com': 1 } }), 100, 'a site\'s score covers its subdomains');
  const days = { '2026-12-10': { domains: { 'youtube.com': { t: 4000, v: 1 } }, hours: [] } };
  assert.equal(stats.goalStreak(days, 3600, cat.categoryTable({ scoreOverrides: { 'site:youtube.com': 1 } }), '2026-12-10'), 1);
  assert.equal(stats.goalStreak(days, 3600, {}, '2026-12-10'), 0);
});

test('saving refuses bad names, colours, scores and a second category with the same name', async () => {
  const saved = await storage.saveCategory({ name: '  My   work ', color: '#112233', score: 1 });
  const [[id, value]] = Object.entries(saved.customCategories);
  assert.ok(cat.isCustomCategory(id));
  assert.deepEqual(value, { name: 'My work', color: '#112233', score: 1 });
  for (const [bad, code] of [
    [{ name: '<b>', color: '#112233', score: 1 }, 'BAD_CATEGORY'], [{ name: 'x', color: 'red;}', score: 1 }, 'BAD_CATEGORY'],
    [{ name: 'x', color: '#112233', score: 5 }, 'BAD_CATEGORY'], [{ name: 'MY WORK', color: '#112233', score: 0 }, 'CATEGORY_EXISTS'],
    [{ id: 'c_ffffffff', name: 'x', color: '#112233', score: 0 }, 'BAD_CATEGORY'],
  ]) await assert.rejects(storage.saveCategory(/** @type {any} */ (bad)), { code });
  const renamed = await storage.saveCategory({ id, name: 'Job', color: '#445566', score: 0 });
  assert.deepEqual(renamed.customCategories, { [id]: { name: 'Job', color: '#445566', score: 0 } });
});

test('deleting a category takes its choices, budgets and rules with it and nothing else', async () => {
  const id = Object.keys((await storage.saveCategory({ name: 'Job', color: '#112233', score: 1 })).customCategories)[0];
  await storage.setSettingsMapEntries('categoryMap', { 'youtube.com': id, 'a.com': 'news' });
  await storage.setSettingsMapEntries('categoryBudgets', { [id]: 60, social: 30 });
  await storage.setSettingsMapEntry('limitActions', `cat:${id}`, 'block');
  await storage.setSettingsMapEntry('scoreOverrides', `cat:${id}`, -1);
  await storage.updateSettingsList('focus.blockCategories', (list) => [...list, id]);
  const hours = { days: [1], from: '10:00', to: '11:00', sites: [], tags: [] };
  await storage.updateSettingsList('blockedHours', () => [{ ...hours, categories: [id] }, { ...hours, categories: [id, 'social'] }]);
  const s = await storage.removeCategory(id);
  assert.ok(!JSON.stringify(s).includes(id));
  assert.deepEqual([s.categoryMap, s.categoryBudgets, s.focus.blockCategories], [{ 'a.com': 'news' }, { social: 30 }, ['social', 'entertainment']]);
  assert.deepEqual(s.blockedHours, [{ ...hours, categories: ['social'] }]);
});

test('with the rule lock on, deleting a restricted category waits as a whole; a free one goes at once', () => {
  const before = { ...DEFAULT_SETTINGS, customCategories: own, categoryMap: { 'a.com': WORK }, categoryBudgets: { [WORK]: 60 } };
  const { next, later } = splitChange(before, storage.dropCategory(before, WORK));
  assert.deepEqual([next.customCategories, next.categoryMap, next.categoryBudgets], [own, { 'a.com': WORK }, { [WORK]: 60 }]);
  assert.deepEqual(later.map((c) => c.path).sort(), ['categoryBudgets', 'categoryMap', 'customCategories']);
  const free = { ...before, categoryBudgets: {} };
  assert.deepEqual(splitChange(free, storage.dropCategory(free, WORK)).later, []);
});

test('export and import carry categories and scores; malformed ones are dropped', async () => {
  const id = Object.keys((await storage.saveCategory({ name: 'Job', color: '#112233', score: 1 })).customCategories)[0];
  await storage.setSettingsMapEntry('categoryMap', 'a.com', id);
  await storage.setSettingsMapEntry('scoreOverrides', 'site:b.com', -1);
  const file = JSON.parse(JSON.stringify(await storage.exportAll()));
  installChrome();
  await storage.importSettingsOnly(file);
  const back = await storage.getSettings();
  assert.deepEqual([back.customCategories[id].name, back.categoryMap, back.scoreOverrides], ['Job', { 'a.com': id }, { 'site:b.com': -1 }]);

  const clean = sanitizeSettings({
    customCategories: { [WORK]: own[WORK], c_1: own[WORK], c_00000002: { name: 'x', color: 'url(x)', score: 1 }, c_00000003: { name: '<i>', color: '#112233', score: 1 } },
    scoreOverrides: { 'cat:social': 1, 'cat:nope': 1, 'site:a.com': 2, 'site:b.com': 0, 'x:y': 1 },
    categoryMap: { 'a.com': WORK, 'b.com': 'toString' }, categoryBudgets: { constructor: 5, social: 5 },
  }, DEFAULT_SETTINGS);
  assert.deepEqual(Object.keys(clean.customCategories), [WORK]);
  assert.deepEqual(clean.scoreOverrides, { 'cat:social': 1, 'site:b.com': 0 });
  assert.deepEqual([clean.categoryMap, clean.categoryBudgets], [{ 'a.com': WORK }, { social: 5 }]);
});

test('another device gets the category with its sites, its rename and its deletion', async () => {
  // Device A makes a category and shares it.
  await storage.startSharing();
  const id = Object.keys((await storage.saveCategory({ name: 'Job', color: '#112233', score: 1 })).customCategories)[0];
  await storage.setSettingsMapEntry('categoryMap', 'a.com', id);
  await storage.setSettingsMapEntry('scoreOverrides', 'site:b.com', 0);
  const first = await storage.exportShared();
  await storage.removeCategory(id);
  const second = await storage.exportShared();

  installChrome();                                              // device B, with a rule of its own on that category
  await storage.applyShared(first);
  let b = await storage.getSettings();
  assert.deepEqual([b.customCategories[id]?.name, b.categoryMap['a.com'], b.scoreOverrides], ['Job', id, { 'site:b.com': 0 }]);
  await storage.setSettingsMapEntry('categoryBudgets', id, 60);
  await storage.applyShared(second);
  b = await storage.getSettings();
  assert.deepEqual([b.customCategories, b.categoryMap, b.categoryBudgets], [{}, {}, {}]);
});

test('a document from 2.x (no own categories) still merges, and takes nothing away', async () => {
  await storage.startSharing();
  const id = Object.keys((await storage.saveCategory({ name: 'Job', color: '#112233', score: 1 })).customCategories)[0];
  await storage.applyShared({ cats: { 'c.com': { v: 'news', at: 5, by: '' } }, tags: {}, members: {}, clock: 5 });
  const s = await storage.getSettings();
  assert.equal(s.customCategories[id].name, 'Job');
  assert.equal(s.categoryMap['c.com'], 'news');
});

test('the queue holds only sites nobody has decided on; suggestions come from the name alone', () => {
  const table = cat.categoryTable({ categoryMap: { 'decided.com': 'other', 'sub.known.com': 'news' } });
  const queue = stats.uncategorizedSites(agg({ 'x-unknown.com': 500, 'decided.com': 900, 'github.com': 900, 'blink.com': 10 }), table);
  assert.deepEqual(queue.map((s) => s.domain), ['x-unknown.com']);
  for (const [domain, expected] of [
    ['cs.example.edu', 'reference'], ['huji.ac.il', 'reference'], ['data.gov.il', 'reference'], ['first-bank.com', 'finance'],
    ['mybank.com', 'finance'], ['dailynews.com', 'news'], ['garden-shop.co.uk', 'shopping'],
    ['acme.com', ''], ['ac.com', ''],
  ]) assert.equal(cat.suggestCategory(domain), expected, domain);
});

test('with the rule lock on, a loosening received from another device waits like one made here', async () => {
  await storage.saveSettings({ lock: { delay: '1h' } });
  await storage.saveTag({ name: 'Games', domains: ['game.com', 'play.com'], weekly: 0, daily: 30 });
  await storage.updateSettingsList('blockedHours', () => [{ days: [0, 1, 2, 3, 4, 5, 6], from: '09:00', to: '17:00', sites: [], categories: [], tags: ['Games'] }]);
  await storage.startSharing();
  const far = 1e13;
  await storage.applyShared({ cats: {}, tags: { Games: { on: true, at: far, by: '' } }, members: { Games: { 'play.com': { on: false, at: far, by: '' } } }, clock: far });
  const s = await storage.getSettings();
  assert.deepEqual([...s.tags.Games].sort(), ['game.com', 'play.com'], 'play.com stays in the tag for now');
  assert.ok((await storage.getPending()).some((p) => p.path === 'tags' && p.entry === 'Games'), 'and the change waits');
});
