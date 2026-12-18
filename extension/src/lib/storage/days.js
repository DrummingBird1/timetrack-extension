// Day records, the day index and meta: reading and the tracking commits.
// Part of the persistence layer; import from ../storage.js (the facade).

import { K, SCHEMA_VERSION } from './keys.js';
import { withDataLock } from './lock.js';
import { appendSession } from './logs.js';
import { addTo, withParts } from '../record.js';

/** The days this device recorded. (getIndex in combined.js adds other devices'.) */
export async function getLocalIndex() {
  const r = await chrome.storage.local.get(K.INDEX);
  return r[K.INDEX] || [];
}

export async function getMeta() {
  const r = await chrome.storage.local.get(K.META);
  return r[K.META] || { version: SCHEMA_VERSION, firstDay: null, installedAt: 0 };
}

export function saveMeta(patch) {
  return withDataLock(() => saveMetaUnlocked(patch));
}

/** Change meta based on what it holds now: `change(meta)` returns the patch, or null to write nothing. */
export function updateMeta(change) {
  return withDataLock(async () => {
    const meta = await getMeta();
    const patch = change(meta);
    return patch ? saveMetaUnlocked(patch) : meta;
  });
}

/** For code that already holds the data lock. */
export async function saveMetaUnlocked(patch) {
  const meta = await getMeta();
  const next = { ...meta, ...patch };
  await chrome.storage.local.set({ [K.META]: next });
  return next;
}

export function emptyDay() {
  return { domains: {}, hours: new Array(24).fill(0) };
}

export async function getLocalDay(key) {
  const r = await chrome.storage.local.get(K.day(key));
  return r[K.day(key)] || null;
}

export async function getLocalDays(keys) {
  if (!keys.length) return {};
  const storeKeys = keys.map(K.day);
  const r = await chrome.storage.local.get(storeKeys);
  const out = {};
  for (const key of keys) {
    const d = r[K.day(key)];
    if (d) out[key] = d;
  }
  return out;
}

/**
 * Accumulate active seconds for a domain at a given hour-of-day. In addition to
 * the day-level `hours[24]`, we keep a sparse per-domain hourly map `dh` (schema
 * v2) so the per-site drill-down can show a site's busiest hour, not just day.
 */
export function addTime({ dateKey, domain, seconds, hour }) {
  return withDataLock(() => addTimeUnlocked({ dateKey, domain, seconds, hour }));
}

async function addTimeUnlocked({ dateKey, domain, seconds, hour }) {
  if (!domain || seconds <= 0) return;
  const day = (await getLocalDay(dateKey)) || emptyDay();
  const rec = domainRecord(day, domain);
  addTo(rec, 't', seconds);
  if (hour >= 0 && hour < 24) {
    addTo(day.hours, hour, seconds);
    if (!rec.dh) rec.dh = {};
    addTo(rec.dh, hour, seconds);
  }
  await commitDay(dateKey, day);
}

export const getOpenSegment = async () => (await chrome.storage.local.get(K.OPEN))[K.OPEN];

/**
 * Store what the engine credited and the segment it opened, in ONE set() call. Written apart, a worker
 * that died between the two would count the same time again on its next start.
 * @param {import('../engine.js').Commit} commit
 * @param {import('../engine.js').State} open
 */
export function commitSegment(commit, open, { sessionLog = false } = {}) {
  return withDataLock(async () => {
    const { domain, pieces, unsure, visit, background } = commit;
    const keys = [...new Set([...pieces, ...unsure, ...background.pieces, ...(visit ? [visit] : [])].map((x) => x.dateKey))];
    const writes = /** @type {Record<string, any>} */ ({ [K.OPEN]: open });
    if (keys.length) {
      const logKeys = sessionLog && domain ? [...new Set(pieces.map((p) => K.sess(p.dateKey)))] : [];
      const stored = await chrome.storage.local.get([...keys.map(K.day), ...logKeys, K.INDEX]);
      const days = Object.fromEntries(keys.map((key) => [key, stored[K.day(key)] || emptyDay()]));
      for (const p of domain ? pieces : []) {
        const day = days[p.dateKey];
        const rec = domainRecord(day, domain);
        addTo(rec, 't', p.seconds);
        addTo(rec.dh ||= {}, p.hour, p.seconds);
        addTo(day.hours, p.hour, p.seconds);
        if (commit.watching) addTo(rec, 'w', p.seconds);
        if (logKeys.length) stored[K.sess(p.dateKey)] = appendSession(stored[K.sess(p.dateKey)] || [], { domain, startSec: p.startSec, seconds: p.seconds });
      }
      for (const u of domain ? unsure : []) {
        const { domains } = days[u.dateKey];
        if (Object.hasOwn(domains, domain)) domains[domain] = withParts(domains[domain], domains[domain].w, (domains[domain].g || 0) + u.seconds);
      }
      if (visit) domainRecord(days[visit.dateKey], visit.domain).v += 1;
      for (const p of background.pieces) {
        const bg = days[p.dateKey].bg ||= {};
        for (const site of background.domains) addTo(bg, site, p.seconds);
      }
      for (const key of keys) writes[K.day(key)] = days[key];
      for (const key of logKeys) writes[key] = stored[key];
      const index = stored[K.INDEX] || [];
      const added = keys.filter((key) => !index.includes(key));
      if (added.length) {
        writes[K.INDEX] = [...index, ...added].sort();
        const meta = await getMeta();
        if (!meta.firstDay) writes[K.META] = { ...meta, firstDay: added.sort()[0] };
      }
    }
    await chrome.storage.local.set(writes);
  });
}

/** Register a fresh visit (a switch into this domain). */
export function addVisit(dateKey, domain) {
  return withDataLock(async () => {
    if (!domain) return;
    const day = (await getLocalDay(dateKey)) || emptyDay();
    domainRecord(day, domain).v += 1;
    await commitDay(dateKey, day);
  });
}

/** The record for `domain`, created when missing. Own properties only: a host called "constructor" must not hit Object.prototype. */
function domainRecord(day, domain) {
  if (!Object.hasOwn(day.domains, domain)) day.domains[domain] = { t: 0, v: 0 };
  return day.domains[domain];
}

/**
 * Write a day record and, when the day is new, the index entry in ONE set() call (it is
 * all-or-nothing). Writing them separately left an orphan day, missing from export and backup,
 * if the worker died between the two writes.
 */
async function commitDay(dateKey, day) {
  const writes = { [K.day(dateKey)]: day };
  const idx = await getLocalIndex();
  const isNew = !idx.includes(dateKey);
  if (isNew) writes[K.INDEX] = [...idx, dateKey].sort();
  await chrome.storage.local.set(writes);
  if (isNew) {
    const meta = await getMeta();
    if (!meta.firstDay) await saveMetaUnlocked({ firstDay: dateKey });
  }
}
