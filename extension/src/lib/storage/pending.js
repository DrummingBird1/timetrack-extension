// Changes that wait because of the rule lock (rules in ../commitment.js).
// Part of the persistence layer; import from ../storage.js (the facade).

import { K } from './keys.js';
import { getSettings, withSettingsLock, writeSettingsUnlocked } from './settings.js';
import { applyChange } from '../commitment.js';

export const getPending = async () => (await chrome.storage.local.get(K.PENDING))[K.PENDING] || [];

/** Make the changes whose time has come. Returns how many. */
export async function applyPending(now = Date.now()) {
  if (!(await getPending()).some((p) => p.at <= now)) return 0;
  return withSettingsLock(async () => {
    const list = await getPending();
    const due = list.filter((p) => p.at <= now);
    const next = due.reduce(applyChange, await getSettings());
    await writeSettingsUnlocked(next, { confirmed: true });
    await chrome.storage.local.set({ [K.PENDING]: list.filter((p) => p.at > now) });
    return due.length;
  });
}

/** Give up a waiting change: the rule stays as it is. */
export function cancelPending(id) {
  return withSettingsLock(async () => {
    await chrome.storage.local.set({ [K.PENDING]: (await getPending()).filter((p) => p.id !== id) });
  });
}
