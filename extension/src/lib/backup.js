// Cloud and folder backup: the facade. The targets live in ./backup/:
//   sync      chrome.storage.sync (zero-config, rides Google account sync)
//   endpoint  POST to an HTTPS URL the user controls
//   folder    a file in a folder on this computer
//   dav       a WebDAV folder with version history
// `run` runs whatever is configured; `payload` builds what is sent. Every target can be
// end-to-end encrypted with a passphrase (see crypto.js): the destination only stores ciphertext.
// File export/import lives in storage.js. Import from this file, not the parts.

export { backupToSync, peekSync, restoreFromSync } from './backup/sync.js';
export { backupToEndpoint } from './backup/endpoint.js';
export { backupToLocalFolder } from './backup/folder.js';
export { parseDavListing, listDavVersions, backupToDav, fetchDavVersion } from './backup/dav.js';
export { hasBackupTarget, backupStaleDays, runAutoBackup } from './backup/run.js';
