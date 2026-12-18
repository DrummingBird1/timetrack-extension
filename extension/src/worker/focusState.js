// Focus-session state helpers: load/save, "is blocking live", "is this domain blocked", and the popup view.
// Part of the service worker; background.js owns the event wiring.

import { categorize, categoryTable } from '../lib/categories.js';
import { coveredBy } from '../lib/utils.js';
import { K } from '../lib/storage.js';
import { sessionLive } from '../lib/focus.js';

export { sessionLive };

// ---- focus mode (Pomodoro + site blocking) ----
// The session snapshots its rules at start so editing settings mid-session
// doesn't change an in-flight session. It runs work→break cycles; blocking is
// enforced only during 'work' phases (block-list or allow-list mode).
// It is kept in storage.local, so closing the browser doesn't end a session.
export async function loadFocus() {
  const r = await chrome.storage.local.get(K.FOCUS);
  return r[K.FOCUS] || { active: false, endsAt: 0, phase: 'work' };
}
export async function saveFocus(focus) {
  await chrome.storage.local.set({ [K.FOCUS]: focus });
}
export function blockingLive(focus) {
  const paused = focus.pausedUntil && Date.now() < focus.pausedUntil;     // "allow 10 minutes" on the block page
  return sessionLive(focus) && focus.phase === 'work' && !paused;
}
export function isBlocked(domain, settings, focus) {
  if (!domain || !blockingLive(focus)) return false;
  // As they were when the session started. A session begun by an older version holds no categories of one's own.
  const category = categorize(domain, categoryTable({ categoryMap: focus.categoryMap || settings.categoryMap, customCategories: focus.customCategories || settings.customCategories }));
  if (focus.mode === 'allow') {
    if (coveredBy(focus.allowDomains, domain)) return false;
    return !(focus.allowCategories || []).includes(category);   // allow-list: block everything not explicitly allowed
  }
  if (coveredBy(focus.blockDomains, domain)) return true;
  return (focus.blockCategories || []).includes(category);
}
export function focusView(focus) {
  return {
    active: sessionLive(focus),
    phase: focus.phase || 'work',
    endsAt: focus.endsAt || 0,
    remaining: sessionLive(focus) ? Math.max(0, (focus.endsAt - Date.now()) / 1000) : 0,
    cycle: (focus.cycle || 0) + 1,
    totalCycles: focus.totalCycles || 1,
    strict: !!focus.strict,
    pausedUntil: focus.pausedUntil || 0,
  };
}
