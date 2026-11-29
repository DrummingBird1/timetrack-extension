// The local-folder target (the file handling itself is in ../localbackup.js).
// Part of the backup layer; import from ../backup.js (the facade).

import { exportAll, getSettings } from '../storage.js';
import { t } from '../i18n.js';
import { loadFolderHandle, folderPermission, writeBackupToFolder } from '../localbackup.js';
import { buildPayload } from './payload.js';
import { getBackupState, isShrink } from './state.js';

/**
 * Write a backup file into the folder chosen in Settings. Throws code NEEDS_PERMISSION when the
 * browser wants the user to allow access again (only a click on the Settings screen can do that),
 * NO_FOLDER when none was chosen, and SHRINK when an automatic run lost most of its days.
 * A forced run goes through, but then deletes no older file.
 * @param {{ force?: boolean }} [opts]
 */
export async function backupToLocalFolder({ force = false } = {}) {
  const settings = await getSettings();
  const handle = await loadFolderHandle();
  if (!handle) throw Object.assign(new Error(t('bk.localNoFolder')), { code: 'NO_FOLDER' });
  if ((await folderPermission(handle)) !== 'granted') {
    throw Object.assign(new Error(t('bk.localPermission')), { code: 'NEEDS_PERMISSION' });
  }
  const snapshot = await exportAll();
  const days = Object.keys(snapshot.days).length;
  const previous = (await getBackupState())?.folder?.days;
  const shrunk = isShrink(previous, days);
  if (shrunk && !force) throw Object.assign(new Error(t('bk.shrinkFiles', { n: previous, m: days })), { code: 'SHRINK' });
  const { json } = await buildPayload(settings, snapshot);
  const written = await writeBackupToFolder(handle, json, {
    keep: Math.max(1, Math.min(60, settings.backup.localKeep || 7)),
    now: new Date(Date.now()), deviceId: snapshot.device, rotate: !shrunk,
  });
  return { ...written, days };
}
