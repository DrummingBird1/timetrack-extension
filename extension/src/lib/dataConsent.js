// Firefox's built-in consent for data leaving the browser. The Firefox manifest lists the data types
// as optional (`data_collection_permissions`), so nothing may be sent until the user allows them in
// Firefox's own prompt. The Chrome manifest has no such list, and there all of this does nothing.
// The prompt needs a click; the service worker only ever checks.

import { t } from './i18n.js';

/** Does this package ask Firefox for consent before sending anything? */
export function usesDataConsent() {
  const manifest = /** @type {any} */ (globalThis.chrome?.runtime?.getManifest?.());
  return !!manifest?.browser_specific_settings?.gecko?.data_collection_permissions?.optional?.length;
}

/** The data types that the configured places would receive. */
export function dataTypesFor({ backup, merge }) {
  const sends = backup.syncEnabled || backup.endpointUrl || backup.davUrl || merge?.channels?.sync;
  const credentials = (backup.davUrl && backup.davUser) || (backup.endpointUrl && backup.endpointToken);
  return /** @type {string[]} */ ([sends && 'browsingActivity', credentials && 'authenticationInfo'].filter(Boolean));
}

/** True when these types may be sent. Where consent is needed but can't be read, the answer is no. */
export async function hasDataConsent(types) {
  if (!usesDataConsent()) return true;
  try {
    const granted = /** @type {any} */ (await chrome.permissions.getAll()).data_collection || [];
    return types.every((type) => granted.includes(type));
  } catch {
    return false;
  }
}

/** Call before anything is sent. Throws { code: 'NO_CONSENT' }. */
export async function assertDataConsent(types) {
  if (await hasDataConsent(types)) return;
  throw Object.assign(new Error(t('err.noConsent')), { code: 'NO_CONSENT' });
}

/** Ask Firefox to ask the user. Call it straight from a click, with nothing awaited before it. */
export function requestDataConsent(types) {
  return chrome.permissions.request(/** @type {any} */ ({ data_collection: types }));
}
