// The one page a blocked tab shows, whatever blocked it: a focus session, a limit or blocked hours.
// The worker says why and until when (getBlock); this page only shows it and lets the tab go when it may.
import { getSettings, K } from '../lib/storage.js';
import { setLang, getLang, t, dir, locale, categoryLabel } from '../lib/i18n.js';
import { formatClock, formatDuration, cleanDomain, hostnameFromUrl } from '../lib/utils.js';
import { sendMessage as msg } from '../lib/messages.js';

/** @type {(id: string) => any} */
const $ = (id) => document.getElementById(id);
const SNOOZE_MINUTES = 10;
const DAY_MS = 86400000;
let timer = null;

// What the worker recorded for this tab when it redirected it here: the blocked site (d) and the page (u).
// It is read from storage.session, never from the address bar, so nothing a link can put in this page's URL
// decides where the tab goes. Missing (a restored tab after a browser restart, a page opened by hand) means
// there is nowhere to send the tab back to. A copy is kept as this history entry's state, which only this page
// can set: after a browser restart the tab has a new id, and the state is how the page still knows its site.
let target = null;

async function loadTarget() {
  try {
    const tab = await chrome.tabs.getCurrent();
    if (!tab || tab.id == null) return null;
    const key = K.blocked(tab.id);
    const got = (await chrome.storage.session.get(key))[key];
    if (got) history.replaceState(got, '');
    else if (history.state?.d) await chrome.storage.session.set({ [key]: history.state });
    return got || history.state?.d && history.state || null;
  } catch {
    return null;
  }
}

// Where to let the user through to: the page that was blocked when it really belongs to the recorded site
// and is http(s), otherwise the site's front page.
function siteUrl() {
  const d = target && cleanDomain(target.d);
  if (!d) return 'about:blank';
  const u = typeof target.u === 'string' ? target.u : '';
  const host = u ? hostnameFromUrl(u) : null;
  if (u && host && (host === d || host.endsWith(`.${d}`))) return u;
  return `https://${d}`;
}

/** What a limit is about, in words. */
function limitName({ kind, name }) {
  if (kind === 'daily') return t('popup.limit.daily');
  if (kind === 'cat') return categoryLabel(name);
  return kind === 'site' ? name : `# ${name}`;
}

const TEXTS = {
  focus: () => ({ emoji: '🧘', title: t('blocked.title'), msg: t('blocked.msg') }),
  limit: ({ limit }) => ({
    emoji: '⏳',
    title: t('blocked.limitTitle'),
    msg: t(limit.period === 'week' ? 'blocked.limitWeek' : 'blocked.limitDay', { what: limitName(limit), limit: formatDuration(limit.limitSeconds), used: formatDuration(limit.usedSeconds) }),
  }),
  hours: () => ({ emoji: '🌙', title: t('blocked.hoursTitle'), msg: t('blocked.hoursMsg') }),
};

/** Count down, and ask again when the time comes: something else may still block the site. */
function countDown(until, focus) {
  clearInterval(timer);
  $('timer').hidden = until - Date.now() > DAY_MS;
  $('timerLabel').textContent = focus
    ? t('blocked.remaining')
    : t('blocked.opens', { when: new Date(until).toLocaleString(locale(), until - Date.now() > DAY_MS / 2 ? { weekday: 'long', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' }) });
  const tick = () => {
    const left = (until - Date.now()) / 1000;
    $('timer').textContent = formatClock(Math.max(0, left));
    if (left <= 0) { clearInterval(timer); show(); }
  };
  timer = setInterval(tick, 500);
  tick();
}

async function show() {
  const view = await msg('getBlock');
  if (!view.blocked) { location.replace(siteUrl()); return; }
  const { emoji, title, msg: text } = TEXTS[view.kind](view);
  document.title = `TimeTrack — ${title}`;
  $('emoji').textContent = emoji;
  $('title').textContent = title;
  $('msg').textContent = text;
  $('domain').textContent = view.domain || '';
  $('domain').hidden = !view.domain;

  const focus = view.kind === 'focus';
  const strict = focus && view.focus.strict;            // strict mode removes the ways out
  $('endBtn').hidden = !focus || strict;
  $('snoozeBtn').hidden = !focus || strict;
  $('extendBtn').hidden = !view.extensionsLeft;
  $('rulesBtn').hidden = focus;
  $('strictNote').hidden = !strict;
  $('extendBtn').textContent = t('blocked.extend', { m: view.extendMinutes, n: view.extensionsLeft || 0 });
  countDown(view.until, focus);
}

async function main() {
  const settings = await getSettings();
  await setLang(settings.language || 'he', settings.customCategories);
  document.documentElement.lang = getLang();
  document.documentElement.dir = dir();
  if (settings.theme === 'light' || settings.theme === 'dark') document.documentElement.dataset.theme = settings.theme;
  $('backBtn').textContent = t('blocked.back');
  $('endBtn').textContent = t('blocked.end');
  $('rulesBtn').textContent = t('blocked.rules');
  $('strictNote').textContent = t('blocked.strict');
  $('snoozeBtn').textContent = t('blocked.snooze', { m: SNOOZE_MINUTES });

  target = await loadTarget();
  await show();

  const act = (id, send) => $(id).addEventListener('click', async () => { await send(); await show(); });
  act('snoozeBtn', () => msg('snoozeFocus', { minutes: SNOOZE_MINUTES }));
  act('endBtn', () => msg('stopFocus'));
  act('extendBtn', () => msg('extendLimit'));
  $('rulesBtn').addEventListener('click', () => chrome.runtime.openOptionsPage());
  // "Back" goes to a blank tab rather than history.back(), which would bounce
  // straight back onto the blocked site and re-trigger the block.
  $('backBtn').addEventListener('click', () => location.replace('about:blank'));
  // A rule changed, a session ended, or the computer woke up after the time passed.
  chrome.storage.onChanged.addListener((changes, area) => {
    const focus = /** @type {any} */ (changes[K.FOCUS]);      // also saved every half minute, with nothing new to show
    const focusMoved = focus && ['active', 'phase', 'pausedUntil'].some((k) => focus.newValue?.[k] !== focus.oldValue?.[k]);
    if (area === 'local' && (changes[K.SETTINGS] || changes[K.EXTENDED] || focusMoved)) show();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) show(); });
}

main();
