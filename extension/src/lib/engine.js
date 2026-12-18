// The measuring engine: how much time goes to which site, decided from what the browser reports.
// Pure (no chrome, no DOM, no clock of its own): step(state, context, clock, options) returns the next
// state and what to add to history. background.js only reads the browser and stores the result.
//
// One segment is open at a time. Every event and every tick closes it, credits what passed and opens the
// next one, so `since` is also the last sign of life. A segment is counted in one of two ways:
//   active    the window has focus and there was input within the idle threshold
//   watching  the window has focus and the page plays sound, but nobody touches the computer
// A locked screen never counts.

import { dayKey } from './utils.js';

/** How often the worker wakes to commit. */
export const TICK_SECONDS = 30;
/** No sign of life for longer than this: the computer slept or the browser was closed. */
const MAX_GAP_MS = 90_000;
/** Where in that gap use ended is unknown, up to one tick after the last sign of life: take the middle. */
const GAP_CREDIT_MS = (TICK_SECONDS * 1000) / 2;
/** Sound stops between videos and in quiet scenes; that is still watching. */
const QUIET_GRACE_MS = 60_000;
/** Back on the same site within this time is the same visit. */
const SAME_VISIT_MS = 30_000;
const UNIT_MS = 100;                            // history is kept in tenths of a second

/**
 * @typedef {'active' | 'watching' | 'none'} Mode
 * @typedef {'off' | 'nosite' | 'excluded' | 'locked' | 'unfocused' | 'idle' | 'watchcap' | ''} Reason  why nothing is counted
 *
 * @typedef {object} State
 * @property {string | null} domain
 * @property {Mode} mode
 * @property {Reason} reason
 * @property {number} since     wall clock at the start of what is not committed yet
 * @property {number} mono      the monotonic clock at the same moment
 * @property {string} boot      which worker run `mono` belongs to
 * @property {'active' | 'idle' | 'locked'} idle
 * @property {number} runMs     how long this site has been counted as active without a break
 * @property {number} watchedMs watched since the last input
 * @property {number} heardAt   when this site last played sound
 * @property {string | null} visited  the site of the current visit
 * @property {number} leftAt    when the person left it (0 = still there)
 * @property {string[]} background  other sites playing sound
 *
 * @typedef {object} Context  what the browser says now
 * @property {boolean} enabled
 * @property {string | null} domain
 * @property {boolean} [excluded]  a site the person chose not to track
 * @property {boolean} focused
 * @property {'active' | 'idle' | 'locked'} idle
 * @property {boolean} audible
 * @property {string[]} [background]
 *
 * @typedef {{ now: number, mono: number, boot: string, restarted?: boolean }} Clock  restarted: the browser was closed since the last step
 * @typedef {{ idleSeconds: number, media: { watch: boolean, background: boolean, maxMinutes: number } }} Options
 *
 * @typedef {{ dateKey: string, hour: number, startSec: number, seconds: number }} Piece
 * @typedef {object} Commit
 * @property {string | null} domain
 * @property {boolean} watching
 * @property {Piece[]} pieces
 * @property {Array<{ dateKey: string, seconds: number }>} unsure  part of the active time with no input before it went idle
 * @property {{ dateKey: string, domain: string } | null} visit
 * @property {{ domains: string[], pieces: Piece[] }} background
 */

/** @returns {State} */
export const emptyState = () => ({
  domain: null, mode: 'none', reason: 'nosite', since: 0, mono: 0, boot: '', idle: 'active',
  runMs: 0, watchedMs: 0, heardAt: 0, visited: null, leftAt: 0, background: [],
});

/** A stored state, or a fresh one when it is missing or damaged. */
export function readState(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object' || !Number.isFinite(raw.since)) return base;
  for (const key of Object.keys(base)) {
    const value = raw[key];
    if (Array.isArray(base[key]) ? Array.isArray(value) : base[key] === null ? typeof value === 'string' : typeof value === typeof base[key]) base[key] = value;
  }
  return base;
}

/**
 * What passed since the segment opened: where it starts and how much of it to credit.
 * Within one worker run the monotonic clock decides, so moving the computer's clock changes nothing.
 * @param {State} state
 * @param {Clock} clock
 */
function passed(state, { now, mono, boot, restarted = false }) {
  if (!state.since) return { start: now, ms: 0, gap: false };
  const ms = Math.round(state.boot === boot ? mono - state.mono : now - state.since);
  if (ms <= 0) return { start: now, ms: 0, gap: false };
  if (restarted || ms > MAX_GAP_MS) return { start: Math.min(state.since, now), ms: Math.min(ms, GAP_CREDIT_MS), gap: true };
  return { start: state.since <= now ? state.since : now - ms, ms, gap: false };
}

/**
 * Cut a stretch of time at every full hour (and so at midnight), in local time.
 * @returns {Piece[]}
 */
export function splitByHour(start, ms) {
  const pieces = [];
  let at = start;
  let left = ms;
  while (left > 0) {
    const d = new Date(at);
    const intoHour = (d.getMinutes() * 60 + d.getSeconds()) * 1000 + d.getMilliseconds();
    const room = 3_600_000 - intoHour;
    // Whole tenths in every piece; the last one takes what is left, so the sum is exact.
    const take = left <= room ? left : Math.max(0, Math.round(room / UNIT_MS) * UNIT_MS);
    if (take > 0) {
      pieces.push({ dateKey: dayKey(d), hour: d.getHours(), startSec: d.getHours() * 3600 + Math.floor(intoHour / 1000), seconds: take / 1000 });
    }
    at += room;
    left -= take;
  }
  return pieces;
}

function splitByDay(start, ms) {
  const days = new Map();
  for (const p of splitByHour(start, ms)) days.set(p.dateKey, (days.get(p.dateKey) || 0) + p.seconds);
  return [...days].map(([dateKey, seconds]) => ({ dateKey, seconds }));
}

/**
 * How the next segment counts.
 * @param {Context} ctx @param {Options} options
 * @returns {{ mode: Mode, reason: Reason }}
 */
function decide(ctx, { media }, heard, watchedMs) {
  const none = (/** @type {Reason} */ reason) => ({ mode: /** @type {Mode} */ ('none'), reason });
  if (!ctx.enabled) return none('off');
  if (ctx.excluded) return none('excluded');
  if (!ctx.domain) return none('nosite');
  if (ctx.idle === 'locked') return none('locked');
  if (!ctx.focused) return none('unfocused');
  if (ctx.idle === 'active') return { mode: 'active', reason: '' };
  if (!media.watch || !heard) return none('idle');
  if (media.maxMinutes > 0 && watchedMs >= media.maxMinutes * 60_000) return none('watchcap');
  return { mode: 'watching', reason: '' };
}

/**
 * Close the open segment and open the next.
 * @param {State} state @param {Context} ctx @param {Clock} clock @param {Options} options
 * @returns {{ state: State, commit: Commit }}
 */
export function step(state, ctx, clock, options) {
  const { now } = clock;
  const { start, ms, gap } = passed(state, clock);
  const counted = state.mode !== 'none' && !!state.domain;

  // 1) What the closed segment is worth, in whole tenths. The rest is carried into the next one.
  let credit = Math.floor(ms / UNIT_MS) * UNIT_MS;
  let carry = gap ? 0 : ms - credit;
  const heardMs = credit;                 // other tabs' sound went on even when the watch cap cuts this tab's
  if (state.mode === 'watching' && options.media.maxMinutes > 0) {
    const room = Math.max(0, options.media.maxMinutes * 60_000 - state.watchedMs);
    if (credit > room) { credit = Math.floor(room / UNIT_MS) * UNIT_MS; carry = 0; }
  }
  const own = counted ? credit : 0;

  // 2) The next segment. A site that is not tracked is never kept, not even in the open segment.
  const domain = ctx.enabled && !ctx.excluded ? ctx.domain : null;
  const sameSite = !!domain && domain === state.domain;
  const heardAt = ctx.audible ? now : sameSite ? state.heardAt : 0;
  const heard = ctx.audible || (heardAt > 0 && Math.abs(now - heardAt) <= QUIET_GRACE_MS);
  const watchedMs = ctx.idle === 'active' ? 0 : state.watchedMs + (state.mode === 'watching' ? own : 0);
  const { mode, reason } = decide(ctx, options, heard, watchedMs);

  const runMs = state.mode === 'active' ? state.runMs + own : 0;
  // It went idle: the last stretch had no input. It was probably reading, so it counts, but it is marked.
  const wentIdle = state.mode === 'active' && state.idle === 'active' && ctx.idle === 'idle' && mode !== 'watching';
  const unsureMs = wentIdle ? Math.min(runMs, options.idleSeconds * 1000) : 0;
  const end = start + own;

  // 3) Visits: arriving from another site, or coming back after more than a moment elsewhere.
  let { visited, leftAt } = state;
  if (visited && domain !== visited && !leftAt) leftAt = now;
  let visit = null;
  if (mode !== 'none' && domain) {
    if (domain !== visited || (leftAt && now - leftAt > SAME_VISIT_MS)) visit = { dateKey: dayKey(new Date(now)), domain };
    visited = domain;
    leftAt = 0;
  }

  // 4) Sound from other sites, kept apart from the total. Nobody listens to a locked computer.
  const listening = ctx.enabled && options.media.background && ctx.idle !== 'locked';
  const background = listening ? [...new Set(ctx.background || [])].filter((d) => !(d === domain && mode !== 'none')).sort() : [];

  return {
    state: {
      domain, mode, reason,
      since: now - carry, mono: clock.mono - carry, boot: clock.boot,
      idle: ctx.idle,
      runMs: mode === 'active' && sameSite ? runMs : 0,
      watchedMs, heardAt, visited, leftAt, background,
    },
    commit: {
      domain: counted ? state.domain : null,
      watching: state.mode === 'watching',
      pieces: own > 0 ? splitByHour(start, own) : [],
      unsure: unsureMs > 0 ? splitByDay(end - unsureMs, unsureMs) : [],
      visit,
      background: { domains: state.background, pieces: state.background.length && heardMs > 0 ? splitByHour(start, heardMs) : [] },
    },
  };
}

/** Seconds of the open segment that are not committed yet, for a live counter. */
export function openSeconds(state, clock) {
  if (state.mode === 'none') return 0;
  const { ms, gap } = passed(state, clock);
  return gap ? 0 : ms / 1000;
}
