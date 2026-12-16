// Limit and budget notifications: the per-day dedupe, snoozing, the storage warning and notify helpers.
// Part of the service worker; background.js owns the event wiring.

import { getDay, getDays, getMeta, saveMeta, storageFootprint, K } from '../lib/storage.js';
import { coveredBy, dayKey, keysBetween, startOfWeek } from '../lib/utils.js';
import { limitProgress, limitsFor } from '../lib/stats.js';
import { blocks } from '../lib/rules.js';
import { setLang, t, categoryLabel } from '../lib/i18n.js';

const { NOTIFIED, SNOOZED } = K;
const SNOOZE_MS = 60 * 60 * 1000;              // "+1h" snooze button on limit notifications
const STORAGE_WARN_BYTES = 250 * 1024 * 1024;  // soft heads-up threshold (unlimitedStorage has no hard extension cap, but disk is still finite)

// ---- limit notifications (deduped per day, snoozable) ----
// Kept in storage.local (not session) so a browser restart doesn't re-fire today's
// notifications. Values are the time each was sent; entries older than 14 days are dropped.
const NOTIFIED_TTL_MS = 14 * 24 * 3600 * 1000;
export async function notifiedSet() {
  const r = await chrome.storage.local.get(NOTIFIED);
  return r[NOTIFIED] || {};
}
export async function markNotified(key) {
  const set = await notifiedSet();
  const now = Date.now();
  set[key] = now;
  for (const [k, at] of Object.entries(set)) if (typeof at === 'number' && now - at > NOTIFIED_TTL_MS) delete set[k];
  await chrome.storage.local.set({ [NOTIFIED]: set });
}

async function snoozedSet() {
  const r = await chrome.storage.session.get(SNOOZED);
  return r[SNOOZED] || {};
}
async function isSnoozedKey(key) {
  const set = await snoozedSet();
  return !!(set[key] && Date.now() < set[key]);
}
/** The notification keys that carry a snooze button: every kind of limit and budget. */
const SNOOZABLE = ['daily:', 'site:', 'cat:', 'tag:', 'tagday:'];
export const isSnoozable = (key) => SNOOZABLE.some((prefix) => key.startsWith(prefix));

export async function setSnoozeKey(key) {
  const set = await snoozedSet();
  set[key] = Date.now() + SNOOZE_MS;
  await chrome.storage.session.set({ [SNOOZED]: set });
}

/** The notification texts of each kind of limit: [80% warning, reached]. */
const TEXTS = {
  daily: ['dailyLimitWarn', 'dailyLimit'],
  site: ['siteLimitWarn', 'siteLimit'],
  cat: ['catBudgetWarn', 'catBudget'],
  tag: ['tagBudgetWarn', 'tagBudget'],
  tagday: ['tagDailyWarn', 'tagDaily'],
};

/** What the {placeholders} in those texts stand for. */
function textVars({ kind, name, minutes }) {
  if (kind === 'daily') return { n: minutes };
  if (kind === 'site') return { d: name, n: minutes };
  return { c: kind === 'cat' ? categoryLabel(name) : name, n: minutes };
}

/**
 * For every limit and budget that applies to the site being visited: an 80%-approaching warning and a
 * 100%-reached notification, each once per day (or week). Snoozing either one silences both for an
 * hour.
 */
export async function checkLimits(settings, domain) {
  if (!settings.notifyLimits) return;
  await setLang(settings.language || 'he', settings.customCategories);
  const today = dayKey();
  const day = await getDay(today);
  if (!day) return;
  const set = await notifiedSet();
  const weekStart = startOfWeek(new Date(), settings.weekStart);
  // The week's records are only read when a weekly budget applies.
  const needsWeek = limitsFor(settings, domain).some((limit) => limit.period === 'week');
  const weekDays = needsWeek ? await getDays(keysBetween(weekStart, new Date())) : {};

  for (const limit of limitProgress(settings, domain, { day, weekDays })) {
    const period = limit.period === 'week' ? dayKey(weekStart) : today;
    const baseKey = [limit.kind, period, limit.name].filter(Boolean).join(':');
    if (await isSnoozedKey(baseKey)) continue;
    const [warning, reached] = TEXTS[limit.kind];
    const fire = async (key, text) => {
      if (set[key]) return;
      notifyLimit(key, t(`notif.${text}.title`), t(`notif.${text}.body`, textVars(limit)));
      await markNotified(key);
    };
    if (limit.usedSeconds >= limit.limitSeconds) {
      const closes = blocks(settings, limit) && !(limit.kind === 'daily' && coveredBy(settings.alwaysAllowed, domain));
      if (!closes) await fire(baseKey, reached);                           // the block page says it better
    }
    else if (limit.usedSeconds >= limit.limitSeconds * 0.8) await fire(`${baseKey}:80`, warning);
  }
}

/**
 * Every notification goes through here. Firefox has no notification buttons: it refuses the whole
 * notification (a type error, thrown at once), so that one is then shown without them. Having
 * `onButtonClicked` doesn't tell: Firefox has the event too.
 */
function show(id, title, message, buttons) {
  const options = /** @type {any} */ ({ type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'), title, message, priority: 1 });
  try {
    try {
      chrome.notifications.create(id, buttons ? { ...options, buttons } : options);
    } catch (e) {
      if (!buttons) throw e;
      chrome.notifications.create(id, options);
    }
  } catch { /* notifications permission may be revoked */ }
}

export function notify(title, message, id) {
  show(id || '', title, message);
}

// Limit notifications use their dedup key as a stable notification id and, where buttons exist, add a
// snooze button, so `onButtonClicked` can map a click straight back to the key.
function notifyLimit(id, title, message) {
  show(id, title, message, [{ title: t('notif.snoozeBtn') }]);
}

// One-time (per week) heads-up if local storage is getting large. unlimitedStorage
// removes Chrome's extension-storage cap, but disk space is still finite.
export async function maybeStorageWarning(settings) {
  const meta = await getMeta();
  if (Date.now() - (meta.lastStorageWarning || 0) < 7 * 86400000) return;
  const bytes = await storageFootprint();
  if (bytes < STORAGE_WARN_BYTES) return;
  await setLang(settings.language || 'he', settings.customCategories);
  notify(t('notif.storageWarn.title'), t('notif.storageWarn.body', { v: `${(bytes / (1024 * 1024)).toFixed(0)} MB` }));
  await saveMeta({ lastStorageWarning: Date.now() });
}
