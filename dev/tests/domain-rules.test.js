// A rule on a multi-product domain (never track, focus lists, daily limit) covers its products:
// since 2.0 Gmail and Docs are separate sites, and a rule on google.com must still reach them.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
const utils = await import('../../extension/src/lib/utils.js');
const { isBlocked } = await import('../../extension/src/worker/focusState.js');
const storage = await import('../../extension/src/lib/storage.js');
const achievements = await import('../../extension/src/lib/achievementContext.js');

beforeEach(() => { installChrome(); });

test('a rule covers itself and, on a multi-product domain, its products; never the other way round', () => {
  const cases = [
    ['google.com', 'google.com', true],
    ['google.com', 'mail.google.com', true],
    ['google.com', 'docs.google.com', true],
    ['mail.google.com', 'mail.google.com', true],
    ['mail.google.com', 'google.com', false],
    ['mail.google.com', 'docs.google.com', false],
    ['amazon.com', 'aws.amazon.com', true],
    ['google.com', 'notgoogle.com', false],
    ['google.com', 'google.com.evil.example', false],
    ['example.com', 'blog.example.com', true],         // kept apart only when grouping is off
    ['youtube.com', 'm.youtube.com', true],
    ['m.youtube.com', 'youtube.com', false],
    ['github.io', 'alice.github.io', false],           // separate sites, not subdomains
    ['google.com', 'foo.google.com', true],
    ['constructor', 'x.constructor', false],
  ];
  for (const [rule, domain, expected] of cases) assert.equal(utils.ruleCovers(rule, domain), expected, `${rule} -> ${domain}`);
});

const working = (extra) => ({ active: true, phase: 'work', endsAt: Date.now() + 60_000, blockCategories: [], blockDomains: [], allowCategories: [], allowDomains: [], ...extra });

test('focus mode: blocking or allowing google.com includes Gmail; a Gmail rule does not reach Search', () => {
  const settings = { categoryMap: {} };
  const block = working({ mode: 'block', blockDomains: ['google.com'] });
  assert.equal(isBlocked('mail.google.com', settings, block), true);
  const narrow = working({ mode: 'block', blockDomains: ['mail.google.com'] });
  assert.equal(isBlocked('google.com', settings, narrow), false);
  const allow = working({ mode: 'allow', allowDomains: ['google.com'] });
  assert.equal(isBlocked('docs.google.com', settings, allow), false);
  assert.equal(isBlocked('facebook.com', settings, allow), true);
});

// ------------------------------------------------------------ achievements, evaluated without the dashboard
const dayAgo = (n) => utils.dayKey(utils.addDays(new Date(), -n));

test('achievements are recorded from the stored history, whoever asks', async () => {
  for (let i = 0; i < 8; i++) await storage.addTime({ dateKey: dayAgo(i), domain: 'a.com', seconds: 600, hour: 9 });
  const first = await achievements.evaluateAchievements();
  assert.ok(first.added.includes('streak7'));
  assert.equal((await storage.getMeta()).achievements.streak7, utils.dayKey());
  assert.deepEqual((await achievements.evaluateAchievements()).added, []);
});

test('what was reached while nobody was looking is still announced once, in full', async () => {
  await storage.saveMeta({ achievements: { backup1: '2026-01-01' } });         // recorded by 2.0: already seen
  for (let i = 0; i < 8; i++) await storage.addTime({ dateKey: dayAgo(i), domain: 'a.com', seconds: 60_000, hour: 9 });
  await achievements.evaluateAchievements();                                   // the worker, hourly
  const shown = await achievements.takeUnannounced();
  assert.deepEqual(shown.sort(), ['hours100', 'streak7']);
  assert.deepEqual(await achievements.takeUnannounced(), []);
});

test('demo data never earns an achievement', async () => {
  for (let i = 0; i < 8; i++) await storage.addTime({ dateKey: dayAgo(i), domain: 'a.com', seconds: 600, hour: 9 });
  await storage.saveMeta({ demoDays: [dayAgo(1)] });
  assert.deepEqual((await achievements.evaluateAchievements()).added, []);
});
