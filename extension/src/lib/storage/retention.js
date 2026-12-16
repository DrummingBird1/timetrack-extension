// When old history may be deleted. Deleting cannot be undone, so it is held back while the date itself
// is in doubt, and while nobody has said that they want it.
// Part of the persistence layer; import from ../storage.js (the facade).

import { getMeta, saveMetaUnlocked, updateMeta } from './days.js';
import { saveSettings } from './settings.js';
import { withDataLock } from './lock.js';
import { dayKey } from '../utils.js';

const DAY_MS = 86400000;
/** A bigger step forward than this is a wrong clock or a long absence. Nothing tells them apart, so we ask. */
const MAX_CLOCK_STEP_MS = 35 * DAY_MS;
const OBSERVE_EVERY_MS = 60 * 60 * 1000;

/** What every install had before 3.0 without choosing it. */
export const OLD_DEFAULT_RETENTION = 365;

const clockInDoubt = (meta, now) => !!meta.lastSeenAt && now - meta.lastSeenAt > MAX_CLOCK_STEP_MS;

/**
 * Note that the extension ran at this time. A doubtful clock is not noted, and the mark never moves
 * back: a clock that was reset to the past and then corrected is not a jump.
 */
export function observeClock(now = Date.now()) {
  return updateMeta((meta) => {
    if (clockInDoubt(meta, now) || now - (meta.lastSeenAt || 0) < OBSERVE_EVERY_MS) return null;
    return { lastSeenAt: now };
  });
}

/** The person confirmed that today's date is right. */
export function confirmClock(now = Date.now()) {
  return withDataLock(() => saveMetaUnlocked({ lastSeenAt: now }));
}

/** The answer to the question shown after upgrading, or any later choice in Settings. */
export async function answerRetention(days) {
  const settings = await saveSettings({ retentionDays: days });
  await updateMeta((meta) => (meta.retentionAsk ? { retentionAsk: false } : null));
  return settings;
}

/**
 * @param {{ retentionDays: number }} settings
 * @returns {Promise<{ cutoff: string, held: '' | 'ask' | 'clock', coverage: string }>}
 *   cutoff: days before this one may be deleted ('' = none may)
 *   held: why nothing is deleted although a retention is set
 *   coverage: older days than this may be missing here without having been deleted by the person
 */
export async function retentionState({ retentionDays }, now = Date.now()) {
  const meta = await getMeta();
  const wanted = retentionDays > 0 ? dayKey(new Date(now - retentionDays * DAY_MS)) : '';
  const held = !wanted ? '' : meta.retentionAsk ? 'ask' : clockInDoubt(meta, now) ? 'clock' : '';
  const pruned = meta.prunedBefore || '';
  return { cutoff: held ? '' : wanted, held, coverage: pruned > wanted ? pruned : wanted };
}
