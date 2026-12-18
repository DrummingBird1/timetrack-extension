// Tags and categories shared between this person's devices. Pure (no chrome, no DOM).
//
// Every shared fact is its own register with the time and device of its last change: a site's
// category, whether a tag exists, and whether a site belongs to a tag. Two documents merge by
// keeping the newer register for each key, so every device reaches the same answer whatever order
// changes arrive in, and additions to different sites never overwrite each other.
// Time is the wall clock, but never at or below anything the device has already seen, so a change
// made after seeing another is always newer, even when the other device's clock runs ahead. (Incoming
// times must NOT be clamped to "now": a fast device keeps publishing the same time, and a limit that
// moves with the clock would make it newest again on every sync.)
// A deletion is a register too, remembered for 180 days. A rename is a deletion that says where the
// tag went; changes made elsewhere under the old name follow it. Limits and budgets are not shared.

import { canonicalJSON } from './integrity.js';
import { isDeviceId } from './snapshot.js';
import { cleanTagName, isTrackableHost } from './utils.js';
import { cleanCategory, isCategoryKey, isCustomCategory, isScoreOverride } from './categories.js';

const TOMBSTONE_MS = 180 * 86400000;
const MAX_TIME = 1e14;                // far beyond any real clock, far below where +1 stops counting
const MAX_ENTRIES = 20000;

/**
 * @typedef {{ at: number, by: string }} Stamp
 * @typedef {{
 *   cats: Record<string, Stamp & { v: string | null }>,
 *   defs: Record<string, Stamp & { v: { name: string, color: string, score: number } | null }>,
 *   scores: Record<string, Stamp & { v: number | null }>,
 *   tags: Record<string, Stamp & { on: boolean, to?: string }>,
 *   members: Record<string, Record<string, Stamp & { on: boolean }>>,
 *   clock: number,
 * }} SharedDoc
 */

/** @returns {SharedDoc} */
const emptyDoc = () => ({ cats: {}, defs: {}, scores: {}, tags: {}, members: {}, clock: 0 });
/** A copy with every group present: a document from before 3.0 has no `defs` and no `scores`. */
const copy = (doc) => /** @type {SharedDoc} */ ({ ...emptyDoc(), ...JSON.parse(JSON.stringify(doc)) });

/** The groups of plain registers (key → value or null) and the setting each one holds. */
const PLAIN = /** @type {const} */ ([['cats', 'categoryMap'], ['defs', 'customCategories'], ['scores', 'scoreOverrides']]);
const own = (object, key) => (Object.hasOwn(object, key) ? object[key] : undefined);

/** What a device held before it started sharing: age 0, so any real change outranks it. */
export function initDoc(settings, by = '') {
  const doc = emptyDoc();
  const { tags = {} } = settings;
  for (const [group, key] of PLAIN) for (const [name, v] of Object.entries(settings[key] || {})) doc[group][name] = { v, at: 0, by };
  for (const [name, domains] of Object.entries(tags)) {
    doc.tags[name] = { on: true, at: 0, by };
    doc.members[name] = Object.fromEntries(domains.map((d) => [d, { on: true, at: 0, by }]));
  }
  return doc;
}

/** The newer of two registers; the same answer whichever side is given first. */
function newer(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a.at !== b.at) return a.at > b.at ? a : b;
  if (a.by !== b.by) return a.by > b.by ? a : b;
  return canonicalJSON(a) >= canonicalJSON(b) ? a : b;
}

function mergeInto(target, source) {
  for (const [key, entry] of Object.entries(source)) target[key] = newer(own(target, key), entry);
}

/** @param {SharedDoc} a @param {SharedDoc} b @returns {SharedDoc} */
export function mergeDocs(a, b) {
  const out = copy(a);
  for (const [group] of PLAIN) mergeInto(out[group], b[group] || {});
  mergeInto(out.tags, b.tags);
  for (const [name, members] of Object.entries(b.members)) mergeInto(out.members[name] ||= {}, members);
  out.clock = Math.max(a.clock, b.clock);
  return out;
}

/** Where changes to the tag `name` belong now: itself, or the end of its rename chain. */
export function renameTarget(doc, name) {
  const seen = new Set([name]);
  let current = name;
  for (;;) {
    const tag = own(doc.tags, current);
    if (!tag || tag.on || !tag.to || seen.has(tag.to)) return current;
    current = tag.to;
    seen.add(current);
  }
}

/** The categories and tags the document describes. */
export function materialize(doc) {
  const plain = /** @type {Record<'categoryMap' | 'customCategories' | 'scoreOverrides', Record<string, any>>} */ ({});
  for (const [group, key] of PLAIN) {
    plain[key] = {};
    const registers = doc[group] || {};
    for (const name of Object.keys(registers).sort()) if (registers[name].v !== null) plain[key][name] = registers[name].v;
  }

  /** @type {Record<string, Record<string, Stamp & { on: boolean }>>} */
  const effective = {};
  for (const [name, members] of Object.entries(doc.members)) mergeInto(effective[renameTarget(doc, name)] ||= {}, members);
  const tags = {};
  for (const name of Object.keys(doc.tags).sort()) {
    if (!doc.tags[name].on) continue;
    tags[name] = Object.keys(effective[name] || {}).filter((d) => effective[name][d].on).sort();
  }
  return { ...plain, tags };
}

const sameList = (a, b) => a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

/**
 * Record a change made on this device, from `before` to `after` (settings-shaped). One stamp for the
 * whole change, later than anything this device has seen.
 * @param {SharedDoc} doc
 * @param {{ categoryMap?: Record<string, string>, customCategories?: any, scoreOverrides?: any, tags?: Record<string, string[]> }} before
 * @param {{ categoryMap?: Record<string, string>, customCategories?: any, scoreOverrides?: any, tags?: Record<string, string[]> }} after
 * @param {{ by: string, now?: number, renamed?: { from: string, to: string } }} who
 * @returns {SharedDoc}  `doc` itself when nothing shared changed
 */
export function stamp(doc, before, after, { by, now = Date.now(), renamed }) {
  const next = copy(doc);
  const at = Math.max(now, doc.clock + 1);
  let changed = false;
  const mark = (target, key, value) => { target[key] = { ...value, at, by }; changed = true; };

  for (const [group, key] of PLAIN) {
    const [was, is] = [before[key] || {}, after[key] || {}];
    for (const name of new Set([...Object.keys(was), ...Object.keys(is)])) {
      const [b, a] = [own(was, name) ?? null, own(is, name) ?? null];
      if (canonicalJSON(b) !== canonicalJSON(a)) mark(next[group], name, { v: a });
    }
  }

  const tagsBefore = before.tags || {};
  const tagsAfter = after.tags || {};
  for (const name of new Set([...Object.keys(tagsBefore), ...Object.keys(tagsAfter)])) {
    const was = own(tagsBefore, name);
    const is = own(tagsAfter, name);
    if (was && is && sameList(was, is)) continue;
    if (!is) {                                          // removed, or renamed away
      mark(next.tags, name, { on: false, ...(renamed?.from === name ? { to: renamed.to } : {}) });
      continue;                                         // its member registers stay: a rename carries later edits to them
    }
    if (!was) mark(next.tags, name, { on: true });
    const members = (next.members[name] ||= {});
    for (const domain of is) if (!was?.includes(domain)) mark(members, domain, { on: true });
    for (const domain of was || []) if (!is.includes(domain)) mark(members, domain, { on: false });
    // A tag made again under an old name holds what it is made with, nothing left over.
    if (!was) for (const [domain, entry] of Object.entries(members)) if (entry.on && !is.includes(domain)) mark(members, domain, { on: false });
  }
  if (!changed) return doc;
  next.clock = at;
  return next;
}

/** Forget deletions older than 180 days. */
export function expire(doc, now = Date.now()) {
  const out = copy(doc);
  const cutoff = now - TOMBSTONE_MS;
  const stale = (entry, deleted) => deleted && entry.at > 0 && entry.at < cutoff;
  for (const [group] of PLAIN) for (const [d, e] of Object.entries(out[group])) if (stale(e, e.v === null)) delete out[group][d];
  for (const [name, e] of Object.entries(out.tags)) {
    if (!stale(e, !e.on)) continue;
    delete out.tags[name];
    delete out.members[name];
  }
  for (const [name, members] of Object.entries(out.members)) {
    for (const [d, e] of Object.entries(members)) if (stale(e, !e.on)) delete members[d];
    if (!Object.keys(members).length) delete out.members[name];
  }
  return out;
}

/**
 * A document written by another device, reduced to what is well-formed. Null when it is none at all.
 * @param {any} raw
 * @returns {SharedDoc | null}
 */
export function sanitizeDoc(raw) {
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(raw) || !isObj(raw.cats) || !isObj(raw.tags) || !isObj(raw.members)) return null;
  const doc = emptyDoc();
  let left = MAX_ENTRIES;
  const stamped = (e) => isObj(e) && Number.isFinite(e.at) && e.at >= 0 && e.at <= MAX_TIME && (e.by === '' || isDeviceId(e.by)) && left-- > 0;
  const tagName = (name) => cleanTagName(name) === name && name !== '';

  const valid = {
    cats: (domain, v) => isTrackableHost(domain) && (v === null || isCategoryKey(v)),
    defs: (id, v) => isCustomCategory(id) && (v === null || cleanCategory(v) !== null),
    scores: (key, v) => isScoreOverride(key, v === null ? 0 : v),
  };
  for (const [group] of PLAIN) {
    for (const [name, e] of Object.entries(isObj(raw[group]) ? raw[group] : {})) {
      if (stamped(e) && valid[group](name, e.v)) doc[group][name] = { v: group === 'defs' ? cleanCategory(e.v) : e.v, at: e.at, by: e.by };
    }
  }
  for (const [name, e] of Object.entries(raw.tags)) {
    if (!tagName(name) || !stamped(e) || typeof e.on !== 'boolean') continue;
    doc.tags[name] = { on: e.on, at: e.at, by: e.by, ...(!e.on && typeof e.to === 'string' && tagName(e.to) ? { to: e.to } : {}) };
  }
  for (const [name, members] of Object.entries(raw.members)) {
    if (!tagName(name) || !isObj(members)) continue;
    for (const [domain, e] of Object.entries(members)) {
      if (isTrackableHost(domain) && stamped(e) && typeof e.on === 'boolean') (doc.members[name] ||= {})[domain] = { on: e.on, at: e.at, by: e.by };
    }
  }
  const stamps = [...PLAIN.flatMap(([group]) => Object.values(doc[group])), ...Object.values(doc.tags), ...Object.values(doc.members).flatMap((m) => Object.values(m))];
  doc.clock = Math.max(0, ...stamps.map((e) => e.at));
  return doc;
}
