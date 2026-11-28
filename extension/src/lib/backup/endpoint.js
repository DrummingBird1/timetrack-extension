// The custom REST endpoint target: POST the snapshot to an HTTPS URL the user controls.
// Part of the backup layer; import from ../backup.js (the facade).

import { exportAll, getSettings } from '../storage.js';
import { t } from '../i18n.js';
import { buildPayload } from './payload.js';

export async function backupToEndpoint(url, token) {
  if (!/^https:\/\//i.test(url)) throw new Error(t('bk.needHttps'));
  const settings = await getSettings();
  const { json } = await buildPayload(settings, await exportAll());
  const ENDPOINT_TIMEOUT_S = 30;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: json,
      signal: AbortSignal.timeout(ENDPOINT_TIMEOUT_S * 1000),
    });
  } catch (e) {
    // A timed-out request surfaces as TimeoutError; anything else (offline, CORS, DNS) is a network failure.
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new Error(t('bk.timeout', { n: ENDPOINT_TIMEOUT_S }));
    throw new Error(t('bk.network'));
  }
  if (!res.ok) throw new Error(t('bk.httpStatus', { n: res.status }));
  return { status: res.status };
}
