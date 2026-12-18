// The pure measuring engine: the rules, and a property test over random event sequences.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, openSeconds, readState, splitByHour, step } from '../../extension/src/lib/engine.js';

const OPTIONS = { idleSeconds: 60, media: { watch: true, background: false, maxMinutes: 180 } };
const CTX = { enabled: true, domain: 'a.com', focused: true, idle: 'active', audible: false };
const NOON = new Date(2026, 5, 10, 12).getTime();
const total = (pieces) => Math.round(pieces.reduce((s, p) => s + p.seconds, 0) * 10) / 10;

/** A run of the engine that adds up what it credits. */
function run(options = OPTIONS, start = NOON) {
  let wall = start;
  let mono = 0;
  let boot = 'one';
  let state = emptyState();
  const r = {
    t: {}, w: 0, g: 0, visits: [], bg: {}, pieces: [],
    get state() { return state; },
    at(seconds, ctx = {}, clock = {}) {
      wall += seconds * 1000;
      mono += seconds * 1000;
      const out = step(state, { ...CTX, ...ctx }, { now: wall, mono, boot, ...clock }, options);
      state = out.state;
      const { commit } = out;
      if (commit.domain) r.t[commit.domain] = Math.round(((r.t[commit.domain] || 0) + total(commit.pieces)) * 10) / 10;
      if (commit.watching) r.w += total(commit.pieces);
      r.g += total(commit.unsure);
      r.pieces.push(...commit.pieces);
      if (commit.visit) r.visits.push(commit.visit.domain);
      for (const site of commit.background.domains) r.bg[site] = (r.bg[site] || 0) + total(commit.background.pieces);
      return r;
    },
    shiftWall(ms) { wall += ms; },
    newWorker() { boot += '+'; mono = 0; },
  };
  return r;
}

test('a video in the focused window counts as watching, and stops at the cap', () => {
  const r = run().at(0, { audible: true });
  r.at(30, { audible: true }).at(30, { audible: true, idle: 'idle' });
  for (let i = 0; i < 10 * 120; i++) r.at(30, { audible: true, idle: 'idle' });    // ten hours
  assert.equal(r.t['a.com'], 60 + 180 * 60);
  assert.equal(r.w, 180 * 60);
  assert.equal(r.state.reason, 'watchcap');
  r.at(30, { audible: true }).at(30, { audible: true });                           // a touch starts over
  assert.equal(r.t['a.com'], 60 + 180 * 60 + 30);
});

test('no cap when it is 0, and no watching when it is off', () => {
  const forever = run({ ...OPTIONS, media: { ...OPTIONS.media, maxMinutes: 0 } }).at(0, { audible: true, idle: 'idle' });
  for (let i = 0; i < 1200; i++) forever.at(30, { audible: true, idle: 'idle' });
  assert.equal(forever.t['a.com'], 36000);
  const off = run({ ...OPTIONS, media: { ...OPTIONS.media, watch: false } }).at(0, { audible: true, idle: 'idle' }).at(30, { audible: true, idle: 'idle' });
  assert.equal(off.t['a.com'], undefined);
  assert.equal(off.state.reason, 'idle');
});

test('sound that stops for less than a minute is still watching', () => {
  const r = run().at(0, { audible: true, idle: 'idle' });
  r.at(30, { idle: 'idle' }).at(30, { idle: 'idle' });
  assert.equal(r.state.mode, 'watching');
  r.at(30, { idle: 'idle' }).at(30, { idle: 'idle' });
  assert.equal(r.state.mode, 'none');
  assert.equal(r.t['a.com'], 90);
});

test('a locked screen and another window never count', () => {
  for (const ctx of [{ idle: 'locked' }, { focused: false }, { enabled: false }, { domain: null }, { excluded: true }]) {
    const r = run().at(0, { audible: true, ...ctx });
    for (let i = 0; i < 20; i++) r.at(30, { audible: true, ...ctx });
    assert.deepEqual(r.t, {}, JSON.stringify(ctx));
  }
});

test('an excluded site is not even kept in the open segment', () => {
  const r = run().at(0, { excluded: true, domain: 'secret.com' });
  assert.doesNotMatch(JSON.stringify(r.state), /secret\.com/);
});

test('the stretch before going idle is marked, up to the idle threshold', () => {
  const r = run().at(0).at(30).at(30).at(30).at(20, { idle: 'idle' });
  assert.equal(r.t['a.com'], 110);
  assert.equal(r.g, 60);
  const short = run().at(0).at(25, { idle: 'idle' });
  assert.equal(short.g, 25);
  assert.equal(run().at(0).at(50, { idle: 'locked' }).g, 0, 'locking the computer is input');
  assert.equal(run().at(0, { audible: true }).at(60, { idle: 'idle', audible: true }).g, 0, 'a video explains the quiet');
});

test('sleep and a closed browser add at most half a tick', () => {
  assert.equal(run().at(0).at(8 * 3600).t['a.com'], 15);
  assert.equal(run().at(0).at(40, {}, { restarted: true }).t['a.com'], 15);
  assert.equal(run().at(0).at(5, {}, { restarted: true }).t['a.com'], 5);
  const other = run().at(0);
  other.newWorker();
  assert.equal(other.at(20).t['a.com'] ?? 0, 20, 'a new worker goes by the wall clock');
});

test('moving the clock changes nothing within a worker run', () => {
  for (const ms of [-3600_000, 3600_000, -86400_000 * 400, 86400_000 * 400]) {
    const r = run().at(0).at(30);
    r.shiftWall(ms);
    r.at(30).at(30).at(29);
    assert.equal(r.t['a.com'], 119, `${ms}`);
  }
});

test('visits: from another site, or back after more than 30 seconds', () => {
  const r = run().at(0).at(10, { domain: 'b.com' }).at(5, { domain: 'a.com' });
  assert.deepEqual(r.visits, ['a.com', 'b.com', 'a.com']);
  r.at(5, { domain: null }).at(20, { domain: 'a.com' });
  assert.equal(r.visits.length, 3, 'a moment on a new tab is the same visit');
  r.at(5, { domain: null }).at(31, { domain: 'a.com' });
  assert.equal(r.visits.length, 4);
});

test('background sound is kept apart, and not while the screen is locked', () => {
  const listening = { ...OPTIONS, media: { ...OPTIONS.media, background: true } };
  const r = run(listening).at(0, { background: ['radio.com', 'a.com'] }).at(30, { background: ['radio.com'], idle: 'locked' }).at(30, { background: ['radio.com'], idle: 'locked' });
  assert.deepEqual(r.bg, { 'radio.com': 30 });
  assert.equal(r.t['a.com'], 30);
});

test('when the watch cap cuts a segment, other tabs\' sound in it is still recorded whole', () => {
  const opts = { ...OPTIONS, media: { ...OPTIONS.media, background: true, maxMinutes: 1 } };
  const heard = { audible: true, idle: 'idle', background: ['radio.com'] };
  const r = run(opts).at(0, { ...heard, idle: 'active' }).at(45, heard).at(45, heard).at(45, heard);
  assert.equal(r.bg['radio.com'], 135);
});

test('time is cut at full hours and at midnight, also across a clock change', () => {
  const start = new Date(2026, 5, 10, 23, 59, 30).getTime();
  assert.deepEqual(splitByHour(start, 60_000).map((p) => [p.dateKey, p.hour, p.seconds, p.startSec]),
    [['2026-06-10', 23, 30, 86370], ['2026-06-11', 0, 30, 0]]);
  // Every day of a year that has both changes, wherever the tests run.
  for (let d = 0; d < 366; d++) {
    const from = new Date(2028, 0, 1 + d, 0, 30).getTime();
    const pieces = splitByHour(from, 6 * 3600_000);
    assert.equal(total(pieces), 6 * 3600);
    assert.ok(pieces.every((p) => p.seconds > 0 && p.seconds <= 3600 && new Date(from).getDate() === Number(p.dateKey.slice(8))));
  }
});

test('a damaged stored state starts fresh', () => {
  for (const raw of [undefined, null, 5, {}, { since: 'x' }]) assert.deepEqual(readState(raw), emptyState());
  assert.equal(readState({ since: 5, domain: 7, mode: 'active' }).domain, null);
  assert.equal(openSeconds({ ...emptyState(), mode: 'active', since: NOON, boot: 'b', mono: 0 }, { now: NOON, mono: 5000, boot: 'b' }), 5);
});

// mulberry32
function prng(a) {
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

test('10,000 random event sequences: never more than passed, no overlap, every part within the whole', () => {
  const rand = prng(20261216);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  for (let n = 0; n < 10_000; n++) {
    const steady = n % 2 === 0;                                   // half of them never touch the wall clock
    const start = NOON + Math.floor(rand() * 365 * 86400) * 1000 + Math.floor(rand() * 1000);
    const r = run({ idleSeconds: pick([15, 60, 600]), media: { watch: rand() < 0.8, background: rand() < 0.5, maxMinutes: pick([0, 1, 180]) } }, start);
    let passed = 0;
    for (let i = 0; i < 12; i++) {
      const gap = pick([0, 0.05, 0.9, 3.333, 29.95, 30, 89, 400, 30000]);
      if (rand() < 0.15) r.newWorker();
      else if (!steady && rand() < 0.15) r.shiftWall(pick([-3600_000, 3600_000, -86400_000]));
      const before = r.pieces.length;
      r.at(gap, { domain: pick(['a.com', 'b.com', null]), idle: pick(['active', 'active', 'idle', 'locked']), audible: rand() < 0.4, focused: rand() < 0.8, background: ['c.com'] });
      passed += gap;
      const fresh = r.pieces.slice(before);
      assert.ok(fresh.every((p) => p.seconds > 0 && p.hour >= 0 && p.hour < 24), `sequence ${n}`);
    }
    const credited = total(r.pieces);
    assert.ok(credited <= passed + 0.1, `sequence ${n}: ${credited} of ${passed}`);
    assert.ok(Math.abs(credited - Object.values(r.t).reduce((a, b) => a + b, 0)) < 0.1);
    assert.ok(r.w + r.g <= credited + 0.1, `sequence ${n}: parts`);
    // The hour that repeats when the clock goes back can't be placed from a local time alone.
    const oneOffset = new Set([start, start + passed * 1000].map((at) => new Date(at).getTimezoneOffset())).size === 1;
    if (steady && oneOffset) {
      const spans = r.pieces.map((p) => { const [y, m, d] = p.dateKey.split('-').map(Number); return [new Date(y, m - 1, d, p.hour).getTime() + (p.startSec % 3600) * 1000, p.seconds * 1000]; });
      for (let i = 1; i < spans.length; i++) assert.ok(spans[i][0] >= spans[i - 1][0] + spans[i - 1][1] - 1100, `sequence ${n}: overlap ${JSON.stringify(r.pieces.slice(i - 1, i + 1))}`);
    }
  }
});
