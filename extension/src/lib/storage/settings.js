// Settings: defaults, merge, the write lock and the map-setting helpers.
// Part of the persistence layer; import from ../storage.js (the facade).

import { K } from './keys.js';
import { canonicalJSON } from '../integrity.js';
import { expire, stamp } from '../shared.js';
import { cleanCategory, MAX_CUSTOM_CATEGORIES, newCategoryId } from '../categories.js';
import { cleanTagName } from '../utils.js';
import { dueAt, sameTarget, splitChange } from '../commitment.js';

export const DEFAULT_SETTINGS = {
  enabled: true,
  theme: 'auto',                 // auto | dark | light
  language: 'he',                // he | en (UI language)
  idleSeconds: 60,               // pause tracking after this much inactivity
  media: {
    watch: true,                 // count a focused page that plays sound although nobody touches the computer
    maxMinutes: 180,             // stop after this long without input (0 = never)
    background: false,           // also record sound from other tabs, apart from every total
  },
  strictCounting: false,         // leave out the last stretch before going idle (display and limits)
  groupSubdomains: true,         // foo.example.com -> example.com
  weekStart: 0,                  // 0 = Sunday, 1 = Monday
  retentionDays: 0,              // auto-delete data older than this (0 = keep everything)
  dailyGoalMinutes: 0,           // daily focus goal (0 = off) — informational
  weeklyGoalMinutes: 0,          // weekly focus goal (0 = off)
  dailyLimitMinutes: 0,          // total-time limit alert (0 = off)
  siteLimits: {},                // domain -> minutes/day
  categoryBudgets: {},           // category -> minutes/week (notifies at 80% and 100%)
  tags: {},                      // tag name -> domains (a tag matches a domain and its subdomains)
  tagBudgets: {},                // tag name -> minutes/week (notifies at 80% and 100%)
  tagDailyLimits: {},            // tag name -> minutes/day (notifies at 80% and 100%)
  limitActions: {},              // 'kind:name' of a limit -> 'block' (missing = only notify); see ../rules.js
  limitExtensions: 2,            // how many times a day "5 more minutes" works, per limit
  alwaysAllowed: [],             // domains the daily total never blocks
  blockedHours: [],              // [{ days: [0-6], from: 'HH:MM', to: 'HH:MM', sites, categories, tags }]
  lock: { delay: 'off' },        // loosening a rule waits: off | 10m | 1h | tomorrow
  notifyLimits: true,            // fire notifications when limits are hit
  weeklySummary: true,           // weekly digest notification
  reportFrequency: 'off',        // off | weekly | monthly: an HTML report written into the backup folder
  backupWarnDays: 7,             // warn when a configured backup hasn't succeeded for this many days (0 = off)
  categoryMap: {},               // domain -> category override
  customCategories: {},          // the person's own categories: 'c_<8 hex>' -> { name, color, score }
  scoreOverrides: {},            // 'cat:<category>' or 'site:<domain>' -> -1 | 0 | 1 for the focus score
  blacklist: [],                 // domains never tracked
  pinnedSites: [],                // domains pinned to the top of the Sites table
  realFavicons: false,           // use Chrome's local _favicon icons (opt-in perm)
  sessionLog: false,             // also record each visit's start + length (opt-in; powers session-length stats)
  merge: {                       // combining data with this person's other devices; stays on this device
    enabled: false,
    channels: { dav: false, folder: false, sync: false },
    intervalMinutes: 15,
    deviceName: '',              // shown to the other devices
  },
  focus: {
    defaultMinutes: 25,                          // suggested work length
    breakMinutes: 5,                             // Pomodoro break length
    longBreakMinutes: 0,                         // longer break every N cycles (0 = off)
    longBreakEvery: 4,                           // take the long break every N work cycles
    cycles: 1,                                   // work/break cycles (1 = single)
    mode: 'block',                               // 'block' | 'allow' (allowlist)
    blockCategories: ['social', 'entertainment'], // categories blocked in block mode
    blockDomains: [],                            // extra domains always blocked
    allowCategories: ['productivity', 'reference', 'communication'], // allowed in allow mode
    allowDomains: [],                            // extra domains always allowed
    strict: false,                               // work phases cannot be ended early or have the block paused
    schedule: [],                                // [{ days: [0-6], time: 'HH:MM', minutes }] auto-start slots
  },
  backup: {
    syncEnabled: false,          // mirror into chrome.storage.sync
    endpointUrl: '',             // optional custom REST backup endpoint
    endpointToken: '',           // bearer token for the endpoint
    encrypt: false,              // encrypt the backup payload with a passphrase
    passphrase: '',              // local-only; never transmitted in clear
    davUrl: '',                  // https folder of a WebDAV-style server; every backup is a new file there
    davUser: '',
    davPassword: '',             // local-only, like passphrase and endpointToken
    davKeep: 10,                 // versions kept on that server
    localEnabled: false,         // also write a file into the folder chosen in Settings (see localbackup.js)
    localKeep: 7,                // how many backup files to keep in that folder
    autoIntervalHours: 24,
    lastBackup: 0,
    lastBackupStatus: '',
  },
};

export function deepMerge(base, patch) {
  if (Array.isArray(patch)) return patch.slice();
  if (patch && typeof patch === 'object') {
    const out = { ...(base && typeof base === 'object' ? base : {}) };
    for (const k of Object.keys(patch)) out[k] = deepMerge(base ? base[k] : undefined, patch[k]);
    return out;
  }
  return patch;
}

export async function getSettings() {
  const r = await chrome.storage.local.get(K.SETTINGS);
  return deepMerge(DEFAULT_SETTINGS, r[K.SETTINGS] || {});
}

// Every settings write is read-modify-write. Serializing them stops two quick edits
// (a toggle and a number field, say) from overwriting each other with a stale copy.
// Code that already holds the lock must use the *Unlocked helpers — re-entering would deadlock.
let settingsChain = /** @type {Promise<any>} */ (Promise.resolve());
/**
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
export function withSettingsLock(fn) {
  // The in-context chain orders writes inside one page/worker; the Web Lock (when the
  // runtime has one) orders them across the worker, popup and dashboard, which share storage.
  const locked = () => (typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('ttt_settings_write', fn)
    : fn());
  const run = settingsChain.then(locked);
  settingsChain = run.catch(() => {});
  return run;
}

/**
 * The one place settings are written. Once tag and category sharing has started, what this write
 * changes in them is recorded here too, in the same set(), so no edit path can miss it.
 * @param {any} next
 * With the rule lock on, what loosens a rule is kept back here, whichever page, import or shortcut asked.
 * @param {{ renamed?: { from: string, to: string }, confirmed?: boolean }} [hint]  renamed: a tag rename looks
 *   like delete + add without it. confirmed: the waiting time is over
 */
export async function writeSettingsUnlocked(next, { renamed, confirmed = false } = {}) {
  /** @type {Record<string, any>} */
  const writes = {};
  const before = await getSettings();
  if (before.lock.delay !== 'off' && !confirmed) {
    const split = splitChange(renamed ? renameTag(before, renamed) : before, deepMerge(DEFAULT_SETTINGS, next));
    next = split.next;
    if (renamed || split.later.length || split.tightened.length) writes[K.PENDING] = await queue(split, before.lock.delay, renamed);
  }
  writes[K.SETTINGS] = next;
  const stored = await chrome.storage.local.get([K.SHARED, K.META]);
  if (stored[K.SHARED]) {
    const doc = stamp(stored[K.SHARED], before, next, { by: stored[K.META]?.deviceId || '', renamed });
    if (doc !== stored[K.SHARED]) writes[K.SHARED] = expire(doc);
  }
  await chrome.storage.local.set(writes);
  return next;
}

/** The waiting list with this change in it. Asking again for what already waits doesn't start the wait over. */
export async function queue({ later, tightened }, delay, renamed, now = Date.now()) {
  const stored = (await chrome.storage.local.get(K.PENDING))[K.PENDING] || [];
  const waiting = renamed ? stored.map((change) => renameInChange(change, renamed)) : stored;
  const again = (change) => waiting.find((p) => sameTarget(p, change) && canonicalJSON(p.value ?? null) === canonicalJSON(change.value ?? null));
  const kept = waiting.filter((p) => ![...later, ...tightened].some((change) => sameTarget(p, change)));
  return [...kept, ...later.map((change) => again(change) || { ...change, id: crypto.randomUUID(), at: dueAt(delay, now) })];
}

/** A waiting change that names a tag, under the tag's new name. */
function renameInChange(change, { from, to }) {
  if (['tags', ...TAG_NUMBERS].includes(change.path)) return change.entry === from ? { ...change, entry: to } : change;
  const kind = change.path === 'limitActions' && ['tag', 'tagday'].find((k) => change.entry === `${k}:${from}`);
  if (kind) return { ...change, entry: `${kind}:${to}` };
  if (change.path !== 'blockedHours') return change;
  const rename = (rule) => ({ ...rule, tags: (rule.tags || []).map((tag) => (tag === from ? to : tag)) });
  return change.remove ? { ...change, remove: rename(change.remove) } : { ...change, add: rename(change.add) };
}

/** Everything keyed by a tag's name, under its new name. `to` null: the tag is gone. */
export function renameTag(settings, { from, to }) {
  const next = { ...settings };
  const move = (key, oldEntry, newEntry) => {
    if (!Object.hasOwn(next[key] || {}, oldEntry)) return;
    const { [oldEntry]: value, ...rest } = next[key];
    next[key] = newEntry && !Object.hasOwn(rest, newEntry) ? { ...rest, [newEntry]: value } : rest;
  };
  for (const key of ['tags', ...TAG_NUMBERS]) move(key, from, to);
  for (const kind of ['tag', 'tagday']) move('limitActions', `${kind}:${from}`, to && `${kind}:${to}`);
  next.blockedHours = next.blockedHours
    .map((rule) => ((rule.tags || []).includes(from) ? { ...rule, tags: [...new Set(rule.tags.map((t) => (t === from ? to : t)).filter(Boolean))] } : rule))
    .filter((rule) => ['sites', 'categories', 'tags'].some((k) => rule[k]?.length));
  return next;
}

/** Everything that mentions one of the person's own categories, without it. Its sites go back to the default. */
export function dropCategory(settings, id) {
  const without = (map, key) => { const { [key]: _, ...rest } = map; return rest; };
  const keep = (list) => (list || []).filter((c) => c !== id);
  return {
    ...settings,
    customCategories: without(settings.customCategories, id),
    categoryMap: Object.fromEntries(Object.entries(settings.categoryMap).filter(([, c]) => c !== id)),
    categoryBudgets: without(settings.categoryBudgets, id),
    scoreOverrides: without(settings.scoreOverrides, `cat:${id}`),
    limitActions: without(settings.limitActions, `cat:${id}`),
    focus: { ...settings.focus, blockCategories: keep(settings.focus.blockCategories), allowCategories: keep(settings.focus.allowCategories) },
    blockedHours: settings.blockedHours
      .map((rule) => ((rule.categories || []).includes(id) ? { ...rule, categories: keep(rule.categories) } : rule))
      .filter((rule) => ['sites', 'categories', 'tags'].some((k) => rule[k]?.length)),
  };
}

/** The settings whose value is a list; edit them with updateSettingsList so no edit overwrites another. */
export const LIST_SETTINGS = [
  'blacklist', 'pinnedSites', 'focus.blockCategories', 'focus.blockDomains',
  'focus.allowCategories', 'focus.allowDomains', 'focus.schedule', 'alwaysAllowed', 'blockedHours',
];

/**
 * Change a list setting based on what is stored now, not on a copy a page loaded earlier.
 * @param {string} path  one of LIST_SETTINGS
 * @param {(list: any[]) => any[]} change
 */
export function updateSettingsList(path, change) {
  if (!LIST_SETTINGS.includes(path)) return Promise.reject(new Error(`"${path}" is not a list setting (${LIST_SETTINGS.join(', ')})`));
  const [key, sub] = path.split('.');
  return withSettingsLock(async () => {
    const current = await getSettings();
    const next = change([...((sub ? current[key][sub] : current[key]) || [])]);
    return writeSettingsUnlocked(deepMerge(current, sub ? { [key]: { [sub]: next } } : { [key]: next }));
  });
}

/**
 * Settings whose value is a plain object used as a map (domain -> value). deepMerge
 * can only ADD or OVERWRITE keys it sees in a patch — a patch built by deleting a key
 * locally leaves the old key untouched in storage (arrays don't have this problem:
 * deepMerge replaces them wholesale). That bit category-mapping removal and
 * site-limit clearing before it was caught, so these two can no longer go through
 * saveSettings() at all: use setSettingsMapEntry / removeSettingsMapEntry.
 */
export const MAP_SETTINGS = ['categoryMap', 'siteLimits', 'categoryBudgets', 'tags', 'tagBudgets', 'tagDailyLimits', 'limitActions', 'customCategories', 'scoreOverrides'];

export async function saveSettings(patch) {
  const mapKey = MAP_SETTINGS.find((k) => patch && k in patch);
  if (mapKey) {
    throw new Error(`saveSettings() cannot edit the map setting "${mapKey}" (deepMerge can't delete keys) — use setSettingsMapEntry() / removeSettingsMapEntry()`);
  }
  return withSettingsLock(async () => writeSettingsUnlocked(deepMerge(await getSettings(), patch)));
}

/**
 * Replace one top-level settings key with an exact value, bypassing deepMerge's
 * add/update-only recursion for that key. For map settings prefer the entry helpers
 * below; this is the escape hatch for replacing a whole value.
 */
export async function saveSettingsKey(key, value) {
  return withSettingsLock(async () => writeSettingsUnlocked({ ...(await getSettings()), [key]: value }));
}

async function editMapSetting(key, edit) {
  if (!MAP_SETTINGS.includes(key)) throw new Error(`"${key}" is not a map setting (${MAP_SETTINGS.join(', ')})`);
  return withSettingsLock(async () => {
    const current = await getSettings();
    const map = { ...current[key] };
    edit(map);
    return writeSettingsUnlocked({ ...current, [key]: map });
  });
}

/** Add or replace one entry of a map setting (categoryMap / siteLimits). */
export function setSettingsMapEntry(key, entryKey, value) {
  return editMapSetting(key, (map) => { map[entryKey] = value; });
}

/** Add or replace many entries of a map setting in a single write. */
export function setSettingsMapEntries(key, entries) {
  return editMapSetting(key, (map) => { Object.assign(map, entries); });
}

/** Delete many entries of a map setting in a single write. */
export function removeSettingsMapEntries(key, entryKeys) {
  return editMapSetting(key, (map) => { for (const k of entryKeys) delete map[k]; });
}

/** Delete one entry of a map setting. Deleting a missing entry is a no-op. */
export function removeSettingsMapEntry(key, entryKey) {
  return editMapSetting(key, (map) => { delete map[entryKey]; });
}

// ---- tags: a tag, its weekly budget and its daily limit change together, in one write ----
const TAG_NUMBERS = ['tagBudgets', 'tagDailyLimits'];

/**
 * Create, edit or rename a tag. `weekly` / `daily` (minutes): undefined keeps what the tag has,
 * 0 removes it. A rename onto another tag's name throws { code: 'TAG_EXISTS' } and changes nothing.
 * @param {{ previousName?: string, name: string, domains: string[], weekly?: number, daily?: number }} tag
 */
export function saveTag({ previousName, name, domains, weekly, daily }) {
  return withSettingsLock(async () => {
    const current = await getSettings();
    const renamed = !!previousName && previousName !== name;
    if (renamed && Object.hasOwn(current.tags, name)) throw Object.assign(new Error('a tag with that name exists'), { code: 'TAG_EXISTS' });
    const next = renamed ? renameTag(current, { from: previousName, to: name }) : { ...current };
    next.tags = { ...next.tags, [name]: domains };
    const wanted = { tagBudgets: weekly, tagDailyLimits: daily };
    for (const key of TAG_NUMBERS) {
      const map = { ...next[key] };
      const value = wanted[key] ?? map[name];
      if (value > 0) map[name] = value; else delete map[name];
      next[key] = map;
    }
    return writeSettingsUnlocked(next, renamed ? { renamed: { from: previousName, to: name } } : {});
  });
}

export function removeTag(name) {
  return withSettingsLock(async () => {
    return writeSettingsUnlocked(renameTag(await getSettings(), { from: name, to: null }));
  });
}

// ---- the person's own categories ----

/**
 * Create one (no id) or change one. Throws { code: 'BAD_CATEGORY' } for a name, colour or score that can't be
 * stored, 'CATEGORY_EXISTS' when another has that name, 'TOO_MANY' at the limit.
 * @param {{ id?: string, name: string, color: string, score: number }} category
 */
export function saveCategory({ id, name, color, score }) {
  return withSettingsLock(async () => {
    const current = await getSettings();
    const own = current.customCategories;
    const clean = cleanCategory({ name: cleanTagName(name), color, score });
    const fail = (code) => { throw Object.assign(new Error(`category not saved: ${code}`), { code }); };
    if (!clean || (id && !Object.hasOwn(own, id))) fail('BAD_CATEGORY');
    if (Object.entries(own).some(([other, c]) => other !== id && c.name.toLowerCase() === clean.name.toLowerCase())) fail('CATEGORY_EXISTS');
    if (!id && Object.keys(own).length >= MAX_CUSTOM_CATEGORIES) fail('TOO_MANY');
    return writeSettingsUnlocked({ ...current, customCategories: { ...own, [id || newCategoryId()]: clean } });
  });
}

/** Delete one of the person's own categories with every rule and choice that mentions it. */
export function removeCategory(id) {
  return withSettingsLock(async () => writeSettingsUnlocked(dropCategory(await getSettings(), id)));
}
