// What to show the user for an error. Our own errors carry a `code`; the words are chosen here, when
// they are shown, in whatever language is active then. An Error's `message` stays plain English for
// the console. Errors without a known code (the browser's, or ones already translated) keep theirs.

import { t } from './i18n.js';

const KEYS = {
  BAD_PASSPHRASE: 'err.badPassphrase',
  NOT_ENCRYPTED: 'err.notEncrypted',
  TOO_LARGE: 'err.tooLarge',
  CHECKSUM: 'verify.mismatch',
  NO_UNDO: 'err.noUndo',
  HAS_DATA: 'demo.hasData',
  NEEDS_PASSPHRASE: 'err.needsPassphrase',
  PLAINTEXT_REJECTED: 'err.plaintextRejected',
  HASH_MISMATCH: 'err.hashMismatch',
  BAD_FILE: 'err.badSyncFile',
  NEWER_FORMAT: 'err.newerFormat',
  SYNC_SHRINK: 'err.syncShrink',
  TOO_MANY_PEERS: 'err.tooManyPeers',
  SYNC_NO_ROOM: 'err.syncNoRoom',
  NO_CONSENT: 'err.noConsent',
  BAD_CATEGORY: 'err.badCategory',
  CATEGORY_EXISTS: 'err.categoryExists',
  TOO_MANY: 'err.tooManyCategories',
};
// A backup that can't be used says why in `reason`.
const SNAPSHOT_KEYS = { 'no-settings': 'err.noSettings', 'no-days': 'err.noDays' };

/** @param {any} err  @returns {string} */
export function errorText(err) {
  const key = err?.code === 'BAD_SNAPSHOT' ? SNAPSHOT_KEYS[err.reason] || 'import.badFile' : KEYS[err?.code];
  return key ? t(key) : String(err?.message || err);
}
