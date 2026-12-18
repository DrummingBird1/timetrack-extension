// TimeTrack service worker: it reads the browser, and the engine (src/lib/engine.js) decides what counts.
//
// On any relevant browser event, and on a 30-second tick, refresh() hands the engine what the browser
// says now, stores what it credits together with the segment it opened (ttt_open), and then checks
// limits, focus sessions and everything else that blocks a site. Nothing here keeps time in memory: the worker can be stopped at any moment.

import { getSettings, saveSettings, commitSegment, getOpenSegment, addFocusLog, getDay, observeClock, applyPending, getPending, pruneOld, saveMeta, getMeta, migrate, K } from './src/lib/storage.js';
import { domainFromUrl, dayKey, coveredBy } from './src/lib/utils.js';
import { advance, logEntry, strictNow } from './src/lib/focus.js';
import { TICK_SECONDS, openSeconds, readState, step } from './src/lib/engine.js';
import { runAutoBackup, syncBackupTargets } from './src/lib/backup.js';
import { disconnect, leaveChannel, maybeSync, previewSync, syncNow, syncStatus } from './src/lib/sync/engine.js';
import { setLang, t, pickLanguage } from './src/lib/i18n.js';
import { parseMessage } from './src/lib/messages.js';
import { isUpdate, nextUpdateNote } from './src/lib/releaseNotes.js';
import { checkLimits, isSnoozable, notify, setSnoozeKey } from './src/worker/notifications.js';
import { runHourlyJobs } from './src/worker/jobs.js';
import { focusView, loadFocus, saveFocus, sessionLive } from './src/worker/focusState.js';
import { blockView, enforceAllTabs, enforceTab, extendLimit, openJudge } from './src/worker/blocking.js';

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

/** Append a session to the history, as it stands now. */
async function logFocusSession(focus) {
  const entry = logEntry(focus, Date.now());
  if (entry) await addFocusLog(entry);
}

/** Bring the focus session up to date: phases end at their own time, whenever somebody looks. */
async function checkFocusExpiry() {
  const stored = await loadFocus();
  const { focus, steps } = advance(stored, Date.now());
  if (!steps.length) {
    // A sign of life, so that time asleep isn't counted as work. Not on every look: the popup looks every second.
    if (focus.active && focus.seenAt - (stored.seenAt || 0) >= 20_000) await saveFocus(focus);
    return focus;
  }
  await saveFocus(focus);
  const settings = await getSettings();
  await setLang(settings.language || 'he');
  const last = steps.at(-1);
  if (last === 'done') {
    await logFocusSession(focus);
    notify(t('notif.focusComplete.title'), t('notif.focusComplete.body'));
  } else if (last === 'break' || last === 'longBreak') {
    const minutes = Math.round(focus.breakLengthMs / 60000);
    notify(t(last === 'longBreak' ? 'notif.longBreak.title' : 'notif.break.title'), t('notif.break.body', { m: minutes }));
  } else {
    if (last === 'work' && focus.breakMs > 0) notify(t('notif.workResume.title'), t('notif.workResume.body'));
    await enforceAllTabs(settings, await openJudge(settings));
  }
  return focus;
}

// ---- waking up in time ----
// The tick comes every 30 seconds, and an alarm can't be set for sooner than that. So the next moment
// something changes gets an alarm when it is further away, and a timer in this worker when it is near.
const DUE_ALARM = 'ttt_due';
const NEAR_MS = TICK_SECONDS * 1000;
let dueAlarm = -1;                        // -1: not known, this worker has just started
/** @type {any} */
let dueTimer = 0;
async function wakeAt(when) {
  clearTimeout(dueTimer);
  const wait = when - Date.now();
  if (wait <= NEAR_MS) dueTimer = setTimeout(() => { refresh().catch(() => {}); }, Math.max(0, wait) + 50);
  const alarm = wait > NEAR_MS && Number.isFinite(when) ? when : 0;
  if (alarm === dueAlarm) return;
  dueAlarm = alarm;
  if (alarm) chrome.alarms.create(DUE_ALARM, { when: alarm });
  else await chrome.alarms.clear?.(DUE_ALARM);
}

/** A tab that plays sound someone can hear: `audible` stays true for a tab muted by the person (Chrome's docs). */
const playsSound = (tab) => !!tab.audible && !tab.mutedInfo?.muted;

async function queryActive(settings) {
  try {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs && tabs[0];
    if (!tab) return { domain: null, audible: false };
    if (tab.incognito) return { domain: null, audible: false };   // never record private browsing, even if the user allowed the extension there
    return {
      domain: domainFromUrl(tab.url || tab.pendingUrl, settings.groupSubdomains),
      audible: playsSound(tab),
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
    return tabs.filter((tab) => !tab.incognito && playsSound(tab))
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
    if (await applyPending()) await applyIdleInterval();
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
    const focus = await checkFocusExpiry();
    await checkFocusSchedule(settings);
    const judge = await openJudge(settings);
    await enforceAllTabs(settings, judge);
    await wakeAt(Math.min(
      judge.nextStart(),
      focus.active ? focus.endsAt : Infinity,
      (focus.active && focus.pausedUntil) || Infinity,
      state.mode !== 'none' && judge.left(info.domain) > 0 ? Date.now() + judge.left(info.domain) * 1000 : Infinity,
      ...(await getPending()).map((change) => change.at),
    ));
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
    await enforceTab(tabId, changeInfo.url, settings, await openJudge(settings));
  }
  if (tab.active && (changeInfo.url || changeInfo.status === 'complete' || changeInfo.audible !== undefined || changeInfo.mutedInfo !== undefined)) {
    refresh();
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(K.blocked(tabId)).catch(() => {});
  refresh();
});

// WINDOW_ID_NONE alone does not mean the browser lost focus: Linux window managers send it around a switch
// between two Chrome windows (before or after the new window's id), and headless Chrome on Linux sends nothing
// after it. So ask Chrome, now and once more when the switch has settled.
const FOCUS_SETTLE_MS = 1000;
/** @type {any} */
let focusRecheck;
chrome.windows.onFocusChanged.addListener(async (winId) => {
  signals ||= await readSignals(await getSettings());
  let focused = true;
  if (winId === chrome.windows.WINDOW_ID_NONE) {
    try { focused = !!(await chrome.windows.getLastFocused())?.focused; } catch { focused = false; }
    clearTimeout(focusRecheck);
    focusRecheck = setTimeout(() => { refresh({ ask: true }).catch(() => {}); }, FOCUS_SETTLE_MS);
  }
  signals = { ...signals, focused };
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
  } else if (alarm.name === DUE_ALARM) {
    dueAlarm = -1;
    await refresh();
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
  // Every update, a patch too, says what changed: a tab now, and a short version in the popup until it is
  // closed. A reload of the same version (development) is not an update.
  const version = chrome.runtime.getManifest().version;
  if (isUpdate(details, version)) {
    await saveMeta({ updateNote: nextUpdateNote((await getMeta()).updateNote, details.previousVersion, version, Date.now()) });
    chrome.tabs.create({ url: chrome.runtime.getURL('src/whatsnew/whatsnew.html') });
  }
  await init();
});

// ---- messaging (popup + dashboard) ----
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender && sender.id !== chrome.runtime.id) return false;   // only this extension's own pages
  handleMessage(msg, sender?.tab?.id).then(sendResponse).catch((e) => sendResponse({ error: e.message }));
  return true; // async
});

/** @param {any} raw @param {number} [tabId]  the tab that asks, when it is a page in a tab */
async function handleMessage(raw, tabId) {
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
        const focus = await checkFocusExpiry();   // a phase that ended while the worker slept moves on first
        if (strictNow(focus)) return { active: true, refused: true };
        if (sessionLive(focus)) await logFocusSession(focus);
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
    case 'getBlock':
      // First the session: the page asks at the very moment a phase ends, and the next one may block too.
      return locked(async () => { await checkFocusExpiry(); return blockView(tabId, await getSettings()); });
    case 'extendLimit':
      return locked(async () => extendLimit(tabId, await getSettings()));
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
  const running = await checkFocusExpiry();
  if (strictNow(running)) return { ...focusView(running), refused: true };
  if (sessionLive(running)) await logFocusSession(running);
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
    categoryMap: settings.categoryMap,       // moving a site to another category doesn't open it mid-session
    customCategories: settings.customCategories,
    strict: !!f.strict,
    pausedUntil: 0,
    startedAt: Date.now(),
  };
  await saveFocus(focus);
  await enforceAllTabs(settings, await openJudge(settings));
  await setLang(settings.language || 'he');
  const cyc = focus.totalCycles > 1 ? t('notif.focusStart.cycles', { n: focus.totalCycles }) : '';
  notify(t('notif.focusStart.title'), t('notif.focusStart.body', { m: workMin, cyc }));
  return focusView(focus);
}

// ---- keyboard shortcuts (chrome.commands) ----
async function toggleFocusByCommand() {
  const focus = await checkFocusExpiry();
  if (!sessionLive(focus)) { await startFocusSession(); return; }
  await setLang((await getSettings()).language || 'he');
  if (strictNow(focus)) {
    notify('TimeTrack', t('blocked.strict'));
    return;
  }
  await logFocusSession(focus);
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
