// Drives the REAL background.js tracking engine against a mocked browser:
// tabs/windows/idle/alarms + a controllable clock. Verifies that active time is
// actually accumulated, that a long silence isn't credited, and that
// idle pauses counting.

import { test, before } from 'node:test';
import assert from 'node:assert/strict';

// The fake clock starts at today's local noon, not "now": tests advance it by tens of minutes, and
// starting at 23:40 would push a visit across midnight and split it between two day records (the
// suite used to fail when run in the last hour of the day).
const noon = new Date();
noon.setHours(12, 0, 0, 0);
let clock = noon.getTime();
const realNow = Date.now;
Date.now = () => clock;
performance.now = () => clock - noon.getTime();      // the engine measures with the monotonic clock

let mockBytesInUse = 0; // controllable per-test for the storage-quota-warning tests

function area({ trackBytes = false } = {}) {
  const store = new Map();
  return {
    _store: store,
    async get(keys) {
      if (keys == null) { const o = {}; for (const [k, v] of store) o[k] = v; return o; }
      if (typeof keys === 'string') return store.has(keys) ? { [keys]: store.get(keys) } : {};
      if (Array.isArray(keys)) { const o = {}; for (const k of keys) if (store.has(k)) o[k] = store.get(k); return o; }
      const o = {}; for (const k of Object.keys(keys)) o[k] = store.has(k) ? store.get(k) : keys[k]; return o;
    },
    async set(obj) { for (const [k, v] of Object.entries(obj)) store.set(k, structuredClone(v)); },
    async remove(keys) { for (const k of (Array.isArray(keys) ? keys : [keys])) store.delete(k); },
    async getBytesInUse() { return trackBytes ? mockBytesInUse : 0; },
  };
}

const listeners = {};
function evt() { const fns = []; return { addListener: (f) => fns.push(f), _fire: (...a) => Promise.all(fns.map((f) => f(...a))), _fns: fns }; }

// Mutable active tab the engine will "see".
const activeTab = { id: 1, url: 'https://youtube.com/watch?v=1', audible: false };
let messageListener = null;

let createdNotifications = [];
// A registry-backed chrome.alarms: create() replaces (and so restarts) an existing alarm, get() finds it.
const alarmRegistry = new Map();
const alarmCreates = [];

globalThis.chrome = {
  storage: { local: area({ trackBytes: true }), session: area() },
  tabs: {
    query: async (q) => (q && q.active ? [activeTab] : [activeTab]),
    update: async () => {},
    onActivated: evt(), onUpdated: evt(), onRemoved: evt(),
  },
  windows: {
    WINDOW_ID_NONE: -1,
    getLastFocused: async () => ({ id: 1, focused: true }),
    onFocusChanged: (listeners.focus = evt()),
  },
  idle: {
    setDetectionInterval: () => {},
    queryState: async () => 'active',
    onStateChanged: (listeners.idle = evt()),
  },
  alarms: {
    create: (name, info) => { alarmCreates.push(name); alarmRegistry.set(name, { name, ...info }); },
    get: async (name) => alarmRegistry.get(name),
    onAlarm: (listeners.alarm = evt()),
  },
  commands: { onCommand: evt() },
  action: { setBadgeBackgroundColor: () => {}, setBadgeText: () => {} },
  notifications: {
    create: (id, opts) => { createdNotifications.push({ id, opts }); },
    clear: () => {},
    onButtonClicked: evt(),
  },
  runtime: {
    getURL: (p) => `chrome-extension://test/${p}`,
    onMessage: { addListener: (f) => { messageListener = f; } },
    onStartup: { addListener: () => {} },
    onInstalled: { addListener: () => {} },
  },
};

await import('./helpers/node-locales.js');   // i18n loads dictionaries via fetch(); give Node a disk loader
const storage = await import('../../extension/src/lib/storage.js');
const { dayKey } = await import('../../extension/src/lib/utils.js');
function send(msg) { return new Promise((res) => { messageListener(msg, {}, res); }); }
const settle = () => new Promise((r) => setTimeout(r, 30));

function youtubeSeconds() {
  for (const [k, v] of chrome.storage.local._store) {
    if (k.startsWith('ttt_day_') && v.domains['youtube.com']) return v.domains['youtube.com'].t;
  }
  return 0;
}

before(async () => {
  await import('../../extension/background.js'); // runs init(), registers listeners, starts a segment
  await settle();
});

test('counts active time on the focused, non-idle tab', async () => {
  await send({ type: 'flush' });      // commit baseline (~0s)
  clock += 60_000;                    // 60s pass on youtube.com
  await send({ type: 'flush' });      // commit the minute
  const t = youtubeSeconds();
  assert.ok(t >= 58 && t <= 62, `expected ~60s, got ${t}`);
});

test('ten minutes with no sign of life add at most half a minute (dormancy guard)', async () => {
  const base = youtubeSeconds();
  clock += 10 * 60_000;               // pretend 10 minutes elapsed with no heartbeat
  await send({ type: 'flush' });
  const added = youtubeSeconds() - base;
  assert.ok(added > 0 && added <= 30, `added ${added}s`);
});

test('going idle pauses counting', async () => {
  await send({ type: 'flush' });
  const base = youtubeSeconds();
  await listeners.idle._fire('idle');  // user goes idle
  await settle();                      // let the idle-triggered refresh drain
  clock += 5 * 60_000;                 // 5 idle minutes
  await send({ type: 'flush' });
  assert.equal(youtubeSeconds(), base, 'time was counted while idle');
});

test('live counter reports the current domain', async () => {
  await listeners.idle._fire('active'); // come back
  await settle();
  const live = await send({ type: 'getLive' });
  assert.equal(live.enabled, true);
  assert.equal(live.currentDomain, 'youtube.com');
  assert.equal(live.counting, true);
});

test('a blacklisted domain is not counted', async () => {
  await send({ type: 'flush' });                 // commit whatever segment is open
  const base = youtubeSeconds();
  await storage.saveSettings({ blacklist: ['youtube.com'] });
  await send({ type: 'settingsChanged' });        // re-evaluate the current tab under new settings
  clock += 60_000;                                // a minute passes on the now-blacklisted tab
  await send({ type: 'flush' });
  assert.equal(youtubeSeconds(), base, 'counted time on a blacklisted domain');
  await storage.saveSettings({ blacklist: [] });  // restore for later tests
  await send({ type: 'settingsChanged' });
});

test('disabling tracking stops counting', async () => {
  await send({ type: 'setEnabled', value: false });
  const base = youtubeSeconds();
  clock += 60_000;
  await send({ type: 'flush' });
  assert.equal(youtubeSeconds(), base, 'counted while disabled');
});

test('daily limit fires an 80% warning then a 100%-reached notification, each once', async () => {
  await send({ type: 'setEnabled', value: true });
  await storage.saveSettings({ notifyLimits: true, dailyLimitMinutes: 10, blacklist: [] }); // 600s
  const today = dayKey();
  await chrome.storage.local.remove([`ttt_day_${today}`, 'ttt_index']); // clean slate for exact limit math
  await send({ type: 'settingsChanged' });

  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 500, hour: 12 }); // 83% of 600s
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  const warn = createdNotifications.find((n) => n.id === `daily:${today}:80`);
  assert.ok(warn, 'expected an 80% warning notification');
  assert.equal(warn.opts.buttons?.length, 1, 'limit notifications offer a snooze button');

  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 150, hour: 12 }); // now 650s, past 600s
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  const reached = createdNotifications.find((n) => n.id === `daily:${today}`);
  assert.ok(reached, 'expected the 100%-reached notification');

  // Both are deduped for the rest of the day: flushing again fires neither again.
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  assert.equal(createdNotifications.filter((n) => n.id.startsWith('daily:')).length, 0);

  await storage.saveSettings({ dailyLimitMinutes: 0 }); // restore for later tests
});

test('snoozing a limit notification suppresses it for the snooze window', async () => {
  await storage.setSettingsMapEntry('siteLimits', 'youtube.com', 5); // 300s
  const today = dayKey();
  await chrome.storage.local.remove([`ttt_day_${today}`, 'ttt_index']);
  await send({ type: 'settingsChanged' });

  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 260, hour: 12 }); // 87% of 300s
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  const warnId = `site:${today}:youtube.com:80`;
  assert.ok(createdNotifications.some((n) => n.id === warnId), 'expected the site 80% warning');

  await chrome.notifications.onButtonClicked._fire(warnId, 0); // click its snooze button
  await settle();

  // Push well past 100% - normally fires the reached notification, but the
  // snooze should suppress both it and any repeat of the warning.
  createdNotifications = [];
  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 100, hour: 12 }); // 360s > 300s
  await send({ type: 'flush' });
  await settle();
  assert.equal(createdNotifications.filter((n) => n.id.startsWith('site:')).length, 0, 'snoozed limit should not fire');

  await storage.removeSettingsMapEntry('siteLimits', 'youtube.com'); // restore for later tests (the old saveSettings({siteLimits:{}}) was a silent no-op)
});

test('the session log records visits only when enabled, and one visit survives the 1-minute tick', async () => {
  await send({ type: 'setEnabled', value: true });
  await storage.saveSettings({ blacklist: [], notifyLimits: false, sessionLog: false });
  await send({ type: 'settingsChanged' });
  const today = dayKey();
  const sessionKeys = () => [...chrome.storage.local._store.keys()].filter((k) => k.startsWith('ttt_sess_'));
  for (const k of sessionKeys()) await chrome.storage.local.remove(k);

  await send({ type: 'flush' });
  clock += 60_000;
  await send({ type: 'flush' });
  assert.deepEqual(sessionKeys(), [], 'off by default: nothing is recorded');

  await storage.saveSettings({ sessionLog: true });
  await send({ type: 'settingsChanged' });
  await send({ type: 'flush' });          // open a fresh segment under the new setting
  for (let i = 0; i < 3; i++) { clock += 60_000; await send({ type: 'flush' }); }   // three ticks on the same site
  const logs = (await storage.getSessions([today]))[today];
  assert.equal(logs.length, 1, 'three contiguous ticks are one visit');
  assert.equal(logs[0][0], 'youtube.com');
  assert.ok(logs[0][2] >= 175 && logs[0][2] <= 181, `expected ~180s, got ${logs[0][2]}`);

  activeTab.url = 'https://github.com/x';                      // switch site, then back
  await listeners.idle._fire('active');
  await send({ type: 'flush' });
  clock += 30_000; await send({ type: 'flush' });
  activeTab.url = 'https://youtube.com/watch?v=1';
  await send({ type: 'flush' });
  clock += 30_000; await send({ type: 'flush' });
  const after = (await storage.getSessions([today]))[today].map((e) => e[0]);
  assert.deepEqual(after, ['youtube.com', 'github.com', 'youtube.com'], 'each switch starts a new visit');
  await storage.saveSettings({ sessionLog: false });
});

test('a weekly category budget fires an 80% warning then a reached notification, each once, and can be snoozed', async () => {
  const { startOfWeek } = await import('../../extension/src/lib/utils.js');
  await storage.saveSettings({ notifyLimits: true, dailyLimitMinutes: 0, blacklist: [], weekStart: 0 });
  await storage.setSettingsMapEntry('categoryBudgets', 'entertainment', 10);          // youtube.com is entertainment → 600 s
  const today = dayKey();
  const weekKey = dayKey(startOfWeek(new Date(), 0));
  await chrome.storage.local.remove([`ttt_day_${today}`, 'ttt_index']);
  await send({ type: 'settingsChanged' });

  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 500, hour: 12 });   // 83%
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  const warnId = `cat:${weekKey}:entertainment:80`;
  assert.ok(createdNotifications.some((n) => n.id === warnId), 'expected the 80% category-budget warning');

  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 150, hour: 12 });   // 108%
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  assert.ok(createdNotifications.some((n) => n.id === `cat:${weekKey}:entertainment`), 'expected the budget-reached notification');

  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  assert.equal(createdNotifications.filter((n) => n.id.startsWith('cat:')).length, 0, 'both are deduped for the week');

  // a snoozed budget stays quiet even when it would otherwise fire
  await chrome.storage.local.remove('ttt_notified');
  await chrome.notifications.onButtonClicked._fire(warnId, 0);
  await settle();
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  assert.equal(createdNotifications.filter((n) => n.id.startsWith('cat:')).length, 0, 'snoozed budget should not fire');

  await storage.removeSettingsMapEntry('categoryBudgets', 'entertainment');
  await Promise.all([chrome.storage.local.remove('ttt_notified'), chrome.storage.session.remove('ttt_snoozed')]);
});

test('a weekly tag budget fires its 80% warning and reached notification once each, only for sites in the tag', async () => {
  const { startOfWeek } = await import('../../extension/src/lib/utils.js');
  await storage.saveSettings({ notifyLimits: true, dailyLimitMinutes: 0, blacklist: [], weekStart: 0 });
  await storage.setSettingsMapEntry('tags', 'Fun', ['youtube.com']);
  await storage.setSettingsMapEntry('tagBudgets', 'Fun', 10);                       // 600 s
  const today = dayKey();
  const weekKey = dayKey(startOfWeek(new Date(), 0));
  await chrome.storage.local.remove([`ttt_day_${today}`, 'ttt_index']);
  await send({ type: 'settingsChanged' });

  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 500, hour: 12 });   // 83%
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  assert.ok(createdNotifications.some((n) => n.id === `tag:${weekKey}:Fun:80`), 'expected the 80% tag-budget warning');

  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 150, hour: 12 });   // 108%
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  assert.ok(createdNotifications.some((n) => n.id === `tag:${weekKey}:Fun`), 'expected the tag budget-reached notification');

  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  assert.equal(createdNotifications.filter((n) => n.id.startsWith('tag:')).length, 0, 'both are deduped for the week');

  await storage.removeSettingsMapEntry('tagBudgets', 'Fun');
  await storage.removeSettingsMapEntry('tags', 'Fun');
  await Promise.all([chrome.storage.local.remove('ttt_notified'), chrome.storage.session.remove('ttt_snoozed')]);
});

// ---------------------------------------------------------------- 2.1: rules on multi-product domains, tag snooze
const secondsOf = async (domain) => (await storage.getDay(dayKey()))?.domains[domain]?.t || 0;

test('"never track google.com" also stops Gmail', async () => {
  await storage.saveSettings({ blacklist: ['google.com'] });
  activeTab.url = 'https://mail.google.com/mail/u/0';
  await send({ type: 'flush' });
  const before = await secondsOf('mail.google.com');
  clock += 60_000;
  await send({ type: 'flush' });
  assert.equal(await secondsOf('mail.google.com'), before);
  await storage.saveSettings({ blacklist: [] });
  activeTab.url = 'https://youtube.com/watch?v=1';
  await send({ type: 'flush' });
});

test('a daily limit on google.com counts all its products together, and a product keeps its own limit too', async () => {
  const today = dayKey();
  await chrome.storage.local.remove([`ttt_day_${today}`, 'ttt_index', 'ttt_notified']);
  await storage.saveSettings({ notifyLimits: true, dailyLimitMinutes: 0 });
  await storage.setSettingsMapEntry('siteLimits', 'google.com', 10);
  await storage.setSettingsMapEntry('siteLimits', 'mail.google.com', 5);
  await storage.addTime({ dateKey: today, domain: 'docs.google.com', seconds: 400, hour: 12 });
  await storage.addTime({ dateKey: today, domain: 'mail.google.com', seconds: 250, hour: 12 });   // 650 of 600; mail 250 of 300
  activeTab.url = 'https://mail.google.com/';
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  const ids = createdNotifications.map((n) => n.id);
  assert.ok(ids.includes(`site:${today}:google.com`), ids.join());
  assert.ok(ids.includes(`site:${today}:mail.google.com:80`), ids.join());
  await storage.removeSettingsMapEntry('siteLimits', 'google.com');
  await storage.removeSettingsMapEntry('siteLimits', 'mail.google.com');
  activeTab.url = 'https://youtube.com/watch?v=1';
  await send({ type: 'flush' });
});

test('the snooze button on a tag-budget notification works', async () => {
  const { startOfWeek } = await import('../../extension/src/lib/utils.js');
  const today = dayKey();
  const weekKey = dayKey(startOfWeek(new Date(), 0));
  await chrome.storage.local.remove([`ttt_day_${today}`, 'ttt_index', 'ttt_notified']);
  await chrome.storage.session.remove('ttt_snoozed');
  await storage.saveSettings({ weekStart: 0, notifyLimits: true });
  await storage.setSettingsMapEntry('tags', 'Fun', ['youtube.com']);
  await storage.setSettingsMapEntry('tagBudgets', 'Fun', 10);
  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 500, hour: 12 });
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  const warn = `tag:${weekKey}:Fun:80`;
  assert.ok(createdNotifications.some((n) => n.id === warn));
  await chrome.notifications.onButtonClicked._fire(warn, 0);
  await settle();
  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 200, hour: 12 });   // over the budget
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  assert.deepEqual(createdNotifications.filter((n) => n.id.startsWith('tag:')), []);
  await storage.removeSettingsMapEntry('tagBudgets', 'Fun');
  await storage.removeSettingsMapEntry('tags', 'Fun');
  await Promise.all([chrome.storage.local.remove('ttt_notified'), chrome.storage.session.remove('ttt_snoozed')]);
});

test('a daily limit on a tag warns at 80%, notifies at 100%, once each, and can be snoozed', async () => {
  const today = dayKey();
  await chrome.storage.local.remove([`ttt_day_${today}`, 'ttt_index', 'ttt_notified']);
  await chrome.storage.session.remove('ttt_snoozed');
  await storage.saveSettings({ notifyLimits: true, dailyLimitMinutes: 0 });
  await storage.setSettingsMapEntry('tags', 'Video', ['youtube.com']);
  await storage.setSettingsMapEntry('tagDailyLimits', 'Video', 10);
  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 500, hour: 12 });
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  const warn = `tagday:${today}:Video:80`;
  const own = () => createdNotifications.filter((n) => n.id.startsWith('tagday:'));
  assert.deepEqual(own().map((n) => n.id), [warn]);
  assert.match(own()[0].opts.message, /Video/);
  await chrome.notifications.onButtonClicked._fire(warn, 0);
  await settle();
  await storage.addTime({ dateKey: today, domain: 'youtube.com', seconds: 200, hour: 12 });
  createdNotifications = [];
  await send({ type: 'flush' });
  await settle();
  assert.deepEqual(own(), [], 'snoozed');
  await chrome.storage.session.remove('ttt_snoozed');
  await send({ type: 'flush' });
  await settle();
  assert.deepEqual(own().map((n) => n.id), [`tagday:${today}:Video`]);
  await storage.removeSettingsMapEntry('tagDailyLimits', 'Video');
  await storage.removeSettingsMapEntry('tags', 'Video');
  await Promise.all([chrome.storage.local.remove('ttt_notified'), chrome.storage.session.remove('ttt_snoozed')]);
});

// ---------------------------------------------------------------- 1.7: alarms, hourly jobs, incognito
test('the tick and backup alarms are each created exactly once on the first start', () => {
  assert.deepEqual([...alarmCreates].sort(), ['ttt_backup', 'ttt_tick']);
  assert.equal(alarmRegistry.get('ttt_backup').periodInMinutes, 60);
});

test('the 1-minute tick runs the hourly jobs about once an hour, even if the 60-minute alarm never fires', async () => {
  const stamp = async () => (await storage.getMeta()).lastHourlyJobs || 0;
  clock += 61 * 60_000;                                   // an hour passes with no ttt_backup alarm at all
  await listeners.alarm._fire({ name: 'ttt_tick' });
  await settle();
  const first = await stamp();
  assert.equal(first, clock, 'the hourly jobs ran from the tick');

  clock += 60_000;                                        // the next tick, a minute later: throttled
  await listeners.alarm._fire({ name: 'ttt_tick' });
  await settle();
  assert.equal(await stamp(), first, 'not again within the hour');

  clock += 61 * 60_000;
  await listeners.alarm._fire({ name: 'ttt_tick' });
  await settle();
  assert.equal(await stamp(), clock, 'and again after another hour');
});

test('time in a private-browsing tab is never recorded, even if the extension is allowed there', async () => {
  await send({ type: 'flush' });
  const base = youtubeSeconds();
  activeTab.incognito = true;
  await send({ type: 'settingsChanged' });                // re-read the active tab
  clock += 60_000;
  await send({ type: 'flush' });
  assert.equal(youtubeSeconds(), base, 'counted time in an incognito tab');
  activeTab.incognito = false;
  await send({ type: 'settingsChanged' });
});

test('a storage-quota warning fires once when local storage crosses the threshold', async () => {
  // Storage warnings use notify()'s default '' id (not snoozable/deduped-by-id
  // like limit notifications), so detect them by their message content instead
  // (the notif.storageWarn.* keys), since other plain notify() calls (e.g. the
  // weekly summary, if it happens to also fire on this alarm tick) share that
  // same empty id.
  mockBytesInUse = 0;
  createdNotifications = [];
  await listeners.alarm._fire({ name: 'ttt_backup' });
  await settle();
  const hasWarnBelow = createdNotifications.some((n) => /TimeTrack is using|משתמש ב-/.test(n.opts?.message || ''));
  assert.equal(hasWarnBelow, false, 'no warning below the threshold');

  mockBytesInUse = 260 * 1024 * 1024; // over the 250MB threshold
  createdNotifications = [];
  await listeners.alarm._fire({ name: 'ttt_backup' });
  await settle();
  const warned = createdNotifications.some((n) => /TimeTrack is using|משתמש ב-/.test(n.opts?.message || ''));
  assert.ok(warned, 'expected a storage warning once over the threshold');

  // Deduped via meta.lastStorageWarning: firing the alarm again does not repeat it.
  createdNotifications = [];
  await listeners.alarm._fire({ name: 'ttt_backup' });
  await settle();
  const warnedAgain = createdNotifications.some((n) => /TimeTrack is using|משתמש ב-/.test(n.opts?.message || ''));
  assert.equal(warnedAgain, false, 'storage warning should be deduped, not repeated on every alarm tick');

  mockBytesInUse = 0;
  Date.now = realNow; // restore for any later files (each file is its own process anyway)
});

test('a backup that keeps failing raises one stale-backup notification a day, and none when warnings are off', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  Date.now = () => clock;
  try {
    await storage.saveSettings({ backupWarnDays: 3, backup: { endpointUrl: 'https://backup.example/in', lastBackup: clock - 5 * 86_400_000 } });
    await chrome.storage.local.remove('ttt_backup_state');   // as on an upgrade: the target inherits the old date
    await chrome.storage.local.remove('ttt_notified');
    const stale = (list) => list.filter((n) => /הגיבוי לא מצליח|aren't succeeding/.test(n.opts?.title || ''));
    createdNotifications = [];
    await listeners.alarm._fire({ name: 'ttt_backup' });
    await settle();
    assert.equal(stale(createdNotifications).length, 1, 'warned once');
    assert.match(createdNotifications.find((n) => /הגיבוי לא מצליח/.test(n.opts?.title || '')).opts.message, /5/);
    createdNotifications = [];
    await listeners.alarm._fire({ name: 'ttt_backup' });
    await settle();
    assert.equal(stale(createdNotifications).length, 0, 'not again the same day');

    await chrome.storage.local.remove('ttt_notified');
    await storage.saveSettings({ backupWarnDays: 0 });
    createdNotifications = [];
    await listeners.alarm._fire({ name: 'ttt_backup' });
    await settle();
    assert.equal(stale(createdNotifications).length, 0, 'warnings switched off');
  } finally {
    globalThis.fetch = realFetch;
    await storage.saveSettings({ backup: { endpointUrl: '', lastBackup: 0 } });
  }
});

test('a later worker start leaves the existing alarms alone (re-creating one restarts its countdown)', async () => {
  const before = alarmCreates.length;
  const backupAlarm = alarmRegistry.get('ttt_backup');
  await import('../../extension/background.js?cold-start');    // a fresh module instance = a cold worker start
  await settle();
  assert.equal(alarmCreates.length, before, 'init() created an alarm that already existed');
  assert.equal(alarmRegistry.get('ttt_backup'), backupAlarm);
});
