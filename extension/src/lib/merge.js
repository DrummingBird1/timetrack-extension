// Combining one day recorded on several devices. Pure (no chrome, no DOM). It runs when data is
// read and never changes what is stored.
//
// Time from different devices adds up. The one thing that must not add up is the same history that
// reached two devices: a backup restored on both, or a copied browser profile. Independent tracking
// practically never produces the same numbers to a tenth of a second, so a record (or an hour of a
// record) that two devices share exactly is counted once.

import { canonicalJSON } from './integrity.js';
import { sumBackground, withParts } from './record.js';

// Devices exchange seconds rounded to tenths; compare everything that way.
const tenths = (n) => Math.round((n || 0) * 10) / 10;
const hasFraction = (n) => !Number.isInteger(tenths(n));
// A short whole number can be reached independently (a visit with no time yet, one capped 120 s
// segment), so only a value that is unlikely to happen twice marks a record as shared.
const LARGE_WHOLE_SECONDS = 300;
const distinctive = (t) => t > 0 && (hasFraction(t) || t >= LARGE_WHOLE_SECONDS);

function sameHourly(a, b) {
  if (!a || !b) return true;                                   // one side carries no hourly detail
  const hours = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...hours].every((h) => tenths(a[h]) === tenths(b[h]));
}
/** Whether two devices' records of one site on one day are the same history. */
export const sameRecord = (a, b) => distinctive(a.t) && tenths(a.t) === tenths(b.t) && (a.v || 0) === (b.v || 0) && sameHourly(a.dh, b.dh);

/** A fixed order for the devices' records, so the result can't depend on which device is "local". */
function inFixedOrder(records) {
  return records
    .map((record) => {
      const rounded = Object.entries(record.domains || {}).map(([d, r]) => [d, tenths(r.t), r.v || 0]).sort();
      return { record, key: `${canonicalJSON(rounded)}|${canonicalJSON({ domains: record.domains, hours: record.hours })}` };
    })
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((x) => x.record);
}

/**
 * The combined record of one day.
 * @param {any} local  this device's record, or null
 * @param {any[]} remotes  other devices' records of the same day
 * @returns {any} `local` itself when there are no others
 */
export function combineDay(local, remotes) {
  if (!remotes.length) return local;
  const sources = inFixedOrder([local, ...remotes].filter(Boolean));
  const removed = sources.map(() => new Array(24).fill(0));       // seconds taken back from each source's hours[]

  // Take `seconds` of a duplicate back from a source's day hours, using the record's own hourly
  // detail when there is any and the source's hourly shape otherwise.
  const takeBack = (source, record, detail) => {
    if (detail) {
      for (const [h, s] of Object.entries(detail)) removed[source][Number(h)] += s;
      return;
    }
    const hours = sources[source].hours || [];
    const total = hours.reduce((sum, s) => sum + s, 0);
    if (total > 0) hours.forEach((s, h) => { removed[source][h] += (record.t * s) / total; });
  };

  const names = new Set(sources.flatMap((s) => Object.keys(s.domains || {})));
  const domains = {};
  for (const name of [...names].sort()) {
    /** @type {Array<{ source: number, record: any, matched: Set<number> }>} */
    const kept = [];
    sources.forEach((day, source) => {
      if (!Object.hasOwn(day.domains || {}, name)) return;
      const record = day.domains[name];
      const twin = kept.find((k) => !k.matched.has(source) && k.source !== source && sameRecord(k.record, record));
      if (!twin) {
        kept.push({ source, record: { ...record, ...(record.dh ? { dh: { ...record.dh } } : {}) }, matched: new Set() });
        return;
      }
      twin.matched.add(source);
      takeBack(source, record, record.dh || twin.record.dh);
      if (!twin.record.dh && record.dh) twin.record.dh = { ...record.dh };   // keep the detailed copy's hours
    });

    // The day a profile was copied: records differ in total, but share whole hours exactly.
    const seen = Array.from({ length: 24 }, () => new Map());      // per hour: rounded value -> source
    for (const entry of kept) {
      for (const [h, seconds] of Object.entries(entry.record.dh || {})) {
        if (!(seconds > 0) || !hasFraction(seconds)) continue;
        const first = seen[Number(h)].get(tenths(seconds));
        if (first === undefined) { seen[Number(h)].set(tenths(seconds), entry.source); continue; }
        if (first === entry.source) continue;
        entry.record.t = Math.max(0, entry.record.t - seconds);
        entry.record.dh[h] = 0;
        removed[entry.source][Number(h)] += seconds;
      }
    }

    const sum = { t: 0, v: 0, w: 0, g: 0 };
    const dh = {};
    for (const { record } of kept) {
      sum.t += record.t || 0;
      sum.v += record.v || 0;
      sum.w += record.w || 0;
      sum.g += record.g || 0;
      for (const [h, s] of Object.entries(record.dh || {})) if (s > 0) dh[h] = (dh[h] || 0) + s;
    }
    domains[name] = withParts({ t: sum.t, v: sum.v, ...(Object.keys(dh).length ? { dh } : {}) }, sum.w, sum.g);
  }

  const hours = new Array(24).fill(0);
  sources.forEach((day, source) => {
    for (let h = 0; h < 24; h++) hours[h] += Math.max(0, (day.hours?.[h] || 0) - removed[source][h]);
  });
  // Background sound, with a value two devices share exactly counted once, as above.
  let bg = {};
  for (const day of sources) {
    const own = Object.entries(day.bg || {}).filter(([site, s]) => !(hasFraction(s) && tenths(bg[site]) === tenths(s)));
    bg = sumBackground(bg, Object.fromEntries(own));
  }
  return { domains, hours, ...(Object.keys(bg).length ? { bg } : {}) };
}
