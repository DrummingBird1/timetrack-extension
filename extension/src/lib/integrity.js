// Backup integrity (snapshot v2): checksums so a backup can be verified without restoring it (and
// is checked before a restore changes anything), and pure helpers to restore only part of one. No chrome.* here.
import { sanitizeSnapshot, isDayKey } from './snapshot.js';

/** JSON with object keys sorted, so the same data always produces the same text. */
export function canonicalJSON(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJSON).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJSON(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Everything in a snapshot besides the days, as it looks after a trip through JSON.
 * (The days keep their own checksum, the one 2.0 wrote and still verifies.)
 */
function restOf(snapshot) {
  return JSON.parse(JSON.stringify({
    sessions: snapshot.sessions || {}, focusLog: snapshot.focusLog || [], settings: snapshot.settings || null,
    ...(snapshot.remote ? { remote: snapshot.remote } : {}),     // absent in older backups
  }));
}

/**
 * Totals that travel with a backup: how many days, how many tracked seconds, a SHA-256 of the days and,
 * when the whole snapshot is given, a second one of the sessions, focus history and settings.
 * @param {Record<string, any>} days
 * @param {any} [snapshot]
 * @returns {Promise<{ days: number, seconds: number, sha: string, restSha?: string }>}
 */
export async function describeIntegrity(days, snapshot) {
  let seconds = 0;
  for (const day of Object.values(days || {})) {
    for (const rec of Object.values(day?.domains || {})) seconds += rec.t || 0;
  }
  const out = { days: Object.keys(days || {}).length, seconds, sha: await sha256Hex(canonicalJSON(days || {})) };
  return snapshot ? { ...out, restSha: await sha256Hex(canonicalJSON(restOf(snapshot))) } : out;
}

/**
 * 'match' | 'mismatch' | 'none' (older backups carry no checksum).
 * @returns {Promise<'match'|'mismatch'|'none'>}
 */
export async function checksumState(snapshot) {
  const claimed = snapshot && snapshot.integrity;
  if (!claimed || typeof claimed.sha !== 'string') return 'none';
  const actual = await describeIntegrity(snapshot.days, typeof claimed.restSha === 'string' ? snapshot : undefined);
  const same = actual.sha === claimed.sha && actual.days === claimed.days
    && (typeof claimed.restSha !== 'string' || actual.restSha === claimed.restSha);
  return same ? 'match' : 'mismatch';
}

/** Throws { code: 'CHECKSUM' } for a backup that no longer matches its own checksum. */
export async function assertIntact(snapshot) {
  if ((await checksumState(snapshot)) === 'mismatch') {
    throw Object.assign(new Error('the backup does not match its checksum'), { code: 'CHECKSUM' });
  }
}

/**
 * Check a backup without restoring it.
 * checksum: 'match' | 'mismatch' | 'none' (older backups carry no checksum).
 * ok is true only when nothing was found wrong; `dropped` counts records the importer would refuse.
 * @returns {Promise<{ ok: boolean, checksum: 'match'|'mismatch'|'none', days: number, dropped: number, problems: string[] }>}
 */
export async function verifySnapshot(snapshot, defaults = {}) {
  const problems = [];
  let clean;
  try {
    clean = sanitizeSnapshot(snapshot, defaults);
  } catch {
    return { ok: false, checksum: 'none', days: 0, dropped: 0, problems: ['not-a-backup'] };
  }
  const checksum = await checksumState(snapshot);
  if (checksum === 'mismatch') problems.push('checksum');
  if (clean.dropped) problems.push('invalid-records');
  return { ok: problems.length === 0, checksum, days: Object.keys(clean.days).length, dropped: clean.dropped, problems };
}

/**
 * A copy of the snapshot limited to a day range (inclusive, YYYY-MM-DD; either end may be empty).
 * Settings are left out — a range restore is about history only.
 */
export function filterSnapshotRange(snapshot, { from = '', to = '' } = {}) {
  const inRange = (key) => isDayKey(key) && (!from || key >= from) && (!to || key <= to);
  const pick = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => inRange(k)));
  const out = { ...snapshot, days: pick(snapshot && snapshot.days), sessions: pick(snapshot && snapshot.sessions) };
  delete out.settings;
  delete out.focusLog;
  delete out.remote;                    // a range restore is about this device's history
  delete out.integrity;
  return out;
}
