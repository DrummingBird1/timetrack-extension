// Focus sessions, limits that block, blocked hours and the rule lock, driven through the real
// background.js in a simulated browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshStart, open, pass, restartBrowser, send, settle, sim, sleep, startWorker } from './helpers/browser-sim.js';

const storage = await import('../../extension/src/lib/storage.js');
const { DEFAULT_SETTINGS } = storage;

const MONDAY = new Date(2026, 5, 1, 10, 0, 0);
const blockedTab = (tab = sim.tab) => tab.url.endsWith('/src/blocked/blocked.html');
const start = (settings = {}, at = MONDAY) => freshStart(at, { ttt_settings: { ...settings, focus: { ...DEFAULT_SETTINGS.focus, ...settings.focus } } });
const block = (minutes, extra = {}) => ({ siteLimits: { 'example.com': minutes }, limitActions: { 'site:example.com': 'block' }, ...extra });
const view = () => send('getBlock', {}, { id: sim.tab.id });
/** Move the tab back to the site, as the block page does when it may. */
const reopen = () => open('https://video.example.com/');
const use = (minutes) => pass(minutes * 60, { active: true });

// ---------------- focus ----------------
const FOCUS = { mode: 'block', blockCategories: [], blockDomains: ['example.com'], defaultMinutes: 60, cycles: 1 };

test('closing the browser does not end a focus session', async () => {
  await start({ focus: { ...FOCUS, strict: true } });
  await send('startFocus');
  assert.ok(blockedTab());
  await restartBrowser(600);
  assert.equal((await send('getFocus')).active, true);
  await reopen();
  assert.ok(blockedTab(), 'still blocked after a restart');
  await restartBrowser(3600);
  assert.equal((await send('getFocus')).active, false, 'and it ends at its own time');
});

test('a strict session cannot be replaced by another one or opened by moving the site to another category', async () => {
  await start({ focus: { ...FOCUS, blockDomains: [], blockCategories: ['news'], strict: true }, categoryMap: { 'example.com': 'news' } });
  await send('startFocus');
  const second = await send('startFocus', { minutes: 1 });
  assert.equal(second.refused, true);
  assert.ok(second.remaining > 3000);
  await storage.setSettingsMapEntry('categoryMap', 'example.com', 'productivity');
  await send('settingsChanged');
  await reopen();
  assert.ok(blockedTab());
});

test('phases end on time without the tick, and a session slept through is over, with the sleep not counted', async () => {
  await start({ focus: { ...FOCUS, defaultMinutes: 5, breakMinutes: 5, cycles: 2 } });
  await pass(13);                                             // out of step with the tick
  await send('startFocus');
  await pass(5 * 60 + 1, { active: true });
  assert.equal(sim.local._store.get('ttt_focus').phase, 'break', 'within a second of its end');
  await sleep(3 * 3600);
  assert.equal((await send('getFocus')).active, false);
  const [entry] = await storage.getFocusLog();
  assert.ok(Math.abs(entry.workedMs - 5 * 60_000) < 31_000, `${entry.workedMs} ms of work`);
  assert.equal(entry.completedCycles, 1);
  assert.equal(entry.end - entry.start, 15 * 60_000);
});

// ---------------- limits ----------------
test('a limit only notifies unless it is told to block', async () => {
  await start({ siteLimits: { 'example.com': 10 } });
  await use(12);
  assert.equal(blockedTab(), false);
  assert.ok(sim.notifications.some((n) => n.id.startsWith('site:')));
});

test('a 10-minute limit closes the site within two seconds, and only that site', async () => {
  await start(block(10));
  await pass(10 * 60 - 1, { active: true });
  assert.equal(blockedTab(), false);
  await pass(2, { active: true });
  assert.ok(blockedTab());
  assert.equal(sim.notifications.filter((n) => !n.id.endsWith(':80')).length, 0, 'the page says it, no second notice');
  const seen = await view();
  assert.equal(seen.kind, 'limit');
  assert.equal(seen.domain, 'example.com');
  assert.equal(seen.limit.minutes, 10);
  assert.equal(seen.extensionsLeft, 2);
  assert.equal(seen.until, new Date(2026, 5, 2).getTime());
  await open('https://other.org/');
  assert.equal(blockedTab(), false);
});

test('"5 more minutes" works as often as allowed, then not; after midnight the site is open', async () => {
  await start(block(1, { limitExtensions: 1 }));
  await use(2);
  assert.deepEqual(await send('extendLimit', {}, { id: sim.tab.id }), { ok: true });
  assert.equal((await view()).blocked, false);
  await reopen();
  await pass(5 * 60 - 2, { active: true });
  assert.equal(blockedTab(), false);
  await pass(4, { active: true });
  assert.ok(blockedTab());
  assert.deepEqual(await send('extendLimit', {}, { id: sim.tab.id }), { ok: false });
  await sleep(14 * 3600);
  assert.equal((await view()).blocked, false);
  await reopen();
  assert.equal(blockedTab(), false);
});

test('the daily total closes every site except the always-allowed and the never-tracked', async () => {
  await start({ dailyLimitMinutes: 1, limitActions: { 'daily:': 'block' }, alwaysAllowed: ['bank.example'], blacklist: ['private.example'] });
  await use(2);
  assert.ok(blockedTab());
  for (const [url, expected] of [['https://other.org/', true], ['https://bank.example/', false], ['https://private.example/', false], ['chrome://settings/', false]]) {
    await open(url);
    assert.equal(blockedTab(), expected, url);
  }
});

test('a limit that was reached stays closed after the worker and the browser restart', async () => {
  await start(block(1));
  await use(2);
  await startWorker();
  await reopen();
  assert.ok(blockedTab());
  await restartBrowser(60);
  await reopen();
  assert.ok(blockedTab());
});

test('a weekly category budget can block too', async () => {
  await start({ categoryBudgets: { news: 1 }, categoryMap: { 'example.com': 'news' }, limitActions: { 'cat:news': 'block' }, weekStart: 1 });
  await use(2);
  assert.ok(blockedTab());
  assert.equal((await view()).until, new Date(2026, 5, 8).getTime());
});

// ---------------- blocked hours ----------------
const HOURS = { days: [1], from: '22:00', to: '07:00', sites: ['example.com'], categories: [], tags: [] };

test('blocked hours close open tabs when they start, cross midnight, and open again', async () => {
  await start({ blockedHours: [HOURS] }, new Date(2026, 5, 1, 21, 58, 0));
  const other = { id: 2, url: 'https://www.example.com/a', active: false };
  sim.others = [other];
  await pass(2 * 60 - 1, { active: true });
  assert.equal(blockedTab(), false);
  await pass(2, { active: true });
  assert.ok(blockedTab() && blockedTab(other), 'both tabs, within two seconds');
  const seen = await view();
  assert.equal(seen.kind, 'hours');
  assert.equal(seen.until, new Date(2026, 5, 2, 7).getTime());
  await sleep(8 * 3600);                                      // 06:00 on Tuesday: the window belongs to Monday
  assert.equal((await view()).blocked, true);
  await sleep(3600);
  assert.equal((await view()).blocked, false);
});

// ---------------- the rule lock ----------------
test('with the lock on, loosening waits and tightening does not', async () => {
  await start(block(10, { lock: { delay: '10m' } }));
  await storage.setSettingsMapEntry('siteLimits', 'example.com', 60);
  assert.equal((await storage.getSettings()).siteLimits['example.com'], 10);
  const [waiting] = await storage.getPending();
  assert.equal(waiting.at, sim.now + 600_000);
  await pass(300, { active: true });
  await storage.setSettingsMapEntry('siteLimits', 'example.com', 60);
  assert.deepEqual(await storage.getPending(), [waiting], 'asking again does not start over');
  await pass(302, { active: true });
  assert.equal((await storage.getSettings()).siteLimits['example.com'], 60);
  assert.deepEqual(await storage.getPending(), []);

  await storage.setSettingsMapEntry('siteLimits', 'example.com', 5);
  assert.equal((await storage.getSettings()).siteLimits['example.com'], 5);
});

test('every way around a rule waits, the lock itself included', async () => {
  const rules = block(10, { lock: { delay: '1h' }, blockedHours: [HOURS], tags: { Fun: ['a.com', 'b.com'] }, tagDailyLimits: { Fun: 5 }, focus: { ...FOCUS, strict: true } });
  const attempts = {
    'lock off': () => storage.saveSettings({ lock: { delay: 'off' } }),
    'shorter lock': () => storage.saveSettings({ lock: { delay: '10m' } }),
    'limit removed': () => storage.removeSettingsMapEntry('siteLimits', 'example.com'),
    'only notify': () => storage.removeSettingsMapEntry('limitActions', 'site:example.com'),
    'more extensions': () => storage.saveSettings({ limitExtensions: 9 }),
    'never track': () => storage.updateSettingsList('blacklist', (l) => [...l, 'example.com']),
    'hours removed': () => storage.updateSettingsList('blockedHours', () => []),
    'hours shortened': () => storage.updateSettingsList('blockedHours', (l) => l.map((r) => ({ ...r, to: '23:00' }))),
    'tag emptied': () => storage.saveTag({ name: 'Fun', domains: ['c.com'] }),
    'tag removed': () => storage.removeTag('Fun'),
    'strict off': () => storage.saveSettings({ focus: { strict: false } }),
    'focus site': () => storage.updateSettingsList('focus.blockDomains', () => []),
    'another first day of the week': () => storage.saveSettings({ weekStart: 1 }),
    'grouping changed': () => storage.saveSettings({ groupSubdomains: false }),
    'watching stops sooner': () => storage.saveSettings({ media: { maxMinutes: 1 } }),
    'idle sooner': () => storage.saveSettings({ idleSeconds: 15 }),
    'tracking off': () => storage.saveSettings({ enabled: false }),
    'settings restored from a file': () => storage.importSettingsOnly({ app: 'TimeTrack', days: {}, settings: { siteLimits: {}, blockedHours: [] } }),
  };
  const guarded = ({ weekStart, groupSubdomains, media, idleSeconds, lock, siteLimits, limitActions, limitExtensions, blacklist, blockedHours, tagDailyLimits, focus, enabled }) => ({ weekStart, groupSubdomains, media, idleSeconds, lock, siteLimits, limitActions, limitExtensions, blacklist, blockedHours, tagDailyLimits, strict: focus.strict, sites: focus.blockDomains, enabled });
  for (const [name, attempt] of Object.entries(attempts)) {
    await start(rules);
    const before = guarded(await storage.getSettings());
    await attempt();
    const after = await storage.getSettings();
    if (name === 'hours shortened') assert.ok(after.blockedHours.some((r) => r.to === '07:00'), name);
    else assert.deepEqual(guarded(after), before, name);
    assert.ok(['a.com', 'b.com'].every((d) => after.tags.Fun.includes(d)), name);
    assert.ok((await storage.getPending()).length > 0, `${name}: waits`);
  }
});

test('a waiting change can be given up, and a tag can be renamed without waiting', async () => {
  await start(block(10, { lock: { delay: '1h' }, tags: { Fun: ['a.com'] }, tagDailyLimits: { Fun: 5 }, blockedHours: [{ ...HOURS, tags: ['Fun'] }] }));
  await storage.removeSettingsMapEntry('siteLimits', 'example.com');
  await storage.cancelPending((await storage.getPending())[0].id);
  assert.deepEqual(await storage.getPending(), []);
  await storage.saveTag({ previousName: 'Fun', name: 'Play', domains: ['a.com'] });
  const s = await storage.getSettings();
  assert.deepEqual([s.tagDailyLimits, s.blockedHours[0].tags], [{ Play: 5 }, ['Play']]);
  assert.deepEqual(await storage.getPending(), []);
});

test('without a lock nothing waits', async () => {
  await start(block(10));
  await storage.removeSettingsMapEntry('siteLimits', 'example.com');
  await settle();
  assert.deepEqual((await storage.getSettings()).siteLimits, {});
  assert.deepEqual(await storage.getPending(), []);
});

test('a tag edited or renamed while a change to it waits keeps the edits', async () => {
  await start({ lock: { delay: '10m' }, tags: { Fun: ['a.com', 'b.com'] }, tagDailyLimits: { Fun: 30 } });
  await storage.saveTag({ name: 'Fun', domains: ['a.com'] });
  await storage.saveTag({ name: 'Fun', domains: ['a.com', 'b.com', 'c.com'] });
  await storage.setSettingsMapEntry('tagDailyLimits', 'Fun', 60);
  await storage.saveTag({ previousName: 'Fun', name: 'Games', domains: ['a.com', 'b.com', 'c.com'] });
  assert.equal((await storage.getPending()).length, 2);
  await pass(660, { active: true });
  const { tags, tagDailyLimits } = await storage.getSettings();
  assert.deepEqual([tags, tagDailyLimits], [{ Games: ['a.com', 'c.com'] }, { Games: 60 }]);
});

test('a site the daily limit leaves open still gets the notice', async () => {
  await start({ dailyLimitMinutes: 1, limitActions: { 'daily:': 'block' }, alwaysAllowed: ['example.com'] });
  await use(2);
  assert.ok(!blockedTab());
  assert.equal(sim.notifications.length, 1);
});

test('the block page is not told to let go between two work phases without a break', async () => {
  await start({ focus: { ...FOCUS, defaultMinutes: 5, breakMinutes: 0, cycles: 2 } });
  await send('startFocus');
  assert.ok(blockedTab());
  sim.shiftClock(5 * 60_000 + 10);                            // the page's own clock is first; the worker's timer comes later
  assert.equal((await view()).blocked, true);
});

test('merging two sites moves their background sound too', async () => {
  await start();
  const key = 'ttt_day_2026-05-30';
  await sim.local.set({ [key]: { domains: {}, hours: new Array(24).fill(0), bg: { 'old.com': 40, 'new.com': 5 } }, ttt_index: ['2026-05-30'] });
  await storage.mergeDomainAlias('old.com', 'new.com');
  assert.deepEqual((await sim.local.get(key))[key].bg, { 'new.com': 45 });
});
