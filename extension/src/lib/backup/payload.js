// What leaves the device: a snapshot serialized, and optionally compressed and encrypted.
// Part of the backup layer; import from ../backup.js (the facade).

import { encryptJSON } from '../crypto.js';
import { packJSON } from '../compress.js';
import { t } from '../i18n.js';

export function encryptionOn(settings) {
  return !!(settings.backup.encrypt && settings.backup.passphrase);
}

/** "Encrypt" without a passphrase must stop the backup, never send it readable. */
function assertEncryptable(settings) {
  if (settings.backup.encrypt && !settings.backup.passphrase) {
    throw Object.assign(new Error(t('bk.encryptNoPass')), { code: 'NEEDS_PASSPHRASE' });
  }
}

/** Serialize (and optionally encrypt) a snapshot into the payload to transmit to a custom endpoint. */
export async function buildPayload(settings, snapshot) {
  assertEncryptable(settings);
  const encrypted = encryptionOn(settings);
  const payload = encrypted ? await encryptJSON(snapshot, settings.backup.passphrase) : snapshot;
  return { json: JSON.stringify(payload), encrypted };
}

/** The sync payload: compressed, then (optionally) encrypted. Compressing ciphertext would do nothing. */
export async function buildSyncPayload(settings, snapshot) {
  assertEncryptable(settings);
  const encrypted = encryptionOn(settings);
  const payload = encrypted
    ? await encryptJSON(snapshot, settings.backup.passphrase, { gzip: true })
    : await packJSON(snapshot);
  return { json: JSON.stringify(payload), encrypted };
}
