// The chrome.storage.sync target: gzip-compressed (then optionally encrypted) and chunked to respect
// the ~8KB-per-item / ~100KB-total quota; if even compressed it does not fit, the oldest days are
// left out of the sync copy. Part of the backup layer; import from ../backup.js (the facade).

import { exportAll, importAll, getSettings, summarizeSnapshot } from '../storage.js';
import { decryptJSON, isEncrypted } from '../crypto.js';
import { gzip, unpackJSON, isPacked } from '../compress.js';
import { t } from '../i18n.js';
import { encryptionOn, buildSyncPayload } from './payload.js';
import { isShrink } from './state.js';
import { checksumState, describeIntegrity } from '../integrity.js';

const SYNC_PREFIX = 'ttt_sync_';
const SYNC_META = 'ttt_sync_meta';
// chrome.storage.sync quotas are measured on the STORED form: key + JSON.stringify(value),
// in UTF-8 bytes. A chunk of serialized JSON is full of `"` characters that stringify to
// `\"`, so N characters can cost ~1.3N bytes — sizing by character count (as we once did)
// overflowed the per-item quota on any realistic history.
const SYNC_ITEM_BYTES = 8000;          // per-item budget (quota: 8192)
const SYNC_TOTAL_BYTES = 96000;        // all chunks together (quota: 102400; leaves room for the meta item)
const SYNC_MAX_ATTEMPTS = 8;
// Estimating the packed size without encrypting every time (PBKDF2 is slow): the JSON around the
// base64 payload, and the per-item key/quote overhead. Deliberately generous — the real size is
// measured after packing and the fit is tightened if the estimate was optimistic.
const PLAIN_WRAPPER_BYTES = 120;
const ENCRYPTED_WRAPPER_BYTES = 420;
const CHUNK_OVERHEAD_BYTES = 24;

const utf8 = new TextEncoder();
const storedSize = (key, value) => utf8.encode(key).length + utf8.encode(JSON.stringify(value)).length;
const isHighSurrogate = (code) => code >= 0xD800 && code <= 0xDBFF;
const base64Length = (bytes) => Math.ceil(bytes / 3) * 4;

async function sha256Hex(str) {
  const digest = await crypto.subtle.digest('SHA-256', utf8.encode(str));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Split `str` into pieces whose stored size (see above) fits one sync item. */
function chunkForSync(str) {
  const chunks = [];
  let pos = 0;
  while (pos < str.length) {
    const key = `${SYNC_PREFIX}${chunks.length}`;
    let lo = 1;
    let hi = Math.min(str.length - pos, SYNC_ITEM_BYTES);
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (storedSize(key, str.slice(pos, pos + mid)) <= SYNC_ITEM_BYTES) lo = mid; else hi = mid - 1;
    }
    let next = pos + lo;
    if (next < str.length && isHighSurrogate(str.charCodeAt(next - 1))) next--;   // never split a surrogate pair
    if (next <= pos) next = pos + 2;
    chunks.push(str.slice(pos, next));
    pos = next;
  }
  return chunks;
}

function chunksStoredSize(chunks) {
  return chunks.reduce((sum, c, i) => sum + storedSize(`${SYNC_PREFIX}${i}`, c), 0);
}

/** The snapshot restricted to its newest `n` days. */
function newestDays(snapshot, n) {
  const keys = Object.keys(snapshot.days).sort();
  const days = {};
  for (const k of keys.slice(Math.max(0, keys.length - n))) days[k] = snapshot.days[k];
  return { ...snapshot, days };
}

/** Estimated stored size of a snapshot once compressed (and encrypted) for sync. */
async function estimateSyncSize(snapshot, encrypted) {
  const gz = await gzip(utf8.encode(JSON.stringify(snapshot)));
  const payload = encrypted
    ? ENCRYPTED_WRAPPER_BYTES + base64Length(gz.length + 16)    // + AES-GCM tag
    : PLAIN_WRAPPER_BYTES + base64Length(gz.length);
  return payload + Math.ceil(payload / SYNC_ITEM_BYTES) * CHUNK_OVERHEAD_BYTES;
}

/** How many of the newest days fit the quota (estimate; backupToSync verifies the real size). */
async function daysThatFit(snapshot, encrypted) {
  const total = Object.keys(snapshot.days).length;
  if (await estimateSyncSize(snapshot, encrypted) <= SYNC_TOTAL_BYTES) return total;
  let lo = Math.min(1, total);
  let hi = total;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (await estimateSyncSize(newestDays(snapshot, mid), encrypted) <= SYNC_TOTAL_BYTES) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/** @param {{ force?: boolean }} [opts]  force: a manual backup the user asked for skips the shrink guard */
export async function backupToSync({ force = false } = {}) {
  const settings = await getSettings();
  const full = await exportAll({ sessions: false, remote: false });   // session logs would not fit the 100 KB quota
  const totalDays = Object.keys(full.days).length;

  // Pick how many days fit (estimated), then pack for real and check the actual stored size;
  // if the estimate was optimistic, keep fewer days and try again.
  let keep = await daysThatFit(full, encryptionOn(settings));
  let result = null;
  for (let attempt = 0; attempt < SYNC_MAX_ATTEMPTS && !result; attempt++) {
    const snapshot = newestDays(full, keep);
    snapshot.integrity = await describeIntegrity(snapshot.days, snapshot);   // the checksum of what this copy holds
    const { json, encrypted } = await buildSyncPayload(settings, snapshot);
    const chunks = chunkForSync(json);
    const stored = chunksStoredSize(chunks);
    if (stored <= SYNC_TOTAL_BYTES) result = { chunks, json, encrypted, days: keep, rawBytes: JSON.stringify(snapshot).length };
    else if (keep <= 1) break;
    else keep = Math.max(1, Math.min(keep - 1, Math.floor(keep * (SYNC_TOTAL_BYTES / stored) * 0.97)));
  }
  if (!result) throw new Error(t('bk.tooBig'));
  const { chunks, json, encrypted, days, rawBytes } = result;
  const trimmed = totalDays - days;

  const previous = (await chrome.storage.sync.get(SYNC_META))[SYNC_META];
  if (!force && isShrink(previous?.days, days)) {
    throw Object.assign(new Error(t('bk.shrink', { n: previous.days, m: days })), { code: 'SHRINK' });
  }

  // Write the new copy over the old one in a single set() (it is all-or-nothing), THEN drop leftover
  // chunks — a failed backup must never cost the user the previous one. Only when the old and new
  // copies don't fit the quota together do we free the old copy first.
  const writes = {};
  chunks.forEach((c, i) => { writes[`${SYNC_PREFIX}${i}`] = c; });
  writes[SYNC_META] = { chunks: chunks.length, ts: Date.now(), trimmed, days, encrypted, gzip: true, sha: await sha256Hex(json) };
  const oldKeys = Object.keys(await chrome.storage.sync.get(null)).filter((k) => k.startsWith(SYNC_PREFIX));
  try {
    await chrome.storage.sync.set(writes);
  } catch (e) {
    if (!/quota/i.test(String(e && e.message))) throw e;
    if (oldKeys.length) await chrome.storage.sync.remove(oldKeys);
    await chrome.storage.sync.set(writes);
  }
  const stale = oldKeys.filter((k) => !(k in writes));
  if (stale.length) await chrome.storage.sync.remove(stale);
  return { chunks: chunks.length, trimmed, days, bytes: json.length, rawBytes, encrypted };
}

/**
 * Fetch, reassemble, and (if needed) decrypt/decompress the sync backup — no import side effect.
 * Understands every format this extension ever wrote: plain snapshot, encrypted envelope,
 * compressed wrapper, compressed + encrypted envelope.
 * @param {string} [passphrase]
 */
async function fetchSyncSnapshot(passphrase) {
  const meta = (await chrome.storage.sync.get(SYNC_META))[SYNC_META];
  if (!meta || !meta.chunks) throw new Error(t('bk.noCloud'));
  const keys = [];
  for (let i = 0; i < meta.chunks; i++) keys.push(`${SYNC_PREFIX}${i}`);
  const parts = await chrome.storage.sync.get(keys);
  let json = '';
  for (let i = 0; i < meta.chunks; i++) {
    const piece = parts[`${SYNC_PREFIX}${i}`];
    if (piece == null) throw new Error(t('bk.corruptPart'));
    json += piece;
  }
  // Another device's write reaches this one item by item, so a restore can catch a mix of two backups.
  if (meta.sha && (await sha256Hex(json)) !== meta.sha) {
    throw new Error(t('bk.corruptWait'));
  }
  let snapshot;
  try {
    snapshot = JSON.parse(json);
  } catch {
    throw new Error(t('bk.corruptContent'));
  }
  const wasEncrypted = isEncrypted(snapshot);
  if (wasEncrypted) {
    const pass = passphrase || (await getSettings()).backup.passphrase;
    if (!pass) { const e = /** @type {Error & { code?: string }} */ (new Error(t('bk.needPassphrase'))); e.code = 'ENCRYPTED'; throw e; }
    snapshot = await decryptJSON(snapshot, pass);       // also inflates when the envelope says zip: 'gzip'
  } else if (isPacked(snapshot)) {
    try {
      snapshot = await unpackJSON(snapshot);
    } catch {
      throw new Error(t('bk.corruptContent'));
    }
  }
  // Before 2.1 a trimmed copy kept the checksum of the full history, which it can never match.
  if (meta.trimmed > 0 && snapshot?.integrity && !snapshot.integrity.restSha) delete snapshot.integrity;
  return { snapshot, meta, wasEncrypted };
}

/**
 * Fetch + decrypt the cloud backup and summarize it, WITHOUT importing —
 * lets the UI show what a restore would do (day range, total time, site count,
 * encrypted y/n, which days it holds, whether its checksum matches) before the user commits.
 * @param {{ passphrase?: string }} [opts]
 */
export async function peekSync({ passphrase } = {}) {
  const { snapshot, meta, wasEncrypted } = await fetchSyncSnapshot(passphrase);
  return {
    ...summarizeSnapshot(snapshot), encrypted: wasEncrypted, ts: meta.ts,
    keys: Object.keys(snapshot.days || {}), checksum: await checksumState(snapshot),
  };
}

/**
 * Settings come back with "replace" and stay with "merge", unless `includeSettings` says otherwise.
 * @param {{ mode?: string, passphrase?: string, includeSettings?: boolean, allowDamaged?: boolean }} [opts]
 */
export async function restoreFromSync({ mode = 'replace', passphrase, includeSettings = mode === 'replace', allowDamaged = false } = {}) {
  const { snapshot, meta } = await fetchSyncSnapshot(passphrase);
  const { days, domainsChanged, dropped, retentionRelaxed } = await importAll(snapshot, { mode, includeSettings, allowDamaged });
  return { days, domainsChanged, dropped, retentionRelaxed, ts: meta.ts };
}
