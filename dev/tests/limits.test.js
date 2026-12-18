// Limits and budgets: one pure calculation that the notifications and the popup share, and the tag
// operations (save, rename, remove) that must move a tag's budget and daily limit with it.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
const stats = await import('../../extension/src/lib/stats.js');
const storage = await import('../../extension/src/lib/storage.js');
const { sanitizeSettings } = await import('../../extension/src/lib/snapshot.js');

beforeEach(() => { installChrome(); });

const day = (domains) => ({ domains: Object.fromEntries(Object.entries(domains).map(([d, t]) => [d, { t, v: 1 }])), hours: [] });
const settings = (extra) => ({ dailyLimitMinutes: 0, siteLimits: {}, categoryBudgets: {}, categoryMap: {}, tags: {}, tagBudgets: {}, tagDailyLimits: {}, ...extra });

test('every limit that applies to the visited site is listed with what it has used', () => {
  const s = settings({
    dailyLimitMinutes: 60,
    siteLimits: { 'google.com': 10, 'other.com': 5 },
    categoryBudgets: { entertainment: 100 },
    tags: { Mail: ['mail.google.com'], Elsewhere: ['other.com'] },
    tagBudgets: { Mail: 50, Elsewhere: 50 },
    tagDailyLimits: { Mail: 20 },
  });
  const today = day({ 'mail.google.com': 300, 'docs.google.com': 200, 'youtube.com': 600 });
  const week = { a: today, b: day({ 'mail.google.com': 700 }) };
  const rows = stats.limitProgress(s, 'mail.google.com', { day: today, weekDays: week });
  assert.deepEqual(rows.map((r) => [r.kind, r.name, r.period, r.usedSeconds, r.limitSeconds]), [
    ['daily', '', 'day', 1100, 3600],
    ['site', 'google.com', 'day', 500, 600],           // Search, Gmail and Docs together
    ['tag', 'Mail', 'week', 1000, 3000],
    ['tagday', 'Mail', 'day', 300, 1200],
  ]);
  assert.equal(Math.round(rows[1].pct), 83);
});

test('without a site only the daily total applies, and weekly data is asked for only when needed', () => {
  const s = settings({ dailyLimitMinutes: 60, categoryBudgets: { entertainment: 100 } });
  assert.deepEqual(stats.limitsFor(s, null).map((l) => l.kind), ['daily']);
  assert.ok(stats.limitsFor(s, 'youtube.com').some((l) => l.period === 'week'));
  assert.ok(!stats.limitsFor(s, 'github.com').some((l) => l.period === 'week'));
  assert.deepEqual(stats.limitProgress(settings({}), 'a.com', { day: null, weekDays: {} }), []);
});

// ------------------------------------------------------------ tags
const tagState = async () => {
  const s = await storage.getSettings();
  return { tags: s.tags, weekly: s.tagBudgets, daily: s.tagDailyLimits };
};

test('saving a tag again keeps a budget whose field was left empty; zero removes it', async () => {
  await storage.saveTag({ name: 'Work', domains: ['a.com'], weekly: 300, daily: 60 });
  await storage.saveTag({ previousName: 'Work', name: 'Work', domains: ['a.com', 'b.com'] });
  assert.deepEqual(await tagState(), { tags: { Work: ['a.com', 'b.com'] }, weekly: { Work: 300 }, daily: { Work: 60 } });
  await storage.saveTag({ previousName: 'Work', name: 'Work', domains: ['a.com'], weekly: 0 });
  assert.deepEqual((await tagState()).weekly, {});
  assert.deepEqual((await tagState()).daily, { Work: 60 });
});

test('renaming a tag takes its budget and daily limit along, in one write', async () => {
  await storage.saveTag({ name: 'Work', domains: ['a.com'], weekly: 300, daily: 60 });
  await storage.saveTag({ previousName: 'Work', name: 'Job', domains: ['a.com'] });
  assert.deepEqual(await tagState(), { tags: { Job: ['a.com'] }, weekly: { Job: 300 }, daily: { Job: 60 } });
});

test('a rename onto another tag\'s name is refused and changes nothing', async () => {
  await storage.saveTag({ name: 'Work', domains: ['a.com'], weekly: 300 });
  await storage.saveTag({ name: 'Play', domains: ['b.com'] });
  const before = await tagState();
  await assert.rejects(() => storage.saveTag({ previousName: 'Work', name: 'Play', domains: ['a.com'] }), (e) => e.code === 'TAG_EXISTS');
  assert.deepEqual(await tagState(), before);
});

test('removing a tag removes its budget and daily limit', async () => {
  await storage.saveTag({ name: 'Work', domains: ['a.com'], weekly: 300, daily: 60 });
  await storage.removeTag('Work');
  assert.deepEqual(await tagState(), { tags: {}, weekly: {}, daily: {} });
});

test('a backup keeps valid tag daily limits and drops nonsense, without mistaking them for categories', () => {
  const clean = sanitizeSettings({ tagDailyLimits: { Work: 45, 'a.com': 30, Bad: -1, Huge: 5000, '<x>': 10 } }, storage.DEFAULT_SETTINGS);
  assert.deepEqual(clean.tagDailyLimits, { Work: 45, 'a.com': 30 });
});
