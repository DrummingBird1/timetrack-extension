// A browser for the real background.js: one window, a controllable clock, chrome.idle that answers from
// the last input the way Chrome does, and the tick alarm fired on time. Import it before background.js.

export const DAY_MS = 86400000;

function area() {
  const store = new Map();
  return {
    _store: store,
    async get(keys) {
      const wanted = keys == null ? [...store.keys()] : typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      return Object.fromEntries(wanted.filter((k) => store.has(k)).map((k) => [k, structuredClone(store.get(k))]));
    },
    async set(obj) { for (const [k, v] of Object.entries(obj)) store.set(k, structuredClone(v)); },
    async remove(keys) { for (const k of [keys].flat()) store.delete(k); },
    async getBytesInUse() { return 0; },
  };
}

const event = () => { const fns = []; return { addListener: (f) => fns.push(f), fire: (...args) => Promise.all(fns.map((f) => f(...args))), clear: () => { fns.length = 0; } }; };

let wall = 0;
let mono = 0;
Date.now = () => wall;
performance.now = () => mono;

export const sim = {
  tab: { id: 1, url: 'https://video.example.com/', audible: false, active: true },
  others: [],
  focused: true,
  locked: false,
  lastInput: 0,
  threshold: 60,
  idleState: 'active',
  alarms: new Map(),
  notifications: [],
  local: area(),
  session: area(),
  events: { activated: event(), updated: event(), removed: event(), focus: event(), idle: event(), alarm: event(), message: event() },
  get now() { return wall; },
  /** Set the wall clock only, as a person changing the date would. */
  shiftClock(ms) { wall += ms; },
};

const idleNow = () => (sim.locked ? 'locked' : mono - sim.lastInput >= sim.threshold * 1000 ? 'idle' : 'active');

const RealDate = Date;
globalThis.Date = /** @type {any} */ (class extends RealDate {
  constructor(...args) { if (args.length) super(.../** @type {[any]} */ (args)); else super(wall); }
  static now() { return wall; }
});

globalThis.chrome = /** @type {any} */ ({
  storage: { local: sim.local, session: sim.session, onChanged: { addListener() {} } },
  tabs: {
    query: async (q) => {
      const all = [sim.tab, ...sim.others];
      if (q?.audible) return all.filter((t) => t.audible);
      return q?.active ? [sim.tab] : all;
    },
    update: async (id, change) => { [sim.tab, ...sim.others].forEach((t) => { if (t.id === id) Object.assign(t, change); }); },
    create: async () => {},
    onActivated: sim.events.activated, onUpdated: sim.events.updated, onRemoved: sim.events.removed,
  },
  windows: { WINDOW_ID_NONE: -1, getLastFocused: async () => ({ id: 1, focused: sim.focused }), onFocusChanged: sim.events.focus },
  idle: { setDetectionInterval: (s) => { sim.threshold = s; }, queryState: async () => idleNow(), onStateChanged: sim.events.idle },
  alarms: {
    create: (name, info) => sim.alarms.set(name, { name, ...info, at: info.when ?? wall + (info.delayInMinutes ?? info.periodInMinutes) * 60000 }),
    get: async (name) => sim.alarms.get(name),
    clear: async (name) => sim.alarms.delete(name),
    onAlarm: sim.events.alarm,
  },
  commands: { onCommand: event() },
  action: { setBadgeBackgroundColor() {}, setBadgeText() {} },
  notifications: { create: (id, opts) => sim.notifications.push({ id, opts }), clear() {}, onButtonClicked: event() },
  runtime: {
    id: 'sim', getURL: (p) => `chrome-extension://sim/${p}`, openOptionsPage() {},
    onMessage: sim.events.message, onStartup: event(), onInstalled: event(),
  },
});

await import('./node-locales.js');

/** Let every pending promise of the worker finish (storage here never waits on a timer). */
export const settle = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0)); };

let copies = 0;
/** Start a worker. A second call is a worker that was stopped and started again: nothing in memory survives. */
export async function startWorker() {
  for (const e of Object.values(sim.events)) e.clear();
  mono = 0;
  sim.lastInput -= 0;
  await import(`../../../extension/background.js?sim=${copies++}`);
  await settle();
}

/** A fresh profile and worker at `at` (local time). `stored` is written first. */
export async function freshStart(at, stored = {}) {
  sim.local._store.clear();
  sim.session._store.clear();
  sim.alarms.clear();
  sim.notifications.length = 0;
  Object.assign(sim, { focused: true, locked: false, others: [], idleState: 'active', lastInput: 0 });
  Object.assign(sim.tab, { url: 'https://video.example.com/', audible: false });
  wall = at.getTime();
  mono = 0;
  await sim.local.set(stored);
  await startWorker();
}

export const input = () => { sim.lastInput = mono; };

async function reportIdle() {
  const state = idleNow();
  if (state === sim.idleState) return;
  sim.idleState = state;
  await sim.events.idle.fire(state);
  await settle();
}

/** Let time pass second by second, with the idle events and the tick alarm Chrome would send. */
export async function pass(seconds, { active = false, stepSeconds = 1 } = {}) {
  for (let done = 0; done < seconds; done += stepSeconds) {
    wall += stepSeconds * 1000;
    mono += stepSeconds * 1000;
    if (active) input();
    await reportIdle();
    for (const alarm of sim.alarms.values()) {
      if (Math.abs(wall - alarm.at) > 2 * DAY_MS) alarm.at = wall;         // the clock was moved
      if (wall < alarm.at) continue;
      alarm.at = wall + (alarm.periodInMinutes || 1e9) * 60000;
      if (!alarm.periodInMinutes) sim.alarms.delete(alarm.name);
      await sim.events.alarm.fire({ name: alarm.name });
      await settle();
    }
  }
}

/** The computer sleeps: no events, no alarms, then one late tick. */
export async function sleep(seconds, { monotonicRuns = true } = {}) {
  wall += seconds * 1000;
  if (monotonicRuns) mono += seconds * 1000;
  await sim.events.alarm.fire({ name: 'ttt_tick' });
  await settle();
}

export async function open(url, { audible = false } = {}) {
  Object.assign(sim.tab, { url, audible });
  input();
  await sim.events.updated.fire(sim.tab.id, { url }, sim.tab);
  await settle();
}
export async function focusWindow(focused) {
  sim.focused = focused;
  await sim.events.focus.fire(focused ? 1 : -1);
  await settle();
}
export async function lockScreen() { sim.locked = true; await reportIdle(); }

export function send(type, extra = {}) {
  return new Promise((resolve) => { sim.events.message.fire({ type, ...extra }, { id: 'sim' }, resolve); });
}

/** What is stored for a site on a day: { t, v, w, g }. */
export function stored(key, site = 'example.com') {
  return sim.local._store.get(`ttt_day_${key}`)?.domains[site] || { t: 0, v: 0 };
}
