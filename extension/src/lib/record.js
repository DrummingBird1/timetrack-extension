// The arithmetic of one site's record on one day. Pure (no chrome, no DOM).
//   t   seconds, always the whole total          v  visits
//   dh  seconds per hour of the day              w  the part of t that was watched without input
//   g   the part of t right before it went idle, with no input: probably reading, possibly away
// A day may also hold `bg` ({ site: seconds }): sound from other tabs, never part of any total.

/** History is kept in tenths of a second. */
export const tenth = (n) => Math.round((n || 0) * 10) / 10;

/** Add `seconds` to obj[key], in tenths. */
export function addTo(obj, key, seconds) {
  obj[key] = tenth((obj[key] || 0) + seconds);
}

/** `w` and `g` describe parts of `t`, so together they never exceed it. Zero parts are left out. */
export function withParts(record, w, g) {
  const { w: _w, g: _g, ...rest } = record;
  const watched = tenth(Math.min(w || 0, rest.t));
  const unsure = tenth(Math.min(g || 0, Math.max(0, rest.t - watched)));
  return { ...rest, ...(watched > 0 ? { w: watched } : {}), ...(unsure > 0 ? { g: unsure } : {}) };
}

const combineMaps = (a = {}, b = {}, join) => {
  const out = { ...a };
  for (const [key, value] of Object.entries(b)) out[key] = join(out[key] || 0, value || 0);
  return out;
};
const sum = (x, y) => x + y;

function join(a, b, how) {
  const dh = combineMaps(a.dh, b.dh, how);
  const record = { t: how(a.t || 0, b.t || 0), v: how(a.v || 0, b.v || 0), ...(Object.keys(dh).length ? { dh } : {}) };
  return withParts(record, how(a.w || 0, b.w || 0), how(a.g || 0, b.g || 0));
}

/** The day without how its time was counted, for a copy that has little room. */
export function withoutParts({ bg, ...day }) {
  const domains = Object.fromEntries(Object.entries(day.domains).map(([site, { w, g, ...rec }]) => [site, rec]));
  return { ...day, domains };
}

/** Two different stretches of time (two sites merged into one, two devices). */
export const sumRecords = (a, b) => join(a, b, sum);
/** Two copies of the same time (a file imported again): the larger one. */
export const maxRecords = (a, b) => join(a, b, Math.max);

export const sumBackground = (a, b) => combineMaps(a, b, sum);
export const maxBackground = (a, b) => combineMaps(a, b, Math.max);

/** { active, watching, unsure }: how the time in a record was counted. They add up to t. */
export function partsOf(record) {
  const watching = record.w || 0;
  const unsure = record.g || 0;
  return { active: Math.max(0, (record.t || 0) - watching - unsure), watching, unsure };
}

/**
 * The day under "strict counting": without the unsure part. Which hour it fell in isn't kept, so it is
 * taken from the site's hours in proportion.
 */
export function strictDay(day) {
  if (!Object.values(day.domains || {}).some((rec) => rec.g > 0)) return day;
  const domains = {};
  const hours = (day.hours || new Array(24).fill(0)).slice();
  for (const [domain, rec] of Object.entries(day.domains)) {
    if (!(rec.g > 0)) { domains[domain] = rec; continue; }
    const { g, ...rest } = rec;
    const keep = rec.t > 0 ? Math.max(0, rec.t - g) / rec.t : 0;
    const next = { ...rest, t: tenth(rec.t - g) };
    if (rec.dh) {
      next.dh = {};
      for (const [h, s] of Object.entries(rec.dh)) {
        next.dh[h] = s * keep;
        hours[Number(h)] = Math.max(0, (hours[Number(h)] || 0) - s * (1 - keep));
      }
    }
    domains[domain] = next;
  }
  return { ...day, domains, hours };
}
