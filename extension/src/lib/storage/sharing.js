// The stored side of shared tags and categories (rules in ../shared.js). The document exists only
// once sharing has started; from then on every settings write records what it changed (see
// writeSettingsUnlocked), so edits, bulk actions, restores and undo are all covered by one hook.
// Part of the persistence layer; import from ../storage.js (the facade).

import { K } from './keys.js';
import { DEFAULT_SETTINGS, deepMerge, dropCategory, getSettings, queue, renameTag, withSettingsLock } from './settings.js';
import { splitChange } from '../commitment.js';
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
    // What this device set for a tag follows its new name, or goes with it.
    let next = settings;
    for (const name of Object.keys(settings.tags)) {
      if (Object.hasOwn(view.tags, name)) continue;
      const target = renameTarget(doc, name);
      next = renameTag(next, { from: name, to: target !== name && Object.hasOwn(view.tags, target) ? target : null });
    }
    for (const id of Object.keys(settings.customCategories)) if (!Object.hasOwn(view.customCategories, id)) next = dropCategory(next, id);
    next = { ...next, ...view };
    /** @type {Record<string, any>} */
    const writes = { [K.SHARED]: doc };
    // The rule lock holds back what loosens a rule here too: another device is one more way to ask.
    if (settings.lock.delay !== 'off') {
      const split = splitChange(settings, deepMerge(DEFAULT_SETTINGS, next));
      next = split.next;
      if (split.later.length || split.tightened.length) writes[K.PENDING] = await queue(split, settings.lock.delay);
    }
    // Written directly: what was just received must not be stamped again as a change made here.
    writes[K.SETTINGS] = next;
    await chrome.storage.local.set(writes);
    return { changed: true };
  });
}
