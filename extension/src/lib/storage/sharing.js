// The stored side of shared tags and categories (rules in ../shared.js). The document exists only
// once sharing has started; from then on every settings write records what it changed (see
// writeSettingsUnlocked), so edits, bulk actions, restores and undo are all covered by one hook.
// Part of the persistence layer; import from ../storage.js (the facade).

import { K } from './keys.js';
import { getSettings, withSettingsLock } from './settings.js';
import { getDeviceId } from './identity.js';
import { canonicalJSON } from '../integrity.js';
import { expire, initDoc, materialize, mergeDocs, renameTarget, sanitizeDoc } from '../shared.js';

const readDoc = async () => (await chrome.storage.local.get(K.SHARED))[K.SHARED] || null;

/** Begin keeping the history of tag and category changes (when merge is switched on). Safe to repeat. */
export async function startSharing() {
  const self = await getDeviceId();                          // before the settings lock: it takes the data lock
  await withSettingsLock(async () => {
    if (!(await readDoc())) await chrome.storage.local.set({ [K.SHARED]: initDoc(await getSettings(), self) });
  });
}

/** What this device publishes, or null before sharing has started. */
export async function exportShared() {
  return readDoc();
}

/**
 * This device's tags and categories after hearing from another one. Its own budgets and daily limits
 * follow a tag that was renamed there, and go with a tag that was deleted there.
 * @returns {Promise<{ changed: boolean }>}
 */
export async function applyShared(raw, { now = Date.now() } = {}) {
  const incoming = sanitizeDoc(raw);
  if (!incoming) throw Object.assign(new Error('not a shared-settings document'), { code: 'BAD_SHARED' });
  await startSharing();
  return withSettingsLock(async () => {
    const mine = await readDoc();
    const doc = expire(mergeDocs(mine, incoming), now);
    if (canonicalJSON(doc) === canonicalJSON(mine)) return { changed: false };
    const settings = await getSettings();
    const view = materialize(doc);
    const next = { ...settings, categoryMap: view.categoryMap, tags: view.tags };
    for (const key of ['tagBudgets', 'tagDailyLimits']) {
      const map = { ...settings[key] };
      for (const name of Object.keys(map)) {
        if (Object.hasOwn(view.tags, name)) continue;
        const target = renameTarget(doc, name);
        if (target !== name && Object.hasOwn(view.tags, target) && !Object.hasOwn(map, target)) map[target] = map[name];
        delete map[name];
      }
      next[key] = map;
    }
    // Written directly: what was just received must not be stamped again as a change made here.
    await chrome.storage.local.set({ [K.SHARED]: doc, [K.SETTINGS]: next });
    return { changed: true };
  });
}
