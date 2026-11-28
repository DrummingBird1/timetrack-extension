// Running every configured target, and judging whether the backups have gone stale.
// Part of the backup layer; import from ../backup.js (the facade).

import { getSettings, saveSettings } from '../storage.js';
import { t, setLang } from '../i18n.js';
import { encryptionOn } from './payload.js';
import { backupToSync } from './sync.js';
import { backupToEndpoint } from './endpoint.js';
import { backupToLocalFolder } from './folder.js';
import { backupToDav } from './dav.js';

/** Is any backup target configured? */
export function hasBackupTarget(b) {
  return !!(b.syncEnabled || b.endpointUrl || b.localEnabled || b.davUrl);
}

/**
 * How many whole days a configured backup has gone without succeeding, or 0 when there is
 * nothing to warn about (no target, warning switched off, or not yet overdue). The clock
 * starts at the last successful backup, or at install if there never was one.
 * @param {{ backup: any, backupWarnDays?: number }} settings
 * @param {number} installedAt  ms timestamp from meta
 */
export function backupStaleDays(settings, installedAt, now = Date.now()) {
  const warn = settings.backupWarnDays || 0;
  if (warn <= 0 || !hasBackupTarget(settings.backup)) return 0;
  const since = settings.backup.lastBackup || installedAt || now;
  const days = Math.floor((now - since) / 86400000);
  return days >= warn ? days : 0;
}

/** Run whichever backup targets are configured; updates settings.backup meta. */
/** @param {{ force?: boolean }} [opts]  force: a manual "Back up now" (skips the cloud shrink guard) */
export async function runAutoBackup({ force = false } = {}) {
  const settings = await getSettings();
  await setLang(settings.language || 'he');   // the worker runs this on its own: status lines are translated
  const b = settings.backup;
  const results = [];
  let ok = true;

  if (b.syncEnabled) {
    try {
      const r = await backupToSync({ force });
      results.push(`ענן Google: ${r.chunks} מקטעים${r.encrypted ? ' 🔒' : ''}${r.trimmed ? ` (קוצצו ${r.trimmed} ימים)` : ''}`);
    } catch (e) {
      ok = false;
      results.push(`שגיאת סנכרון: ${e.message}`);
    }
  }
  if (b.endpointUrl) {
    try {
      await backupToEndpoint(b.endpointUrl, b.endpointToken);
      results.push(`שרת מותאם אישית: הצליח${encryptionOn(settings) ? ' 🔒' : ''}`);
    } catch (e) {
      ok = false;
      results.push(`שגיאת שרת: ${e.message}`);
    }
  }
  if (b.localEnabled) {
    try {
      const r = await backupToLocalFolder();
      results.push(t('bk.localOk', { name: r.name }));
    } catch (e) {
      ok = false;
      results.push(e.message);
    }
  }
  if (b.davUrl) {
    try {
      const r = await backupToDav();
      results.push(t('bk.davOk', { name: r.name }));
    } catch (e) {
      ok = false;
      results.push(e.message);
    }
  }
  if (!hasBackupTarget(b)) {
    return { ran: false, status: 'לא הוגדר יעד גיבוי' };
  }

  const status = (ok ? '✅ ' : '⚠️ ') + results.join(' • ');
  // A failed run must not look like a fresh backup: only a successful one moves the date (and the next retry).
  await saveSettings({ backup: ok ? { lastBackup: Date.now(), lastBackupStatus: status } : { lastBackupStatus: status } });
  return { ran: true, ok, status };
}
