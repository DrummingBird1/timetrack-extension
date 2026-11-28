// The WebDAV target and its version history.
// Part of the backup layer; import from ../backup.js (the facade).

import { exportAll, getSettings } from '../storage.js';
import { decryptJSON, isEncrypted } from '../crypto.js';
import { t } from '../i18n.js';
import { backupFileName, ownBackupPattern, BACKUP_FILE } from '../localbackup.js';
import { buildPayload } from './payload.js';
import { request } from './request.js';
import { getBackupState, isShrink } from './state.js';

// ---- WebDAV-style folder with version history ----
// Every backup is a NEW file (timetrack-backup-<date>-<time>-<install id>.json) in an https folder,
// so an earlier good backup is never overwritten. The newest N of THIS install's files are kept;
// files of other installs, and older names without an id, are never deleted. Needs a server that allows
// cross-origin PUT / GET / DELETE / PROPFIND with Basic auth (Nextcloud, ownCloud, most WebDAV
// servers behind a CORS-enabling proxy). Names the server returns are only trusted when they
// match our own file pattern, so a hostile listing can't point us at other paths.
export function davTarget(b) {
  const url = String(b.davUrl || '').trim();
  if (!url) throw new Error(t('bk.davNoUrl'));
  if (!/^https:\/\//i.test(url)) throw new Error(t('bk.needHttps'));
  if (/^https:\/\/[^/]*@/i.test(url)) throw new Error(t('bk.davNoCreds'));   // credentials belong in their own fields
  const base = url.endsWith('/') ? url : `${url}/`;
  const headers = {};
  if (b.davUser) {
    const bytes = new TextEncoder().encode(`${b.davUser}:${b.davPassword || ''}`);
    headers.Authorization = `Basic ${btoa(String.fromCharCode(...bytes))}`;
  }
  return { base, headers };
}

/** The last path segment of every entry in a PROPFIND (207) body. Untrusted: match names before using them. */
export function parseDavNames(xml) {
  const names = new Set();
  for (const m of String(xml).matchAll(/<(?:\w+:)?href>([^<]+)<\/(?:\w+:)?href>/gi)) {
    let last = '';
    try { last = decodeURIComponent(m[1].trim().split('/').filter(Boolean).pop() || ''); } catch { /* undecodable name: skip */ }
    if (last) names.add(last);
  }
  return [...names];
}

/** Backup file names in a listing, newest first. Anything else the server lists is ignored. */
export function parseDavListing(xml) {
  return parseDavNames(xml).filter((name) => BACKUP_FILE.test(name)).sort().reverse();
}

/** The backup versions on the server, newest first. */
export async function listDavVersions() {
  const { base, headers } = davTarget((await getSettings()).backup);
  const res = await request(base, { method: 'PROPFIND', headers: { ...headers, Depth: '1', 'Content-Type': 'application/xml' }, body: '<?xml version="1.0"?><propfind xmlns="DAV:"><prop><getlastmodified/></prop></propfind>' }, { readText: true });
  if (res.status !== 207 && !res.ok) throw new Error(t('bk.httpStatus', { n: res.status }));
  return parseDavListing(res.text);
}

/**
 * Upload a new version, then drop this install's oldest beyond `davKeep`. A failed cleanup never
 * fails the backup. An automatic run that lost most of its days is refused (SHRINK); a forced one
 * uploads and deletes nothing.
 * @param {{ force?: boolean }} [opts]
 */
export async function backupToDav({ force = false } = {}) {
  const settings = await getSettings();
  const { base, headers } = davTarget(settings.backup);
  const snapshot = await exportAll();
  const days = Object.keys(snapshot.days).length;
  const previous = (await getBackupState())?.dav?.days;
  const shrunk = isShrink(previous, days);
  if (shrunk && !force) throw Object.assign(new Error(t('bk.shrinkFiles', { n: previous, m: days })), { code: 'SHRINK' });
  const { json } = await buildPayload(settings, snapshot);
  const name = backupFileName(new Date(Date.now()), snapshot.device);
  const res = await request(base + name, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: json });
  if (!res.ok) throw new Error(t('bk.httpStatus', { n: res.status }));
  let removed = 0;
  if (!shrunk) {
    try {
      const keep = Math.max(1, Math.min(100, settings.backup.davKeep || 10));
      const own = ownBackupPattern(snapshot.device);
      for (const old of (await listDavVersions()).filter((n) => own.test(n)).slice(keep)) {
        const del = await request(base + old, { method: 'DELETE', headers });
        if (del.ok) removed++;
      }
    } catch { /* the new version is safely stored; cleanup is retried next time */ }
  }
  return { name, removed, days };
}

/**
 * Download one version and decrypt it. Throws { code: 'ENCRYPTED' } when a passphrase is needed and
 * BAD_PASSPHRASE when the one used (given, or else the stored one) doesn't open it.
 * @param {string} name
 * @param {{ passphrase?: string }} [opts]
 */
export async function peekDavVersion(name, { passphrase } = {}) {
  if (!BACKUP_FILE.test(name)) throw new Error(t('bk.davBadVersion'));
  const settings = await getSettings();
  const { base, headers } = davTarget(settings.backup);
  const res = await request(base + name, { method: 'GET', headers }, { readText: true });
  if (!res.ok) throw new Error(t('bk.httpStatus', { n: res.status }));
  let snapshot;
  try {
    snapshot = JSON.parse(res.text);
  } catch {
    throw new Error(t('bk.corruptContent'));
  }
  const encrypted = isEncrypted(snapshot);
  if (encrypted) {
    const pass = passphrase || settings.backup.passphrase;
    if (!pass) { const e = /** @type {Error & { code?: string }} */ (new Error(t('bk.needPassphrase'))); e.code = 'ENCRYPTED'; throw e; }
    snapshot = await decryptJSON(snapshot, pass);
  }
  return { snapshot, encrypted };
}

/** @param {string} name  @param {{ passphrase?: string }} [opts] */
export async function fetchDavVersion(name, opts) {
  return (await peekDavVersion(name, opts)).snapshot;
}
