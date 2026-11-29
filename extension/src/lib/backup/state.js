// What happened to each backup target: when it last worked, how often it has failed since, and when
// to try again. Kept apart from the settings (it never travels in a backup), so one failing target
// can't make the healthy ones run again, or hide behind them.
// Part of the backup layer; import from ../backup.js (the facade).

import { K } from '../storage/keys.js';

const KEY = K.BACKUP_STATE;
const HOUR = 3_600_000;
const SLACK_MS = 60_000;          // the hourly check never fires exactly on the hour

/**
 * @typedef {object} TargetState
 * @property {string} where       the destination; a new address starts a fresh record
 * @property {number} enabledAt
 * @property {number} [lastOk]
 * @property {number} [lastAttempt]
 * @property {number} [fails]     failures since the last success
 * @property {number} [nextAt]    earliest automatic retry after a failure
 * @property {number} [days]      days in the last successful backup (for the shrink guard)
 * @property {boolean} [ok]
 * @property {string} [line]      the last result, in words
 */

export const TARGETS = {
  sync: { enabled: (b) => !!b.syncEnabled, where: () => '' },
  endpoint: { enabled: (b) => !!b.endpointUrl, where: (b) => b.endpointUrl },
  folder: { enabled: (b) => !!b.localEnabled, where: () => '' },
  dav: { enabled: (b) => !!b.davUrl, where: (b) => `${b.davUrl}|${b.davUser || ''}` },
};

export const enabledTargets = (b) => /** @type {Array<keyof typeof TARGETS>} */ (Object.keys(TARGETS)).filter((id) => TARGETS[id].enabled(b));

/** Null until the first sync of the records (a fresh install, or an upgrade from before 2.1). */
export async function getBackupState() {
  return /** @type {Record<string, TargetState> | null} */ ((await chrome.storage.local.get(KEY))[KEY] || null);
}

let chain = /** @type {Promise<any>} */ (Promise.resolve());
function withStateLock(fn) {
  const locked = () => (typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('ttt_backup_state', fn)
    : fn());
  const run = chain.then(locked);
  chain = run.catch(() => {});
  return run;
}

/**
 * Bring the records in line with the configured targets: add new ones, restart one whose address
 * changed, drop disabled ones. The very first time, existing targets inherit the old single
 * `lastBackup` date so an upgrade doesn't back everything up again or reset the stale warning.
 * @param {any} backup  settings.backup
 */
export function syncBackupTargets(backup, now = Date.now()) {
  return withStateLock(async () => {
    const previous = await getBackupState();
    const inherited = previous ? 0 : backup.lastBackup || 0;
    /** @type {Record<string, TargetState>} */
    const next = {};
    for (const id of enabledTargets(backup)) {
      const where = TARGETS[id].where(backup);
      const old = previous?.[id];
      next[id] = old && old.where === where ? old
        : { where, enabledAt: inherited || now, ...(inherited ? { lastOk: inherited } : {}) };
    }
    if (JSON.stringify(next) !== JSON.stringify(previous)) await chrome.storage.local.set({ [KEY]: next });
    return next;
  });
}

export function saveTargetState(id, patch) {
  return withStateLock(async () => {
    const state = await getBackupState();
    if (!state?.[id]) return;
    await chrome.storage.local.set({ [KEY]: { ...state, [id]: { ...state[id], ...patch } } });
  });
}

/** Is an automatic run of this target due? After a failure the retry time decides, not the interval. */
export function isDue(entry, intervalMs, now = Date.now()) {
  if (entry.fails) return now >= (entry.nextAt || 0) - SLACK_MS;
  return now >= (entry.lastOk || 0) + intervalMs - SLACK_MS;
}

/** 1, 2, 4, 8… hours, never longer than the normal interval. */
export const retryDelay = (fails, intervalMs) => Math.min(intervalMs, HOUR * 2 ** (Math.max(1, fails) - 1));

// An automatic backup that would shrink a stored copy to under half its days is refused: the usual
// cause is cleared or freshly restored data whose short history would push the good copies out.
const SHRINK_MIN_DAYS = 14;
export const isShrink = (previousDays, days) => (previousDays || 0) >= SHRINK_MIN_DAYS && days < previousDays / 2;
