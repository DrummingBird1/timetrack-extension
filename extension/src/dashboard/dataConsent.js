// Settings, Firefox only: the row in the backup and sync panels that asks for the consent Firefox
// requires before anything is sent. It stays hidden while nothing is set up to send, once the
// consent is given, and in browsers that have no such consent.
import { dataTypesFor, hasDataConsent, requestDataConsent, usesDataConsent } from '../lib/dataConsent.js';
import { getSettings } from '../lib/storage.js';
import { K } from '../lib/storage/keys.js';
import { t } from '../lib/i18n.js';
import { errorText } from '../lib/errors.js';
import { $, toast, send } from './core.js';

const ROWS = ['#backupConsent', '#devConsent'];
let wanted = /** @type {string[]} */ ([]);   // kept ready: the click can't wait for storage

let latest = 0;
export async function renderDataConsent() {
  if (!usesDataConsent()) return;
  const mine = ++latest;
  const types = dataTypesFor(await getSettings());
  const missing = types.length > 0 && !(await hasDataConsent(types));
  if (mine !== latest) return;
  wanted = types;
  const text = t(types.includes('authenticationInfo') ? 'consent.neededAuth' : 'consent.needed');
  for (const row of ROWS) {
    $(row).classList.toggle('hidden', !missing);
    $(`${row}Text`).textContent = text;
  }
}

export function wireDataConsent() {
  if (!usesDataConsent()) return;
  for (const row of ROWS) {
    $(`${row}Allow`).addEventListener('click', () => {
      // No await before the request: Firefox shows its prompt only during the click itself.
      requestDataConsent(wanted)
        .then(async (ok) => {
          toast(t(ok ? 'consent.granted' : 'consent.denied'), ok ? 'success' : 'error');
          if (ok) await send('settingsChanged');
        })
        .catch((e) => toast(errorText(e), 'error'))
        .finally(renderDataConsent);
    });
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[K.SETTINGS]) renderDataConsent();
  });
  // Consent can also be withdrawn in Firefox's add-on manager.
  chrome.permissions.onAdded?.addListener(renderDataConsent);
  chrome.permissions.onRemoved?.addListener(renderDataConsent);
}
