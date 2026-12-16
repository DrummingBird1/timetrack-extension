// Settings tab: form binding, change handlers, search filter, passphrase meter, backup status.
import { saveSettings, getSettings, answerRetention, getMeta, getIndex, storageFootprint, clearAllData, clearSessions, countPrunable, getPreReplaceInfo } from '../lib/storage.js';
import { getBackupState, staleTargets } from '../lib/backup.js';
import { releaseUnusedHostAccess } from '../lib/hostAccess.js';
import { renderServerAccess, wireServerAccess } from './serverAccess.js';
import { clamp, passphraseStrength, esc } from '../lib/utils.js';
import { t, locale } from '../lib/i18n.js';
import { $, $$, settings, setSettings, setAllCache, toast, send, actions } from './core.js';
import {
  updateFocusModeFields, renderFocusCats, renderFocusDomains, addFocusDomain, renderBlacklist, addBlacklist,
  renderCategoryEditor, addCategoryMapping, renderSchedule, addScheduleEntry,
} from './settingsEditors.js';
import { updateRetentionNote } from './retentionNote.js';
import { renderBudgetEditor, wireBudgets } from './budgets.js';
import { renderTagEditor, wireTags } from './tags.js';
import { renderLocalFolder, wireLocalFolder } from './localFolder.js';
import { renderDav, wireDav } from './davVersions.js';
import { renderBlocking, wireBlocking } from './blocking.js';
import { renderDevices, wireDevices } from './devices.js';
import { renderOwnCategories, wireCategories } from './categories.js';
import { startRestoreFlow, exportData, exportCsv, handleImport, handleVerify, handleCsvImport, undoReplace } from './dataio.js';

// ---------------- SETTINGS ----------------
export function fillSettingsForm() {
  $('#setEnabled').checked = settings.enabled;
  $('#setLanguage').value = settings.language;
  $('#setTheme').value = settings.theme;
  $('#setIdle').value = settings.idleSeconds;
  $('#setWatch').checked = settings.media.watch;
  $('#setWatchMax').value = settings.media.maxMinutes;
  $('#setBackground').checked = settings.media.background;
  $('#setStrict').checked = settings.strictCounting;
  $('#setGroup').checked = settings.groupSubdomains;
  $('#setWeekStart').value = settings.weekStart;
  $('#setDailyLimit').value = settings.dailyLimitMinutes;
  $('#setDailyGoal').value = settings.dailyGoalMinutes;
  $('#setWeeklyGoal').value = settings.weeklyGoalMinutes;
  $('#setNotify').checked = settings.notifyLimits;
  $('#setWeeklySummary').checked = settings.weeklySummary;
  $('#setRealFavicons').checked = settings.realFavicons;
  $('#setFocusMinutes').value = settings.focus.defaultMinutes;
  $('#setFocusBreak').value = settings.focus.breakMinutes;
  $('#setLongBreak').value = settings.focus.longBreakMinutes;
  $('#setLongBreakEvery').value = settings.focus.longBreakEvery;
  $('#setFocusCycles').value = settings.focus.cycles;
  $('#setFocusMode').value = settings.focus.mode;
  $('#setFocusStrict').checked = settings.focus.strict;
  $('#setSyncEnabled').checked = settings.backup.syncEnabled;
  $('#setBackupInterval').value = settings.backup.autoIntervalHours;
  $('#setBackupWarn').value = settings.backupWarnDays;
  $('#setEndpoint').value = settings.backup.endpointUrl;
  $('#setEndpointToken').value = settings.backup.endpointToken;
  $('#setEncrypt').checked = settings.backup.encrypt;
  $('#setPassphrase').value = settings.backup.passphrase;
  updatePassStrength(settings.backup.passphrase);
  $('#setRetention').value = settings.retentionDays;
  $('#setSessionLog').checked = settings.sessionLog;
  renderFocusCats('#focusCats', 'blockCategories');
  renderFocusCats('#focusAllowCats', 'allowCategories');
  renderFocusDomains('#focusBlockDomains', 'blockDomains');
  renderFocusDomains('#focusAllowDomains', 'allowDomains');
  updateFocusModeFields();
  renderSchedule();
  renderBackupStatus();
  renderUndoReplace();
  renderStorageInfo();
  renderOwnCategories();
  renderCategoryEditor();
  renderBudgetEditor();
  renderTagEditor();
  renderBlocking();
  renderLocalFolder();
  renderDav();
  renderDevices();
  $('#importSettingsPaired').classList.toggle('hidden', !settings.merge.enabled);
  renderBlacklist();
  filterSettings();
}

// Filters the Settings tab by text match: a panel whose header matches stays
// fully visible; otherwise each of its direct children is shown/hidden on its
// own text content, and the whole panel hides if nothing in it matched.
export function filterSettings() {
  const term = $('#settingsSearch').value.trim().toLowerCase();
  const panels = $$('#tab-settings .settings-grid > .panel');
  panels.forEach((panel) => {
    const header = panel.querySelector('.panel-head');
    const headerMatch = !term || (header && header.textContent.toLowerCase().includes(term));
    let anyVisible = false;
    for (const child of panel.children) {
      if (child.classList.contains('panel-head')) continue;
      const show = !term || headerMatch || child.textContent.toLowerCase().includes(term);
      child.classList.toggle('search-hidden', !show);
      if (show) anyVisible = true;
    }
    panel.classList.toggle('search-hidden', !!term && !headerMatch && !anyVisible);
  });
}

function updatePassStrength(pw) {
  const el = $('#passStrength');
  const strength = passphraseStrength(pw);
  el.classList.toggle('hidden', !strength);
  if (!strength) return;
  el.className = `pass-strength ${strength}`;
  $('#passStrengthLabel').textContent = t(`set.passStrength.${strength}`);
}

async function renderBackupStatus() {
  const installedAt = (await getMeta()).installedAt;
  const b = settings.backup;
  const last = b.lastBackup ? new Date(b.lastBackup).toLocaleString(locale()) : t('backup.never');
  const stale = staleTargets(settings, installedAt, Date.now(), await getBackupState())
    .map((x) => esc(t('backup.staleTarget', { target: t(`bk.target.${x.id}`), n: x.days })));
  $('#backupStatus').innerHTML = `${t('backup.last')} <strong>${last}</strong><br>${esc(b.lastBackupStatus || '')}`
    + (stale.length ? `<br><strong role="alert" style="color:var(--danger-text)">${stale.join('<br>')}</strong>` : '');
}

/** The "undo the last replace" row: shown only while a pre-replace copy exists. */
export async function renderUndoReplace() {
  const info = await getPreReplaceInfo();
  $('#undoReplaceBlock').classList.toggle('hidden', !info);
  if (info) $('#undoReplaceInfo').textContent = t('set.undoReplaceDesc', { n: info.days, when: new Date(info.savedAt).toLocaleString(locale()) });
}

export async function renderStorageInfo() {
  const bytes = await storageFootprint();
  const idx = await getIndex();
  $('#storageInfo').textContent = `${(bytes / 1024).toFixed(1)} KB · ${idx.length} ${t('unit.days')}`;
}

async function persist(patch) {
  setSettings(await saveSettings(patch));
  await send('settingsChanged');
}

/**
 * Before deleting everything on a synced computer: offer to delete what it published as well.
 * False when the user then decides not to delete after all.
 */
async function withdrawBeforeClearing() {
  if (!confirm(t('devices.clearFiles'))) return true;
  const result = await send('syncDisconnect', { keepOthers: false });
  if (result?.disconnected) return true;
  const msg = Object.values(result?.channels || {}).filter((c) => !c.ok).map((c) => c.message || c.error).join(' · ');
  return confirm(t('devices.clearFilesFailed', { msg }));
}

export function wireSettings() {
  wireServerAccess();
  wireCategories();
  wireBlocking();
  const bindSwitch = (id, key, after) => $(id).addEventListener('change', async (e) => {
    await persist({ [key]: e.target.checked }); after?.();
  });
  bindSwitch('#setEnabled', 'enabled', () => actions.updateTrackState());
  $('#setWatch').addEventListener('change', (e) => persist({ media: { watch: e.target.checked } }));
  $('#setWatchMax').addEventListener('change', (e) => persist({ media: { maxMinutes: clamp(parseInt(e.target.value, 10) || 0, 0, 1440) } }));
  $('#setBackground').addEventListener('change', (e) => persist({ media: { background: e.target.checked } }));
  bindSwitch('#setStrict', 'strictCounting', async () => { setAllCache(null); await actions.refresh(); });
  bindSwitch('#setGroup', 'groupSubdomains', async () => { await actions.refresh(); });
  bindSwitch('#setNotify', 'notifyLimits');
  bindSwitch('#setWeeklySummary', 'weeklySummary');
  bindSwitch('#setSessionLog', 'sessionLog');
  $('#clearSessions').addEventListener('click', async () => {
    if (!confirm(t('confirm.clearSessions'))) return;
    toast(t('toast.sessionsCleared', { n: await clearSessions() }), 'success');
    renderStorageInfo();
  });

  $('#setLanguage').addEventListener('change', async (e) => {
    await persist({ language: e.target.value });
    await actions.applyLanguage(); fillSettingsForm(); actions.rerenderCharts();
  });
  $('#setTheme').addEventListener('change', async (e) => { await persist({ theme: e.target.value }); actions.applyTheme(); actions.rerenderCharts(); });
  $('#setWeekStart').addEventListener('change', (e) => persist({ weekStart: parseInt(e.target.value, 10) }));
  $('#setIdle').addEventListener('change', (e) => persist({ idleSeconds: clamp(parseInt(e.target.value, 10) || 60, 15, 3600) }));
  $('#setDailyLimit').addEventListener('change', (e) => persist({ dailyLimitMinutes: Math.max(0, parseInt(e.target.value, 10) || 0) }).then(renderBlocking));
  $('#setDailyGoal').addEventListener('change', (e) => { persist({ dailyGoalMinutes: Math.max(0, parseInt(e.target.value, 10) || 0) }); });
  $('#setWeeklyGoal').addEventListener('change', (e) => persist({ weeklyGoalMinutes: Math.max(0, parseInt(e.target.value, 10) || 0) }));
  $('#setFocusMinutes').addEventListener('change', (e) => persist({ focus: { defaultMinutes: clamp(parseInt(e.target.value, 10) || 25, 1, 240) } }));
  $('#setFocusBreak').addEventListener('change', (e) => persist({ focus: { breakMinutes: clamp(parseInt(e.target.value, 10) || 0, 0, 60) } }));
  $('#setFocusCycles').addEventListener('change', (e) => persist({ focus: { cycles: clamp(parseInt(e.target.value, 10) || 1, 1, 12) } }));
  $('#setLongBreak').addEventListener('change', (e) => persist({ focus: { longBreakMinutes: clamp(parseInt(e.target.value, 10) || 0, 0, 120) } }));
  $('#setLongBreakEvery').addEventListener('change', (e) => persist({ focus: { longBreakEvery: clamp(parseInt(e.target.value, 10) || 4, 1, 12) } }));
  $('#setFocusMode').addEventListener('change', async (e) => { await persist({ focus: { mode: e.target.value } }); updateFocusModeFields(); });

  // Focus specific domains (block-list / allow-list beyond categories)
  $('#focusBlockDomainAdd').addEventListener('click', () => addFocusDomain('#focusBlockDomainInput', 'blockDomains', '#focusBlockDomains'));
  $('#focusBlockDomainInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addFocusDomain('#focusBlockDomainInput', 'blockDomains', '#focusBlockDomains'); });
  $('#focusAllowDomainAdd').addEventListener('click', () => addFocusDomain('#focusAllowDomainInput', 'allowDomains', '#focusAllowDomains'));
  $('#focusAllowDomainInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addFocusDomain('#focusAllowDomainInput', 'allowDomains', '#focusAllowDomains'); });

  // Real favicons — request the optional `favicon` permission on enable.
  $('#setRealFavicons').addEventListener('change', async (e) => {
    if (e.target.checked) {
      const granted = await chrome.permissions.request({ permissions: ['favicon'] });
      if (!granted) { e.target.checked = false; toast(t('toast.faviconDenied'), 'error'); return; }
      await persist({ realFavicons: true });
      toast(t('toast.faviconGranted'), 'success');
    } else {
      await persist({ realFavicons: false });
      try { await chrome.permissions.remove({ permissions: ['favicon'] }); } catch { /* ignore */ }
    }
    actions.rerenderCharts();
  });

  $('#setRetention').addEventListener('change', async (e) => {
    const raw = parseInt(e.target.value, 10);
    const next = raw === 0 ? 0 : clamp(raw || settings.retentionDays || 365, 7, 3650);          // 0 keeps everything
    const doomed = await countPrunable(next);
    if (doomed > 0 && !confirm(t('confirm.retention', { d: next, n: doomed }))) { e.target.value = settings.retentionDays; return; }
    e.target.value = next;
    setSettings(await answerRetention(next));
    await send('settingsChanged');
    updateRetentionNote();
    const { removed } = await send('prune');
    if (removed) toast(t('toast.pruned', { n: removed }), 'success');
  });

  // Backup
  $('#setSyncEnabled').addEventListener('change', (e) => persist({ backup: { syncEnabled: e.target.checked } }));
  $('#setBackupWarn').addEventListener('change', async (e) => {
    await persist({ backupWarnDays: clamp(parseInt(e.target.value, 10) || 0, 0, 365) });
    renderBackupStatus();
  });
  $('#setBackupInterval').addEventListener('change', (e) => persist({ backup: { autoIntervalHours: clamp(parseInt(e.target.value, 10) || 24, 1, 168) } }));
  $('#setEndpoint').addEventListener('change', (e) => {
    const url = e.target.value.trim();
    if (url && !/^https:\/\//i.test(url)) toast(t('toast.needHttps'), 'error');
    persist({ backup: { endpointUrl: url } })
      .then(() => releaseUnusedHostAccess(settings.backup))
      .then(renderServerAccess);
  });
  $('#setEndpointToken').addEventListener('change', (e) => persist({ backup: { endpointToken: e.target.value.trim() } }));
  $('#setEncrypt').addEventListener('change', (e) => {
    if (e.target.checked && !settings.backup.passphrase) toast(t('toast.needPass'), 'error');
    persist({ backup: { encrypt: e.target.checked } });
  });
  $('#setPassphrase').addEventListener('change', (e) => persist({ backup: { passphrase: e.target.value } }));
  $('#setPassphrase').addEventListener('input', (e) => updatePassStrength(e.target.value));

  $('#backupNow').addEventListener('click', async () => {
    toast(t('toast.backingUp'));
    const r = await send('runBackup');
    setSettings(await getSettings());
    renderBackupStatus();
  renderUndoReplace();
    if (r?.ran && r.ok) toast(t('toast.backupDone'), 'success');
    else if (r?.ran === false) toast(r.status || t('toast.noTarget'), 'error');
    else toast(t('toast.backupFailed'), 'error');          // a failed target, or no answer from the worker
  });

  $('#restoreSync').addEventListener('click', startRestoreFlow);

  // Export / import
  $('#exportJson').addEventListener('click', () => exportData());
  $('#exportCsv').addEventListener('click', () => exportCsv(false));
  $('#exportView').addEventListener('click', () => exportCsv(true));
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', handleImport);
  // Settings come along with "replace" and stay put with "merge", unless the box says otherwise.
  $('#importMode').addEventListener('change', () => { $('#importSettingsToo').checked = $('#importMode').value === 'replace'; });
  $('#importScope').addEventListener('change', () => {
    $('#importSettingsRow').classList.toggle('hidden', $('#importScope').value !== 'all');
    const range = $('#importScope').value === 'range';
    $('#importFrom').classList.toggle('hidden', !range);
    $('#importTo').classList.toggle('hidden', !range);
  });
  $('#verifyBtn').addEventListener('click', () => $('#verifyFile').click());
  $('#verifyFile').addEventListener('change', handleVerify);
  $('#importCsvBtn').addEventListener('click', () => $('#importCsvFile').click());
  $('#importCsvFile').addEventListener('change', handleCsvImport);
  $('#undoReplaceBtn').addEventListener('click', undoReplace);

  $('#clearData').addEventListener('click', async () => {
    if (!confirm(t('confirm.clear'))) return;
    if (settings.merge.enabled && !(await withdrawBeforeClearing())) return;
    await clearAllData();
    setSettings(await getSettings());          // device sync went off with the data
    setAllCache(null);
    await actions.refresh();
    fillSettingsForm();
    renderStorageInfo();
    toast(t('toast.cleared'), 'success');
  });

  wireBudgets();
  wireTags();
  wireLocalFolder();
  wireDav();
  wireDevices();
  $('#setFocusStrict').addEventListener('change', (e) => persist({ focus: { strict: e.target.checked } }));
  $('#scheduleAdd').addEventListener('click', addScheduleEntry);
  $('#catAdd').addEventListener('click', addCategoryMapping);
  $('#catDomain').addEventListener('keydown', (e) => { if (e.key === 'Enter') addCategoryMapping(); });

  $('#blacklistAdd').addEventListener('click', addBlacklist);
  $('#blacklistDomain').addEventListener('keydown', (e) => { if (e.key === 'Enter') addBlacklist(); });
}
