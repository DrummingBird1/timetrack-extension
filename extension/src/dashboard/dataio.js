// Backup restore flow plus file export / import (JSON, CSV).
import { getSettings, getIndex, getDays, exportAll, importAll, importSettingsOnly, summarizeSnapshot, countDaysLostByReplace, getPreReplaceInfo, undoLastReplace, getMergeState, getLocalIndex, getMeta, getDeviceId, addAncestor, DEFAULT_SETTINGS } from '../lib/storage.js';
import { verifySnapshot, filterSnapshotRange, checksumState } from '../lib/integrity.js';
import { restoreFromSync, peekSync, listDavVersions, peekDavVersion } from '../lib/backup.js';
import { isEncrypted, decryptJSON } from '../lib/crypto.js';
import { dayKey, parseDayKey, formatDuration } from '../lib/utils.js';
import { categorize, categoryTable } from '../lib/categories.js';
import { parseTrackerFile, parseTrackerJson } from '../lib/importers.js';
import { t, locale } from '../lib/i18n.js';
import { $, settings, setSettings, cache, setAllCache, toast, actions, send } from './core.js';
import { errorText } from '../lib/errors.js';

/**
 * Run `attempt(passphrase)`, asking for the passphrase while it says one is needed or the one used is
 * wrong (the stored one is tried first: a backup may be older than a passphrase change). Three
 * prompts at most. Returns { value, passphrase }, or null when the user cancels.
 * @template T
 * @param {(passphrase?: string) => Promise<T>} attempt
 */
async function withPassphrase(attempt) {
  let passphrase;
  for (let asked = 0; ; asked++) {
    try {
      return { value: await attempt(passphrase), passphrase };
    } catch (e) {
      if ((e.code !== 'ENCRYPTED' && e.code !== 'BAD_PASSPHRASE') || asked === 3) throw e;
      passphrase = prompt(t(e.code === 'BAD_PASSPHRASE' ? 'prompt.passphraseRetry' : 'prompt.passphrase'));
      if (!passphrase) return null;
    }
  }
}

/** Decrypt an encrypted export file. Null when cancelled. */
async function decryptWithPrompt(envelope) {
  const got = await withPassphrase(async (passphrase) => {
    if (!passphrase) throw Object.assign(new Error(t('bk.needPassphrase')), { code: 'ENCRYPTED' });
    return decryptJSON(envelope, passphrase);
  });
  return got && got.value;
}

// Fetch + decrypt the cloud backup and show a preview before committing.
export async function startRestoreFlow() {
  try {
    const got = await withPassphrase((passphrase) => peekSync({ passphrase }));
    if (got) showRestorePreview(got.value, (choice) => doRestore(got.passphrase, choice));
  } catch (e) {
    toast(errorText(e), 'error');
  }
}

/** What to tell the user beyond "imported N days": records that were left out, and a retention change. */
function importNotes(r) {
  const notes = [];
  if (r.dropped) notes.push(t('toast.importSkipped', { n: r.dropped }));
  if (r.retentionRelaxed) notes.push(t('toast.retentionKept'));
  return notes.length ? ` ${notes.join(' ')}` : '';
}

/** Re-read everything the dashboard shows after the stored data (or the settings in it) changed. */
async function afterDataChange() {
  setAllCache(null);
  setSettings(await getSettings());
  await actions.applyLanguage();
  actions.applyTheme();
  await actions.refresh();
  actions.fillSettingsForm();
  await send('settingsChanged');          // the worker re-applies the idle interval and the backup targets
}

// ---- a backup and the devices that are synced ----
/** A backup of a device that is already synced would copy its time into this device's own. Ask first. */
async function confirmPeerBackup(writer) {
  const peers = (await getMergeState()).peers;
  const peer = Object.hasOwn(peers, writer) ? peers[writer] : null;
  return peer?.state !== 'active' || confirm(t('devices.importPeer', { n: peer.name }));
}

/** No history of its own yet (demo days don't count). */
async function isNewInstall() {
  const demo = new Set((await getMeta()).demoDays || []);
  return (await getLocalIndex()).every((key) => demo.has(key));
}

/**
 * After a synced install's backup was restored into a new one: if it was the same computer, its id
 * is remembered as a former id of this one, so its old files are never added on top.
 */
async function offerFormerId({ device, synced }, wasNew) {
  if (!wasNew || !synced || !device || device === await getDeviceId() || (await getMeta()).ancestors?.includes(device)) return;
  if (confirm(t('devices.wasThis'))) await addAncestor(device);
}

/**
 * The preview before a cloud or server restore. "Merge" is the default and leaves the settings alone.
 * @param {(choice: { mode: string, includeSettings: boolean, allowDamaged: boolean }) => Promise<void>} onConfirm
 */
function showRestorePreview(preview, onConfirm) {
  const fmtDay = (k) => k ? parseDayKey(k).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : '—';
  const range = preview.dayCount ? `${fmtDay(preview.firstDay)} – ${fmtDay(preview.lastDay)}` : '—';
  const card = $('#restoreModalCard');
  card.innerHTML = `
    <div class="modal-head">
      <h3>${t('restore.previewTitle')}</h3>
      <button class="modal-close" id="restoreModalClose" aria-label="${t('btn.close')}">✕</button>
    </div>
    <div class="detail-stats">
      <div class="detail-stat"><div class="v">${preview.dayCount}</div><div class="l">${t('restore.dayRange')}</div></div>
      <div class="detail-stat"><div class="v">${formatDuration(preview.totalSeconds)}</div><div class="l">${t('restore.totalTime')}</div></div>
      <div class="detail-stat"><div class="v">${preview.siteCount}</div><div class="l">${t('restore.siteCount')}</div></div>
      <div class="detail-stat"><div class="v">${preview.encrypted ? t('restore.yes') : t('restore.no')}</div><div class="l">${t('restore.encrypted')}</div></div>
    </div>
    <div class="detail-section-title">${range}</div>
    <div class="setting-row">
      <div class="set-label">${t('set.import')}</div>
      <select id="restoreModeSelect" aria-label="${t('set.import')}">
        <option value="merge">${t('import.merge')}</option>
        <option value="replace">${t('import.replace')}</option>
      </select>
    </div>
    <label class="check-row"><input type="checkbox" id="restoreSettingsToo"> ${t('restore.settingsToo')}</label>
    ${settings.merge.enabled ? `<p class="set-desc">${t('devices.settingsPaired')}</p>` : ''}
    <p class="restore-warning hidden" id="restoreLost" role="status"></p>
    ${preview.checksum === 'mismatch' ? `<p class="restore-warning" role="alert">${t('restore.damaged')}</p>` : ''}
    <div class="btn-group" style="justify-content:flex-end;margin-top:16px">
      <button class="btn ghost" id="restoreModalCancel">${t('restore.cancelBtn')}</button>
      <button class="btn-primary" id="restoreModalConfirm">${t('restore.confirmBtn')}</button>
    </div>`;
  $('#restoreModal').setAttribute('aria-label', t('restore.previewTitle'));
  $('#restoreModal').classList.remove('hidden');
  $('#restoreModalClose').addEventListener('click', closeRestoreModal);
  $('#restoreModalCancel').addEventListener('click', closeRestoreModal);
  $('#restoreModeSelect').addEventListener('change', async () => {
    const replace = $('#restoreModeSelect').value === 'replace';
    $('#restoreSettingsToo').checked = replace;
    const lost = replace ? await countDaysLostByReplace(preview.keys) : 0;
    $('#restoreLost').textContent = lost ? t('restore.willDelete', { n: lost }) : '';
    $('#restoreLost').classList.toggle('hidden', !lost);
  });
  $('#restoreModalConfirm').addEventListener('click', async () => {
    const choice = { mode: $('#restoreModeSelect').value, includeSettings: $('#restoreSettingsToo').checked, allowDamaged: false };
    if (preview.checksum === 'mismatch') {
      if (!confirm(t('confirm.damaged'))) return;
      choice.allowDamaged = true;
    }
    closeRestoreModal();
    try {
      if (!(await confirmPeerBackup(preview.device))) return;
      const wasNew = await isNewInstall();
      await onConfirm(choice);
      await offerFormerId(preview, wasNew);
    } catch (e) {
      toast(errorText(e), 'error');
    }
  });
}

function closeRestoreModal() {
  $('#restoreModal').classList.add('hidden');
}

async function doRestore(passphrase, choice) {
  const r = await restoreFromSync({ ...choice, passphrase });
  await afterDataChange();
  const msg = choice.mode === 'merge' && r.domainsChanged != null
    ? t('toast.importedWithChanges', { n: r.days, mode: t('import.merge'), c: r.domainsChanged })
    : t('toast.restored', { n: r.days });
  toast(msg + importNotes(r), 'success');
}

/** The versions kept on the WebDAV server, newest first (the caller shows the list). */
export const davVersions = listDavVersions;

/** Download one server version, show the same preview as a cloud restore, then restore it. */
export async function restoreDavVersion(name) {
  const got = await withPassphrase((passphrase) => peekDavVersion(name, { passphrase }));
  if (!got) return;
  const { snapshot, encrypted } = got.value;
  const preview = {
    ...summarizeSnapshot(snapshot), encrypted,
    keys: Object.keys(snapshot.days || {}), checksum: await checksumState(snapshot),
  };
  showRestorePreview(preview, async (choice) => {
    const r = await importAll(snapshot, choice);
    await afterDataChange();
    toast(t('toast.restored', { n: r.days }) + importNotes(r), 'success');
  });
}

/** Put back what the last "replace" (import or cloud restore) overwrote. */
export async function undoReplace() {
  const info = await getPreReplaceInfo();
  if (!info) return;
  if (!confirm(t('confirm.undoReplace', { n: info.days }))) return;
  try {
    const r = await undoLastReplace();
    await afterDataChange();
    toast(t('toast.undone', { n: r.days }), 'success');
  } catch (err) {
    toast(t('toast.importErr', { e: errorText(err) }), 'error');
  }
}

// ---- export / import ----
async function confirmReplace(incomingKeys) {
  return confirm(t('confirm.replace', { n: await countDaysLostByReplace(incomingKeys) }));
}

async function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportData() {
  const data = await exportAll();
  await download(`timetrack-backup-${dayKey()}.json`, JSON.stringify(data, null, 2), 'application/json');
  toast(t('toast.exportedJson'), 'success');
}

export async function exportCsv(currentViewOnly) {
  let keys;
  let days;
  if (currentViewOnly) { keys = cache.keys.slice().sort(); days = cache.days; }
  else { keys = (await getIndex()).sort(); days = await getDays(keys); }
  const rows = [['date', 'domain', 'category', 'seconds', 'minutes', 'visits']];
  for (const key of keys) {
    const day = days[key];
    if (!day) continue;
    for (const [domain, rec] of Object.entries(day.domains)) {
      rows.push([key, domain, categorize(domain, categoryTable(settings)),
        Math.round(rec.t), (rec.t / 60).toFixed(1), rec.v]);
    }
  }
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const suffix = currentViewOnly ? 'view' : 'export';
  await download(`timetrack-${suffix}-${dayKey()}.csv`, '﻿' + csv, 'text/csv;charset=utf-8');
  toast(t('toast.exportedCsv'), 'success');
}

export async function handleImport(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    let snapshot = JSON.parse(await file.text());
    if (isEncrypted(snapshot)) {
      snapshot = await decryptWithPrompt(snapshot);
      if (!snapshot) { e.target.value = ''; return; }
    }
    const tracked = parseTrackerJson(snapshot);            // another tracker's file, chosen with the backup button
    if (tracked) { await importTracked(tracked); return; }
    const scope = $('#importScope').value;
    // The whole file is checked first: a part cut out of it no longer has a checksum to check.
    const allowDamaged = (await checksumState(snapshot)) === 'mismatch';
    if (allowDamaged && !confirm(t('confirm.damaged'))) return;
    if (scope === 'settings') {
      await importSettingsOnly(snapshot, { allowDamaged });
      await afterDataChange();
      toast(t('toast.settingsRestored'), 'success');
      return;
    }
    let mode = $('#importMode').value;
    if (scope === 'range') {
      const from = $('#importFrom').value;
      const to = $('#importTo').value;
      if (!from && !to) { toast(t('import.needRange'), 'error'); return; }
      snapshot = filterSnapshotRange(snapshot, { from, to });
      mode = 'merge';                                  // a partial restore must never delete the days outside the range
    }
    const writer = summarizeSnapshot(snapshot);
    if (!(await confirmPeerBackup(writer.device))) return;
    if (mode === 'replace' && !(await confirmReplace(Object.keys(snapshot.days || {})))) return;
    const includeSettings = scope === 'all' && $('#importSettingsToo').checked;
    const wasNew = scope === 'all' && await isNewInstall();
    const r = await importAll(snapshot, { mode, includeSettings, allowDamaged });
    await offerFormerId(writer, wasNew);
    await afterDataChange();
    const modeLabel = mode === 'merge' ? t('import.merge') : t('import.replace');
    const msg = mode === 'merge' && r.domainsChanged != null
      ? t('toast.importedWithChanges', { n: r.days, mode: modeLabel, c: r.domainsChanged })
      : t('toast.imported', { n: r.days, mode: modeLabel });
    toast(msg + importNotes(r), 'success');
  } catch (err) {
    toast(t('toast.importErr', { e: err instanceof SyntaxError ? t('import.badFile') : errorText(err) }), 'error');
  } finally {
    e.target.value = '';
  }
}

/** Check a backup file (decrypting it if needed) without restoring anything. */
export async function handleVerify(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    let snapshot = JSON.parse(await file.text());
    if (isEncrypted(snapshot)) {
      snapshot = await decryptWithPrompt(snapshot);
      if (!snapshot) return;
    }
    const r = await verifySnapshot(snapshot, DEFAULT_SETTINGS);
    if (!r.ok) {
      toast(t(r.checksum === 'mismatch' ? 'verify.mismatch' : r.problems.includes('not-a-backup') ? 'import.badFile' : 'verify.invalid', { n: r.dropped }), 'error');
    } else {
      toast(t(r.checksum === 'match' ? 'verify.ok' : 'verify.okNoChecksum', { n: r.days }), 'success');
    }
  } catch (err) {
    toast(err instanceof SyntaxError ? t('import.badFile') : errorText(err), 'error');
  } finally {
    e.target.value = '';
  }
}

// ---- import from another tracker, or any CSV with dates, sites and durations (the shapes are in lib/importers.js) ----
/** Say what is in the file and ask, then import it. A choice of "replace" asks once more. */
async function importTracked({ days, skipped }) {
  const { dayCount, firstDay, lastDay, siteCount, totalSeconds } = summarizeSnapshot({ days });
  const day = (key) => parseDayKey(key).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
  const mode = $('#importMode').value;
  const facts = t('import.otherPreview', { n: dayCount, from: day(firstDay), to: day(lastDay), sites: siteCount, time: formatDuration(totalSeconds), s: skipped });
  if (!confirm(`${facts}\n\n${t(mode === 'merge' ? 'import.otherMerge' : 'import.otherReplace')}`)) return;
  // A file exported on a synced computer may hold the others' time too, with nothing to tell it apart.
  if (Object.values((await getMergeState()).peers).some((peer) => peer.state !== 'ignored') && !confirm(t('devices.csvPaired'))) return;
  if (mode === 'replace' && !(await confirmReplace(Object.keys(days)))) return;
  const r = await importAll({ app: 'TimeTrack', version: 4, days }, { mode, includeSettings: false });
  await afterDataChange();
  actions.renderStorageInfo();
  toast((skipped ? t('toast.importedCsvSkipped', { n: dayCount, s: skipped }) : t('toast.importedCsv', { n: dayCount })) + importNotes(r), 'success');
}

export async function handleCsvImport(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    await importTracked(parseTrackerFile(await file.text()));
  } catch (err) {
    const message = err.code === 'NO_COLUMNS' ? t('csv.badHeader') : err.code === 'NO_ROWS' ? t('csv.noRows') : errorText(err);
    toast(t('toast.importErr', { e: message }), 'error');
  } finally {
    e.target.value = '';
  }
}
