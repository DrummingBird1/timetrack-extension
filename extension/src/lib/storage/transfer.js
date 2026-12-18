// Export, import (merge / replace with undo), settings-only restore, snapshot summaries.
// Part of the persistence layer; import from ../storage.js (the facade).

import { DAY_PREFIX, K, SCHEMA_VERSION, SESS_PREFIX } from './keys.js';
import { DEFAULT_SETTINGS, getSettings, saveSettings, withSettingsLock, writeSettingsUnlocked } from './settings.js';
import { emptyDay, getLocalDays, getLocalIndex, getMeta, saveMetaUnlocked } from './days.js';
import { ensureDeviceIdUnlocked } from './identity.js';
import { applyRemoteUnlocked, exportRemoteUnlocked } from './remote.js';
import { FOCUS_LOG_MAX, getFocusLog, getSessions } from './logs.js';
import { prunableDays, removeDaysUnlocked } from './maintenance.js';
import { OLD_DEFAULT_RETENTION } from './retention.js';
import { withDataLock } from './lock.js';
import { assertIntact, describeIntegrity } from '../integrity.js';
import { maxBackground, maxRecords, withoutParts } from '../record.js';
import { sanitizeSnapshot, isDeviceId } from '../snapshot.js';

/**
 * A backup's settings laid over this device's: only what the backup holds changes, so restoring an
 * older backup keeps the settings it never knew about. A list or map the backup holds replaces the
 * local one. `backup` (where this device sends data, and its credentials) never comes from a file.
 */
async function restoreSettings(fromBackup) {
  await withSettingsLock(async () => {
    const local = await getSettings();
    const next = { ...local, ...fromBackup, backup: local.backup, merge: local.merge };
    if (fromBackup.focus) next.focus = { ...local.focus, ...fromBackup.focus };
    await writeSettingsUnlocked(next);
  });
}

/** Older backups carry the old default retention, which nobody chose. Restoring it would start deleting. */
function withoutOldDefault(settings, version) {
  if (settings?.retentionDays !== OLD_DEFAULT_RETENTION || version >= 6) return settings;
  const { retentionDays, ...rest } = settings;
  return rest;
}

/**
 * Restore only the settings from a backup (history untouched).
 * @param {any} snapshot
 * @param {{ allowDamaged?: boolean }} [opts]  allowDamaged: go on although the checksum doesn't match
 */
export async function importSettingsOnly(snapshot, { allowDamaged = false } = {}) {
  const clean = sanitizeSnapshot(snapshot, DEFAULT_SETTINGS);   // throws BAD_SNAPSHOT before any change
  if (!clean.settings) throw Object.assign(new Error('the backup has no settings'), { code: 'BAD_SNAPSHOT', reason: 'no-settings' });
  if (!allowDamaged) await assertIntact(snapshot);
  await restoreSettings(withoutOldDefault(clean.settings, snapshot.version));
  return { days: 0, dropped: clean.dropped };
}

/**
 * Credentials stored in settings.backup. They live on this device only: a
 * snapshot (file export, cloud backup, custom endpoint) must never carry them,
 * or a plaintext export would hand the passphrase / bearer token to whoever
 * receives the file.
 */
function stripSecrets(settings) {
  return { ...settings, backup: { ...settings.backup, passphrase: '', endpointToken: '', davPassword: '' } };
}

/**
 * Full snapshot for export / backup (credentials removed — see stripSecrets).
 * Session logs ride along only when there are any; the 100 KB chrome.storage.sync
 * backup passes { sessions: false } because they would not fit, and { parts: false } (how the time was
 * counted) because that would cost weeks of history.
 */
export function exportAll({ sessions = true, remote = true, parts = true } = {}) {
  return withDataLock(() => exportUnlocked({ sessions, remote, parts }));
}

async function exportUnlocked({ sessions, remote, parts = true }) {
  const settings = stripSecrets(await getSettings());
  const stored = await ensureDeviceIdUnlocked();
  const demo = new Set(stored.demoDays || []);                  // fake history never leaves the device
  const idx = (await getLocalIndex()).filter((key) => !demo.has(key));
  const own = await getLocalDays(idx);
  const days = parts ? own : Object.fromEntries(Object.entries(own).map(([key, day]) => [key, withoutParts(day)]));
  const meta = { ...stored, demoDays: [] };
  /** @type {Record<string, any>} */
  const snapshot = {
    app: 'TimeTrack',
    version: SCHEMA_VERSION,
    exportedAt: Date.now(),
    device: meta.deviceId,
    meta,
    settings,
    days,
  };
  if (sessions) {
    const logs = await getSessions(idx);
    if (Object.keys(logs).length) snapshot.sessions = logs;
  }
  const focusLog = await getFocusLog();
  if (focusLog.length) snapshot.focusLog = focusLog;
  // `days` is this device's own. What it holds of other devices travels apart, and goes back apart.
  const others = remote ? await exportRemoteUnlocked() : null;
  if (others) snapshot.remote = others;
  snapshot.integrity = await describeIntegrity(days, snapshot);
  return snapshot;
}

/**
 * Restore a snapshot. mode "replace" makes the stored days exactly the snapshot's; "merge" keeps
 * the larger time/visits per domain so re-importing never double counts.
 * Returns { days, domainsChanged, dropped, retentionRelaxed }: domainsChanged counts domain-day
 * records whose merged value actually differs from what was already stored (null in "replace"
 * mode, where the concept of a "conflict" doesn't apply); dropped counts records that were
 * malformed and left out; retentionRelaxed says the imported history reached back past the
 * retention setting, so retention was switched to "keep everything" rather than deleting it.
 *
 * Safe by construction: the snapshot is validated, and checked against its checksum (CHECKSUM unless
 * `allowDamaged`), before anything is touched, "replace" first
 * saves the current data as a one-step undo (see undoLastReplace), the new data is written in one
 * all-or-nothing set(), and only after that is anything the snapshot doesn't contain removed.
 */
export function importAll(snapshot, options = {}) {
  return withDataLock(() => importUnlocked(snapshot, options));
}

async function importUnlocked(snapshot, { mode = 'merge', includeSettings = true, allowDamaged = false } = {}) {
  const clean = sanitizeSnapshot(snapshot, DEFAULT_SETTINGS);   // throws BAD_SNAPSHOT before any change
  const keys = Object.keys(clean.days);
  if (mode === 'replace' && !keys.length) throw Object.assign(new Error('the backup has no usable days'), { code: 'BAD_SNAPSHOT', reason: 'no-days' });
  if (!allowDamaged) await assertIntact(snapshot);

  // Real data never mixes with demo data: drop the demo first (it is only ever fake days).
  const demo = (await getMeta()).demoDays || [];
  if (demo.length) {
    await removeDaysUnlocked(demo);
    await saveMetaUnlocked({ demoDays: [] });
  }
  const withSettings = includeSettings && !!clean.settings;
  const undoSaved = mode === 'replace' && await savePreReplaceSnapshot(withSettings);

  const oldIndex = await getLocalIndex();
  const existing = mode === 'merge' ? await getLocalDays(keys) : {};
  const writes = {};
  let domainsChanged = 0;
  for (const key of keys) {
    if (mode === 'replace') {
      writes[K.day(key)] = clean.days[key];
    } else {
      const { day, changed } = mergeDay(existing[key] || emptyDay(), clean.days[key]);
      writes[K.day(key)] = day;
      domainsChanged += changed;
    }
  }
  const index = (mode === 'replace' ? keys : [...new Set([...oldIndex, ...keys])]).sort();
  writes[K.INDEX] = index;

  // Session logs: keep whichever side recorded more for a day, so re-importing the same
  // file never doubles entries (the same idempotence rule as the day aggregates).
  const sessionKeys = Object.keys(clean.sessions);
  if (sessionKeys.length) {
    const existingSessions = mode === 'merge' ? await getSessions(sessionKeys) : {};
    const total = (list) => (list || []).reduce((sum, e) => sum + (e[2] || 0), 0);
    for (const key of sessionKeys) {
      const keep = total(existingSessions[key]) >= total(clean.sessions[key]) ? existingSessions[key] : clean.sessions[key];
      if (keep && keep.length) writes[K.sess(key)] = keep;
    }
  }
  if (clean.focusLog && clean.focusLog.length) {
    // union by start time, so re-importing the same file never duplicates sessions
    const merged = new Map((mode === 'merge' ? await getFocusLog() : []).map((e) => [e.start, e]));
    for (const e of clean.focusLog) merged.set(e.start, e);
    writes[K.FOCUS_LOG] = [...merged.values()].sort((a, b) => a.start - b.start).slice(-FOCUS_LOG_MAX);
  }
  if (mode === 'replace') writes[K.META] = { ...(await getMeta()), firstDay: index[0] || null };

  await chrome.storage.local.set(writes);                         // all-or-nothing; the old data is still intact if this throws

  if (mode === 'replace') {
    // Only now remove what the snapshot doesn't contain — by prefix, so a day that was never indexed goes too.
    const keep = new Set(keys);
    const all = await chrome.storage.local.get(null);
    const stale = Object.keys(all).filter((k) => (k.startsWith(DAY_PREFIX) && !keep.has(k.slice(DAY_PREFIX.length)))
      || (k.startsWith(SESS_PREFIX) && !keep.has(k.slice(SESS_PREFIX.length))));
    if (stale.length) await chrome.storage.local.remove(stale);
  }

  if (withSettings) await restoreSettings(withoutOldDefault(clean.settings, snapshot.version));

  // History older than the retention setting would be deleted at the next worker start. Importing it
  // was deliberate, so keep it and say so instead.
  const retention = (await getSettings()).retentionDays;
  const imported = [...keys, ...Object.values(clean.remote).flatMap((peer) => Object.keys(peer.days))];
  const retentionRelaxed = prunableDays(imported, retention).length > 0;
  if (retentionRelaxed) {
    await saveSettings({ retentionDays: 0 });
    if (undoSaved) await noteForUndo({ relaxedFrom: retention });
  }

  // Other devices' days go back to the cache, never into this device's records. Last, so that the
  // retention applied to them is the one decided above.
  for (const [id, peer] of Object.entries(clean.remote)) {
    await applyRemoteUnlocked(id, { name: peer.name, days: peer.days, newState: 'archived' })
      .catch((e) => { if (e.code !== 'TOO_MANY_PEERS') throw e; });
  }

  return { days: keys.length, domainsChanged: mode === 'merge' ? domainsChanged : null, dropped: clean.dropped, retentionRelaxed };
}

// ---- one-step undo for "replace" ----
// A replace import or cloud restore first stores the data it is about to overwrite here, so a wrong
// file or a wrong backup is a click away from being undone. One generation: the next replace overwrites it.
// The record also notes what else the replace changed, so undo puts back exactly that and nothing more.
async function savePreReplaceSnapshot(restoreSettingsOnUndo) {
  if (!(await getLocalIndex()).length) return false;
  const snapshot = await exportUnlocked({ sessions: true, remote: false });   // a replace never touches the cache
  await chrome.storage.local.set({ [K.PREV]: { savedAt: Date.now(), snapshot, restoreSettings: restoreSettingsOnUndo } });
  return true;
}

async function noteForUndo(patch) {
  const rec = (await chrome.storage.local.get(K.PREV))[K.PREV];
  if (rec) await chrome.storage.local.set({ [K.PREV]: { ...rec, ...patch } });
}

/** How many days of this device a "replace" with these days would delete (demo days don't count). */
export async function countDaysLostByReplace(incomingKeys) {
  const incoming = new Set(incomingKeys);
  const demo = new Set((await getMeta()).demoDays || []);
  return (await getLocalIndex()).filter((key) => !incoming.has(key) && !demo.has(key)).length;
}

/** { savedAt, days } for the saved pre-replace copy, or null. */
export async function getPreReplaceInfo() {
  const rec = (await chrome.storage.local.get(K.PREV))[K.PREV];
  return rec && rec.snapshot ? { savedAt: rec.savedAt, days: Object.keys(rec.snapshot.days || {}).length } : null;
}

/** Put back what the last replace overwrote (the current data becomes the new undo copy). */
export async function undoLastReplace() {
  const rec = (await chrome.storage.local.get(K.PREV))[K.PREV];
  if (!rec || !rec.snapshot) throw Object.assign(new Error('nothing to undo'), { code: 'NO_UNDO' });
  // This device wrote the copy itself, so a checksum never stands between the user and their own data.
  const result = await importAll(rec.snapshot, { mode: 'replace', includeSettings: !!rec.restoreSettings, allowDamaged: true });
  if (rec.relaxedFrom && !prunableDays(Object.keys(rec.snapshot.days), rec.relaxedFrom).length) {
    await saveSettings({ retentionDays: rec.relaxedFrom });
  }
  return result;
}

/** Pure summary of a snapshot's shape — for confirming a restore before committing it. */
export function summarizeSnapshot(snapshot) {
  const days = (snapshot && snapshot.days) || {};
  const keys = Object.keys(days).sort();
  let totalSeconds = 0;
  const sites = new Set();
  for (const day of Object.values(days)) {
    for (const [domain, rec] of Object.entries(day?.domains || {})) {
      totalSeconds += rec.t || 0;
      sites.add(domain);
    }
  }
  return {
    dayCount: keys.length,
    firstDay: keys[0] || null,
    lastDay: keys[keys.length - 1] || null,
    totalSeconds,
    siteCount: sites.size,
    // Which install wrote it, and whether that one was syncing with others (then its files may still be out there).
    device: isDeviceId(snapshot?.device) ? snapshot.device : '',
    synced: !!(snapshot?.settings?.merge?.enabled || snapshot?.remote),
  };
}

/** Returns { day, changed } — changed counts domains whose merged value grew. */
function mergeDay(a, b) {
  /** @type {{ domains: any, hours: number[], bg?: Record<string, number> }} */
  const out = { domains: { ...a.domains }, hours: (a.hours || new Array(24).fill(0)).slice() };
  let changed = 0;
  for (const [domain, rec] of Object.entries(b.domains || {})) {
    const cur = Object.hasOwn(out.domains, domain) ? out.domains[domain] : { t: 0, v: 0 };
    const merged = maxRecords(cur, rec);
    if (merged.t !== cur.t || merged.v !== cur.v) changed++;
    out.domains[domain] = merged;
  }
  const bh = b.hours || [];
  for (let i = 0; i < 24; i++) out.hours[i] = Math.max(out.hours[i] || 0, bh[i] || 0);
  if (a.bg || b.bg) out.bg = maxBackground(a.bg, b.bg);
  return { day: out, changed };
}
