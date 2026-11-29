// Settings: the WebDAV backup target and its list of stored versions (the file work is in lib/backup.js).
import { getMeta, saveSettings } from '../lib/storage.js';
import { shortDeviceId } from '../lib/localbackup.js';
import { clamp, esc } from '../lib/utils.js';
import { t } from '../lib/i18n.js';
import { $, settings, setSettings, toast, send } from './core.js';
import { releaseUnusedHostAccess } from '../lib/hostAccess.js';
import { renderServerAccess } from './serverAccess.js';
import { davVersions, restoreDavVersion } from './dataio.js';
import { errorText } from '../lib/errors.js';

async function persist(patch) {
  setSettings(await saveSettings(patch));
  await send('settingsChanged');
}

export function renderDav() {
  const b = settings.backup;
  $('#setDavUrl').value = b.davUrl || '';
  $('#setDavUser').value = b.davUser || '';
  $('#setDavPass').value = b.davPassword || '';
  $('#setDavKeep').value = b.davKeep || 10;
  renderServerAccess();
}

/** "timetrack-backup-2026-11-20-140509-1a2b3c4d.json" -> "2026-11-20 14:05:09 · 1a2b3c4d" (older names have no seconds or id) */
function versionLabel(name, deviceId) {
  const m = /(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(\d{2})?(?:-([0-9a-f]{8}))?\.json$/.exec(name);
  if (!m) return name;
  const [, date, hours, minutes, seconds, id] = m;
  const when = `${date} ${hours}:${minutes}${seconds ? `:${seconds}` : ''}`;
  if (!id) return when;
  return `${when} · ${deviceId && id === shortDeviceId(deviceId) ? t('dav.thisDevice') : id}`;
}

async function showVersions() {
  let names;
  try {
    names = await davVersions();
  } catch (e) {
    toast(errorText(e), 'error');
    return;
  }
  const { deviceId } = await getMeta();
  const card = $('#restoreModalCard');
  card.innerHTML = `
    <div class="modal-head">
      <h3>${esc(t('dav.title'))}</h3>
      <button class="modal-close" id="restoreModalClose" aria-label="${esc(t('btn.close'))}">✕</button>
    </div>
    ${names.length ? '' : `<p class="set-desc">${esc(t('dav.empty'))}</p>`}
    <div id="davList"></div>`;
  const list = card.querySelector('#davList');
  for (const name of names) {
    const row = document.createElement('div');
    row.className = 'setting-row';
    row.innerHTML = `<div class="set-label">${esc(versionLabel(name, deviceId))}</div><button class="btn">${esc(t('dav.restore'))}</button>`;
    row.querySelector('button').addEventListener('click', async () => {
      $('#restoreModal').classList.add('hidden');
      try {
        await restoreDavVersion(name);
      } catch (e) {
        toast(errorText(e), 'error');
      }
    });
    list.appendChild(row);
  }
  $('#restoreModal').setAttribute('aria-label', t('dav.title'));
  $('#restoreModal').classList.remove('hidden');
  $('#restoreModalClose').addEventListener('click', () => $('#restoreModal').classList.add('hidden'));
}

export function wireDav() {
  $('#setDavUrl').addEventListener('change', async (e) => {
    await persist({ backup: { davUrl: e.target.value.trim() } });
    await releaseUnusedHostAccess(settings.backup);     // an address that is gone gives its access back
    renderServerAccess();
  });
  $('#setDavUser').addEventListener('change', (e) => persist({ backup: { davUser: e.target.value.trim() } }));
  $('#setDavPass').addEventListener('change', (e) => persist({ backup: { davPassword: e.target.value } }));
  $('#setDavKeep').addEventListener('change', (e) => persist({ backup: { davKeep: clamp(parseInt(e.target.value, 10) || 10, 1, 100) } }));
  $('#davVersions').addEventListener('click', showVersions);
}
