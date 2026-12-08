// Every request a backup makes goes through here.
// Part of the backup layer; import from ../backup.js (the facade).

import { t } from '../i18n.js';
import { hasHostAccess } from '../hostAccess.js';
import { assertDataConsent } from '../dataConsent.js';

export const REQUEST_TIMEOUT_S = 30;

/**
 * fetch() with a timeout that also covers reading the body, and errors in the UI language.
 * A redirect is an error: following a 301/302 turns an upload into an empty GET that "succeeds".
 * The browser's cookies are never sent; a server is reached only with the credentials in Settings.
 * In Firefox nothing is sent without the user's consent (NO_CONSENT).
 * @param {string} url
 * @param {RequestInit} init
 * @param {{ readText?: boolean }} [opts]  readText: also download the body of a successful reply
 */
export async function request(url, init, { readText = false } = {}) {
  const withCredentials = !!(/** @type {Record<string, string> | undefined} */ (init.headers))?.Authorization;
  await assertDataConsent(withCredentials ? ['browsingActivity', 'authenticationInfo'] : ['browsingActivity']);
  try {
    const res = await fetch(url, {
      ...init, redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(REQUEST_TIMEOUT_S * 1000),
    });
    return { ok: res.ok, status: res.status, text: readText && res.ok ? await res.text() : '' };
  } catch (e) {
    // A timed-out request surfaces as TimeoutError; anything else (offline, CORS, DNS, redirect) is a network failure.
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new Error(t('bk.timeout', { n: REQUEST_TIMEOUT_S }));
    // Without access to the host, a server that doesn't allow CORS looks exactly like this.
    throw new Error(t((await hasHostAccess(url)) === false ? 'bk.networkNoAccess' : 'bk.network'));
  }
}
