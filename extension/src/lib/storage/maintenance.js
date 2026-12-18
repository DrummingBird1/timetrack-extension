// Retention, deleting data, renaming/merging a domain, storage size.
// Part of the persistence layer; import from ../storage.js (the facade).

import { DAY_PREFIX, K } from './keys.js';
import { deepMerge, getSettings, removeSettingsMapEntry, setSettingsMapEntry, updateSettingsList, withSettingsLock, writeSettingsUnlocked } from './settings.js';
import { getLocalDays, getLocalIndex, getMeta, saveMetaUnlocked } from './days.js';
import { addAliasUnlocked, clearRemoteUnlocked, pruneRemoteUnlocked } from './remote.js';
import { clearSessionsUnlocked, getSessions } from './logs.js';
import { withDataLock } from './lock.js';
import { retentionState } from './retention.js';
import { sumRecords } from '../record.js';
import { dayKey } from '../utils.js';

/** The days (from `index`) that a retention of `retentionDays` would delete. 0 or less keeps everything. */
export function prunableDays(index, retentionDays, now = Date.now()) {
  if (!retentionDays || retentionDays <= 0) return [];
  const cutoff = dayKey(new Date(now - retentionDays * 86400000));
  return index.filter((k) => k < cutoff);
}

/** Delete what the retention setting says, unless that is held back (see retention.js). Returns how many days went. */
export function pruneOld(retentionDays) {
  return withDataLock(() => pruneOldUnlocked(retentionDays));
}

async function pruneOldUnlocked(retentionDays) {
  if (!retentionDays || retentionDays <= 0) return 0;
  const { cutoff } = await retentionState({ retentionDays });
  if (!cutoff) return 0;
  const idx = await getLocalIndex();
  await pruneRemoteUnlocked(cutoff);                       // even when nothing of this device's is old enough
  const remove = idx.filter((k) => k < cutoff);
  if (!remove.length) return 0;
  // Noted first: other devices must never take these days for ones the person deleted.
  const { prunedBefore = '' } = await getMeta();
  if (cutoff > prunedBefore) await saveMetaUnlocked({ prunedBefore: cutoff });
  await chrome.storage.local.remove([...remove.map(K.day), ...remove.map(K.sess)]);
  const kept = idx.filter((k) => k >= cutoff);
  await chrome.storage.local.set({ [K.INDEX]: kept });
  return remove.length;
}

/** Delete specific days (and their session logs), keeping the index and firstDay consistent. */
export function removeDays(keys) {
  return withDataLock(() => removeDaysUnlocked(keys));
}

/** For code that already holds the data lock. */
export async function removeDaysUnlocked(keys) {
  const drop = new Set(keys);
  await chrome.storage.local.remove([...keys.map(K.day), ...keys.map(K.sess)]);
  const kept = (await getLocalIndex()).filter((k) => !drop.has(k));
  await chrome.storage.local.set({ [K.INDEX]: kept });
  await saveMetaUnlocked({ firstDay: kept[0] || null });
}

/**
 * Delete what this device recorded about one site: its time, its visits and its sound in the background.
 * Returns what restoreSite() needs to put it back. Other devices' time is theirs to delete.
 */
export function deleteSite(domain) {
  return withDataLock(async () => {
    const days = await getLocalDays(await getLocalIndex());
    const removed = { domain, days: {}, sessions: {} };
    const writes = {};
    for (const [key, day] of Object.entries(days)) {
      const rec = Object.hasOwn(day.domains, domain) ? day.domains[domain] : null;
      const bg = day.bg && Object.hasOwn(day.bg, domain) ? day.bg[domain] : 0;
      if (!rec && !bg) continue;
      removed.days[key] = { rec, bg };
      writes[K.day(key)] = editSite(day, domain, null, 0, rec?.dh, -1);
    }
    for (const [key, list] of Object.entries(await getSessions(Object.keys(days)))) {
      const visits = list.filter((e) => e[0] === domain);
      if (!visits.length) continue;
      removed.sessions[key] = visits;
      writes[K.sess(key)] = list.filter((e) => e[0] !== domain);
    }
    if (Object.keys(writes).length) await chrome.storage.local.set(writes);
    return removed;
  });
}

/** A day with the site's record and background sound set (or gone), and its hours moved in or out of the day's. */
function editSite(day, domain, rec, bg, hours = {}, sign) {
  const { [domain]: _, ...domains } = day.domains;
  const { [domain]: __, ...sounds } = day.bg || {};
  if (rec) domains[domain] = rec;
  if (bg) sounds[domain] = bg;
  const next = { ...day, domains, hours: day.hours.map((h, i) => Math.max(0, h + sign * (hours[i] || 0))) };
  if (Object.keys(sounds).length) next.bg = sounds; else delete next.bg;
  return next;
}

/** Put back what deleteSite() removed, on top of anything recorded since. */
export function restoreSite({ domain, days, sessions }) {
  return withDataLock(async () => {
    const index = new Set(await getLocalIndex());
    const stored = await getLocalDays([...index]);
    const writes = {};
    for (const [key, { rec, bg }] of Object.entries(days)) {
      const day = stored[key] || { domains: {}, hours: new Array(24).fill(0) };
      const now = day.domains[domain];
      writes[K.day(key)] = editSite(day, domain, rec && now ? sumRecords(now, rec) : rec || now, bg + (day.bg?.[domain] || 0), rec?.dh, 1);
      index.add(key);
    }
    const logs = await getSessions(Object.keys(sessions));
    for (const [key, visits] of Object.entries(sessions)) writes[K.sess(key)] = [...(logs[key] || []), ...visits].sort((a, b) => a[1] - b[1]);
    writes[K.INDEX] = [...index].sort();
    await chrome.storage.local.set(writes);
  });
}

/**
 * Delete all history, and everything that describes it: old copies (undo and migration, which also
 * hold the settings with their secrets), notification history, achievements and result messages.
 * Settings stay (merge is switched off). The backup records keep their day counts, so the shrink guard still protects the
 * versions already stored elsewhere.
 */
export function clearAllData() {
  return withDataLock(async () => {
    // Scan by prefix as well as by index: a day written without its index entry (an old crash) must not survive.
    const all = await chrome.storage.local.get(null);
    const dayKeys = Object.keys(all).filter((k) => k.startsWith(DAY_PREFIX));
    if (dayKeys.length) await chrome.storage.local.remove(dayKeys);
    await clearSessionsUnlocked();
    await clearRemoteUnlocked();
    await chrome.storage.local.remove([K.FOCUS_LOG, K.PREV, K.MIGRATION_BACKUP, K.NOTIFIED, K.OPEN, K.EXTENDED]);
    await chrome.storage.session?.remove(K.SNOOZED);
    await chrome.storage.local.set({ [K.INDEX]: [] });

    const meta = { ...(await getMeta()) };
    for (const field of ['achievements', 'achievementsAnnounced', 'lastReportId', 'lastReportAt', 'lastReportStatus', 'lastWeeklySummary']) delete meta[field];
    await chrome.storage.local.set({ [K.META]: { ...meta, firstDay: null, demoDays: [] } });

    const targets = all[K.BACKUP_STATE];
    if (targets) {
      const quiet = Object.fromEntries(Object.entries(targets).map(([id, { line, ok, ...rest }]) => [id, rest]));
      await chrome.storage.local.set({ [K.BACKUP_STATE]: quiet });
    }
    // Merge goes off with the data: left on, the next sync would bring the other devices' history back.
    await withSettingsLock(async () => {
      await chrome.storage.local.remove(K.SHARED);             // sharing starts over when merge is turned on again
      await writeSettingsUnlocked(deepMerge(await getSettings(), { backup: { lastBackupStatus: '' }, merge: { enabled: false } }));
    });
  });
}

export async function storageFootprint() {
  try {
    const bytes = await chrome.storage.local.getBytesInUse(null);
    return bytes;
  } catch {
    return 0;
  }
}

/**
 * Combine one domain's entire history into another (e.g. a site rebranded) and
 * remove the old domain. Sums the records per day (these are two distinct domains
 * being combined, not a duplicate re-import of the same data — max-merging like
 * importAll would silently drop whichever domain has less time). Also migrates
 * categoryMap/siteLimits/tags/blacklist/pins/focus lists that reference the old
 * domain. Returns the number of day records touched.
 */
export async function mergeDomainAlias(oldDomain, newDomain) {
  if (!oldDomain || !newDomain || oldDomain === newDomain) return 0;
  const touched = await withDataLock(async () => {
    await addAliasUnlocked(oldDomain, newDomain);
    return mergeDomainHistory(oldDomain, newDomain);
  });
  await renameDomainInSettings(oldDomain, newDomain);
  return touched;
}

async function mergeDomainHistory(oldDomain, newDomain) {
  const idx = await getLocalIndex();
  const days = await getLocalDays(idx);
  const writes = {};
  let touched = 0;
  const touchedKeys = [];

  for (const key of idx) {
    const day = days[key];
    const oldRec = day && day.domains && day.domains[oldDomain];
    const oldSound = day?.bg?.[oldDomain];
    if (!oldRec && !oldSound) continue;
    const next = { ...day, domains: { ...day.domains } };
    if (oldRec) {
      next.domains[newDomain] = sumRecords(day.domains[newDomain] || { t: 0, v: 0 }, oldRec);
      delete next.domains[oldDomain];
    }
    if (oldSound) {
      next.bg = { ...day.bg, [newDomain]: (day.bg[newDomain] || 0) + oldSound };
      delete next.bg[oldDomain];
    }
    writes[K.day(key)] = next;
    touched++;
    touchedKeys.push(key);
  }
  if (touched) await chrome.storage.local.set(writes);

  // Session logs name domains too; only days where the old domain had time can mention it.
  if (touchedKeys.length) {
    const logs = await getSessions(touchedKeys);
    const sessionWrites = {};
    for (const [key, list] of Object.entries(logs)) {
      if (list.some((e) => e[0] === oldDomain)) {
        sessionWrites[K.sess(key)] = list.map((e) => (e[0] === oldDomain ? [newDomain, e[1], e[2]] : e));
      }
    }
    if (Object.keys(sessionWrites).length) await chrome.storage.local.set(sessionWrites);
  }
  return touched;
}

/** Re-point every per-domain setting. An existing entry for the new domain wins. */
async function renameDomainInSettings(oldDomain, newDomain) {
  const settings = await getSettings();
  for (const mapKey of ['categoryMap', 'siteLimits']) {      // the domain-keyed maps (budgets are keyed by category)
    if (settings[mapKey][oldDomain] == null) continue;
    if (settings[mapKey][newDomain] == null) await setSettingsMapEntry(mapKey, newDomain, settings[mapKey][oldDomain]);
    await removeSettingsMapEntry(mapKey, oldDomain);
  }
  const rename = (list) => [...new Set(list.map((d) => (d === oldDomain ? newDomain : d)))];
  for (const [tag, domains] of Object.entries(settings.tags || {})) {
    if (domains.includes(oldDomain)) await setSettingsMapEntry('tags', tag, rename(domains));
  }
  for (const mapKey of ['limitActions', 'scoreOverrides']) {
    const [was, is] = [`site:${oldDomain}`, `site:${newDomain}`];
    if (!Object.hasOwn(settings[mapKey], was)) continue;
    if (!Object.hasOwn(settings[mapKey], is)) await setSettingsMapEntry(mapKey, is, settings[mapKey][was]);
    await removeSettingsMapEntry(mapKey, was);
  }
  await updateSettingsList('blockedHours', (list) => list.map((rule) => ((rule.sites || []).includes(oldDomain) ? { ...rule, sites: rename(rule.sites) } : rule)));
  for (const path of ['blacklist', 'pinnedSites', 'alwaysAllowed', 'focus.blockDomains', 'focus.allowDomains']) {
    await updateSettingsList(path, (list) => (list.includes(oldDomain) ? rename(list) : list));
  }
}
