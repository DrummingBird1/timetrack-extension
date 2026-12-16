// TimeTrack service worker: it reads the browser, and the engine (src/lib/engine.js) decides what counts.
//
// On any relevant browser event, and on a 30-second tick, refresh() hands the engine what the browser
// says now, stores what it credits together with the segment it opened (ttt_open), and then checks
// limits and focus sessions. Nothing here keeps time in memory: the worker can be stopped at any moment.

import { getSettings, saveSettings, commitSegment, getOpenSegment, addFocusLog, getDay, observeClock, pruneOld, saveMeta, getMeta, migrate, K } from './src/lib/storage.js';
import { domainFromUrl, dayKey, coveredBy } from './src/lib/utils.js';
import { TICK_SECONDS, openSeconds, readState, step } from './src/lib/engine.js';
import { runAutoBackup, syncBackupTargets } from './src/lib/backup.js';
import { disconnect, leaveChannel, maybeSync, previewSync, syncNow, syncStatus } from './src/lib/sync/engine.js';
import { setLang, t, pickLanguage } from './src/lib/i18n.js';
import { parseMessage } from './src/lib/messages.js';
import { checkLimits, isSnoozable, notify, setSnoozeKey } from './src/worker/notifications.js';
import { runHourlyJobs } from './src/worker/jobs.js';
import { blockingLive, focusView, isBlocked, loadFocus, saveFocus, sessionLive } from './src/worker/focusState.js';

const ALIVE = 'ttt_alive';              // storage.session: gone when the browser was closed
const TICK_ALARM = 'ttt_tick';
const BACKUP_ALARM = 'ttt_backup';

// ---- tiny mutex so overlapping events never double-commit a segment ----
// Focus-session changes go through it too, so two callers can't end the same phase twice.
// It is not re-entrant: refresh() already holds it, so nothing it calls may take it again.
// The chain always advances (errors are caught + logged) so one failure can't
// wedge tracking, but the caller still sees rejections from their own call.
let chain = Promise.resolve();
function locked(fn) {
  const run = chain.then(() => fn());
  chain = run.catch((e) => { console.warn('[TimeTrack] tracking error:', e); });
  return run;
}

// ---- what the browser says about the person ----
// Kept only while this worker lives; a cold start and every tick ask again, so a missed event can't last.
/** @type {{ focused: boolean, idle: 'active' | 'idle' | 'locked' } | null} */
let signals = null;
async function readSignals(settings) {
  let focused = true;
  /** @type {any} */
  let idle = 'active';
  try { focused = !!(await chrome.windows.getLastFocused())?.focused; } catch { /* no window: keep the default */ }
  try { idle = await chrome.idle.queryState(Math.max(15, settings.idleSeconds | 0)); } catch { /* keep the default */ }
  return { focused, idle };
}

// performance.now() restarts with every worker, so a reading is only comparable within one run.
const BOOT = crypto.randomUUID();
/** @param {boolean} [restarted] */
const readClock = (restarted = false) => ({ now: Date.now(), mono: performance.now(), boot: BOOT, restarted });

let sessionChecked = false;
/** True once, on the first step after the browser was closed: that time was not browsing. */
async function browserRestarted() {
  if (sessionChecked) return false;
  const known = (await chrome.storage.session.get(ALIVE))[ALIVE];
  if (!known) await chrome.storage.session.set({ [ALIVE]: true });
  sessionChecked = true;
  return !known;
}

const BLOCK_PAGE = chrome.runtime.getURL('src/blocked/blocked.html');
const SELF_PREFIX = chrome.runtime.getURL('');

async function enforceFocusOnTab(tabId, url, settings, focus) {
  if (!blockingLive(focus) || !url || url.startsWith(SELF_PREFIX)) return;
  const domain = domainFromUrl(url, settings.groupSubdomains);
  if (isBlocked(domain, settings, focus)) {
    try {
      // Where the block page sends the tab when the block ends. It travels in storage.session, not in the
      // page's address: a web-accessible page that navigates to a URL taken from its own query string is an
      // open redirect for any site that links to it.
      await chrome.storage.session.set({ [K.blocked(tabId)]: { d: domain, u: url } });
      await chrome.tabs.update(tabId, { url: BLOCK_PAGE });
    } catch { /* tab may be gone */ }
  }
}

async function enforceAllTabs(settings, focus) {
  if (!blockingLive(focus)) return;
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id && tab.url) await enforceFocusOnTab(tab.id, tab.url, settings, focus);
    }
  } catch { /* tabs permission edge */ }
}

/** Append a finished / early-ended session to the history (sessions under 30 s of work are noise). */
async function logFocusSession(focus, endedEarly) {
  const total = focus.totalCycles || 1;
  const inWork = focus.phase === 'work';
  const completedCycles = endedEarly ? (inWork ? focus.cycle || 0 : (focus.cycle || 0) + 1) : total;
  const partialMs = endedEarly && inWork ? Math.max(0, focus.workMs - Math.max(0, focus.endsAt - Date.now())) : 0;
  const workedMs = Math.round(completedCycles * focus.workMs + partialMs);
  if (workedMs < 30000) return;
  await addFocusLog({ start: focus.startedAt || Date.now(), end: Date.now(), cycles: total, completedCycles, workedMs, endedEarly });
}

/** Advance the Pomodoro state machine when a phase ends. Returns current focus. */
async function checkFocusExpiry() {
  const focus = await loadFocus();
  if (focus.active && focus.pausedUntil && Date.now() >= focus.pausedUntil) {
    focus.pausedUntil = 0;                                   // the snooze is over: block again, including tabs opened meanwhile
    await saveFocus(focus);
    await enforceAllTabs(await getSettings(), focus);
  }
  if (!focus.active || Date.now() < focus.endsAt) return focus;
  const settings = await getSettings();
  await setLang(settings.language || 'he');

  if (focus.phase === 'work') {
    const completed = (focus.cycle || 0) + 1;      // work cycles finished so far
    const moreCycles = completed < (focus.totalCycles || 1);
    // Every Nth cycle earns a longer break, when configured.
    const isLong = focus.longBreakMs > 0 && focus.longBreakEvery > 0
      && completed % focus.longBreakEvery === 0;
    const breakMs = isLong ? focus.longBreakMs : focus.breakMs;
    if (moreCycles && breakMs > 0) {
      focus.phase = 'break';
      focus.endsAt = Date.now() + breakMs;
      await saveFocus(focus);
      const mins = Math.round(breakMs / 60000);
      notify(isLong ? t('notif.longBreak.title') : t('notif.break.title'), t('notif.break.body', { m: mins }));
      return focus;
    }
    if (moreCycles) {
      focus.cycle += 1;
      focus.endsAt = Date.now() + focus.workMs;
      await saveFocus(focus);
      await enforceAllTabs(settings, focus);
      return focus;
    }
    focus.active = false;
    await saveFocus(focus);
    await logFocusSession(focus, false);
    notify(t('notif.focusComplete.title'), t('notif.focusComplete.body'));
    return focus;
  }

  // break ended → next work cycle
  focus.cycle = (focus.cycle || 0) + 1;
  focus.phase = 'work';
  focus.endsAt = Date.now() + focus.workMs;
  await saveFocus(focus);
  notify(t('notif.workResume.title'), t('notif.workResume.body'));
  await enforceAllTabs(settings, focus);
  return focus;
}

async function queryActive(settings) {
  try {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs && tabs[0];
    if (!tab) return { domain: null, audible: false };
    if (tab.incognito) return { domain: null, audible: false };   // never record private browsing, even if the user allowed the extension there
    return {
      domain: domainFromUrl(tab.url || tab.pendingUrl, settings.groupSubdomains),
      audible: !!tab.audible,
    };
  } catch {
    return { domain: null, audible: false };
  }
}

/** Sites of other tabs that play sound, for background listening. Same exclusions as any other time. */
async function queryListening(settings) {
  if (!settings.media.background) return [];
  try {
    const tabs = await chrome.tabs.query({ audible: true });
    return tabs.filter((tab) => !tab.incognito)
      .map((tab) => domainFromUrl(tab.url || '', settings.groupSubdomains))
      .filter((domain) => domain && !coveredBy(settings.blacklist, domain));
  } catch {
    return [];
  }
}

/**
 * Commit the open segment and open the next one for what the browser shows now.
 * @param {{ ask?: boolean }} [opts]  ask: read focus and idle again instead of trusting the last event
 */
async function refresh({ ask = false } = {}) {
  return locked(async () => {
    const settings = await getSettings();
    if (ask || !signals) signals = await readSignals(settings);
    const info = await queryActive(settings);
    const { state, commit } = step(readState(await getOpenSegment()), {
      enabled: settings.enabled,
      domain: info.domain,
      excluded: !!info.domain && coveredBy(settings.blacklist, info.domain),
      audible: info.audible,
      background: await queryListening(settings),
      ...signals,
    }, readClock(await browserRestarted()), settings);
    await commitSegment(commit, state, { sessionLog: settings.sessionLog });

    await checkLimits(settings, info.domain);
    await checkFocusExpiry();
    await checkFocusSchedule(settings);
    updateBadge(settings, state.mode !== 'none');
  });
}

function updateBadge(settings, counting) {
  try {
    chrome.action.setBadgeBackgroundColor({ color: counting ? '#22c55e' : '#64748b' });
    chrome.action.setBadgeText({ text: settings.enabled ? '' : '⏸' });
  } catch { /* action may be unavailable */ }
}

// Snoozing either the 80%-warning or the 100%-reached notification for a limit
// suppresses both for the rest of the snooze window (strip a trailing ":80").
chrome.notifications.onButtonClicked?.addListener(async (notificationId, buttonIndex) => {
  if (buttonIndex !== 0) return;
  const baseKey = notificationId.endsWith(':80') ? notificationId.slice(0, -3) : notificationId;
  if (isSnoozable(baseKey)) {
    await setSnoozeKey(baseKey);
    try { chrome.notifications.clear(notificationId); } catch { /* already gone */ }
  }
});

// ---- idle detection ----
async function applyIdleInterval() {
  const settings = await getSettings();
  const secs = Math.max(15, settings.idleSeconds | 0);
  chrome.idle.setDetectionInterval(secs);
}

// ---- event wiring ----
chrome.tabs.onActivated.addListener(() => refresh());

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.url) {
    const settings = await getSettings();
    const focus = await loadFocus();
    await enforceFocusOnTab(tabId, changeInfo.url, settings, focus);
  }
  if (tab.active && (changeInfo.url || changeInfo.status === 'complete' || changeInfo.audible !== undefined)) {
    refresh();
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(K.blocked(tabId)).catch(() => {});
  refresh();
});

chrome.windows.onFocusChanged.addListener(async (winId) => {
  signals ||= await readSignals(await getSettings());
  signals = { ...signals, focused: winId !== chrome.windows.WINDOW_ID_NONE };
  refresh();
});

chrome.idle.onStateChanged.addListener(async (newState) => {
  signals ||= await readSignals(await getSettings());
  signals = { ...signals, idle: newState };
  refresh();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === TICK_ALARM) {
    await refresh({ ask: true }); // periodic commit so long sessions aren't lost
    await runHourlyJobs();   // the worker cold-starts on most ticks, so the 60-minute alarm alone can't be relied on
    await syncDevices();
  } else if (alarm.name === BACKUP_ALARM) {
    await runHourlyJobs({ force: true });
  }
});

// Sync with this person's other devices when it is due. It does its own locking and runs outside the
// tracking mutex: a slow server must never delay a commit. New data from elsewhere can cross a limit,
// so the limits are checked again after it arrives.
async function syncDevices(run = maybeSync) {
  try {
    const result = await run();
    if (result.changed) await refresh();
    return result;
  } catch (e) {
    console.warn('[TimeTrack] sync failed:', e);
    return { ran: false, ok: false, changed: false, channels: {} };
  }
}

// An alarm that already exists is left alone: chrome.alarms.create() with the same name restarts
// its countdown, and init() runs on every worker start (most ticks). One with another period is replaced.
async function ensureAlarm(name, periodInMinutes) {
  try {
    if ((await chrome.alarms.get(name))?.periodInMinutes === periodInMinutes) return;
  } catch { /* fall through and create it */ }
  chrome.alarms.create(name, { periodInMinutes });
}

// init() is shared by the top-level call, onStartup and onInstalled, which can all fire in the
// same worker start: run it once per worker so migrate() and the first refresh never overlap.
let initPromise = null;
function init() {
  initPromise ||= runInit().catch((e) => { initPromise = null; throw e; });
  return initPromise;
}

async function runInit() {
  await migrate();
  await syncBackupTargets((await getSettings()).backup);
  await applyIdleInterval();
  await ensureAlarm(TICK_ALARM, TICK_SECONDS / 60);
  await ensureAlarm(BACKUP_ALARM, 60);

  const settings = await getSettings();
  await observeClock();                    // before deleting anything: a clock that jumped must not decide what is old
  await pruneOld(settings.retentionDays);
  refresh({ ask: true });
}

chrome.runtime.onStartup.addListener(init);
chrome.runtime.onInstalled.addListener(async (details) => {
  const meta = await getMeta();
  if (!meta.installedAt) await saveMeta({ installedAt: Date.now() });
  if (details.reason === 'install') {
    // Start in the browser's language when we have it (otherwise English), not always in Hebrew.
    try { await saveSettings({ language: pickLanguage(chrome.i18n.getUILanguage()) }); } catch { /* keep the default */ }
    chrome.tabs.create({ url: chrome.runtime.getURL('src/dashboard/dashboard.html#welcome') });
  }
  await init();
});

// ---- messaging (popup + dashboard) ----
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender && sender.id !== chrome.runtime.id) return false;   // only this extension's own pages
  handleMessage(msg).then(sendResponse).catch((e) => sendResponse({ error: e.message }));
  return true; // async
});

async function handleMessage(raw) {
  const msg = parseMessage(raw);
  if (!msg) return { ok: false, unknown: true };
  switch (msg.type) {
    case 'getLive': {
      // Read-only: it reports the open segment without committing it, so a page that polls writes nothing.
      const open = readState(await getOpenSegment());
      const settings = await getSettings();
      const today = await getDay(dayKey());
      return {
        enabled: settings.enabled,
        counting: open.mode !== 'none',
        mode: open.mode,
        reason: open.reason,
        idleSeconds: settings.idleSeconds,
        currentDomain: open.domain,
        liveSeconds: openSeconds(open, readClock()),
        today: today || { domains: {}, hours: new Array(24).fill(0) },
      };
    }
    case 'setEnabled': {
      const settings = await saveSettings({ enabled: !!msg.value });
      await refresh();
      updateBadge(settings, false);
      return { enabled: settings.enabled };
    }
    case 'settingsChanged': {
      await applyIdleInterval();
      await syncBackupTargets((await getSettings()).backup);   // a new target's grace period starts now
      await refresh();
      syncDevices();                                            // not awaited: the page is waiting
      return { ok: true };
    }
    case 'flush': {
      await refresh();
      return { ok: true };
    }
    case 'runBackup': {
      const r = await runAutoBackup({ force: true });          // the user pressed "Back up now"
      return r;
    }
    case 'prune': {
      const settings = await getSettings();
      const removed = await pruneOld(settings.retentionDays);
      return { removed };
    }
    case 'getFocus':
      return locked(async () => focusView(await checkFocusExpiry()));
    case 'startFocus':
      return locked(() => startFocusSession(msg.minutes));
    case 'stopFocus':
      return locked(async () => {
        const focus = await loadFocus();
        if (sessionLive(focus) && focus.strict && focus.phase === 'work') return { active: true, refused: true };
        if (sessionLive(focus)) await logFocusSession(focus, true);
        focus.active = false;
        await saveFocus(focus);
        return { active: false };
      });
    case 'snoozeFocus':
      return locked(async () => {
        const focus = await loadFocus();
        if (!sessionLive(focus) || focus.phase !== 'work' || focus.strict) return { ...focusView(focus), refused: true };
        const minutes = Math.max(1, Math.min(30, msg.minutes || 10));
        focus.pausedUntil = Date.now() + minutes * 60000;
        await saveFocus(focus);
        return focusView(focus);
      });
    case 'syncNow':
      return syncDevices(() => syncNow({ force: true, confirmShrink: msg.confirmShrink }));
    case 'syncStatus':
      return syncStatus();
    case 'syncPreview':
      return previewSync(msg.channels);
    case 'syncDisconnect': {
      const result = await disconnect({ keepOthers: msg.keepOthers, force: msg.force });
      await refresh();                                          // limits may count less now
      return result;
    }
    case 'syncLeave': {
      if (!msg.channel) return { ok: false, left: false, channels: {} };
      return leaveChannel(msg.channel, { force: msg.force });
    }
    default:
      return { ok: false, unknown: true };
  }
}

// Auto-start sessions at their scheduled weekday + time. A slot fires if its time passed
// within the last 10 minutes (the worker may sleep between ticks) and has not fired today.
const SCHEDULE_FIRED = 'ttt_sched_fired';
const SCHEDULE_GRACE_MS = 10 * 60 * 1000;
async function checkFocusSchedule(settings) {
  const schedule = settings.focus.schedule || [];
  if (!schedule.length) return;
  if (sessionLive(await loadFocus())) return;
  const now = new Date();
  const today = dayKey(now);
  const stored = (await chrome.storage.session.get(SCHEDULE_FIRED))[SCHEDULE_FIRED] || {};
  const fired = stored.day === today ? stored : { day: today, slots: {} };
  for (let i = 0; i < schedule.length; i++) {
    const slot = schedule[i];
    if (!slot || !Array.isArray(slot.days) || !slot.days.includes(now.getDay())) continue;
    const [h, m] = String(slot.time).split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) continue;
    const late = now.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).getTime();
    const id = i + '@' + slot.time;
    if (late < 0 || late > SCHEDULE_GRACE_MS || fired.slots[id]) continue;
    fired.slots[id] = true;
    await chrome.storage.session.set({ [SCHEDULE_FIRED]: fired });
    await startFocusSession(slot.minutes);
    return;
  }
}

async function startFocusSession(minutesArg) {
  const settings = await getSettings();
  const f = settings.focus;
  const workMin = Math.max(1, Math.min(240, minutesArg || f.defaultMinutes || 25));
  const focus = {
    active: true,
    phase: 'work',
    cycle: 0,
    totalCycles: Math.max(1, Math.min(12, f.cycles || 1)),
    workMs: workMin * 60000,
    breakMs: Math.max(0, Math.min(60, f.breakMinutes || 0)) * 60000,
    longBreakMs: Math.max(0, Math.min(120, f.longBreakMinutes || 0)) * 60000,
    longBreakEvery: Math.max(1, Math.min(12, f.longBreakEvery || 4)),
    endsAt: Date.now() + workMin * 60000,
    mode: f.mode === 'allow' ? 'allow' : 'block',
    blockCategories: f.blockCategories || [],
    blockDomains: f.blockDomains || [],
    allowCategories: f.allowCategories || [],
    allowDomains: f.allowDomains || [],
    strict: !!f.strict,
    pausedUntil: 0,
    startedAt: Date.now(),
  };
  await saveFocus(focus);
  await enforceAllTabs(settings, focus);
  await setLang(settings.language || 'he');
  const cyc = focus.totalCycles > 1 ? t('notif.focusStart.cycles', { n: focus.totalCycles }) : '';
  notify(t('notif.focusStart.title'), t('notif.focusStart.body', { m: workMin, cyc }));
  return focusView(focus);
}

// ---- keyboard shortcuts (chrome.commands) ----
async function toggleFocusByCommand() {
  const focus = await loadFocus();
  if (!sessionLive(focus)) { await startFocusSession(); return; }
  await setLang((await getSettings()).language || 'he');
  if (focus.strict && focus.phase === 'work') {
    notify('TimeTrack', t('blocked.strict'));
    return;
  }
  await logFocusSession(focus, true);
  focus.active = false;
  await saveFocus(focus);
  notify('TimeTrack', t('notif.focusEndedCmd'));
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'toggle-tracking') {
    const settings = await getSettings();
    const next = await saveSettings({ enabled: !settings.enabled });
    await refresh();
    updateBadge(next, false);
    await setLang(next.language || 'he');
    notify('TimeTrack', next.enabled ? t('notif.trackOn') : t('notif.trackOff'));
  } else if (command === 'start-focus') {
    await locked(toggleFocusByCommand);
  } else if (command === 'open-dashboard') {
    chrome.runtime.openOptionsPage();
  }
});

// Kick things off when the worker first loads.
init();
