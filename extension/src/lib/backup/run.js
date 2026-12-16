// Running every configured target, and judging whether the backups have gone stale.
// Part of the backup layer; import from ../backup.js (the facade).

import { getSettings, saveSettings } from '../storage.js';
import { t, setLang } from '../i18n.js';
import { encryptionOn } from './payload.js';
import { backupToSync } from './sync.js';
import { backupToEndpoint } from './endpoint.js';
import { backupToLocalFolder } from './folder.js';
import { backupToDav } from './dav.js';
import { enabledTargets, getBackupState, isDue, retryDelay, saveTargetState, syncBackupTargets } from './state.js';
import { errorText } from '../errors.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Is any backup target configured? */
export function hasBackupTarget(b) {
  return enabledTargets(b).length > 0;
}

/**
 * The configured targets that have gone too long without succeeding. Each target's clock starts at
 * its own last success, or at the moment it was configured. Before the per-target records exist
 * (an upgrade that hasn't run yet) the old single date, or the install date, stands in.
 * @param {{ backup: any, backupWarnDays?: number }} settings
 * @param {number} installedAt  ms timestamp from meta
 * @param {Record<string, import('./state.js').TargetState> | null} [state]
 * @returns {Array<{ id: string, days: number }>}
 */
export function staleTargets(settings, installedAt, now = Date.now(), state = null) {
  const warn = settings.backupWarnDays || 0;
  if (warn <= 0) return [];
  return enabledTargets(settings.backup).map((id) => {
    const since = state
      ? state[id]?.lastOk || state[id]?.enabledAt || now
      : settings.backup.lastBackup || installedAt || now;
    return { id, days: Math.floor((now - since) / DAY) };
  }).filter((x) => x.days >= warn);
}

/** The longest any configured backup has gone without succeeding, or 0 when there is nothing to warn about. */
export function backupStaleDays(settings, installedAt, now = Date.now(), state = null) {
  return Math.max(0, ...staleTargets(settings, installedAt, now, state).map((x) => x.days));
}

/** One run of each target: how many days it stored, and the result in words. */
const RUNNERS = {
  sync: async (settings, force) => {
    const r = await backupToSync({ force });
    const line = t('bk.syncOk', { n: r.chunks }) + (r.encrypted ? ' 🔒' : '') + (r.trimmed ? ` (${t('bk.trimmed', { n: r.trimmed })})` : '');
    return { days: r.days, line };
  },
  endpoint: async (settings) => {
    const r = await backupToEndpoint(settings.backup.endpointUrl, settings.backup.endpointToken);
    return { days: r.days, line: t('bk.endpointOk') + (encryptionOn(settings) ? ' 🔒' : '') };
  },
  folder: async (settings, force) => {
    const r = await backupToLocalFolder({ force });
    return { days: r.days, line: t('bk.localOk', { name: r.name }) };
  },
  dav: async (settings, force) => {
    const r = await backupToDav({ force });
    return { days: r.days, line: t('bk.davOk', { name: r.name }) };
  },
};

let runChain = /** @type {Promise<any>} */ (Promise.resolve());

/**
 * Run the configured targets that are due; updates each target's record and settings.backup.
 * Runs never overlap, so the hourly check and "Back up now" can't upload or rotate at once.
 * @param {{ force?: boolean }} [opts]  force: a manual "Back up now": every target, now, and the shrink guards are skipped
 */
export function runAutoBackup({ force = false } = {}) {
  const locked = () => (typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('ttt_backup_run', () => runDue(force))
    : runDue(force));
  const run = runChain.then(locked);
  runChain = run.catch(() => {});
  return run;
}

async function runDue(force) {
  const settings = await getSettings();
  await setLang(settings.language || 'he', settings.customCategories);   // the worker runs this on its own: status lines are translated
  const b = settings.backup;
  const state = await syncBackupTargets(b);
  if (!hasBackupTarget(b)) return { ran: false, status: t('bk.noTargetSet') };

  const interval = (b.autoIntervalHours || 24) * HOUR;
  const due = enabledTargets(b).filter((id) => force || isDue(state[id], interval));
  if (!due.length) return { ran: false, status: b.lastBackupStatus || '' };

  let ok = true;
  let stored = false;
  for (const id of due) {
    try {
      const { days, line } = await RUNNERS[id](settings, force);
      stored = true;
      await saveTargetState(id, { lastAttempt: Date.now(), lastOk: Date.now(), fails: 0, nextAt: 0, days, ok: true, line });
    } catch (e) {
      ok = false;
      const fails = (state[id].fails || 0) + 1;
      await saveTargetState(id, {
        lastAttempt: Date.now(), fails, nextAt: Date.now() + retryDelay(fails, interval), ok: false,
        line: t('bk.targetFailed', { target: t(`bk.target.${id}`), error: errorText(e) }),
      });
    }
  }

  // The status line covers every target, including the ones that weren't due this time.
  const after = await getBackupState();
  const results = enabledTargets(b).map((id) => after?.[id]).filter((entry) => entry?.line);
  const status = (results.every((entry) => entry.ok) ? '✅ ' : '⚠️ ') + results.map((entry) => entry.line).join(' • ');
  // lastBackup is the last time anything was stored; per-target dates drive the schedule and the warnings.
  await saveSettings({ backup: stored ? { lastBackup: Date.now(), lastBackupStatus: status } : { lastBackupStatus: status } });
  return { ran: true, ok, status };
}
