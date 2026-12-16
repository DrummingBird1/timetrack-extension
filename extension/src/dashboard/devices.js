// Settings: sync between this person's devices. Connecting (with a preview first), the ways to
// sync, the other devices, and disconnecting. The service worker does the syncing; this screen only
// asks it to, and edits which devices are counted.
import { saveSettings, getSettings, getDeviceId, setPeerState, removePeer, forgetPeer, ignorePeer, addAncestor } from '../lib/storage.js';
import { loadFolderHandle, saveFolderHandle, folderPermission, requestFolderPermission, SYNC_FOLDER } from '../lib/localbackup.js';
import { mergeNote, mergeNoteText } from '../lib/mergeNote.js';
import { t, locale, categoryLabel } from '../lib/i18n.js';
import { errorText } from '../lib/errors.js';
import { esc, formatDuration, parseDayKey } from '../lib/utils.js';
import { $, settings, setSettings, setAllCache, toast, send, actions } from './core.js';

const CHANNELS = [['dav', '#devChanDav', 'devices.chanDav'], ['folder', '#devChanFolder', 'devices.chanFolder'], ['sync', '#devChanSync', 'devices.chanSync']];
const LISTED = 8;                       // longer lists in the preview are cut short, with a count

const when = (ms) => new Date(ms).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });
const day = (key) => parseDayKey(key).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
/** A code the engine reported, in words. */
const codeText = (code) => errorText({ code, message: code });
const chosenChannels = () => Object.fromEntries(CHANNELS.map(([id, box]) => [id, $(box).checked]));

async function persist(patch) {
  setSettings(await saveSettings(patch));
  await send('settingsChanged');
}

/** Totals may have changed: other devices' days came or went. */
async function showNewData() {
  setAllCache(null);
  setSettings(await getSettings());                 // tags and categories may have arrived too
  await actions.refresh();
  actions.fillSettingsForm();
}

// ---------------- the line above the totals ----------------
export async function renderDevicesNote() {
  const text = mergeNoteText(mergeNote(await send('syncStatus')), t, locale());
  $('#devicesNote').textContent = text;
  $('#devicesNote').classList.toggle('hidden', !text);
}

// ---------------- the panel ----------------
async function renderFolder() {
  const supported = typeof /** @type {any} */ (window).showDirectoryPicker === 'function';
  $('#devPick').disabled = !supported;
  const handle = await loadFolderHandle(SYNC_FOLDER).catch(() => null);
  const state = await folderPermission(handle);
  $('#devGrant').classList.toggle('hidden', state !== 'prompt');
  $('#devFolderState').textContent = !handle ? t(supported ? 'devices.folderNone' : 'local.unsupported')
    : t(state === 'granted' ? 'devices.folderReady' : 'devices.folderPerm', { n: handle.name });
}

function channelLine(id, channel, names) {
  if (!channel) return '';
  const lines = [channel.error ? channel.message || codeText(channel.error) : channel.lastOk ? t('devices.lastOk', { when: when(channel.lastOk) }) : t('devices.never')];
  // Problems with a device that is not in the list below (it was never read) are told here.
  for (const [device, code] of Object.entries(channel.peerErrors || {})) {
    if (!names.has(device)) lines.push(t('devices.peerProblem', { n: device.slice(0, 4), msg: codeText(code) }));
  }
  if (channel.strays) lines.push(t('devices.strays', { n: channel.strays }));
  return lines.join(' · ');
}

function peerRow(peer, errors) {
  const name = esc(peer.name);
  const button = (act, key) => `<button class="btn ghost" data-act="${act}" data-id="${esc(peer.id)}" aria-label="${esc(`${t(key)}: ${peer.name}`)}">${t(key)}</button>`;
  const buttons = peer.state === 'ignored' ? button('readd', 'devices.readd')
    : `${peer.state === 'active' ? button('stop', 'devices.stop') : button('resume', 'devices.resume')}${button('remove', 'devices.remove')}`;
  const facts = [
    peer.state === 'ignored' ? '' : peer.days ? t('devices.peerDays', { days: peer.days, from: day(peer.from), to: day(peer.to) }) : t('devices.peerNoDays'),
    peer.lastData ? t('devices.lastData', { when: when(peer.lastData) }) : '',
  ].filter(Boolean);
  return `<li class="device-row" data-peer="${esc(peer.id)}">
    <div class="device-main">
      <div class="set-label"><bdi>${name}</bdi> <span class="device-state">${t(`devices.state.${peer.state}`)}</span></div>
      <div class="set-desc">${esc(facts.join(' · '))}</div>
      ${errors.map((code) => `<div class="set-desc device-error">${esc(codeText(code))}</div>`).join('')}
    </div>
    <div class="btn-group">${buttons}</div>
  </li>`;
}

function renderPeers(status) {
  const list = $('#devPeers');
  const focused = /** @type {any} */ (document.activeElement);
  const back = focused && list.contains(focused) ? `[data-act="${focused.dataset.act}"][data-id="${focused.dataset.id}"]` : '';
  const errorsOf = (id) => [...new Set(Object.values(status.channels).map((c) => c.peerErrors?.[id]).filter(Boolean))];
  list.innerHTML = status.peers.map((peer) => peerRow(peer, errorsOf(peer.id))).join('');
  if (back) (list.querySelector(back) || list.querySelector('button'))?.focus();
  $('#devPeersBlock').classList.toggle('hidden', !status.enabled && !status.peers.length);
  $('#devNoPeers').classList.toggle('hidden', status.peers.length > 0);
}

let latest = 0;
export async function renderDevices() {
  const mine = ++latest;
  const { merge, backup } = settings;
  for (const [id, box] of CHANNELS) $(box).checked = !!merge.channels[id];
  if (document.activeElement !== $('#devName')) $('#devName').value = merge.deviceName;
  $('#devEncryption').textContent = t(backup.encrypt && backup.passphrase ? 'devices.encOn' : 'devices.encOff');
  $('#devDavState').textContent = backup.davUrl ? backup.davUrl : t('devices.davMissing');
  await renderFolder();
  const status = await send('syncStatus');
  if (mine !== latest || !status) return;                    // a newer render is on its way
  $('#devConnect').classList.toggle('hidden', merge.enabled);
  $('#devSyncNow').classList.toggle('hidden', !merge.enabled);
  $('#devDisconnect').classList.toggle('hidden', !merge.enabled);
  const names = new Set(status.peers.map((p) => p.id));
  for (const [id, box] of CHANNELS) $(`${box}Status`).textContent = merge.enabled ? channelLine(id, status.channels[id], names) : '';
  $('#devShrink').classList.toggle('hidden', !merge.enabled || !Object.values(status.channels).some((c) => c.error === 'SYNC_SHRINK'));
  renderPeers(status);
  $('#devCatsOld').classList.toggle('hidden', !status.peers.length || !Object.keys(settings.customCategories).length);
}

// ---------------- doing things ----------------
let busy = false;
/** One action at a time; the buttons say that something is running. */
async function run(label, action) {
  if (busy) return;
  busy = true;
  const buttons = ['#devConnect', '#devSyncNow', '#devDisconnect', '#devShrinkSend'];
  for (const id of buttons) $(id).disabled = true;
  $('#devBusy').textContent = label;
  try {
    await action();
  } catch (e) {
    toast(errorText(e), 'error');
  } finally {
    busy = false;
    for (const id of buttons) $(id).disabled = false;
    $('#devBusy').textContent = '';
    await renderDevices();
  }
}

async function syncAndReport(options = {}) {
  const result = await send('syncNow', options);
  toast(t(result?.ok ? 'devices.synced' : 'devices.syncFailed'), result?.ok ? 'success' : 'error');
  await showNewData();
}

/** Why a chosen channel can't be used yet, or ''. */
async function channelProblem(id) {
  if (settings.backup.encrypt && !settings.backup.passphrase) return t('err.needsPassphrase');
  if (id === 'dav' && !settings.backup.davUrl) return t('devices.davMissing');
  if (id === 'folder') {
    const handle = await loadFolderHandle(SYNC_FOLDER).catch(() => null);
    const state = await folderPermission(handle);
    if (!handle) return t('devices.folderNone');
    if (state !== 'granted') return t('devices.folderPerm', { n: handle.name });
  }
  return '';
}

/** The Google Sync space is shared with the cloud backup: say so, and make the backup give way first. */
async function makeRoomInGoogleSync() {
  if (settings.backup.syncEnabled) await send('runBackup');
}

// ---- dialogs (the restore dialog's frame) ----
const closeDialog = () => $('#restoreModal').classList.add('hidden');
function openDialog(title, body, confirmLabel, onConfirm, { disabled = false } = {}) {
  $('#restoreModalCard').innerHTML = `
    <div class="modal-head">
      <h3>${esc(title)}</h3>
      <button class="modal-close" id="devDialogClose" aria-label="${t('btn.close')}">✕</button>
    </div>
    ${body}
    <div class="btn-group" style="justify-content:flex-end;margin-top:16px">
      <button class="btn ghost" id="devDialogCancel">${t('restore.cancelBtn')}</button>
      <button class="btn-primary" id="devDialogConfirm"${disabled ? ' disabled' : ''}>${esc(confirmLabel)}</button>
    </div>`;
  $('#restoreModal').setAttribute('aria-label', title);
  $('#restoreModal').classList.remove('hidden');
  $('#devDialogClose').addEventListener('click', closeDialog);
  $('#devDialogCancel').addEventListener('click', closeDialog);
  $('#devDialogConfirm').addEventListener('click', () => onConfirm());
}

// ---- connecting ----
const shortList = (items) => items.length > LISTED ? [...items.slice(0, LISTED), t('devices.more', { n: items.length - LISTED })] : items;

function previewPeer(peer, index) {
  const facts = peer.error ? codeText(peer.error)
    : peer.days ? t('devices.previewPeer', { days: peer.days, from: day(peer.from), to: day(peer.to), time: formatDuration(peer.seconds) }) : t('devices.peerNoDays');
  const choices = [['include', 'devices.choiceInclude'], ['ignore', 'devices.choiceIgnore'], ['self', 'devices.choiceSelf']];
  const selected = peer.state === 'ignored' ? 'ignore' : 'include';
  return `<li class="device-row">
    <div class="device-main">
      <div class="set-label"><bdi>${esc(peer.name)}</bdi></div>
      <div class="set-desc${peer.error ? ' device-error' : ''}">${esc(facts)}</div>
      ${peer.sharedRecords ? `<div class="set-desc">${t('devices.previewShared', { n: peer.sharedRecords })}</div>` : ''}
    </div>
    <select data-choice="${index}" aria-label="${esc(t('devices.choice', { n: peer.name }))}">
      ${choices.map(([value, key]) => `<option value="${value}"${value === selected ? ' selected' : ''}>${t(key)}</option>`).join('')}
    </select>
  </li>`;
}

function previewBody(preview) {
  const parts = [];
  for (const [id, state] of Object.entries(preview.channels)) {
    if (state.ok) continue;
    const key = CHANNELS.find((c) => c[0] === id)?.[2];
    parts.push(`<p class="restore-warning" role="alert">${esc(`${key ? t(key) : id}: ${state.message || codeText(state.error)}`)}</p>`);
  }
  if (preview.peers.length) parts.push(`<ul class="device-list">${preview.peers.map(previewPeer).join('')}</ul>`);
  else if (Object.values(preview.channels).some((c) => c.ok)) parts.push(`<p class="set-desc">${t('devices.previewNone')}</p>`);
  if (preview.categoryConflicts.length) {
    const rows = preview.categoryConflicts.map((c) => t('devices.conflictRow', { site: c.domain, mine: categoryLabel(c.mine), theirs: c.theirsName || categoryLabel(c.theirs) }));
    parts.push(`<p class="set-desc">${t('devices.conflictCats')}</p><ul class="device-conflicts">${shortList(rows).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`);
  }
  if (preview.tagsCombined.length) parts.push(`<p class="set-desc">${esc(t('devices.tagsCombined', { list: shortList(preview.tagsCombined).join(', ') }))}</p>`);
  if (preview.tagsAdded.length) parts.push(`<p class="set-desc">${esc(t('devices.tagsAdded', { list: shortList(preview.tagsAdded).join(', ') }))}</p>`);
  return parts.join('');
}

async function finishConnecting(preview, channels) {
  const choices = preview.peers.map((peer, i) => [peer, $(`[data-choice="${i}"]`).value]);
  for (const [peer, choice] of choices) {
    if (choice === 'self' && !confirm(t('devices.selfConfirm', { n: peer.name }))) return;
  }
  closeDialog();
  await run(t('devices.syncing'), async () => {
    for (const [peer, choice] of choices) {
      if (choice === 'self') await addAncestor(peer.id);
      else if (choice === 'ignore') await ignorePeer(peer.id, peer.name);
      else if (peer.state === 'ignored') await forgetPeer(peer.id);       // included again
    }
    setSettings(await saveSettings({ merge: { enabled: true, channels } }));
    if (channels.sync) await makeRoomInGoogleSync();
    const result = await send('syncNow');
    await send('settingsChanged');
    toast(t(result?.ok ? 'devices.connected' : 'devices.syncFailed'), result?.ok ? 'success' : 'error');
    await showNewData();
  });
}

async function connect() {
  const channels = chosenChannels();
  const chosen = Object.keys(channels).filter((id) => channels[id]);
  if (!chosen.length) { toast(t('devices.needChannel'), 'error'); return; }
  for (const id of chosen) {
    const problem = await channelProblem(id);
    if (problem) { toast(problem, 'error'); return; }
  }
  if (channels.sync && !confirm(t('devices.syncConfirm'))) return;
  await persist({ merge: { channels } });
  await run(t('devices.checking'), async () => {
    await getDeviceId();
    const preview = await send('syncPreview', { channels });
    if (!preview?.peers) throw new Error(t('devices.syncFailed'));
    const reachable = Object.values(preview.channels).some((c) => c.ok);
    openDialog(t('devices.previewTitle'), previewBody(preview), t('devices.confirm'), () => finishConnecting(preview, channels), { disabled: !reachable });
  });
}

// ---- leaving ----
const failureText = (channels) => Object.values(channels || {}).filter((c) => !c.ok).map((c) => c.message || codeText(c.error)).join(' · ');

function disconnectDialog() {
  const body = `<p class="set-desc">${t('devices.disconnectBody')}</p>
    <label class="check-row"><input type="checkbox" id="devKeepOthers" checked> ${t('devices.keepOthers')}</label>`;
  openDialog(t('devices.disconnectTitle'), body, t('devices.disconnectConfirm'), () => {
    const keepOthers = $('#devKeepOthers').checked;
    closeDialog();
    run(t('devices.syncing'), async () => {
      let result = await send('syncDisconnect', { keepOthers });
      if (result && !result.disconnected && confirm(t('devices.disconnectForce', { msg: failureText(result.channels) }))) {
        result = await send('syncDisconnect', { keepOthers, force: true });
      }
      if (result?.disconnected) toast(t('devices.disconnected'), 'success');
      await showNewData();
    });
  });
}

async function channelChanged(id, box, labelKey) {
  const on = $(box).checked;
  if (!settings.merge.enabled) { await persist({ merge: { channels: { [id]: on } } }); return; }
  if (on) {
    const problem = await channelProblem(id);
    if (problem) toast(problem, 'error');
    if (problem || (id === 'sync' && !confirm(t('devices.syncConfirm')))) { $(box).checked = false; return; }
    await run(t('devices.syncing'), async () => {
      setSettings(await saveSettings({ merge: { channels: { [id]: true } } }));
      if (id === 'sync') await makeRoomInGoogleSync();
      await syncAndReport();
      await send('settingsChanged');
    });
    return;
  }
  const others = Object.entries(settings.merge.channels).some(([other, used]) => other !== id && used);
  if (!others) { $(box).checked = true; disconnectDialog(); return; }       // the last one: that is disconnecting
  if (!confirm(t('devices.leaveConfirm', { channel: t(labelKey) }))) { $(box).checked = true; return; }
  await run(t('devices.syncing'), async () => {
    let result = await send('syncLeave', { channel: id });
    if (result && !result.left && confirm(t('devices.leaveForce', { msg: failureText(result.channels) }))) {
      result = await send('syncLeave', { channel: id, force: true });
    }
    setSettings(await getSettings());
  });
}

async function peerAction(button) {
  const { act, id } = button.dataset;
  const peer = (await send('syncStatus'))?.peers.find((p) => p.id === id);
  if (!peer) return;
  if (act === 'remove' && !confirm(t('devices.removeConfirm', { n: peer.name }))) return;
  await run(t('devices.syncing'), async () => {
    if (act === 'stop') await setPeerState(id, 'archived');
    if (act === 'remove') await removePeer(id);
    if (act === 'resume') await setPeerState(id, 'active');
    if (act === 'readd') await forgetPeer(id);
    if (settings.merge.enabled && (act === 'resume' || act === 'readd')) await send('syncNow');
    await send('settingsChanged');                  // limits count differently now
    await showNewData();
  });
}

/** After a folder was chosen or allowed again: use it right away if it is in use. */
async function folderChanged() {
  await renderFolder();
  if (settings.merge.enabled && settings.merge.channels.folder) await run(t('devices.syncing'), () => syncAndReport());
}

export function wireDevices() {
  for (const [id, box, labelKey] of CHANNELS) $(box).addEventListener('change', () => channelChanged(id, box, labelKey));
  $('#devName').addEventListener('change', (e) => persist({ merge: { deviceName: e.target.value.trim().slice(0, 40) } }));
  $('#devPick').addEventListener('click', async () => {
    try {
      const handle = await /** @type {any} */ (window).showDirectoryPicker({ id: 'timetrack-sync', mode: 'readwrite' });
      await saveFolderHandle(handle, SYNC_FOLDER);
    } catch (e) {
      if (e?.name !== 'AbortError') toast(errorText(e), 'error');    // closing the picker is not an error
      return;
    }
    await folderChanged();
  });
  $('#devGrant').addEventListener('click', async () => {
    const handle = await loadFolderHandle(SYNC_FOLDER).catch(() => null);
    if (handle) await requestFolderPermission(handle);
    await folderChanged();
  });
  $('#devConnect').addEventListener('click', connect);
  $('#devDisconnect').addEventListener('click', disconnectDialog);
  $('#devSyncNow').addEventListener('click', () => run(t('devices.syncing'), () => syncAndReport()));
  $('#devShrinkSend').addEventListener('click', () => {
    if (confirm(t('devices.shrinkConfirm'))) run(t('devices.syncing'), () => syncAndReport({ confirmShrink: true }));
  });
  $('#devPeers').addEventListener('click', (e) => {
    const button = e.target.closest('button[data-act]');
    if (button) peerAction(button);
  });
}
