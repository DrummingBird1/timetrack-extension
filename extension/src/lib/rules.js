// What may not be opened right now, apart from a focus session: limits that block, and blocked hours.
// Pure (no chrome, no DOM).

import { categorize, categoryTable } from './categories.js';
import { domainInTag, limitProgress } from './stats.js';
import { addDays, coveredBy, startOfWeek } from './utils.js';

/** "5 more minutes" on the block page. */
export const EXTENSION_SECONDS = 5 * 60;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** How a limit is named in `limitActions` and in today's extensions. */
export const limitKey = ({ kind, name }) => `${kind}:${name}`;
/** Does this limit close the site, or only notify? */
export const blocks = (settings, limit) => settings.limitActions?.[limitKey(limit)] === 'block';

export const hasBlockingRules = (settings) => (settings.blockedHours || []).length > 0
  || Object.values(settings.limitActions || {}).includes('block');

/** @returns {boolean} a usable blocked-hours rule */
export const isHoursRule = (rule) => !!rule && typeof rule === 'object'
  && TIME.test(rule.from) && TIME.test(rule.to)
  && Array.isArray(rule.days) && rule.days.length > 0 && rule.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  && ['sites', 'categories', 'tags'].some((key) => Array.isArray(rule[key]) && rule[key].length > 0);

const at = (day, time) => {
  const [h, m] = time.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
};
/** The window that starts on `day`; one that ends before it starts runs past midnight. */
const windowOn = (rule, day) => [at(day, rule.from), at(rule.to > rule.from ? day : addDays(day, 1), rule.to)];

/** When the window that is open at `now` ends, or 0 when none is. A day means the day the window starts. */
export function windowEnd(rule, now) {
  const today = new Date(now);
  for (const day of [today, addDays(today, -1)]) {
    if (!rule.days.includes(day.getDay())) continue;
    const [from, to] = windowOn(rule, day);
    if (now >= from && now < to) return to;
  }
  return 0;
}

/** The next moment any rule starts, or 0. */
export function nextWindowStart(rules, now) {
  let next = 0;
  for (const rule of rules || []) {
    for (let i = 0; i <= 7; i++) {
      const day = addDays(new Date(now), i);
      if (!rule.days.includes(day.getDay())) continue;
      const from = at(day, rule.from);
      if (from <= now) continue;
      if (!next || from < next) next = from;
      break;
    }
  }
  return next;
}

const applies = (rule, domain, settings) => coveredBy(rule.sites, domain)
  || (rule.categories || []).includes(categorize(domain, categoryTable(settings)))
  || (rule.tags || []).some((tag) => (settings.tags?.[tag] || []).some((entry) => domainInTag(domain, entry)));

/**
 * The limits that block `domain`, with today's extensions added.
 * A site that is never tracked has no time to limit, so no limit closes it.
 * @param {{ day: any, weekDays: any, extended: Record<string, { times: number, allow: number }> }} usage
 *   extended: limit key -> how often it was extended today, and the seconds of use that allows
 */
function blockingLimits(domain, settings, usage) {
  if (coveredBy(settings.blacklist, domain)) return [];
  return limitProgress(settings, domain, usage)
    .filter((limit) => blocks(settings, limit) && !(limit.kind === 'daily' && coveredBy(settings.alwaysAllowed, domain)))
    .map((limit) => {
      const { times = 0, allow = 0 } = usage.extended?.[limitKey(limit)] || {};
      return { ...limit, key: limitKey(limit), extensions: times, left: Math.max(limit.limitSeconds, allow) - limit.usedSeconds };
    });
}

/** Seconds of use until a limit blocks `domain`, or Infinity. */
export const secondsLeft = (domain, settings, usage) => Math.min(Infinity, ...blockingLimits(domain, settings, usage).map((l) => Math.max(0, l.left)));

/**
 * Why `domain` is blocked now, or null.
 * @returns {null | { kind: 'hours', until: number } | { kind: 'limit', key: string, limit: any, until: number, extensionsLeft: number }}
 */
export function ruleReason(domain, settings, usage, now) {
  if (!domain) return null;
  const until = Math.max(0, ...(settings.blockedHours || []).filter((rule) => applies(rule, domain, settings)).map((rule) => windowEnd(rule, now)));
  if (until) return { kind: 'hours', until };
  const over = blockingLimits(domain, settings, usage).filter((l) => l.left <= 0);
  if (!over.length) return null;
  const resets = (l) => (l.period === 'week' ? addDays(startOfWeek(new Date(now), settings.weekStart), 7) : addDays(new Date(now), 1));
  // The one that stays closed longest decides: an extension of another one would open nothing.
  const limit = over.sort((a, b) => Number(resets(b)) - Number(resets(a)))[0];
  const day = resets(limit);
  return {
    kind: 'limit', key: limit.key, limit,
    until: new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime(),
    extensionsLeft: over.length > 1 ? 0 : Math.max(0, (settings.limitExtensions || 0) - limit.extensions),
  };
}
