// Scheduled backup to a folder on this computer. The folder is chosen once with the browser's
// directory picker (File System Access API), so no extra extension permission is needed; the
// handle is kept in IndexedDB, which the service worker can read. Chrome may ask the user to
// re-allow access to the folder from time to time — then the backup waits (NEEDS_PERMISSION)
// until the Settings screen grants it again with a click.

const DB_NAME = 'ttt_local_backup';
const STORE = 'handles';
const KEY = 'folder';
export const SYNC_FOLDER = 'sync-folder';      // the folder devices sync through (may be the same directory)
// Both name forms: the current one (seconds + install id) and the one written before 2.1.
export const BACKUP_FILE = /^timetrack-backup-\d{4}-\d{2}-\d{2}-(?:\d{4}|\d{6}-[0-9a-f]{8})\.json$/;
export const REPORT_FILE = /^timetrack-report-\d{4}-\d{2}-\d{2}\.html$/;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb(mode, run) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const saveFolderHandle = (handle, key = KEY) => idb('readwrite', (s) => s.put(handle, key));
export const loadFolderHandle = (key = KEY) => idb('readonly', (s) => s.get(key));
export const clearFolderHandle = (key = KEY) => idb('readwrite', (s) => s.delete(key));

/** 'granted' | 'prompt' | 'denied' | 'none' (no folder chosen). */
export async function folderPermission(handle) {
  if (!handle) return 'none';
  try {
    return await handle.queryPermission({ mode: 'readwrite' });
  } catch {
    return 'denied';
  }
}

/** Ask for access again. Must be called from a click. Returns the new permission state. */
export async function requestFolderPermission(handle) {
  try {
    return await handle.requestPermission({ mode: 'readwrite' });
  } catch {
    return 'denied';
  }
}

const pad = (n) => String(n).padStart(2, '0');

/** Eight characters of this install's random id: enough to tell two installs' files apart. */
export const shortDeviceId = (deviceId) => `${String(deviceId || '').toLowerCase().replace(/[^0-9a-f]/g, '')}00000000`.slice(0, 8);

/** timetrack-backup-2026-11-20-140509-1a2b3c4d.json (local time, then the install id). */
export function backupFileName(date = new Date(), deviceId = '') {
  return `timetrack-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-${shortDeviceId(deviceId)}.json`;
}

/** Only these may be rotated away: files this install wrote. */
export const ownBackupPattern = (deviceId) => new RegExp(`^timetrack-backup-\\d{4}-\\d{2}-\\d{2}-\\d{6}-${shortDeviceId(deviceId)}\\.json$`);

/**
 * Write one backup file into the folder and delete this install's oldest backups beyond `keep`.
 * Other installs' files, and older names without an id, are never deleted.
 * @param {any} dir  a FileSystemDirectoryHandle (or anything with the same methods)
 * @param {string} json
 * @param {{ keep?: number, now?: Date, deviceId?: string, rotate?: boolean }} [opts]
 * @returns {Promise<{ name: string, removed: number }>}
 */
export async function writeBackupToFolder(dir, json, { keep = 7, now = new Date(), deviceId = '', rotate = true } = {}) {
  return writeAndRotate(dir, backupFileName(now, deviceId), json, rotate ? ownBackupPattern(deviceId) : null, keep);
}

/** Write a report into the folder and keep only the newest `keep` reports (our own file pattern only). */
export async function writeReportToFolder(dir, name, html, { keep = 12 } = {}) {
  if (!REPORT_FILE.test(name)) throw new Error('unexpected report file name');
  return writeAndRotate(dir, name, html, REPORT_FILE, keep);
}

/** Create or overwrite a file. On failure nothing is committed, and a file created here is removed. */
export async function writeFile(dir, name, content) {
  const existed = await dir.getFileHandle(name).then(() => true, () => false);
  const file = await dir.getFileHandle(name, { create: true });
  let writable;
  try {
    writable = await file.createWritable();
    await writable.write(content);
    await writable.close();
  } catch (e) {
    await writable?.abort?.().catch(() => {});
    if (!existed) await dir.removeEntry(name).catch(() => {});
    throw e;
  }
}

async function writeAndRotate(dir, name, content, pattern, keep) {
  await writeFile(dir, name, content);
  if (!pattern) return { name, removed: 0 };
  const names = [];
  for await (const [entryName, entry] of dir.entries()) {
    if (entry.kind === 'file' && pattern.test(entryName)) names.push(entryName);
  }
  names.sort().reverse();                                   // newest first (the names sort by date)
  const stale = names.slice(Math.max(1, keep));
  for (const old of stale) await dir.removeEntry(old);
  return { name, removed: stale.length };
}
