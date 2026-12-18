// Pure analytics over the day records. Everything here is side-effect free so
// the dashboard can slice the same data many ways cheaply.

import { parseDayKey, sum, dayKey, addDays, startOfWeek, ruleCovers } from './utils.js';
import { categorize, categoryDef, categoryTable, isUncategorized, siteScore } from './categories.js';
import { partsOf, sumBackground } from './record.js';

/** Sum every domain's time/visits across a set of day records. */
export function aggregateDomains(days) {
  const out = {};
  for (const day of Object.values(days)) {
    for (const [domain, rec] of Object.entries(day.domains || {})) {
      if (!out[domain]) out[domain] = { domain, t: 0, v: 0 };
      out[domain].t += rec.t || 0;
      out[domain].v += rec.v || 0;
    }
  }
  return out;
}

export function totalTime(days) {
  let t = 0;
  for (const day of Object.values(days)) {
    for (const rec of Object.values(day.domains || {})) t += rec.t || 0;
  }
  return t;
}

/** How the time was counted: { active, watching, unsure }, of everything or of one site. */
export function countedParts(days, domain = null) {
  const out = { active: 0, watching: 0, unsure: 0 };
  for (const day of Object.values(days)) {
    const domains = day.domains || {};
    const records = domain === null ? Object.values(domains) : Object.hasOwn(domains, domain) ? [domains[domain]] : [];
    for (const rec of records) {
      const parts = partsOf(rec);
      for (const key of Object.keys(out)) out[key] += parts[key];
    }
  }
  return out;
}

/** Seconds of background sound per site. Never part of a total. */
export function backgroundTime(days) {
  return Object.values(days).reduce((out, day) => (day.bg ? sumBackground(out, day.bg) : out), {});
}

export function topSites(domainAgg, limit = 0) {
  const list = Object.values(domainAgg).sort((a, b) => b.t - a.t);
  return limit ? list.slice(0, limit) : list;
}

/**
 * Group aggregated domains by category, with time + share. good / bad: the seconds that count as productive
 * and as distracting. Here and below `categoryMap` is a categoryTable(), or a bare domain → category map.
 */
export function byCategory(domainAgg, categoryMap = {}) {
  /** @type {Record<string, { t: number, good: number, bad: number }>} */
  const buckets = {};
  let total = 0;
  for (const { domain, t } of Object.values(domainAgg)) {
    const bucket = (buckets[categorize(domain, categoryMap)] ||= { t: 0, good: 0, bad: 0 });
    const score = siteScore(domain, categoryMap);      // a site may have its own score, apart from its category's
    bucket.t += t;
    if (score > 0) bucket.good += t;
    if (score < 0) bucket.bad += t;
    total += t;
  }
  return Object.entries(buckets)
    .map(([key, sums]) => ({
      key,
      ...sums,
      share: total ? sums.t / total : 0,
      color: categoryDef(key, categoryMap).color,
    }))
    .sort((a, b) => b.t - a.t);
}

/** 0–100 focus score from byCategory()'s rows: all productive time is 100, all distracting time 0. */
export function focusScore(categoryList) {
  let total = 0;
  let weighted = 0;
  for (const c of categoryList) {
    total += c.t;
    weighted += c.good - c.bad; // -t .. +t
  }
  if (!total) return null;
  return Math.round(((weighted / total) + 1) * 50); // map [-1,1] -> [0,100]
}

/** Per-day totals for the given ordered keys (missing days => 0). */
export function dailyTotals(days, keys) {
  return keys.map((key) => {
    const day = days[key];
    const t = day ? sum(Object.values(day.domains || {}).map((r) => r.t || 0)) : 0;
    return { key, date: parseDayKey(key), t };
  });
}

/** 7×24 weekday-by-hour matrix of seconds, summed across all days. */
export function weekHourHeatmap(days) {
  const m = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const [key, day] of Object.entries(days)) {
    const wd = parseDayKey(key).getDay();
    const hours = day.hours || [];
    for (let h = 0; h < 24; h++) m[wd][h] += hours[h] || 0;
  }
  return m;
}

/** Time-of-day distribution (24 buckets) summed across days. */
export function hourlyDistribution(days) {
  const out = new Array(24).fill(0);
  for (const day of Object.values(days)) {
    const hours = day.hours || [];
    for (let h = 0; h < 24; h++) out[h] += hours[h] || 0;
  }
  return out;
}

export function activeDaysCount(days) {
  return Object.values(days).filter(
    (d) => sum(Object.values(d.domains || {}).map((r) => r.t || 0)) > 0
  ).length;
}

/** Consecutive-day tracking streak ending today. */
export function currentStreak(index, todayKey) {
  if (!index.length) return 0;
  const set = new Set(index);
  let streak = 0;
  let d = parseDayKey(todayKey);
  // Today only has data after its first tracked second; until then the streak is still alive through yesterday.
  if (!set.has(toKey(d))) d.setDate(d.getDate() - 1);
  while (set.has(toKey(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

/** The longest run of consecutive tracked days anywhere in the history. */
export function longestStreak(index) {
  const keys = [...new Set(index)].sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const key of keys) {
    run = prev && toKey(addDays(parseDayKey(prev), 1)) === key ? run + 1 : 1;
    if (run > best) best = run;
    prev = key;
  }
  return best;
}

function toKey(date) {
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** Compare two periods of equal length; returns signed % change in total time. */
export function trend(currentTotal, previousTotal) {
  if (!previousTotal) return null;
  return Math.round(((currentTotal - previousTotal) / previousTotal) * 100);
}

export function busiestHour(dist) {
  let max = -1;
  let hour = null;
  dist.forEach((v, h) => { if (v > max) { max = v; hour = h; } });
  return max > 0 ? hour : null;
}

/**
 * Sum one domain's per-hour-of-day seconds across a set of days, from the
 * per-domain hourly map `dh` (schema v2). Returns a 24-length array, or null if
 * the domain has no hourly data at all (e.g. only pre-v2 records).
 */
export function domainHourly(days, domain) {
  const acc = new Array(24).fill(0);
  let any = false;
  for (const day of Object.values(days)) {
    const rec = day.domains && day.domains[domain];
    if (rec && rec.dh) {
      for (const [h, v] of Object.entries(rec.dh)) {
        const hi = +h;
        if (hi >= 0 && hi < 24) { acc[hi] += v || 0; any = true; }
      }
    }
  }
  return any ? acc : null;
}

/**
 * First and last day-key (within the given ordered keys) on which a domain has
 * any recorded visit. `keys` should be sorted ascending (oldest first), as every
 * caller in this codebase already keeps them. Returns { first, last } of day-keys,
 * or nulls if the domain has no visits in range.
 */
export function firstLastVisit(days, keys, domain) {
  let first = null;
  let last = null;
  for (const key of keys) {
    const rec = days[key] && days[key].domains && days[key].domains[domain];
    if (rec && (rec.v > 0 || rec.t > 0)) {
      if (first == null) first = key;
      last = key;
    }
  }
  return { first, last };
}

/** Busiest hour-of-day for one domain, from its per-domain hourly map (v2). */
export function domainPeakHour(days, domain) {
  const acc = domainHourly(days, domain);
  if (!acc) return null;
  let hour = 0;
  let max = -1;
  acc.forEach((v, h) => { if (v > max) { max = v; hour = h; } });
  return max > 0 ? hour : null;
}

/**
 * Plain-language insights comparing the current period to the previous one.
 * Returns [{ key, vars }] for the UI to localize (cat/wd are raw and localized
 * by the caller). Pure — no i18n/DOM here.
 */
/**
 * More observations from the same two weeks, each a rule with a threshold so it only speaks up
 * when there is something to say. Same shape as generateInsights: raw { key, vars } for the UI to localize.
 * @param {Record<string, any>} curDays
 * @param {Record<string, any>} prevDays
 * @param {{ categoryMap?: any, tags?: Record<string, string[]> }} [opts]
 * @returns {Array<{ key: string, vars: Record<string, any> }>}
 */
export function smartInsights(curDays, prevDays, { categoryMap = {}, tags = {} } = {}) {
  const out = [];
  const total = totalTime(curDays);
  if (total <= 0) return out;

  // Late-night browsing: a real share of the week between midnight and 5 am.
  const night = sum(Object.values(curDays).map((d) => sum((d.hours || []).slice(0, 5))));
  if (night >= 1800 && night / total >= 0.15) {
    out.push({ key: 'insight.lateNight', vars: { pct: Math.round((night / total) * 100) } });
  }

  // A site that is new in the top of this period: it took real time and had none in the previous one.
  const cur = aggregateDomains(curDays);
  const prev = aggregateDomains(prevDays);
  const fresh = topSites(cur, 5).find((s) => s.t >= 1200 && !(prev[s.domain] && prev[s.domain].t > 0));
  if (fresh && totalTime(prevDays) > 0) out.push({ key: 'insight.newSite', vars: { site: fresh.domain } });

  // The tag that moved the most (needs at least 30 minutes in the previous period, so a % means something).
  const nowByTag = Object.fromEntries(tagSeconds(curDays, tags).map((r) => [r.tag, r.seconds]));
  const beforeByTag = Object.fromEntries(tagSeconds(prevDays, tags).map((r) => [r.tag, r.seconds]));
  let swing = null;
  for (const name of Object.keys(tags)) {
    const before = beforeByTag[name] || 0;
    if (before < 1800) continue;
    const pct = Math.round((((nowByTag[name] || 0) - before) / before) * 100);
    if (Math.abs(pct) >= 40 && (!swing || Math.abs(pct) > Math.abs(swing.pct))) swing = { name, pct };
  }
  if (swing) out.push({ key: swing.pct > 0 ? 'insight.tagUp' : 'insight.tagDown', vars: { tag: swing.name, pct: Math.abs(swing.pct) } });

  // The hour of day with the most productive-category time (needs an hour of it overall to be meaningful).
  const byHour = new Array(24).fill(0);
  for (const day of Object.values(curDays)) {
    for (const [domain, rec] of Object.entries(day.domains || {})) {
      if (!(siteScore(domain, categoryMap) > 0)) continue;
      for (const [h, secs] of Object.entries(rec.dh || {})) byHour[Number(h)] += secs || 0;
    }
  }
  const productiveTotal = sum(byHour);
  if (productiveTotal >= 3600) {
    const best = byHour.indexOf(Math.max(...byHour));
    out.push({ key: 'insight.bestHour', vars: { h: `${best}:00` } });
  }
  return out;
}

export function generateInsights(curDays, prevDays, categoryMap = {}) {
  const out = [];
  const curTotal = totalTime(curDays);
  if (curTotal <= 0) return out;
  const prevTotal = totalTime(prevDays);

  const tr = trend(curTotal, prevTotal);
  if (tr != null && Math.abs(tr) >= 10) {
    out.push({ key: tr > 0 ? 'insight.timeUp' : 'insight.timeDown', vars: { pct: Math.abs(tr) } });
  }

  const cats = byCategory(aggregateDomains(curDays), categoryMap);
  if (cats.length && cats[0].share >= 0.2) {
    out.push({ key: 'insight.topCategory', vars: { cat: cats[0].key, pct: Math.round(cats[0].share * 100) } });
  }

  const score = focusScore(cats);
  const prevScore = focusScore(byCategory(aggregateDomains(prevDays), categoryMap));
  if (score != null && prevScore != null && Math.abs(score - prevScore) >= 5) {
    const d = score - prevScore;
    out.push({ key: d > 0 ? 'insight.focusUp' : 'insight.focusDown', vars: { pts: Math.abs(d) } });
  }

  const byWd = new Array(7).fill(0);
  for (const [key, day] of Object.entries(curDays)) {
    byWd[parseDayKey(key).getDay()] += sum(Object.values(day.domains || {}).map((r) => r.t || 0));
  }
  let maxWd = -1;
  let mx = 0;
  byWd.forEach((v, i) => { if (v > mx) { mx = v; maxWd = i; } });
  if (maxWd >= 0) out.push({ key: 'insight.busiestDay', vars: { wd: maxWd } });

  return out.slice(0, 4);
}

// ---- session log analytics (opt-in data, see storage.recordSession) ----
// Bucket upper bounds in seconds; the last bucket is open-ended.
const SESSION_BUCKETS = [60, 300, 900, 1800, 3600];
export const SESSION_BUCKET_LABELS = ['<1', '1–5', '5–15', '15–30', '30–60', '60+'];   // minutes

/**
 * Length distribution of the visits to one domain.
 * @param {Record<string, Array<[string, number, number]>>} sessions day key -> [domain, startSec, seconds][]
 */
export function sessionStats(sessions, domain) {
  const out = { count: 0, totalSeconds: 0, average: 0, longest: 0, buckets: new Array(SESSION_BUCKET_LABELS.length).fill(0) };
  for (const list of Object.values(sessions || {})) {
    for (const [d, , seconds] of list) {
      if (d !== domain) continue;
      out.count++;
      out.totalSeconds += seconds;
      out.longest = Math.max(out.longest, seconds);
      let i = SESSION_BUCKETS.findIndex((limit) => seconds < limit);
      if (i < 0) i = SESSION_BUCKETS.length;
      out.buckets[i]++;
    }
  }
  out.average = out.count ? out.totalSeconds / out.count : 0;
  return out;
}

// ---- budgets, weekly focus score, goal streak (1.5.0) ----

/** Seconds per category across a set of day records. */
export function categorySeconds(days, categoryMap = {}) {
  const out = {};
  for (const { domain, t } of Object.values(aggregateDomains(days))) {
    const cat = categorize(domain, categoryMap);
    out[cat] = (out[cat] || 0) + t;
  }
  return out;
}

/**
 * Usage against weekly per-category budgets (minutes), most-used first.
 * @param {Record<string, any>} days  the days of the budget period
 * @param {Record<string, string>} categoryMap
 * @param {Record<string, number>} budgets  category -> minutes
 * @returns {Array<{ key: string, usedSeconds: number, limitSeconds: number, pct: number }>}
 */
/**
 * What a given weekday usually looks like: the average tracked time on the same weekday over the
 * previous `weeks` weeks, counting only days that have data. null with fewer than two such days —
 * one day is an anecdote, not a "usual".
 * @param {Record<string, any>} days
 * @param {Date} today
 * @returns {{ seconds: number, samples: number } | null}
 */
export function usualForWeekday(days, today, weeks = 8) {
  const totals = [];
  for (let i = 1; i <= weeks; i++) {
    const rec = days[dayKey(addDays(today, -7 * i))];
    const t = rec ? sum(Object.values(rec.domains || {}).map((d) => d.t || 0)) : 0;
    if (t > 0) totals.push(t);
  }
  if (totals.length < 2) return null;
  return { seconds: sum(totals) / totals.length, samples: totals.length };
}

/** Does a tag's domain entry cover this site? An entry matches itself and its subdomains. */
export function domainInTag(domain, entry) {
  return domain === entry || domain.endsWith(`.${entry}`);
}

/**
 * Seconds per tag over a set of days. A site can carry several tags (each gets the time),
 * so tag totals can add up to more than the overall total.
 * @param {Record<string, any>} days
 * @param {Record<string, string[]>} tags  name -> domain entries
 * @returns {Array<{ tag: string, seconds: number, sites: number }>} sorted by time, tags with no time omitted
 */
export function tagSeconds(days, tags) {
  const names = Object.keys(tags || {});
  if (!names.length) return [];
  const used = new Map(names.map((n) => [n, { seconds: 0, sites: new Set() }]));
  for (const rec of Object.values(days || {})) {
    for (const [domain, d] of Object.entries(rec.domains || {})) {
      for (const name of names) {
        if (tags[name].some((entry) => domainInTag(domain, entry))) {
          const u = /** @type {any} */ (used.get(name));
          u.seconds += d.t || 0;
          u.sites.add(domain);
        }
      }
    }
  }
  return [...used].map(([tag, u]) => ({ tag, seconds: u.seconds, sites: u.sites.size })).filter((r) => r.seconds > 0).sort((a, b) => b.seconds - a.seconds);
}

/**
 * Weekly tag budgets against the time used: same shape as budgetStatus, for tags.
 * @param {Record<string, any>} days
 * @param {Record<string, string[]>} tags
 * @param {Record<string, number>} budgets  tag -> minutes
 * @returns {Array<{ key: string, usedSeconds: number, limitSeconds: number, pct: number }>}
 */
export function tagBudgetStatus(days, tags, budgets) {
  const used = Object.fromEntries(tagSeconds(days, tags).map((r) => [r.tag, r.seconds]));
  return Object.entries(budgets || {})
    .filter(([name, minutes]) => minutes > 0 && name in (tags || {}))
    .map(([key, minutes]) => {
      const usedSeconds = used[key] || 0;
      const limitSeconds = minutes * 60;
      return { key, usedSeconds, limitSeconds, pct: (usedSeconds / limitSeconds) * 100 };
    })
    .sort((a, b) => b.pct - a.pct);
}

// ---- limits and budgets: what applies to a site, and how much of each is used ----
// One calculation for the notifications and the popup, so they can't disagree.

/**
 * @typedef {{ kind: 'daily' | 'site' | 'cat' | 'tag' | 'tagday', name: string, minutes: number, period: 'day' | 'week' }} Limit
 */

/**
 * The limits and budgets that apply while visiting `domain` (null: only the daily total).
 * `name` is the rule domain, category or tag the limit belongs to.
 * @returns {Limit[]}
 */
export function limitsFor(settings, domain) {
  /** @type {Limit[]} */
  const out = [];
  const add = (kind, name, minutes, period) => { if (minutes > 0) out.push({ kind, name, minutes, period }); };
  add('daily', '', settings.dailyLimitMinutes, 'day');
  if (!domain) return out;
  for (const [rule, minutes] of Object.entries(settings.siteLimits || {})) {
    if (ruleCovers(rule, domain)) add('site', rule, minutes, 'day');
  }
  const category = categorize(domain, categoryTable(settings));
  add('cat', category, settings.categoryBudgets?.[category], 'week');
  for (const [tag, sites] of Object.entries(settings.tags || {})) {
    if (!sites.some((entry) => domainInTag(domain, entry))) continue;
    add('tag', tag, settings.tagBudgets?.[tag], 'week');
    add('tagday', tag, settings.tagDailyLimits?.[tag], 'day');
  }
  return out;
}

/** Seconds a limit has used: of `day` for a daily one, of `weekDays` (this week's records) for a weekly one. */
function limitUsed(limit, settings, { day, weekDays }) {
  const today = { today: day || { domains: {} } };
  const entries = Object.entries(day?.domains || {});
  if (limit.kind === 'daily') return entries.reduce((total, [, rec]) => total + (rec.t || 0), 0);
  if (limit.kind === 'site') return entries.reduce((total, [d, rec]) => total + (ruleCovers(limit.name, d) ? rec.t || 0 : 0), 0);
  if (limit.kind === 'cat') return categorySeconds(weekDays || {}, categoryTable(settings))[limit.name] || 0;
  const records = limit.kind === 'tag' ? weekDays || {} : today;
  return tagSeconds(records, { [limit.name]: settings.tags[limit.name] })[0]?.seconds || 0;
}

/**
 * The limits that apply to `domain`, each with what it has used.
 * @returns {Array<Limit & { usedSeconds: number, limitSeconds: number, pct: number }>}
 */
export function limitProgress(settings, domain, usage) {
  return limitsFor(settings, domain).map((limit) => {
    const usedSeconds = limitUsed(limit, settings, usage);
    const limitSeconds = limit.minutes * 60;
    return { ...limit, usedSeconds, limitSeconds, pct: (usedSeconds / limitSeconds) * 100 };
  });
}

export function budgetStatus(days, categoryMap, budgets) {
  const used = categorySeconds(days, categoryMap);
  return Object.entries(budgets || {})
    .filter(([, minutes]) => minutes > 0)
    .map(([key, minutes]) => {
      const usedSeconds = used[key] || 0;
      const limitSeconds = minutes * 60;
      return { key, usedSeconds, limitSeconds, pct: (usedSeconds / limitSeconds) * 100 };
    })
    .sort((a, b) => b.pct - a.pct);
}

/**
 * Focus score for each of the last `weeks` weeks (oldest first, the last entry is the
 * week containing `today`). A week without data has `score: null`.
 * @returns {Array<{ weekKey: string, score: number | null, totalSeconds: number }>}
 */
export function weeklyFocusScores(days, { weekStart = 0, weeks = 12, today = new Date(), categoryMap = {} } = {}) {
  const thisWeek = startOfWeek(today, weekStart);
  const buckets = new Map();
  for (let i = weeks - 1; i >= 0; i--) buckets.set(dayKey(addDays(thisWeek, -7 * i)), {});
  for (const [key, rec] of Object.entries(days)) {
    const bucket = buckets.get(dayKey(startOfWeek(parseDayKey(key), weekStart)));
    if (bucket) bucket[key] = rec;
  }
  return [...buckets].map(([weekKey, weekDays]) => {
    const agg = aggregateDomains(weekDays);
    return { weekKey, score: focusScore(byCategory(agg, categoryMap)), totalSeconds: totalTime(weekDays) };
  });
}

/** The highest-scoring week that has at least `minSeconds` of data (default 30 min), or null. */
export function bestWeek(weeks, minSeconds = 1800) {
  let best = null;
  for (const w of weeks) {
    if (w.score == null || w.totalSeconds < minSeconds) continue;
    if (!best || w.score > best.score) best = w;
  }
  return best;
}

/**
 * Consecutive days (ending today) on which productive time reached `goalSeconds`.
 * Today does not break the streak while it is still short of the goal — the streak
 * then counts back from yesterday.
 */
export function goalStreak(days, goalSeconds, categoryMap, todayKey) {
  if (!(goalSeconds > 0)) return 0;
  const productive = (key) => {
    const day = days[key];
    if (!day) return 0;
    let secs = 0;
    for (const [domain, rec] of Object.entries(day.domains || {})) {
      if (siteScore(domain, categoryMap) > 0) secs += rec.t || 0;
    }
    return secs;
  };
  let cursor = parseDayKey(todayKey);
  if (productive(dayKey(cursor)) < goalSeconds) cursor = addDays(cursor, -1);
  let streak = 0;
  while (productive(dayKey(cursor)) >= goalSeconds) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/**
 * Per-site change between two aggregated periods (aggregateDomains output), biggest
 * absolute change first. `a` is the period being examined, `b` the baseline.
 * @returns {Array<{ domain: string, a: number, b: number, delta: number }>}
 */
export function siteChanges(aggA, aggB, limit = 5) {
  const domains = new Set([...Object.keys(aggA || {}), ...Object.keys(aggB || {})]);
  return [...domains]
    .map((domain) => {
      const a = aggA?.[domain]?.t || 0;
      const b = aggB?.[domain]?.t || 0;
      return { domain, a, b, delta: a - b };
    })
    .filter((c) => c.delta !== 0)
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta))
    .slice(0, limit);
}

/**
 * Summary of the focus-session history (see storage.addFocusLog).
 * @param {Array<{ start: number, workedMs: number, endedEarly: boolean }>} log
 * @param {number} [sinceMs]  only count sessions that started at or after this time
 */
export function focusLogStats(log, sinceMs = 0) {
  const sessions = (log || []).filter((e) => e.start >= sinceMs);
  const completed = sessions.filter((e) => !e.endedEarly).length;
  return {
    sessions: sessions.length,
    completed,
    completionRate: sessions.length ? completed / sessions.length : 0,
    totalWorkedMs: sessions.reduce((sum, e) => sum + (e.workedMs || 0), 0),
  };
}

/** Sites nobody has categorised, most time first: the queue on the Sites tab. */
export function uncategorizedSites(domainAgg, categoryMap = {}, minSeconds = 60) {
  return topSites(domainAgg).filter((s) => s.t >= minSeconds && isUncategorized(s.domain, categoryMap));
}

/** More days than this are drawn by month: hundreds of one-pixel bars say nothing. */
export const MONTHLY_ABOVE = 92;

/** Day totals ([{ key, t }], in order) added up by calendar month. `key` is "2026-03". */
export function byMonth(totals) {
  /** @type {Map<string, { key: string, t: number }>} */
  const months = new Map();
  for (const { key, t } of totals) {
    const month = key.slice(0, 7);
    const row = months.get(month) || { key: month, t: 0 };
    row.t += t;
    months.set(month, row);
  }
  return [...months.values()];
}
