// The local-folder target (the file handling itself is in ../localbackup.js).
// Part of the backup layer; import from ../backup.js (the facade).

import { exportAll, getSettings } from '../storage.js';
import { t } from '../i18n.js';
import { loadFolderHandle, folderPermission, writeBackupToFolder } from '../localbackup.js';
import { buildPayload } from './payload.js';

/**
 * Write a backup file into the folder chosen in Settings. Throws code NEEDS_PERMISSION when the
 * browser wants the user to allow access again (only a click on the Settings screen can do that),
 * and NO_FOLDER when none was chosen.
 */
export async function backupToLocalFolder() {
  const settings = await getSettings();
  const handle = await loadFolderHandle();
  if (!handle) throw Object.assign(new Error(t('bk.localNoFolder')), { code: 'NO_FOLDER' });
  if ((await folderPermission(handle)) !== 'granted') {
    throw Object.assign(new Error(t('bk.localPermission')), { code: 'NEEDS_PERMISSION' });
  }
  const { json } = await buildPayload(settings, await exportAll());
  return writeBackupToFolder(handle, json, { keep: Math.max(1, Math.min(60, settings.backup.localKeep || 7)) });
}
