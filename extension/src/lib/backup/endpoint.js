// The custom REST endpoint target: POST the snapshot to an HTTPS URL the user controls.
// Part of the backup layer; import from ../backup.js (the facade).

import { exportAll, getSettings } from '../storage.js';
import { t } from '../i18n.js';
import { buildPayload } from './payload.js';
import { request } from './request.js';

export async function backupToEndpoint(url, token) {
  if (!/^https:\/\//i.test(url)) throw new Error(t('bk.needHttps'));
  const settings = await getSettings();
  const snapshot = await exportAll();
  const { json } = await buildPayload(settings, snapshot);
  const res = await request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: json,
  });
  if (!res.ok) throw new Error(t('bk.httpStatus', { n: res.status }));
  return { status: res.status, days: Object.keys(snapshot.days).length };
}
