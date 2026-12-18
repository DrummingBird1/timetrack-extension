import { getDays, getLocalIndex, getMeta, getPending, getSettings, saveMeta, updateSettingsList } from '../lib/storage.js';
import {
  rangeKeys, keysBetween, startOfWeek, formatDuration, formatClock, favicon, weekdaysShort, parseDayKey, esc, coveredBy, ruleCovers,
} from '../lib/utils.js';
import { aggregateDomains, topSites, dailyTotals, limitProgress, limitsFor } from '../lib/stats.js';
import { barChart } from '../lib/charts.js';
import { mergeNote, mergeNoteText } from '../lib/mergeNote.js';
import { sendMessage as msg } from '../lib/messages.js';
import { hasFaviconApi } from '../lib/platform.js';
import { ratingUrl, shouldAskRating } from '../lib/rating.js';
import { releaseFor, showUpdateCard, siteUrl } from '../lib/releaseNotes.js';
import { setLang, getLang, t, dir, locale, localize, categoryLabel } from '../lib/i18n.js';

/** @type {(id: string) => any} */
const $ = (id) => document.getElementById(id);
let live = null;
let liveTimer = null;
let focusTimer = null;
let settings = null;


function iconFor(domain) {
  if (settings && settings.realFavicons && hasFaviconApi()) {
    return `${chrome.runtime.getURL('_favicon/')}?pageUrl=${encodeURIComponent('https://' + domain)}&size=32`;
  }
  return favicon(domain);
}

async function applyLang() {
  await setLang(settings.language || 'he', settings.customCategories);
  document.documentElement.lang = getLang();
  document.documentElement.dir = dir();
  // The Theme setting: light/dark are explicit, auto (no attribute) follows the system.
  if (settings.theme === 'light' || settings.theme === 'dark') document.documentElement.dataset.theme = settings.theme;
  else delete document.documentElement.dataset.theme;
  localize(document);
  $('siteLink').href = siteUrl(getLang());
}

function todaySummary(todayDay) {
  const domains = todayDay?.domains || {};
  let total = 0;
  let count = 0;
  for (const rec of Object.values(domains)) { total += rec.t || 0; if (rec.t > 0) count++; }
  return { total, count };
}

async function render() {
  live = await msg('getLive');

  $('dateLabel').textContent = new Date().toLocaleDateString(locale(), {
    weekday: 'long', day: 'numeric', month: 'long',
  });
  $('enabledToggle').checked = live.enabled;

  const nowCard = $('nowCard');
  if (live.counting && live.currentDomain) {
    nowCard.classList.add('live');
    $('nowLabel').hidden = false;
    $('nowLabel').textContent = t(live.mode === 'watching' ? 'popup.watchingNow' : 'popup.activeNow');
    $('nowDomain').textContent = live.currentDomain;
    $('nowFavicon').src = iconFor(live.currentDomain);
    $('nowFavicon').style.visibility = 'visible';
  } else {
    nowCard.classList.remove('live');
    $('nowLabel').hidden = true;                       // "Active now" under "Not active" read as a contradiction
    $('nowDomain').textContent = live.enabled ? t(`live.${live.reason || 'nosite'}`, { n: live.idleSeconds }) : t('popup.paused');
    $('nowFavicon').style.visibility = 'hidden';
  }

  const { total: todayTotal, count } = todaySummary(live.today);
  $('todayTotal').textContent = formatDuration(todayTotal);
  $('siteCount').textContent = count;

  const keys = rangeKeys(7);
  const days = await getDays(keys);
  const totals = dailyTotals(days, keys);
  const weekTotal = totals.reduce((a, d) => a + d.t, 0);
  $('weekTotal').textContent = formatDuration(weekTotal);

  const wd = weekdaysShort(settings.language);
  barChart($('weekChart'), totals.map((d) => ({
    label: wd[parseDayKey(d.key).getDay()],
    value: d.t,
    title: `${parseDayKey(d.key).toLocaleDateString(locale())}: ${formatDuration(d.t)}`,
  })), { height: 64, valueFmt: formatDuration });

  const agg = aggregateDomains({ today: live.today });
  const top = topSites(agg, 5);
  const list = $('topList');
  list.textContent = '';
  if (!top.length || todayTotal === 0) {
    $('emptyState').classList.remove('hidden');
  } else {
    $('emptyState').classList.add('hidden');
    const max = top[0].t || 1;
    for (const s of top) {
      list.appendChild(topRow(s, max));
    }
  }

  await renderLimits();
  await renderPendingNote();
  // Not awaited: the numbers above don't wait for it.
  msg('syncStatus').then((status) => {
    const text = mergeNoteText(mergeNote(status), t, locale());
    $('devicesNote').textContent = text;
    $('devicesNote').classList.toggle('hidden', !text);
  });
  startLiveCounter();
}

/** One top site: the row opens its details in the dashboard; the small button stops tracking it. */
function topRow(site, max) {
  const li = document.createElement('li');
  li.className = 'top-row';
  const name = esc(site.domain);
  li.innerHTML = `
    <button class="top-open" aria-label="${name} ${esc(formatDuration(site.t))} — ${esc(t('popup.openSite', { d: site.domain }))}">
      <img src="${iconFor(site.domain)}" alt="" loading="lazy" />
      <span class="name" title="${name}">${name}</span>
      <span class="bar-wrap"><span class="bar-fill" style="width:${Math.max(4, (site.t / max) * 100)}%"></span></span>
      <span class="time">${formatDuration(site.t)}</span>
    </button>
    <button class="top-block" aria-label="${esc(t('popup.stopSite', { d: site.domain }))}" title="${esc(t('popup.stopSite', { d: site.domain }))}">
      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>
    </button>`;
  li.querySelector('.top-open').addEventListener('click', async () => {
    await chrome.tabs.create({ url: chrome.runtime.getURL(`src/dashboard/dashboard.html#site=${encodeURIComponent(site.domain)}`) });
    window.close();
  });
  const block = /** @type {HTMLButtonElement} */ (li.querySelector('.top-block'));
  block.disabled = coveredBy(settings.blacklist, site.domain);      // already not tracked
  block.addEventListener('click', () => setTracked(site.domain, false));
  return li;
}

/** Stop or resume tracking a site, with the way back offered right after stopping. */
async function setTracked(domain, tracked) {
  settings = await updateSettingsList('blacklist', (list) => (tracked ? list.filter((d) => d !== domain) : [...new Set([...list, domain])]));
  await msg('settingsChanged');
  const bar = $('undoBar');
  const stopped = !tracked && settings.blacklist.includes(domain);          // not when the rule lock makes it wait
  bar.classList.toggle('hidden', !stopped);
  if (stopped) {
    const limited = Object.keys(settings.siteLimits).some((rule) => ruleCovers(rule, domain) || ruleCovers(domain, rule));
    $('undoText').textContent = t(limited ? 'popup.stoppedLimit' : 'popup.stopped', { d: domain });
    bar.dataset.domain = domain;
  }
  await render();
  if (stopped) $('undoBtn').focus();
}

/** A loosened rule that waits because of the rule lock. */
async function renderPendingNote() {
  const at = Math.min(...(await getPending()).map((change) => change.at));
  $('pendingNote').classList.toggle('hidden', !Number.isFinite(at));
  if (Number.isFinite(at)) $('pendingNote').textContent = t('lock.popup', { when: new Date(at).toLocaleString(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' }) });
}

/** How much of each limit and budget that applies right now is used (the daily total and the current site's). */
async function renderLimits() {
  const domain = live.currentDomain || null;
  const needsWeek = limitsFor(settings, domain).some((l) => l.period === 'week');
  const weekDays = needsWeek ? await getDays(keysBetween(startOfWeek(new Date(), settings.weekStart), new Date())) : {};
  const rows = limitProgress(settings, domain, { day: live.today, weekDays });
  $('limitsSection').classList.toggle('hidden', !rows.length);
  const list = $('limitList');
  list.textContent = '';
  for (const row of rows) {
    const label = row.kind === 'daily' ? t('popup.limit.daily') : row.kind === 'cat' ? categoryLabel(row.name) : row.kind === 'site' ? row.name : `# ${row.name}`;
    const full = `${label} · ${t(`popup.period.${row.period}`)}`;
    const used = t('budget.used', { used: formatDuration(row.usedSeconds), limit: formatDuration(row.limitSeconds) });
    const state = row.pct >= 100 ? ' over' : row.pct >= 80 ? ' near' : '';
    const li = document.createElement('li');
    li.className = 'limit-row';
    li.innerHTML = `
      <div class="limit-top"><span class="limit-name">${esc(full)}</span><span class="limit-used">${esc(used)}</span></div>
      <div class="limit-track" role="progressbar" aria-label="${esc(full)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(row.pct))}" aria-valuetext="${esc(used)}">
        <span class="limit-fill${state}" style="width:${Math.min(100, Math.max(2, row.pct))}%"></span></div>`;
    list.appendChild(li);
  }
}

function startLiveCounter() {
  if (liveTimer) clearInterval(liveTimer);
  const startedAt = Date.now();
  const base = live.liveSeconds || 0;
  const tick = () => {
    if (!live.counting) { $('nowTime').textContent = formatClock(0); return; }
    $('nowTime').textContent = formatClock(base + (Date.now() - startedAt) / 1000);
  };
  tick();
  if (live.counting) liveTimer = setInterval(tick, 1000);
}

async function renderFocus() {
  const focus = await msg('getFocus');
  const idle = $('focusIdle');
  const active = $('focusActive');
  if (focusTimer) { clearInterval(focusTimer); focusTimer = null; }

  if (focus && focus.active) {
    idle.classList.add('hidden');
    active.classList.remove('hidden');
    const label = document.querySelector('.focus-label');
    const phaseTxt = focus.phase === 'break' ? t('popup.phaseBreak') : t('popup.phaseWork');
    const cyc = focus.totalCycles > 1 ? ' · ' + t('popup.cycle', { n: focus.cycle, total: focus.totalCycles }) : '';
    if (label) label.textContent = phaseTxt + cyc;
    $('focusActive').classList.toggle('is-break', focus.phase === 'break');
    $('endFocus').classList.toggle('hidden', !!focus.strict && focus.phase === 'work');   // strict mode: no early exit
    const endsAt = focus.endsAt;
    const upd = () => {
      const remaining = Math.max(0, (endsAt - Date.now()) / 1000);
      $('focusTimer').textContent = formatClock(remaining);
      if (remaining <= 0) { clearInterval(focusTimer); renderFocus(); render(); }
    };
    upd();
    focusTimer = setInterval(upd, 1000);
  } else {
    active.classList.add('hidden');
    idle.classList.remove('hidden');
    $('focusMin').value = settings.focus.defaultMinutes || 25;
  }
}

// Events
$('enabledToggle').addEventListener('change', async (e) => {
  await msg('setEnabled', { value: e.target.checked });
  render();
});

$('startFocus').addEventListener('click', async () => {
  const minutes = Math.max(1, Math.min(240, parseInt($('focusMin').value, 10) || 25));
  await msg('startFocus', { minutes });
  renderFocus();
});

$('endFocus').addEventListener('click', async () => {
  await msg('stopFocus');
  renderFocus();
});

$('undoBtn').addEventListener('click', () => setTracked($('undoBar').dataset.domain, true));

$('openDashboard').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});

/** After an update: what it brought, in a few lines, until the card is closed. */
async function renderUpdate() {
  const version = chrome.runtime.getManifest().version;
  const note = (await getMeta()).updateNote;
  const release = releaseFor(version);
  if (!release || !showUpdateCard(note, version)) return;
  $('updateTitle').textContent = t('wn.updated', { v: version, name: t(release.name) });
  $('updateLines').replaceChildren(...release.summary.map((key) => Object.assign(document.createElement('li'), { textContent: t(key) })));
  $('updateClose').addEventListener('click', async () => {
    $('updateCard').classList.add('hidden');
    await saveMeta({ updateNote: { ...note, closed: true } });
  });
  $('updateCard').classList.remove('hidden');
}

/** Ask for a rating once. Either button is a final answer. */
async function renderRating() {
  const url = ratingUrl({ id: chrome.runtime.id, manifest: chrome.runtime.getManifest() });
  if (!shouldAskRating({ meta: await getMeta(), index: await getLocalIndex(), url })) return;
  const answer = async (open) => {
    $('rateCard').classList.add('hidden');
    await saveMeta({ ratingAnswered: Date.now() });
    if (open) { await chrome.tabs.create({ url }); window.close(); }
  };
  $('rateYes').addEventListener('click', () => answer(true));
  $('rateNo').addEventListener('click', () => answer(false));
  $('rateCard').classList.remove('hidden');
}

// If real favicons were enabled but the optional `favicon` permission was later
// revoked from Chrome, fall back to generated avatars so icons never break.
async function ensureFaviconPermission() {
  if (!settings.realFavicons) return;
  try {
    const ok = await chrome.permissions.contains({ permissions: ['favicon'] });
    if (!ok) settings.realFavicons = false;
  } catch { /* permissions API edge — keep current setting */ }
}

async function init() {
  settings = await getSettings();
  await ensureFaviconPermission();
  await applyLang();
  await renderUpdate();                         // first: it needs nothing from the worker, which may still be migrating
  await render();
  await renderFocus();
  await renderRating();
}

init();
