// The optional rule lock: a change that loosens a rule waits, a change that tightens one doesn't.
// Pure (no chrome, no DOM). It is a pause for thought and nothing more: an extension can't stop anyone
// from switching it off, from using another browser or from changing the computer's clock.

import { categorize, categoryTable } from './categories.js';

export const LOCK_DELAYS = ['off', '10m', '1h', 'tomorrow'];

/** When a change asked for at `now` takes effect. "Tomorrow" is the next midnight, at least an hour away. */
export function dueAt(delay, now) {
  if (delay === '10m') return now + 10 * 60_000;
  if (delay === '1h') return now + 60 * 60_000;
  const d = new Date(now + 60 * 60_000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

const minutes = (n) => (n > 0 ? n : Infinity);                       // 0 or missing = no limit
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
function sorted(v) {                                                 // Chrome returns stored objects with their keys sorted
  if (Array.isArray(v)) return v.map(sorted);
  return v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;
}

const read = (settings, path) => path.split('.').reduce((o, k) => o?.[k], settings);
function write(settings, path, value) {
  const [key, sub] = path.split('.');
  return { ...settings, [key]: sub ? { ...settings[key], [sub]: value } : value };
}

/** Single values: is `after` looser than `before`? */
const VALUES = {
  enabled: (b, a) => b && !a,
  notifyLimits: (b, a) => b && !a,
  strictCounting: (b, a) => !b && a,
  'media.watch': (b, a) => b && !a,
  'media.maxMinutes': (b, a) => minutes(a) < minutes(b),              // 0 = never stop counting
  idleSeconds: (b, a) => a < b,
  weekStart: (b, a) => b !== a,                                       // a new week starts every weekly limit over
  groupSubdomains: (b, a) => b !== a,                                 // a rule on a subdomain applies only without grouping
  dailyLimitMinutes: (b, a) => minutes(a) > minutes(b),
  limitExtensions: (b, a) => a > b,
  'focus.strict': (b, a) => b && !a,
  'focus.mode': (b, a) => b !== a,
  'lock.delay': (b, a) => LOCK_DELAYS.indexOf(a) < LOCK_DELAYS.indexOf(b),
};
/** Maps: is this entry looser? */
const looserLimit = (b, a) => minutes(a) > minutes(b);
const MAPS = {
  siteLimits: looserLimit, categoryBudgets: looserLimit, tagBudgets: looserLimit, tagDailyLimits: looserLimit,
  limitActions: (b, a) => b === 'block' && a !== 'block',
};
/** Lists where taking an entry out loosens, and lists where putting one in does. */
const GUARDED = ['focus.blockCategories', 'focus.blockDomains', 'focus.schedule', 'blockedHours'];
const PERMISSIVE = ['focus.allowCategories', 'focus.allowDomains', 'blacklist', 'alwaysAllowed'];

const restrictedCategory = (s, cat) => s.focus.blockCategories.includes(cat) || s.categoryBudgets[cat] > 0
  || s.blockedHours.some((rule) => (rule.categories || []).includes(cat));
const restrictedTag = (s, tag) => s.tagBudgets[tag] > 0 || s.tagDailyLimits[tag] > 0
  || s.blockedHours.some((rule) => (rule.tags || []).includes(tag));

/**
 * @typedef {{ path: string, entry?: string, value?: any, add?: any, remove?: any }} Change
 *   value: the new value (of the entry, when there is one; undefined deletes it).
 *   add / remove: one list item (of the entry's list, when there is one).
 */

/** @param {Change} a @param {Change} b  whether both change the same thing */
export const sameTarget = (a, b) => a.path === b.path && a.entry === b.entry
  && same(a.add ?? a.remove ?? null, b.add ?? b.remove ?? null);

/** Apply one change. */
export function applyChange(settings, change) {
  const current = read(settings, change.path);
  if (change.entry !== undefined && change.remove !== undefined) {     // one site of a tag; nothing to do if the tag is gone
    return current[change.entry] ? write(settings, change.path, { ...current, [change.entry]: current[change.entry].filter((x) => x !== change.remove) }) : settings;
  }
  if (change.add !== undefined) return current.some((x) => same(x, change.add)) ? settings : write(settings, change.path, [...current, change.add]);
  if (change.remove !== undefined) return write(settings, change.path, current.filter((x) => !same(x, change.remove)));
  if (change.entry === undefined) return write(settings, change.path, change.value);
  const map = { ...current };
  if (change.value === undefined) delete map[change.entry]; else map[change.entry] = change.value;
  return write(settings, change.path, map);
}

/**
 * Split a settings change into what takes effect now and what waits.
 * @returns {{ next: any, later: Change[], tightened: Change[] }}  tightened: changes the other way, which
 *   cancel a waiting change of the same thing
 */
export function splitChange(before, after) {
  let next = after;
  /** @type {Change[]} */
  const later = [];
  /** @type {Change[]} */
  const tightened = [];
  /** @param {Change} change @param {Change} undo */
  const hold = (change, undo) => { later.push(change); next = applyChange(next, undo); };

  for (const [path, looser] of Object.entries(VALUES)) {
    const [b, a] = [read(before, path), read(after, path)];
    if (b === a) continue;
    if (looser(/** @type {never} */ (b), /** @type {never} */ (a))) hold({ path, value: a }, { path, value: b });
    else tightened.push({ path });
  }
  for (const [path, looser] of Object.entries(MAPS)) {
    const [b, a] = [read(before, path) || {}, read(after, path) || {}];
    for (const entry of new Set([...Object.keys(b), ...Object.keys(a)])) {
      if (b[entry] === a[entry]) continue;
      if (looser(b[entry], a[entry])) hold({ path, entry, value: a[entry] }, { path, entry, value: b[entry] });
      else tightened.push({ path, entry });
    }
  }
  for (const path of [...GUARDED, ...PERMISSIVE]) {
    const [b, a] = [read(before, path) || [], read(after, path) || []];
    const gone = b.filter((x) => !a.some((y) => same(x, y)));
    const fresh = a.filter((x) => !b.some((y) => same(x, y)));
    const guarded = GUARDED.includes(path);
    for (const x of gone) if (guarded) hold({ path, remove: x }, { path, add: x }); else tightened.push({ path, add: x });
    for (const x of fresh) if (guarded) tightened.push({ path, remove: x }); else hold({ path, add: x }, { path, remove: x });
  }

  // Deleting a category that restricts its sites, then moving a site out of a category or a tag that does.
  for (const [id, category] of Object.entries(before.customCategories)) {
    if (Object.hasOwn(after.customCategories, id) || !restrictedCategory(before, id)) continue;
    hold({ path: 'customCategories', entry: id, value: undefined }, { path: 'customCategories', entry: id, value: category });
  }
  const allowing = before.focus.mode === 'allow' ? before.focus.allowCategories : [];
  const [tableBefore, tableAfter] = [categoryTable(before), categoryTable({ ...after, customCategories: next.customCategories })];
  for (const entry of new Set([...Object.keys(before.categoryMap), ...Object.keys(after.categoryMap)])) {
    const [was, is] = [categorize(entry, tableBefore), categorize(entry, tableAfter)];
    if (was === is) continue;
    if (restrictedCategory(before, was) || (allowing.includes(is) && !allowing.includes(was))) {
      hold({ path: 'categoryMap', entry, value: after.categoryMap[entry] }, { path: 'categoryMap', entry, value: before.categoryMap[entry] });
    } else tightened.push({ path: 'categoryMap', entry });
  }
  for (const [tag, sites] of Object.entries(before.tags)) {
    const kept = after.tags[tag] || [];
    if (!restrictedTag(before, tag) || sites.every((site) => kept.includes(site))) continue;
    // Site by site, so that edits made to the tag while this waits are not undone by it.
    const changes = after.tags[tag] ? sites.filter((site) => !kept.includes(site)).map((remove) => ({ path: 'tags', entry: tag, remove })) : [{ path: 'tags', entry: tag, value: undefined }];
    for (const change of changes) hold(change, { path: 'tags', entry: tag, value: [...new Set([...sites, ...kept])] });
  }
  return { next, later, tightened };
}
