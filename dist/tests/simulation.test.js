// The real background.js against a simulated browser: what a person did, and what must be recorded.
// The first nine failed on 2.1.1, with the numbers in their names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY_MS, focusWindow, freshStart, input, lockScreen, open, pass, send, settle, sim, sleep, startWorker, stored } from './helpers/browser-sim.js';

const NOON = new Date(2026, 5, 10, 12);
const DAY = '2026-06-10';
const near = (actual, expected, by, what = '') => assert.ok(Math.abs(actual - expected) <= by, `${what} expected ${expected}±${by}, got ${actual}`);
const settings = (patch) => ({ ttt_settings: { language: 'en', ...patch } });

test('an hour of video with sound, nobody touching anything (was 60 s)', async () => {
  await freshStart(NOON);
  sim.tab.audible = true;
  await send('flush');
  await pass(3600);
  await send('flush');
  near(stored(DAY).t, 3600, 2);
  near(stored(DAY).w, 3540, 2, 'watched');
  assert.equal(stored(DAY).g, undefined);
});

test('the same with the old "count background audio" setting on (was 3540 s)', async () => {
  await freshStart(NOON, { ...settings({ countAudibleBackground: true }), ttt_meta: { version: 5 }, ttt_index: [DAY], [`ttt_day_${DAY}`]: { domains: {}, hours: new Array(24).fill(0) } });
  sim.tab.audible = true;
  await send('flush');
  await pass(3600);
  await send('flush');
  near(stored(DAY).t, 3600, 2);
  const migrated = sim.local._store.get('ttt_settings');
  assert.equal(migrated.media.background, false, 'recording every tab with sound is more than that setting asked for');
  assert.ok(!('countAudibleBackground' in migrated));
});

test('an hour behind a locked screen with sound (was 3600 s)', async () => {
  await freshStart(NOON, settings({ media: { background: true }, countAudibleBackground: true }));
  sim.tab.audible = true;
  await send('flush');
  await lockScreen();
  await pass(3600);
  await send('flush');
  near(stored(DAY).t, 0, 1);
});

test('ten times: ten seconds of use, then away (the idle wait is kept, and marked)', async () => {
  await freshStart(NOON);
  for (let i = 0; i < 10; i++) {
    input();
    await pass(10, { active: true });
    await pass(290);
  }
  await send('flush');
  const { t, g } = stored(DAY);
  near(t, 700, 12);
  near(t - g, 100, 12, 'surely active');
  const { getDay, saveSettings } = await import('../../extension/src/lib/storage.js');
  await saveSettings({ strictCounting: true });
  near((await getDay(DAY)).domains['example.com'].t, 100, 12, 'strict counting');
});

test('eight hours of sleep with no event before it (was 120 s)', async () => {
  for (const monotonicRuns of [true, false]) {
    await freshStart(NOON);
    await pass(60, { active: true });
    const before = stored(DAY).t;
    await sleep(8 * 3600, { monotonicRuns });
    assert.ok(stored(DAY).t - before <= 30, `added ${stored(DAY).t - before}`);
  }
});

test('100 events, 0.9 seconds apart (was 0 s)', async () => {
  await freshStart(NOON);
  for (let i = 0; i < 100; i++) {
    await pass(0.9, { active: true, stepSeconds: 0.9 });
    await sim.events.updated.fire(1, { status: 'complete' }, sim.tab);
    await settle();
  }
  near(stored(DAY).t, 90, 0.5);
});

test('119 seconds while the clock is moved an hour, back or forward (was 0 s)', async () => {
  for (const ms of [-3600_000, 3600_000]) {
    await freshStart(NOON);
    await pass(40, { active: true });
    sim.shiftClock(ms);
    await pass(79, { active: true });
    await send('flush');
    near(stored(DAY).t, 119, 2, `${ms}`);
  }
});

test('from 23:59:30 to 00:00:30 (was 60 and 0)', async () => {
  await freshStart(new Date(2026, 5, 10, 23, 59, 30));
  await pass(60, { active: true });
  await send('flush');
  near(stored(DAY).t, 30, 0.2);
  near(stored('2026-06-11').t, 30, 0.2);
});

test('the clock jumps 400 days ahead: nothing is deleted (was everything)', async () => {
  const days = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`2026-05-${String(i + 1).padStart(2, '0')}`, { domains: { 'example.com': { t: 60, v: 1 } }, hours: new Array(24).fill(0) }]));
  await freshStart(NOON, {
    ...settings({ retentionDays: 90 }),
    ttt_index: Object.keys(days),
    ...Object.fromEntries(Object.entries(days).map(([k, d]) => [`ttt_day_${k}`, d])),
  });
  await pass(60, { active: true });
  sim.shiftClock(400 * DAY_MS);
  await startWorker();
  await pass(120, { active: true });
  await send('prune');
  for (const key of Object.keys(days)) assert.ok(sim.local._store.has(`ttt_day_${key}`), key);
});

// ---------------------------------------------------------------- the worker and the browser around it
test('a worker that stops and starts again loses nothing and counts nothing twice', async () => {
  await freshStart(NOON);
  for (let i = 0; i < 10; i++) {
    await pass(47, { active: true });
    await startWorker();
  }
  await send('flush');
  near(stored(DAY).t, 470, 1);
});

test('a write that fails credits nothing, and the same time is credited once on the next try', async () => {
  await freshStart(NOON);
  await pass(20, { active: true });
  const { set } = sim.local;
  sim.local.set = async () => { throw new Error('disk full'); };
  await send('flush');
  await settle();
  sim.local.set = set;
  await pass(20, { active: true });
  await send('flush');
  near(stored(DAY).t, 40, 0.5);
});

test('closing the browser for a minute is not browsing', async () => {
  await freshStart(NOON);
  await pass(60, { active: true });
  const before = stored(DAY).t;
  sim.session._store.clear();
  sim.shiftClock(60_000);
  await startWorker();
  assert.ok(stored(DAY).t - before <= 30);
});

test('a window in the background stops counting, and its sound is recorded apart when asked', async () => {
  await freshStart(NOON, settings({ media: { background: true } }));
  sim.tab.audible = true;
  await send('flush');
  await focusWindow(false);
  await pass(300, { active: true });
  await send('flush');
  near(stored(DAY).t, 0, 1);
  near(sim.local._store.get(`ttt_day_${DAY}`).bg['example.com'], 300, 2);
});

// Linux window managers send WINDOW_ID_NONE around a switch between two Chrome windows, before or after the
// new window's id, and headless Chrome on Linux sends nothing more. The browser still has a window in front.
for (const [name, events] of [['the new window, then none', [2, -1]], ['none, and nothing after it', [-1]]]) {
  test(`switching to another Chrome window keeps counting: ${name} (was 0 s until the next tick)`, async () => {
    await freshStart(NOON);
    sim.tab.audible = true;
    await send('flush');
    for (const id of events) await sim.events.focus.fire(id);
    await settle();
    await pass(10);
    await send('flush');
    near(stored(DAY).t, 10, 1.5);
  });
}

test('a muted tab is not watching, and its sound is not recorded from the background', async () => {
  // Chrome keeps `audible` true for a tab the person muted; nothing can be heard there.
  await freshStart(NOON, settings({ media: { background: true } }));
  Object.assign(sim.tab, { audible: true, mutedInfo: { muted: true } });
  await send('flush');
  await pass(3600);
  await send('flush');
  assert.ok(stored(DAY).t < 600, `an hour of a muted video counted ${stored(DAY).t} s`);
  assert.ok(!stored(DAY).w, 'nothing is watched without sound');
  await focusWindow(false);
  await pass(300, { active: true });
  await send('flush');
  assert.ok(!sim.local._store.get(`ttt_day_${DAY}`).bg?.['example.com'], 'muted sound from another window is not recorded');
  delete sim.tab.mutedInfo;
});

test('a missed "idle" event is caught by the next tick', async () => {
  await freshStart(NOON);
  const { fire } = sim.events.idle;
  sim.events.idle.fire = async () => [];
  await pass(600);
  sim.events.idle.fire = fire;
  await send('flush');
  near(stored(DAY).t, 75, 16);
});

test('the live view says why nothing is counted', async () => {
  await freshStart(NOON);
  assert.equal((await send('getLive')).mode, 'active');
  await pass(61);
  assert.deepEqual([(await send('getLive')).mode, (await send('getLive')).reason], ['none', 'idle']);
  await focusWindow(false);
  assert.equal((await send('getLive')).reason, 'unfocused');
  await focusWindow(true);
  await open('https://video.example.com/b');
  await pass(5, { active: true });
  assert.equal((await send('getLive')).counting, true);
  near((await send('getLive')).liveSeconds, 5, 5);
});
