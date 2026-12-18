// Schema migrations with a snapshot taken first and a rollback if a step fails.
// Part of the persistence layer; import from ../storage.js (the facade).

import { K, SCHEMA_VERSION } from './keys.js';
import { getLocalIndex, getMeta, saveMetaUnlocked } from './days.js';
import { withDataLock } from './lock.js';
import { DEFAULT_SETTINGS } from './settings.js';
import { OLD_DEFAULT_RETENTION } from './retention.js';
import { dayKey, parseDayKey } from '../utils.js';

// ---- schema migrations ----
// Registered as { to: <version>, run: async () => {...} }. On startup `migrate()`
// applies every migration whose target exceeds the stored meta.version, in order,
// then stamps meta.version = SCHEMA_VERSION. New transforms are appended here.
const MIGRATIONS = [
  // v2 added the per-domain hourly map `dh`. It's additive and lazily populated,
  // so old day records need no rewrite — stats treat a missing `dh` as "no data".
  // v3 added the opt-in per-day session logs (ttt_sess_<day>) and settings.sessionLog
  // (defaults to false via DEFAULT_SETTINGS). Also additive: nothing to transform.
  { to: 3, run: async () => {} },
  // v4: multi-product hosts (mail.google.com, docs.google.com…) are now stored under their
  // product subdomain instead of the bare registrable domain. Old history is NOT rewritten
  // — time already stored under "google.com" can't be honestly split, so it stays as it is
  // and the day the split began is recorded for the UI to explain the change.
  // A step runs while the data lock is held, so it must use the *Unlocked writers.
  { to: 4, run: async () => { await saveMetaUnlocked({ productSplitFrom: dayKey() }); } },
  // v5 adds the cache of other devices' days beside the local records. Nothing to transform.
  { to: 5, run: async () => {} },
  // v6: 365 days of retention was the default, so a stored 365 says nothing about what the person wants.
  // Nothing is deleted until they answer. The date is measured against the last day that was recorded.
  {
    to: 6,
    run: async () => {
      const stored = (await chrome.storage.local.get(K.SETTINGS))[K.SETTINGS];
      // "Count background audio" mixed sound from a window in the background into the totals. Watching in the
      // focused window now counts for everyone, from the day noted here. The new background record covers every
      // tab, which is more than that setting asked for, so it starts off for everyone.
      if (stored && 'countAudibleBackground' in stored) {
        const { countAudibleBackground: _, ...rest } = stored;
        await chrome.storage.local.set({ [K.SETTINGS]: { ...rest, media: { ...DEFAULT_SETTINGS.media } } });
      }
      const last = (await getLocalIndex()).at(-1);
      const now = Date.now();
      await saveMetaUnlocked({
        ...(last ? { mediaCountedFrom: dayKey() } : {}),
        lastSeenAt: last ? Math.min(now, parseDayKey(last).getTime() + 86400000) : now,
        ...(stored?.retentionDays === OLD_DEFAULT_RETENTION ? { retentionAsk: true } : {}),
      });
    },
  },
];

// Keys a migration may rewrite: day records, session logs, focus log, index, settings, meta.
const isMigratable = (k) =>
  k.startsWith('ttt_day_') || k.startsWith('ttt_sess_') ||
  [K.INDEX, K.SETTINGS, K.META, K.FOCUS_LOG].includes(k);

// The snapshot exists only while a migration runs. It holds the settings, secrets included, so it is
// deleted as soon as the migration ends, either way. `pending` marks one that a run still depends on.
const readSnapshot = async () => (await chrome.storage.local.get(K.MIGRATION_BACKUP))[K.MIGRATION_BACKUP];
const dropSnapshot = () => chrome.storage.local.remove(K.MIGRATION_BACKUP);

/** Copy every migratable key into one backup entry (skipped when there is nothing stored yet). */
async function snapshotForMigration(fromVersion) {
  const all = await chrome.storage.local.get(null);
  const data = {};
  for (const [k, v] of Object.entries(all)) if (isMigratable(k)) data[k] = v;
  if (!Object.keys(data).length) return false;
  await chrome.storage.local.set({ [K.MIGRATION_BACKUP]: { fromVersion, at: Date.now(), pending: true, data } });
  return true;
}

/** Keys written after the snapshot are removed, snapshotted keys are restored. */
async function restoreSnapshot(snapshot) {
  const all = await chrome.storage.local.get(null);
  const extra = Object.keys(all).filter((k) => isMigratable(k) && !(k in snapshot.data));
  if (extra.length) await chrome.storage.local.remove(extra);
  await chrome.storage.local.set(snapshot.data);
}

/**
 * A snapshot found at startup. It is restored only when it belongs to a migration that was cut off:
 * marked pending and the version never advanced. Anything else is a leftover (2.0 kept its snapshot
 * after succeeding) and restoring it would throw away everything tracked since, so it is only deleted.
 */
async function settleLeftoverSnapshot(target) {
  const snapshot = await readSnapshot();
  if (!snapshot) return;
  const version = (await getMeta()).version || 0;
  if (snapshot.pending && snapshot.data && version === snapshot.fromVersion && version < target) await restoreSnapshot(snapshot);
  await dropSnapshot();
}

/**
 * Runs pending migrations. When one needs to run on existing data, a snapshot is taken
 * first; if any step throws, the snapshot is restored and the error is rethrown, so a
 * failed upgrade never leaves half-migrated history behind.
 */
export function migrate({ migrations = MIGRATIONS, target = SCHEMA_VERSION } = {}) {
  return withDataLock(async () => {
    await settleLeftoverSnapshot(target);
    const meta = await getMeta();
    const from = meta.version || 0;
    if (from >= target) {
      if (meta.version !== target) await saveMetaUnlocked({ version: target });
      return { from, to: target, applied: 0, snapshot: false };
    }
    const pending = [...migrations].sort((a, b) => a.to - b.to).filter((m) => m.to > from && m.to <= target);
    const snapshot = from > 0 && pending.length ? await snapshotForMigration(from) : false;
    let applied = 0;
    try {
      for (const m of pending) {
        await m.run();
        applied++;
      }
      await saveMetaUnlocked({ version: target });
    } catch (err) {
      if (snapshot) { await restoreSnapshot(await readSnapshot()); await dropSnapshot(); }
      throw err;
    }
    if (snapshot) await dropSnapshot();
    return { from, to: target, applied, snapshot };
  });
}
