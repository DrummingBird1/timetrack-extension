// What is blocked right now and why: a focus session, blocked hours, or a limit set to block.
// The answer always comes from what is stored, so a restarted worker or browser gives the same one.
// Part of the service worker; background.js owns the event wiring.

import { getDay, getDays, K } from '../lib/storage.js';
import { dayKey, domainFromUrl, keysBetween, startOfWeek } from '../lib/utils.js';
import { EXTENSION_SECONDS, hasBlockingRules, nextWindowStart, ruleReason, secondsLeft } from '../lib/rules.js';
import { blockingLive, focusView, isBlocked, loadFocus } from './focusState.js';

const BLOCK_PAGE = chrome.runtime.getURL('src/blocked/blocked.html');
const SELF_PREFIX = chrome.runtime.getURL('');

async function extendedToday() {
  const stored = (await chrome.storage.local.get(K.EXTENDED))[K.EXTENDED];
  return stored?.day === dayKey() ? stored.used : {};
}

/** Today's use, and this week's when a weekly limit blocks. */
async function readUsage(settings) {
  const weekly = Object.entries(settings.limitActions).some(([key, action]) => action === 'block' && /^(cat|tag):/.test(key));
  return {
    day: await getDay(dayKey()),
    weekDays: weekly ? await getDays(keysBetween(startOfWeek(new Date(), settings.weekStart), new Date())) : {},
    extended: await extendedToday(),
  };
}

/** A judge for this moment: ask it about any number of sites. */
export async function openJudge(settings) {
  const focus = await loadFocus();
  const rules = hasBlockingRules(settings);
  const usage = rules ? await readUsage(settings) : null;
  return {
    focus,
    anything: rules || blockingLive(focus),
    /** Why `domain` is blocked, or null. */
    reason(domain) {
      if (!domain) return null;
      if (isBlocked(domain, settings, focus)) return { kind: 'focus', until: focus.endsAt };
      return rules ? ruleReason(domain, settings, usage, Date.now()) : null;
    },
    /** Seconds of use until a limit closes `domain`, or Infinity. */
    left: (domain) => (rules && domain ? secondsLeft(domain, settings, usage) : Infinity),
    /** When blocked hours start next, or Infinity. */
    nextStart: () => nextWindowStart(settings.blockedHours, Date.now()) || Infinity,
  };
}

/** Send the tab to the block page when its site is blocked. */
export async function enforceTab(tabId, url, settings, judge) {
  if (!judge.anything || !url || url.startsWith(SELF_PREFIX)) return;
  const domain = domainFromUrl(url, settings.groupSubdomains);
  if (!judge.reason(domain)) return;
  try {
    // Where the block page sends the tab when the block ends. It travels in storage.session, not in the
    // page's address: a web-accessible page that navigates to a URL taken from its own query string is an
    // open redirect for any site that links to it.
    await chrome.storage.session.set({ [K.blocked(tabId)]: { d: domain, u: url } });
    await chrome.tabs.update(tabId, { url: BLOCK_PAGE });
  } catch { /* tab may be gone */ }
}

export async function enforceAllTabs(settings, judge) {
  if (!judge.anything) return;
  try {
    for (const tab of await chrome.tabs.query({})) {
      if (tab.id && tab.url) await enforceTab(tab.id, tab.url, settings, judge);
    }
  } catch { /* tabs permission edge */ }
}

/** What the block page in this tab shows. `blocked: false` means the tab may go back to its page. */
export async function blockView(tabId, settings) {
  const key = K.blocked(tabId);
  const domain = tabId == null ? null : (await chrome.storage.session.get(key))[key]?.d || null;
  const judge = await openJudge(settings);
  const reason = domain ? judge.reason(domain) : blockingLive(judge.focus) ? { kind: 'focus', until: judge.focus.endsAt } : null;
  return { blocked: !!reason, domain, ...reason, focus: focusView(judge.focus), extendMinutes: EXTENSION_SECONDS / 60 };
}

/** "5 more minutes" for the limit that blocks this tab, counted from what has been used by now. */
export async function extendLimit(tabId, settings) {
  const view = /** @type {any} */ (await blockView(tabId, settings));
  if (view.kind !== 'limit' || !view.extensionsLeft) return { ok: false };
  const used = await extendedToday();
  const times = (used[view.key]?.times || 0) + 1;
  await chrome.storage.local.set({
    [K.EXTENDED]: { day: dayKey(), used: { ...used, [view.key]: { times, allow: view.limit.usedSeconds + EXTENSION_SECONDS } } },
  });
  return { ok: true };
}
