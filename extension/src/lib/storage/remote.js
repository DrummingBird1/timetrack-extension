// Other devices' days, cached on this one. They are kept apart from this device's records
// (`ttt_remote_<device>_<day>`) and only ever added to them when data is read (see combined.js).
// Each record carries the version its owner gave it, so applying the same data twice, or applying it
// from two places in any order, gives the same result.
// Part of the persistence layer; import from ../storage.js (the facade).

import { K, REMOTE_PREFIX } from './keys.js';
import { getSettings } from './settings.js';
import { getMeta, saveMetaUnlocked } from './days.js';
import { ensureDeviceIdUnlocked } from './identity.js';
import { withDataLock } from './lock.js';
import { cleanDay, isDayKey, isDeviceId, cleanDeviceName } from '../snapshot.js';
import { dayKey } from '../utils.js';

export const MAX_PEERS = 10;

/**
 * @typedef {{ name: string, state: 'active' | 'archived' | 'ignored', lastData?: number, restored?: boolean, seq?: number }} Peer
 *   restored: not archived by the user (it came from a backup, or that device stopped publishing),
 *     so hearing from it makes it active again
 *   seq: the newest list of days applied from it
 * @typedef {{ peers: Record<string, Peer>, remoteIndex: Record<string, string[]>, aliases: Record<string, string> }} MergeState
 * @typedef {object} RemoteUpdate
 * @property {string} [name]
 * @property {Record<string, any>} days  day key -> { domains, hours, seq }
 * @property {Record<string, number>} [listed]  every day the device currently publishes, with its version
 * @property {string} [coverageFrom]
 * @property {number} [seq]
 * @property {'active' | 'archived'} [newState]  the state of a device seen for the first time
 */

/** @returns {Promise<MergeState>} */
export async function getMergeState() {
  const stored = (await chrome.storage.local.get(K.MERGE))[K.MERGE];
  return { peers: {}, remoteIndex: {}, aliases: {}, ...stored };
}

const saveState = (state) => chrome.storage.local.set({ [K.MERGE]: state });
const fail = (code, message) => Object.assign(new Error(message), { code });

function listDay(state, key, id, present) {
  const ids = new Set(state.remoteIndex[key] || []);
  if (present) ids.add(id); else ids.delete(id);
  if (ids.size) state.remoteIndex[key] = [...ids].sort(); else delete state.remoteIndex[key];
}

const daysOf = (state, id) => Object.keys(state.remoteIndex).filter((key) => state.remoteIndex[key].includes(id));
const hasDetail = (day) => Object.values(day.domains).some((rec) => rec.dh);

/**
 * Apply what another device published. With `listed`, a cached day that is missing from it was deleted
 * there, if it is not older than `coverageFrom` (a channel with little room only publishes a window)
 * and older than the list's own `seq`.
 * @param {string} id
 * @param {RemoteUpdate} update
 * @returns {Promise<{ applied: number, removed: number, skipped?: string }>}
 */
export function applyRemote(id, update) {
  return withDataLock(() => applyRemoteUnlocked(id, update));
}

/**
 * For code that already holds the data lock.
 * @param {string} id
 * @param {RemoteUpdate} update
 * @returns {Promise<{ applied: number, removed: number, skipped?: string }>}
 */
export async function applyRemoteUnlocked(id, { name, days, listed = undefined, coverageFrom = '', seq = 0, newState = 'active' }) {
  if (!isDeviceId(id)) throw fail('BAD_PEER', 'not a device id');
  const meta = await ensureDeviceIdUnlocked();
  if (id === meta.deviceId || (meta.ancestors || []).includes(id)) return { applied: 0, removed: 0, skipped: 'self' };
  const state = await getMergeState();
  const peer = Object.hasOwn(state.peers, id) ? state.peers[id] : null;
  if (peer?.state === 'ignored') return { applied: 0, removed: 0, skipped: 'ignored' };
  if (!peer && Object.values(state.peers).filter((p) => p.state !== 'ignored').length >= MAX_PEERS) {
    throw fail('TOO_MANY_PEERS', `at most ${MAX_PEERS} other devices`);
  }
  state.peers[id] = /** @type {Peer} */ ({
    ...(peer || { state: newState, ...(newState === 'archived' ? { restored: true } : {}) }),
    name: cleanDeviceName(name) || peer?.name || `Device ${id.slice(0, 4)}`,
    lastData: Date.now(),
    ...(Math.max(seq, peer?.seq || 0) ? { seq: Math.max(seq, peer?.seq || 0) } : {}),
  });

  const { retentionDays } = await getSettings();
  const cutoff = retentionDays > 0 ? dayKey(new Date(Date.now() - retentionDays * 86400000)) : '';
  const writes = {};
  let applied = 0;
  for (const [key, raw] of Object.entries(days || {})) {
    if (!isDayKey(key) || key < cutoff || !Number.isFinite(raw?.seq) || raw.seq <= 0) continue;
    const cleaned = cleanDay(raw);
    if (!cleaned || !Object.keys(cleaned.day.domains).length) continue;
    const storeKey = K.remote(id, key);
    const current = (await chrome.storage.local.get(storeKey))[storeKey];
    const newer = !current || raw.seq > current.seq
      || (raw.seq === current.seq && hasDetail(cleaned.day) && !hasDetail(current));
    if (!newer) continue;
    writes[storeKey] = { ...cleaned.day, seq: raw.seq };
    listDay(state, key, id, true);
    applied++;
  }

  const gone = [];
  if (listed) {
    for (const key of daysOf(state, id)) {
      if (Object.hasOwn(listed, key) || key < coverageFrom) continue;
      const storeKey = K.remote(id, key);
      const current = writes[storeKey] || (await chrome.storage.local.get(storeKey))[storeKey];
      if (current && current.seq >= seq) continue;                     // newer than the list that omits it
      gone.push(storeKey);
      listDay(state, key, id, false);
    }
  }

  await chrome.storage.local.set({ ...writes, [K.MERGE]: state });
  if (gone.length) await chrome.storage.local.remove(gone);
  return { applied, removed: gone.length };
}

async function dropDays(state, id, keys = daysOf(state, id)) {
  for (const key of keys) listDay(state, key, id, false);
  if (keys.length) await chrome.storage.local.remove(keys.map((key) => K.remote(id, key)));
}

/** Delete a device's data and ignore it from now on. Its published files are not touched. */
export function removePeer(id) {
  return withDataLock(async () => {
    const state = await getMergeState();
    if (!Object.hasOwn(state.peers, id)) return;
    await dropDays(state, id);
    state.peers[id] = { ...state.peers[id], state: 'ignored' };
    await saveState(state);
  });
}

/** Never read this device in: also for one that has nothing cached here yet (chosen before the first sync). */
export function ignorePeer(id, name = '') {
  return withDataLock(async () => {
    if (!isDeviceId(id) || id === (await ensureDeviceIdUnlocked()).deviceId) return;
    const state = await getMergeState();
    const known = Object.hasOwn(state.peers, id) ? state.peers[id] : null;
    await dropDays(state, id);
    state.peers[id] = { name: known?.name || cleanDeviceName(name) || `Device ${id.slice(0, 4)}`, state: 'ignored' };
    await saveState(state);
  });
}

/**
 * 'archived' keeps the history and stops updates; 'active' receives them again. With `resumable`, the
 * archive was not the user's choice, and hearing from the device again undoes it.
 */
export function setPeerState(id, next, { resumable = false } = {}) {
  return withDataLock(async () => {
    const state = await getMergeState();
    if (!Object.hasOwn(state.peers, id)) return;
    const { restored, ...peer } = state.peers[id];
    state.peers[id] = { ...peer, state: next, ...(resumable ? { restored: true } : {}) };
    await saveState(state);
  });
}

/** Drop a device and its data without ignoring it: its files were superseded (a copied profile). */
export function forgetPeer(id) {
  return withDataLock(async () => {
    const state = await getMergeState();
    if (!Object.hasOwn(state.peers, id)) return;
    await dropDays(state, id);
    delete state.peers[id];
    await saveState(state);
  });
}

/** The version of each day cached from a device. */
export async function remoteSeqs(id) {
  const keys = daysOf(await getMergeState(), id);
  if (!keys.length) return {};
  const stored = await chrome.storage.local.get(keys.map((key) => K.remote(id, key)));
  return Object.fromEntries(keys.map((key) => [key, stored[K.remote(id, key)]?.seq || 0]));
}

async function rememberAncestor(id) {
  const meta = await getMeta();
  await saveMetaUnlocked({ ancestors: [...new Set([...(meta.ancestors || []), id])].slice(-20) });
  const state = await getMergeState();
  if (Object.hasOwn(state.peers, id)) {
    await dropDays(state, id);
    delete state.peers[id];
    await saveState(state);
  }
}

/** "That was this computer": a former id of ours. What was cached under it is dropped. */
export function addAncestor(id) {
  return withDataLock(async () => {
    if (!isDeviceId(id) || id === (await ensureDeviceIdUnlocked()).deviceId) return;
    await rememberAncestor(id);
  });
}

/** This profile turned out to be a copy of another one: take a new id and remember the old. */
export function adoptNewDeviceId() {
  return withDataLock(async () => {
    const { deviceId: old } = await ensureDeviceIdUnlocked();
    const fresh = crypto.randomUUID();
    await saveMetaUnlocked({ deviceId: fresh });
    await rememberAncestor(old);
    return fresh;
  });
}

/** Everything cached from other devices, in the shape a backup carries it. Ignored devices have none. */
export async function exportRemoteUnlocked() {
  const state = await getMergeState();
  const wanted = Object.entries(state.remoteIndex).flatMap(([key, ids]) => ids.map((id) => [id, key]));
  if (!wanted.length) return null;
  const stored = await chrome.storage.local.get(wanted.map(([id, key]) => K.remote(id, key)));
  const out = {};
  for (const [id, key] of wanted) {
    const day = stored[K.remote(id, key)];
    if (!day) continue;
    (out[id] ||= { name: state.peers[id]?.name || '', days: {} }).days[key] = day;
  }
  return out;
}

/** Retention applies to the cache as well. */
export async function pruneRemoteUnlocked(cutoffKey) {
  const state = await getMergeState();
  const doomed = [];
  for (const [key, ids] of Object.entries(state.remoteIndex)) {
    if (key >= cutoffKey) continue;
    doomed.push(...ids.map((id) => K.remote(id, key)));
    delete state.remoteIndex[key];
  }
  if (!doomed.length) return;
  await saveState(state);
  await chrome.storage.local.remove(doomed);
}

/** Part of "delete all data": every cached record (by prefix, so none is orphaned) and the merge state. */
export async function clearRemoteUnlocked() {
  const all = await chrome.storage.local.get(null);
  await chrome.storage.local.remove([...Object.keys(all).filter((k) => k.startsWith(REMOTE_PREFIX)), K.MERGE]);
  // What this install published is kept only as far as it protects: its own manifests stay recognised
  // (else they would look like a copied profile's), and publishing an emptied history asks first.
  const out = all[K.MERGE_OUT];
  if (out) {
    const channels = Object.fromEntries(Object.entries(out.channels || {}).map(([id, c]) => [id, { published: c.published, manifestSeq: c.manifestSeq }]));
    await chrome.storage.local.set({ [K.MERGE_OUT]: { writers: out.writers, salt: out.salt, lastSeq: out.lastSeq, channels } });
  }
}

/** A site merge here also applies to other devices' data, when it is read. Only needed when there is any. */
export async function addAliasUnlocked(from, to) {
  const state = await getMergeState();
  if (!Object.keys(state.peers).length) return;
  const aliases = Object.fromEntries(Object.entries(state.aliases).map(([a, b]) => [a, b === from ? to : b]));
  aliases[from] = to;
  delete aliases[to];                                   // `to` is a real site again
  await saveState({ ...state, aliases });
}
