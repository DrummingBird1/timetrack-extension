// Where sync files live. A channel lists, reads, writes and removes files by name in one flat place:
// Google Sync (googleSync.js), the WebDAV folder of the backups, or a folder on this computer (which a
// service such as Dropbox or Drive may keep in step between computers). Only names are trusted that
// match our own pattern.

import { davTarget, parseDavNames } from '../backup/dav.js';
import { request } from '../backup/request.js';
import { loadFolderHandle, folderPermission, writeFile, SYNC_FOLDER } from '../localbackup.js';
import { t } from '../i18n.js';
import { MAX_FILE_CHARS } from './format.js';
import { openGoogleSync } from './googleSync.js';

/**
 * @typedef {object} Channel
 * @property {() => Promise<string[]>} list
 * @property {(name: string) => Promise<string>} read
 * @property {(name: string, text: string) => Promise<void>} write
 * @property {(name: string) => Promise<void>} remove
 * @property {boolean} [compact]  publish without per-site hourly detail
 * @property {number} [minPublishMs]  publish no more often than this, unless forced
 * @property {(self: string, names: string[]) => Promise<number>} [budget]  bytes this device may use
 * @property {(name: string, text: string) => number} [size]  what a file would take of that budget
 */

const fail = (code, message) => Object.assign(new Error(message), { code });
const httpError = (status) => new Error(t('bk.httpStatus', { n: status }));

/** @returns {Promise<Channel>} */
async function openDav(settings) {
  const { base, headers } = davTarget(settings.backup);
  const url = (name) => base + encodeURIComponent(name);
  return {
    async list() {
      const res = await request(base, { method: 'PROPFIND', headers: { ...headers, Depth: '1', 'Content-Type': 'application/xml' }, body: '<?xml version="1.0"?><propfind xmlns="DAV:"><prop><getlastmodified/></prop></propfind>' }, { readText: true });
      if (res.status !== 207 && !res.ok) throw httpError(res.status);
      return parseDavNames(res.text);
    },
    async read(name) {
      const res = await request(url(name), { method: 'GET', headers }, { readText: true });
      if (!res.ok) throw httpError(res.status);
      return res.text;
    },
    async write(name, text) {
      const res = await request(url(name), { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: text });
      if (!res.ok) throw httpError(res.status);
    },
    async remove(name) {
      const res = await request(url(name), { method: 'DELETE', headers });
      if (!res.ok && res.status !== 404) throw httpError(res.status);
    },
  };
}

let folderLoader = () => loadFolderHandle(SYNC_FOLDER);
/** Tests have no IndexedDB or directory picker: they supply the folder. */
export function setSyncFolderLoader(load) {
  folderLoader = load;
}

/** @returns {Promise<Channel>} */
async function openFolder() {
  const dir = await folderLoader();
  if (!dir) throw fail('NO_FOLDER', t('bk.localNoFolder'));
  // The worker can't ask; only a click in Settings can (and the browser may forget after a restart).
  if ((await folderPermission(dir)) !== 'granted') throw fail('NEEDS_PERMISSION', t('devices.folderBlocked'));
  return {
    async list() {
      const names = [];
      for await (const [name, entry] of dir.entries()) if (entry.kind === 'file') names.push(name);
      return names;
    },
    async read(name) {
      const file = await (await dir.getFileHandle(name)).getFile();
      if (file.size > MAX_FILE_CHARS) throw fail('TOO_LARGE', 'the file is too large');
      return file.text();
    },
    write: (name, text) => writeFile(dir, name, text),
    remove: (name) => dir.removeEntry(name).catch((e) => { if (e.name !== 'NotFoundError') throw e; }),
  };
}

export const CHANNELS = {
  dav: { enabled: (settings) => !!(settings.merge.channels.dav && settings.backup.davUrl), open: openDav },
  folder: { enabled: (settings) => !!settings.merge.channels.folder, open: openFolder },
  sync: { enabled: (settings) => !!settings.merge.channels.sync, open: openGoogleSync },
};
