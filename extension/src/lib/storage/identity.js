// Who this install is. A random id, created on first need and kept in meta; it travels in backups and
// identifies an install, not a person. Ids this install used before ("ancestors") are remembered so
// that data still lying around under them is never counted as another device.
// Part of the persistence layer; import from ../storage.js (the facade).

import { getMeta, saveMetaUnlocked } from './days.js';
import { withDataLock } from './lock.js';

/** For code that already holds the data lock. Returns meta, with a device id. */
export async function ensureDeviceIdUnlocked() {
  const meta = await getMeta();
  if (meta.deviceId) return meta;
  return saveMetaUnlocked({ deviceId: crypto.randomUUID() });
}

export async function getDeviceId() {
  return withDataLock(async () => (await ensureDeviceIdUnlocked()).deviceId);
}
