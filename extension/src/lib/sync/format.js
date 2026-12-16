// What devices exchange. Every file has exactly one writer, named in the file name:
//   timetrack-dev-<device>-manifest.json    which days it has, their versions, and a checksum per file
//   timetrack-dev-<device>-<YYYY-MM>.json   that month's days
//   timetrack-dev-<device>-shared.json      its tags and categories (see ../shared.js)
// The manifest is written last, so a reader never trusts a half-written set: a file that doesn't
// match the manifest's checksum is left for later. Files are gzip-compressed, and encrypted when
// backups are. Everything read here is untrusted input.

import { fromB64, gunzip, isPacked, packJSON } from '../compress.js';
import { isEncrypted } from '../crypto.js';
import { canonicalJSON } from '../integrity.js';
import { isDayKey, isDeviceId } from '../snapshot.js';

export const FORMAT = 1;
export const MAX_FILE_CHARS = 5 * 1024 * 1024;
const MAX_INFLATED = 20 * 1024 * 1024;

const FILE = /^timetrack-dev-(.+)-(manifest|shared|\d{4}-\d{2})\.json$/;
export const fileName = (device, part) => `timetrack-dev-${device}-${part}.json`;

/** { device, part } for one of our file names, else null. */
export function parseName(name) {
  const m = FILE.exec(name);
  return m && isDeviceId(m[1]) ? { device: m[1], part: m[2] } : null;
}

const fail = (code, message = code) => Object.assign(new Error(message), { code });

export async function sha256Hex(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const contentHash = (value) => sha256Hex(canonicalJSON(value));

// Seconds travel rounded to tenths: far finer than anyone reads, and much smaller.
const tenths = (n) => Math.round((n || 0) * 10) / 10;

/**
 * A day record in its compact form: { d: { domain: [seconds, visits, hours?, parts?] }, h: [24], b? }.
 * `parts` ([watched, unsure]) and `b` (background sound) are newer than the format: 2.1 ignores them.
 */
export function toWire(day) {
  /** @type {Record<string, any[]>} */
  const d = {};
  for (const [domain, rec] of Object.entries(day.domains || {})) {
    /** @type {any[]} */
    const entry = [tenths(rec.t), rec.v || 0];
    if (rec.dh) entry.push(Object.fromEntries(Object.entries(rec.dh).map(([h, s]) => [h, tenths(s)])));
    if (rec.w || rec.g) {
      if (!rec.dh) entry.push(0);
      entry.push([tenths(rec.w), tenths(rec.g)]);
    }
    d[domain] = entry;
  }
  const wire = { d, h: Array.from({ length: 24 }, (_, i) => tenths(day.hours?.[i])) };
  if (day.bg) wire.b = Object.fromEntries(Object.entries(day.bg).map(([site, s]) => [site, tenths(s)]));
  return wire;
}

/** Back to the shape of a day record. The values are checked again when applied (cleanDay). */
export function fromWire(wire, seq) {
  const domains = {};
  for (const [domain, entry] of Object.entries(wire?.d || {})) {
    if (!Array.isArray(entry)) continue;
    domains[domain] = { t: entry[0], v: entry[1], ...(entry[2] ? { dh: entry[2] } : {}), ...(Array.isArray(entry[3]) ? { w: entry[3][0], g: entry[3][1] } : {}) };
  }
  return { domains, hours: wire?.h, ...(wire?.b ? { bg: wire.b } : {}), seq };
}

/**
 * @param {unknown} value
 * @param {{ seal: (v: unknown) => Promise<unknown> } | null} cipher  null: don't encrypt
 */
export async function encodeFile(value, cipher) {
  return JSON.stringify(cipher ? await cipher.seal(value) : await packJSON(value));
}

/**
 * @param {string} text
 * @param {{ cipher: { open: (e: any) => Promise<any> } | null, requireEncrypted: boolean }} opts
 *   requireEncrypted: with encryption on, a readable file is refused, so nothing can be planted or
 *   quietly downgraded.
 */
export async function decodeFile(text, { cipher, requireEncrypted }) {
  if (text.length > MAX_FILE_CHARS) throw fail('TOO_LARGE', 'the file is too large');
  let outer;
  try {
    outer = JSON.parse(text);
  } catch {
    throw fail('BAD_FILE', 'not a sync file');
  }
  if (isEncrypted(outer)) {
    if (!cipher) throw fail('NEEDS_PASSPHRASE', 'the file is encrypted');
    return cipher.open(outer);
  }
  if (requireEncrypted) throw fail('PLAINTEXT_REJECTED', 'an unencrypted file while encryption is on');
  if (!isPacked(outer)) throw fail('BAD_FILE', 'not a sync file');
  try {
    return JSON.parse(new TextDecoder().decode(await gunzip(fromB64(outer.data), MAX_INFLATED)));
  } catch (e) {
    throw e.code ? e : fail('BAD_FILE', 'not a sync file');
  }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Check that a decoded file is the part `device`/`part` it claims to be by its name. */
export function checkPart(value, device, part) {
  if (!isObj(value) || value.kind !== 'tt-merge') throw fail('BAD_FILE', 'not a sync file');
  if (value.fmt > FORMAT) throw fail('NEWER_FORMAT', 'written by a newer version');
  if (value.fmt !== FORMAT || value.device?.id !== device) throw fail('BAD_FILE', 'the file does not match its name');
  if (part === 'manifest') {
    if (!Number.isFinite(value.seq) || value.seq <= 0 || !isObj(value.days) || !isObj(value.files)) throw fail('BAD_FILE', 'a damaged manifest');
    const days = Object.fromEntries(Object.entries(value.days).filter(([k, seq]) => isDayKey(k) && Number.isFinite(seq) && seq > 0));
    const ancestors = (Array.isArray(value.ancestors) ? value.ancestors : []).filter(isDeviceId).slice(-20);
    return { ...value, days, ancestors, coverageFrom: isDayKey(value.coverageFrom) ? value.coverageFrom : '' };
  }
  if (part === 'shared' ? !isObj(value.doc) : !isObj(value.days) || value.month !== part) throw fail('BAD_FILE', 'a damaged file');
  return value;
}
