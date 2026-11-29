// Settings: the "allow access to this server" row under the WebDAV folder and the custom endpoint.
import { hasHostAccess, originPattern, requestHostAccess } from '../lib/hostAccess.js';
import { t } from '../lib/i18n.js';
import { $, toast } from './core.js';
import { errorText } from '../lib/errors.js';

// [the address field, the row's id prefix]
const TARGETS = [['#setDavUrl', '#davAccess'], ['#setEndpoint', '#endpointAccess']];

async function renderRow(input, row) {
  const url = $(input).value;
  const pattern = originPattern(url);
  const has = pattern ? await hasHostAccess(url) : null;
  if ($(input).value !== url) return;                          // typed on while we were asking
  $(row).classList.toggle('hidden', has === null);
  if (has === null) return;
  const host = new URL(url.trim()).hostname;
  $(`${row}Text`).textContent = t(has ? 'host.allowed' : 'host.needed', { host });
  $(`${row}Allow`).classList.toggle('hidden', has);
}

export function renderServerAccess() {
  return Promise.all(TARGETS.map(([input, row]) => renderRow(input, row)));
}

export function wireServerAccess() {
  for (const [input, row] of TARGETS) {
    $(input).addEventListener('input', () => renderRow(input, row));
    $(`${row}Allow`).addEventListener('click', () => {
      // No await before the request: Chrome shows its prompt only during the click itself.
      requestHostAccess($(input).value)
        .then((ok) => toast(t(ok ? 'host.granted' : 'host.denied'), ok ? 'success' : 'error'))
        .catch((e) => toast(errorText(e), 'error'))
        .finally(() => renderRow(input, row));
    });
  }
  // Access can also be removed from Chrome's own extension settings.
  chrome.permissions.onAdded?.addListener(renderServerAccess);
  chrome.permissions.onRemoved?.addListener(renderServerAccess);
}
