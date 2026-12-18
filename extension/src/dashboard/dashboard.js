// Dashboard entry point: theme/language, tab routing, range picker and startup.
import { getSettings, saveSettings } from '../lib/storage.js';
import { dayKey, parseDayKey, addDays, cleanDomain } from '../lib/utils.js';
import { openSiteDetail } from './siteDetail.js';
import { setLang, getLang, t, dir, localize } from '../lib/i18n.js';
import {
  $, $$, settings, setSettings, setCurrentRange, currentTab, setCurrentTab, siteAllHistory, setSiteAllHistory, setAllCache,
  actions, send, toast, loadRange, closeModal, debounce, watchModals,
} from './core.js';
import { renderOverview } from './overview.js';
import { renderSites, wireSites } from './sites.js';
import { renderInsights } from './insights.js';
import { wireCustomCompare } from './compare.js';
import { wireDemo, updateDemoBanner } from './demo.js';
import { wireProductNote, updateProductNote } from './productNote.js';
import { wireRetentionNote, updateRetentionNote } from './retentionNote.js';
import { wirePalette } from './palette.js';
import { wireLiveRefresh } from './liveRefresh.js';
import { renderDevicesNote } from './devices.js';
import { wireWelcome, showWelcome } from './welcome.js';
import { wireDataConsent, renderDataConsent } from './dataConsent.js';
import { hideUnsupported } from './unsupported.js';
import { fillSettingsForm, filterSettings, renderStorageInfo, wireSettings } from './settings.js';

function applyTheme() {
  const mode = settings.theme === 'auto'
    ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
    : settings.theme;
  document.documentElement.setAttribute('data-theme', mode);
}

async function applyLanguage() {
  await setLang(settings.language || 'he', settings.customCategories);
  document.documentElement.lang = getLang();
  document.documentElement.dir = dir();
  localize(document);
  const sitePath = getLang() === 'he' ? '/he/projects/timetrack/' : '/projects/timetrack/';
  $$('.site-link, .site-link-plain').forEach((a) => a.setAttribute('href', `https://solvaris-website.pages.dev${sitePath}`));
  document.title = `TimeTrack — ${t('doc.dashboard')}`;
  $('#pageTitle').textContent = t(`title.${currentTab}`);
  $('#pageSubtitle').textContent = t(`sub.${currentTab}`);
  renderDataConsent();
}

// Guard against a broken-icon state: if the user turned on real favicons but later
// revoked the optional `favicon` permission from Chrome, fall back automatically.
async function ensureFaviconPermission() {
  if (!settings.realFavicons) return;
  try {
    const ok = await chrome.permissions.contains({ permissions: ['favicon'] });
    if (!ok) setSettings(await saveSettings({ realFavicons: false }));
  } catch { /* permissions API edge — keep current setting */ }
}

// ---------------- navigation / refresh ----------------
function switchTab(tab) {
  setCurrentTab(tab);
  $$('.nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    b.tabIndex = b.dataset.tab === tab ? 0 : -1;       // roving tabindex: one stop for the whole tab list
  });
  $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
  $('#pageTitle').textContent = t(`title.${tab}`);
  $('#pageSubtitle').textContent = t(`sub.${tab}`);
  $('.range-area') && ($('.range-area').style.visibility = tab === 'settings' ? 'hidden' : 'visible');
  renderCurrentTab();
}

function renderCurrentTab() {
  if (currentTab === 'overview') renderOverview();
  else if (currentTab === 'sites') renderSites();
  else if (currentTab === 'insights') renderInsights();
  else if (currentTab === 'settings') fillSettingsForm();
}

function rerenderCharts() {
  if (currentTab !== 'settings') renderCurrentTab();
}

async function refresh() {
  await loadRange();
  renderCurrentTab();
  updateDemoBanner();
  updateProductNote();
  updateRetentionNote();
  renderDevicesNote();
}

async function updateTrackState() {
  const live = await send('getLive');
  const el = $('#trackState');
  if (live.enabled && live.counting && live.currentDomain) {
    el.classList.add('live');
    el.textContent = t('track.watching', { d: live.currentDomain });
  } else if (live.enabled) {
    el.classList.add('live');
    el.textContent = t('track.active');
  } else {
    el.classList.remove('live');
    el.textContent = t('track.paused');
  }
}

/** "#site=example.com" (a row clicked in the popup) opens that site's details. The text is untrusted. */
function openLinkedSite() {
  const match = /^#site=(.+)$/.exec(location.hash);
  if (!match) return;
  let domain = '';
  try { domain = cleanDomain(decodeURIComponent(match[1])); } catch { /* not a valid escape sequence */ }
  if (!domain) return;
  switchTab('sites');
  openSiteDetail(domain);
}

// ---------------- init ----------------
async function init() {
  setSettings(await getSettings());
  await ensureFaviconPermission();
  applyTheme();
  hideUnsupported();                       // before localizing: it may reword an element
  await applyLanguage();
  $('#appVersion').textContent = chrome.runtime.getManifest().version;

  $$('.nav-item').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $('.nav').addEventListener('keydown', (e) => {
    const items = [...$$('.nav-item')];
    const at = items.findIndex((b) => b === document.activeElement);
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : step ? (at + step + items.length) % items.length : -1;
    if (next < 0) return;
    e.preventDefault();
    items[next].focus();
    items[next].click();
  });
  watchModals();
  $$('#rangePicker button').forEach((b) => b.addEventListener('click', () => {
    $$('#rangePicker button').forEach((x) => { x.classList.remove('active'); x.setAttribute('aria-pressed', String(x === b)); });
    b.classList.add('active');
    if (b.dataset.range === 'custom') {
      $('#customRange').classList.remove('hidden');
      return;
    }
    $('#customRange').classList.add('hidden');
    setCurrentRange(b.dataset.range === 'all' ? 'all' : parseInt(b.dataset.range, 10));
    refresh();
  }));

  // custom range
  $('#rangeTo').value = dayKey();
  $('#rangeFrom').value = dayKey(addDays(new Date(), -13));
  $('#rangeApply').addEventListener('click', () => {
    const from = $('#rangeFrom').value ? parseDayKey($('#rangeFrom').value) : addDays(new Date(), -13);
    const to = $('#rangeTo').value ? parseDayKey($('#rangeTo').value) : new Date();
    if (from > to) { toast(t('range.from') + ' > ' + t('range.to'), 'error'); return; }
    setCurrentRange({ from, to });
    refresh();
  });

  $('#siteSearch').addEventListener('input', () => { if (currentTab === 'sites') renderSites(); });
  $('#siteSort').addEventListener('change', () => { if (currentTab === 'sites') renderSites(); });
  $('#siteAllHistory').addEventListener('change', (e) => {
    setSiteAllHistory(e.target.checked);
    if (siteAllHistory) setAllCache(null);    // rebuild a fresh full-history aggregate
    if (currentTab === 'sites') renderSites();
  });
  $('#settingsSearch').addEventListener('input', filterSettings);

  wireSettings();
  wireSites();
  wireDemo();
  wireProductNote();
  wireRetentionNote();
  wirePalette();
  wireWelcome();
  wireCustomCompare();
  wireLiveRefresh();
  wireDataConsent();

  // modal dismissal
  $('#siteModal').addEventListener('click', (e) => { if (e.target.id === 'siteModal') closeModal(); });
  $('#welcomeModal').addEventListener('click', (e) => { if (e.target.id === 'welcomeModal') closeModal(); });
  $('#restoreModal').addEventListener('click', (e) => { if (e.target.id === 'restoreModal') closeModal(); });
  $('#welcomeCta').addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  await send('flush');
  await loadRange();

  if (location.hash === '#settings') switchTab('settings');
  else switchTab('overview');
  if (location.hash === '#welcome') showWelcome();
  openLinkedSite();

  updateTrackState();
  updateDemoBanner();
  updateProductNote();
  updateRetentionNote();
  renderDevicesNote();
  renderDataConsent();
  setInterval(updateTrackState, 30000);

  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (settings.theme === 'auto') { applyTheme(); rerenderCharts(); }
  });
  window.addEventListener('resize', debounce(() => rerenderCharts(), 200));
}

Object.assign(actions, {
  refresh, rerenderCharts, applyLanguage, applyTheme, updateTrackState, fillSettingsForm, renderStorageInfo,
});

init();
