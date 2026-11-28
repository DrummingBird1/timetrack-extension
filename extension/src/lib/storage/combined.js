// The view everything that SHOWS data reads: this device's days with the other devices' added.
// Nothing here writes, and code that writes must never read through it (it would store other
// devices' time as this device's own, and count it twice from then on). Writers use getLocal*.
// With no other device, these return exactly what is stored locally.
// Part of the persistence layer; import from ../storage.js (the facade).

import { K } from './keys.js';
import { getLocalDays, getLocalIndex } from './days.js';
import { getMergeState } from './remote.js';
import { prunableDays } from './maintenance.js';
import { combineDay } from '../merge.js';

/** Days that have data from this device or another one, sorted. */
export async function getIndex() {
  const local = await getLocalIndex();
  const remote = Object.keys((await getMergeState()).remoteIndex);
  return remote.length ? [...new Set([...local, ...remote])].sort() : local;
}

/** How many days a retention of `retentionDays` would delete right now, for confirming before lowering it. */
export async function countPrunable(retentionDays) {
  return prunableDays(await getIndex(), retentionDays).length;
}

/** A record with this device's site merges applied to it. */
function renamed(record, aliases) {
  if (!Object.keys(record.domains).some((d) => Object.hasOwn(aliases, d))) return record;
  const domains = {};
  for (const [domain, rec] of Object.entries(record.domains)) {
    const name = Object.hasOwn(aliases, domain) ? aliases[domain] : domain;
    const into = domains[name];
    if (!into) { domains[name] = rec; continue; }
    const dh = { ...into.dh };
    for (const [h, s] of Object.entries(rec.dh || {})) dh[h] = (dh[h] || 0) + s;
    domains[name] = { t: into.t + rec.t, v: (into.v || 0) + (rec.v || 0), ...(Object.keys(dh).length ? { dh } : {}) };
  }
  return { ...record, domains };
}

export async function getDays(keys) {
  const local = await getLocalDays(keys);
  const { remoteIndex, aliases } = await getMergeState();
  const wanted = keys.filter((key) => remoteIndex[key]);
  if (!wanted.length) return local;
  const stored = await chrome.storage.local.get(wanted.flatMap((key) => remoteIndex[key].map((id) => K.remote(id, key))));
  const out = { ...local };
  for (const key of wanted) {
    const others = remoteIndex[key].map((id) => stored[K.remote(id, key)]).filter(Boolean).map((day) => renamed(day, aliases));
    const day = combineDay(local[key] || null, others);
    if (day) out[key] = day;
  }
  return out;
}

export async function getDay(key) {
  return (await getDays([key]))[key] || null;
}
