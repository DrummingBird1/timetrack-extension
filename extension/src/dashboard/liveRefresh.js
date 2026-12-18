// Keeping an open dashboard true: settings changed in the popup, by a keyboard shortcut or in a
// second tab, and time the worker records, show up without a reload.
import { getSettings, K } from '../lib/storage.js';
import { canonicalJSON } from '../lib/integrity.js';
import { settings, setSettings, setAllCache, currentTab, actions, debounce } from './core.js';
import { announcePending, onPendingChanged } from './blocking.js';
import { renderDevices, renderDevicesNote } from './devices.js';

const DELAY_MS = 600;
let dataChanged = false;
let settingsMayHaveChanged = false;
let syncChanged = false;
let pendingRefill = false;      // the waiting list changed while a field was being typed in

/** Re-rendering would wipe what someone is typing or choosing. */
function typing() {
  const el = /** @type {any} */ (document.activeElement);
  if (!el) return false;
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'file'].includes(el.type);
}

async function apply() {
  if (document.hidden) return;                       // applied when the tab is shown again
  if (typing()) { later(); return; }

  let rerender = false;
  if (pendingRefill) {
    pendingRefill = false;
    await actions.refresh();
    actions.fillSettingsForm();
  }
  if (settingsMayHaveChanged) {
    settingsMayHaveChanged = false;
    const stored = await getSettings();
    // This page's own edits are already in `settings`; only someone else's change needs work.
    if (canonicalJSON(stored) !== canonicalJSON(settings)) {
      const language = settings.language;
      const theme = settings.theme;
      setSettings(stored);
      if (stored.language !== language) await actions.applyLanguage();
      if (stored.theme !== theme) actions.applyTheme();
      actions.updateTrackState();
      rerender = true;
    }
  }
  if (dataChanged) {
    dataChanged = false;
    setAllCache(null);
    if (currentTab !== 'settings') rerender = true;
    else actions.renderStorageInfo();
  }
  if (rerender) await actions.refresh();
  if (syncChanged) {
    syncChanged = false;
    await renderDevicesNote();
    if (currentTab === 'settings') await renderDevices();
  }
}

const later = debounce(apply, DELAY_MS);

export function wireLiveRefresh() {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const keys = Object.keys(changes);
    if (changes[K.PENDING]) {
      const { oldValue, newValue } = changes[K.PENDING];
      getSettings().then((stored) => {
        setSettings(stored);
        // A change that matured, or one from another tab, must not wipe a number half typed here.
        if (typing()) { announcePending(oldValue, newValue); pendingRefill = true; later(); return undefined; }
        return onPendingChanged(oldValue, newValue);
      });
    }
    if (keys.includes(K.SETTINGS)) settingsMayHaveChanged = true;
    // Other devices' days are part of the totals too; their sync record says how fresh they are.
    if (keys.some((k) => k === K.INDEX || k === K.MERGE || k.startsWith('ttt_day_'))) dataChanged = true;
    if (keys.includes(K.MERGE) || keys.includes(K.MERGE_OUT)) syncChanged = true;
    if (settingsMayHaveChanged || dataChanged || syncChanged) later();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (settingsMayHaveChanged || dataChanged || syncChanged)) later(); });
}
