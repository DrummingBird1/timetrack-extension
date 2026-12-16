// Keeping this person's devices up to date with each other. Each device publishes only its own files
// (format.js) to each channel it uses (channels.js) and reads the others'. Only the service worker
// runs this. Nothing here ever writes this device's own tracking records.
//
// Per channel, in order: check that our own manifest was written by us (a copied browser profile
// shares an id), read what changed on the other devices, then publish our changed months and, last,
// the manifest. A failure on one channel or one device never stops the others.

import { adoptNewDeviceId, applyRemote, applyShared, exportShared, forgetPeer, getDeviceId, getLocalDays, getLocalIndex, getMergeState, getMeta, getSettings, remoteSeqs, retentionState, saveSettings, setPeerState, startSharing, K } from '../storage.js';
import { sameRecord } from '../merge.js';
import { materialize, sanitizeDoc } from '../shared.js';
import { createCipher } from '../crypto.js';
import { setLang } from '../i18n.js';
import { errorText } from '../errors.js';
import { isShrink } from '../backup/state.js';
import { CHANNELS } from './channels.js';
import { FORMAT, checkPart, contentHash, decodeFile, encodeFile, fileName, fromWire, parseName, sha256Hex, toWire } from './format.js';

const MIN_INTERVAL_MIN = 5;
const MAX_MANIFESTS = 30;
const KEPT_WRITERS = 20;
const MAX_BACKOFF_MS = 60 * 60 * 1000;
const MIN_WINDOW_DAYS = 8;                 // what daily limits and weekly budgets need from another device

// ---- what this device has published, and each channel's state ----
const emptyOut = () => ({ writers: [], salt: '', lastSeq: 0, lastRun: 0, days: {}, channels: {} });
async function readOut() {
  return { ...emptyOut(), ...(await chrome.storage.local.get(K.MERGE_OUT))[K.MERGE_OUT] };
}
const saveOut = (out) => chrome.storage.local.set({ [K.MERGE_OUT]: out });
const channelState = (out, id) => (out.channels[id] ||= {});

const fail = (code, message = code) => Object.assign(new Error(message), { code });

let chain = /** @type {Promise<any>} */ (Promise.resolve());
/** Syncs never overlap: the tick, "Sync now" and a settings change could otherwise publish at once. */
function exclusive(fn) {
  const locked = () => (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('ttt_merge', fn) : fn());
  const run = chain.then(locked);
  chain = run.catch(() => {});
  return run;
}

let cipherCache = { passphrase: '', salt: '', cipher: null };
/** The cipher for the backup passphrase (null: no encryption). Throws NEEDS_PASSPHRASE. Keys are derived once. */
function cipherFor(settings, out) {
  const { encrypt, passphrase } = settings.backup;
  if (!encrypt) return null;
  if (!passphrase) throw fail('NEEDS_PASSPHRASE', 'encryption is on without a passphrase');
  if (cipherCache.passphrase !== passphrase || cipherCache.salt !== out.salt || !cipherCache.cipher) {
    const cipher = createCipher(passphrase, out.salt || undefined);
    out.salt = cipher.salt;
    cipherCache = { passphrase, salt: cipher.salt, cipher };
  }
  return cipherCache.cipher;
}

/** Everything one channel's pass needs. */
async function context(settings, out, channel, force) {
  const cipher = cipherFor(settings, out);
  // Reading: with encryption off, an encrypted file can still be opened if a passphrase is stored.
  const reader = cipher || (settings.backup.passphrase ? createCipher(settings.backup.passphrase, out.salt || undefined) : null);
  const read = async (name, device, part, text) => checkPart(
    await decodeFile(text ?? (await channel.read(name)), { cipher: reader, requireEncrypted: !!cipher }), device, part);
  return { settings, out, channel, cipher, read, force, self: await getDeviceId() };
}

// ---- identity ----
class Forked extends Error {}
/** This profile is a copy of another one (or has been copied): continue under a new id. */
async function fork(out) {
  await adoptNewDeviceId();
  Object.assign(out, { writers: [], days: {} });
  for (const state of Object.values(out.channels)) Object.assign(state, { files: {}, manifestSeq: 0, manifestHash: '' });
  await saveOut(out);
  throw new Forked();
}

/** A manifest under our id that we never wrote, and not older than what we published, is another install. */
async function checkOwnManifest(ctx, id, names) {
  const name = fileName(ctx.self, 'manifest');
  if (!names.includes(name)) return;
  let mine;
  try {
    mine = await ctx.read(name, ctx.self, 'manifest');
  } catch {
    return;                                             // unreadable (a changed passphrase): it will be rewritten
  }
  const published = channelState(ctx.out, id).manifestSeq || 0;
  if (mine.writer && !ctx.out.writers.includes(mine.writer) && mine.seq >= published) await fork(ctx.out);
}

// ---- reading the other devices ----
async function readManifests(ctx, names, errors) {
  const ancestors = new Set((await getMeta()).ancestors || []);
  const found = names.map(parseName).filter((p) => p && p.part === 'manifest' && p.device !== ctx.self && !ancestors.has(p.device));
  const manifests = new Map();
  for (const { device } of found.slice(0, MAX_MANIFESTS)) {
    try {
      manifests.set(device, await ctx.read(fileName(device, 'manifest'), device, 'manifest'));
    } catch (e) {
      errors[device] = e.code || 'BAD_FILE';
    }
  }
  return manifests;
}

/** One of a device's files, used only when it is exactly what its manifest lists. */
async function fetchListed(ctx, device, manifest, part) {
  const name = fileName(device, part);
  const text = await ctx.channel.read(name);
  if ((await sha256Hex(text)) !== manifest.files[name]?.sha) throw fail('HASH_MISMATCH', `${name} is not what the manifest lists`);
  return ctx.read(name, device, part, text);
}

/** The wanted days of a device, as day records. */
async function fetchDays(ctx, device, manifest, wanted) {
  const days = {};
  for (const month of new Set([...wanted].map((key) => key.slice(0, 7)))) {
    const file = await fetchListed(ctx, device, manifest, month);
    for (const [key, wire] of Object.entries(file.days)) if (wanted.has(key)) days[key] = fromWire(wire, wire?.seq);
  }
  return days;
}

async function pullPeer(ctx, id, device, manifest) {
  const state = channelState(ctx.out, id);
  const seen = (state.seen ||= {});
  const known = (await getMergeState()).peers[device];
  if (known?.state === 'ignored') return false;
  if (known?.state === 'archived') {
    if (!known.restored) return false;                  // the user stopped its updates
    if (!manifest.removed) await setPeerState(device, 'active');
  }
  if (!ctx.force && seen[device]?.seq >= manifest.seq) return false;

  if (manifest.removed) {                               // it stopped publishing: its history here stays
    // A goodbye older than what was already applied (left on another channel) says nothing any more.
    if (known && !(known.seq > manifest.seq)) await setPeerState(device, 'archived', { resumable: true });
    seen[device] = { seq: manifest.seq };
    return false;
  }

  const cached = await remoteSeqs(device);
  const { cutoff } = await retentionState(ctx.settings);
  const wanted = new Set(Object.entries(manifest.days).filter(([key, seq]) => key >= cutoff && seq > (cached[key] || 0)).map(([key]) => key));

  const days = await fetchDays(ctx, device, manifest, wanted);
  const sharedName = fileName(device, 'shared');
  const sharedSha = manifest.files[sharedName]?.sha || '';
  let sharedChanged = false;
  if (sharedSha && sharedSha !== seen[device]?.shared) {
    sharedChanged = (await applyShared((await fetchListed(ctx, device, manifest, 'shared')).doc)).changed;
  }
  const result = await applyRemote(device, {
    name: manifest.device.name, days, listed: manifest.days, coverageFrom: manifest.coverageFrom, seq: manifest.seq,
  });
  seen[device] = { seq: manifest.seq, shared: sharedSha };
  return sharedChanged || result.applied > 0 || result.removed > 0;
}

async function pull(ctx, id, names) {
  const peerErrors = {};
  const manifests = await readManifests(ctx, names, peerErrors);
  // Ids a live device declares as its former ones are leftovers: their files must never be added.
  const superseded = new Set([...manifests.values()].flatMap((m) => m.ancestors));
  if (superseded.has(ctx.self)) await fork(ctx.out);     // the other copy of this profile moved on: so do we
  let changed = false;
  for (const [device, manifest] of manifests) {
    if (superseded.has(device)) { await forgetPeer(device); continue; }
    try {
      changed = (await pullPeer(ctx, id, device, manifest)) || changed;
    } catch (e) {
      peerErrors[device] = e.code || e.message;
    }
  }
  for (const old of superseded) await forgetPeer(old);
  return { changed, peerErrors };
}

// ---- publishing ----
/** This device's days (never the demo's), each with a version that moves only when its content does. */
async function ownDays(out) {
  const demo = new Set((await getMeta()).demoDays || []);
  const keys = (await getLocalIndex()).filter((key) => !demo.has(key));
  const records = await getLocalDays(keys);
  const days = {};
  const versions = {};
  for (const key of keys) {
    if (!records[key]) continue;
    const wire = toWire(records[key]);
    if (!Object.keys(wire.d).length) continue;
    const hash = await contentHash(wire);
    const known = out.days[key];
    const seq = known?.hash === hash ? known.seq : (out.lastSeq = Math.max(Date.now(), out.lastSeq + 1));
    versions[key] = { hash, seq };
    days[key] = { ...wire, seq };
  }
  out.days = versions;
  return days;
}

/** A day without the per-site hourly detail (a channel with little room). */
const withoutDetail = ({ b, ...wire }) => ({ ...wire, d: Object.fromEntries(Object.entries(wire.d).map(([domain, [t, v]]) => [domain, [t, v]])) });

/**
 * What would be published with only the newest `take` days: each file (reusing what is unchanged)
 * and the manifest that lists them. Nothing is written yet.
 */
async function planFiles(ctx, { days, take, previous, names, header, doc }) {
  const keys = Object.keys(days).sort();
  const chosen = keys.slice(keys.length - take);
  const parts = {};
  for (const key of chosen) {
    const month = key.slice(0, 7);
    (parts[month] ||= { month, days: {} }).days[key] = ctx.channel.compact ? withoutDetail(days[key]) : days[key];
  }
  if (doc) parts.shared = { doc };

  const listed = {};
  const pending = [];
  for (const [part, body] of Object.entries(parts)) {
    const name = fileName(ctx.self, part);
    const content = await contentHash({ body, name: header(part).device.name });
    if (previous[name]?.content === content && names.includes(name)) { listed[name] = previous[name]; continue; }
    const text = await encodeFile({ ...header(part), ...body }, ctx.cipher);
    listed[name] = { content, sha: await sha256Hex(text), size: ctx.channel.size?.(name, text) };
    pending.push([name, text]);
  }

  const manifest = {
    ...header('manifest'),
    // Older days than this are not deleted by whoever reads: they are only outside what is published.
    coverageFrom: take < keys.length ? chosen[0] || '' : (await retentionState(ctx.settings)).coverage,
    ancestors: (await getMeta()).ancestors || [],
    files: Object.fromEntries(Object.entries(listed).map(([name, f]) => [name, { sha: f.sha }])),
    days: Object.fromEntries(chosen.map((key) => [key, days[key].seq])),
  };
  return { listed, pending, manifest, trimmed: take < keys.length };
}

/** The plan with as many of the newest days as the channel has room for. */
async function fitToRoom(ctx, names, input) {
  const total = Object.keys(input.days).length;
  const all = () => planFiles(ctx, { ...input, take: total });
  if (!ctx.channel.budget) return all();
  const limit = await ctx.channel.budget(ctx.self, names);
  const manifestName = fileName(ctx.self, 'manifest');
  const sizeOf = async (plan) => Object.values(plan.listed).reduce((sum, f) => sum + (f.size || 0), 0)
    + ctx.channel.size(manifestName, await encodeFile({ ...plan.manifest, seq: Date.now(), writer: crypto.randomUUID() }, ctx.cipher));

  const whole = await all();
  if (await sizeOf(whole) <= limit) return whole;
  let low = Math.min(MIN_WINDOW_DAYS, total);
  let best = await planFiles(ctx, { ...input, take: low });
  // Less than the minimum, or a cut list of tags, would be silently wrong: say so instead.
  if (await sizeOf(best) > limit) throw fail('SYNC_NO_ROOM', `not even ${low} days fit in ${limit} bytes`);
  let high = total - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const plan = await planFiles(ctx, { ...input, take: mid });
    if (await sizeOf(plan) <= limit) { low = mid; best = plan; } else high = mid - 1;
  }
  return best;
}

async function publish(ctx, id, names, { confirmShrink }) {
  const { out, settings, self, channel } = ctx;
  const state = channelState(out, id);
  if (channel.minPublishMs && !ctx.force && Date.now() - (state.publishedAt || 0) < channel.minPublishMs) return;
  const days = await ownDays(out);
  const count = Object.keys(days).length;
  if (!confirmShrink && isShrink(state.published, count)) throw fail('SYNC_SHRINK', `published ${state.published} days, now ${count}`);

  const mode = ctx.cipher ? await sha256Hex(`on:${settings.backup.passphrase}`) : 'plain';
  const previous = state.mode === mode ? state.files || {} : {};
  const device = { id: self, name: settings.merge.deviceName || `Device ${self.slice(0, 4)}` };
  const header = (part) => ({ kind: 'tt-merge', fmt: FORMAT, part, device });
  const { listed, pending, manifest } = await fitToRoom(ctx, names, { days, previous, names, header, doc: await exportShared() });

  // Leftovers under ids this install used before (a copied profile) would be dead weight.
  const former = new Set((await getMeta()).ancestors || []);
  for (const name of names) if (former.has(parseName(name)?.device)) await channel.remove(name);
  // Where room is limited, what is no longer listed goes first. A reader that still has the old
  // manifest finds a file missing and simply waits for the new one.
  const dropped = names.filter((name) => {
    const parsed = parseName(name);
    return parsed?.device === self && parsed.part !== 'manifest' && !listed[name];
  });
  if (channel.budget) for (const name of dropped) await channel.remove(name);

  for (const [name, text] of pending) await channel.write(name, text);

  // coverageFrom moves every day with retention; that alone is no reason to upload.
  const manifestHash = await contentHash({ ...manifest, coverageFrom: '', mode });
  if (pending.length || manifestHash !== state.manifestHash || !names.includes(fileName(self, 'manifest'))) {
    const seq = (out.lastSeq = Math.max(Date.now(), out.lastSeq + 1, (state.manifestSeq || 0) + 1));
    const writer = crypto.randomUUID();
    // Remembered before writing: if this run dies after the upload, the manifest is still known as ours.
    out.writers = [...out.writers, writer].slice(-KEPT_WRITERS);
    await saveOut(out);
    await channel.write(fileName(self, 'manifest'), await encodeFile({ ...manifest, seq, writer }, ctx.cipher));
    Object.assign(state, { manifestSeq: seq, manifestHash, publishedAt: Date.now() });
  }
  Object.assign(state, { files: listed, mode, published: count });
  await saveOut(out);

  // Elsewhere, only after the manifest stops listing them.
  if (!channel.budget) for (const name of dropped) await channel.remove(name);
}

// ---- the run ----
async function syncChannel(settings, out, id, options) {
  for (let attempt = 0; ; attempt++) {
    const channel = await CHANNELS[id].open(settings);
    const ctx = await context(settings, out, channel, options.force);
    try {
      const names = await channel.list();
      await checkOwnManifest(ctx, id, names);
      const { changed, peerErrors } = await pull(ctx, id, names);
      // Copies a file-sync service made ("name (conflicted copy).json") are left alone and counted.
      const strays = names.filter((n) => n.startsWith('timetrack-dev-') && !parseName(n)).length;
      const result = { changed, peerErrors, strays };
      Object.assign(channelState(out, id), { peerErrors, strays });
      await publish(ctx, id, names, options);
      return result;
    } catch (e) {
      if (!(e instanceof Forked) || attempt > 0) throw e;
    }
  }
}

const enabledChannels = (settings) => Object.keys(CHANNELS).filter((id) => CHANNELS[id].enabled(settings));
const intervalMs = (settings) => Math.max(MIN_INTERVAL_MIN, settings.merge.intervalMinutes || 15) * 60000;

/**
 * Sync every enabled channel.
 * @param {{ force?: boolean, confirmShrink?: boolean }} [options]  force: "Sync now" (ignores backoff and
 *   re-reads every device); confirmShrink: publish although this device's history shrank to under half
 */
export function syncNow({ force = false, confirmShrink = false } = {}) {
  return exclusive(async () => {
    const settings = await getSettings();
    if (!settings.merge.enabled) return { ran: false, ok: true, changed: false, channels: {} };
    await setLang(settings.language || 'he', settings.customCategories);
    await startSharing();
    const out = await readOut();
    const channels = {};
    let changed = false;
    for (const id of enabledChannels(settings)) {
      const state = channelState(out, id);
      if (!force && state.nextAt > Date.now()) continue;
      try {
        const result = await syncChannel(settings, out, id, { force, confirmShrink });
        changed = changed || result.changed;
        Object.assign(channelState(out, id), { fails: 0, nextAt: 0, lastOk: Date.now(), error: '', message: '' });
        channels[id] = { ok: true, peerErrors: result.peerErrors, strays: result.strays };
      } catch (e) {
        const now = channelState(out, id);
        const fails = (now.fails || 0) + 1;
        const error = e.code || 'FAILED';
        const delay = Math.min(MAX_BACKOFF_MS, intervalMs(settings) * 2 ** (fails - 1));     // 15, 30, then 60 minutes
        Object.assign(now, { fails, nextAt: Date.now() + delay, error, message: errorText(e) });
        channels[id] = { ok: false, error, message: now.message, peerErrors: now.peerErrors || {} };
      }
      await saveOut(out);
    }
    out.lastRun = Date.now();
    await saveOut(out);
    return { ran: true, ok: Object.values(channels).every((c) => c.ok), changed, channels };
  });
}

/** The scheduled check: sync when the interval has passed since the last run. */
export async function maybeSync() {
  const settings = await getSettings();
  if (!settings.merge.enabled || !enabledChannels(settings).length) return { ran: false, changed: false };
  const out = await readOut();
  if (Math.abs(Date.now() - out.lastRun) < intervalMs(settings) - 30000) return { ran: false, changed: false };
  return syncNow();
}

// ---- before connecting ----
/** What the preview says about one device: how much it holds, and how much of it is already here. */
async function describePeer(ctx, device, manifest) {
  const { cutoff } = await retentionState(ctx.settings);
  const keys = Object.keys(manifest.days).filter((key) => key >= cutoff).sort();
  const theirs = await fetchDays(ctx, device, manifest, new Set(keys));
  const mine = await getLocalDays(keys);
  let seconds = 0;
  let sharedRecords = 0;
  for (const [key, day] of Object.entries(theirs)) {
    for (const [domain, record] of Object.entries(day.domains)) {
      seconds += record.t || 0;
      const local = mine[key]?.domains;
      if (local && Object.hasOwn(local, domain) && sameRecord(local[domain], record)) sharedRecords++;
    }
  }
  let view = null;
  if (manifest.files[fileName(device, 'shared')]) {
    const doc = sanitizeDoc((await fetchListed(ctx, device, manifest, 'shared')).doc);
    if (doc) view = materialize(doc);
  }
  return { days: keys.length, from: keys[0] || '', to: keys[keys.length - 1] || '', seconds: Math.round(seconds), sharedRecords, view };
}

/**
 * What connecting through these channels would bring in, without changing or writing anything: the
 * other devices found there, history that is already here, and where tags and categories differ.
 * @param {{ dav?: boolean, folder?: boolean, sync?: boolean }} channels
 */
export function previewSync(channels) {
  return exclusive(async () => {
    const saved = await getSettings();
    const settings = { ...saved, merge: { ...saved.merge, enabled: true, channels: { ...channels } } };
    await setLang(settings.language || 'he', settings.customCategories);
    const out = await readOut();
    const self = await getDeviceId();
    const former = new Set((await getMeta()).ancestors || []);
    const states = {};
    const found = new Map();                 // device -> its newest readable manifest, or why there is none
    const superseded = new Set();
    for (const id of enabledChannels(settings)) {
      try {
        const channel = await CHANNELS[id].open(settings);
        const ctx = await context(settings, out, channel, true);
        const names = await channel.list();
        states[id] = { ok: true };
        for (const parsed of names.map(parseName)) {
          if (parsed?.part !== 'manifest' || parsed.device === self || former.has(parsed.device)) continue;
          const { device } = parsed;
          if (found.size >= MAX_MANIFESTS && !found.has(device)) continue;
          try {
            const manifest = await ctx.read(fileName(device, 'manifest'), device, 'manifest');
            for (const old of manifest.ancestors) superseded.add(old);
            if (!(found.get(device)?.manifest?.seq >= manifest.seq)) found.set(device, { ctx, manifest });
          } catch (e) {
            if (!found.has(device)) found.set(device, { error: e.code || 'BAD_FILE' });
          }
        }
      } catch (e) {
        states[id] = { ok: false, error: e.code || 'FAILED', message: errorText(e) };
      }
    }

    const known = (await getMergeState()).peers;
    const peers = [];
    const conflicts = new Map();
    const tagsCombined = new Set();
    const tagsAdded = new Set();
    for (const [device, { ctx, manifest, error = '' }] of found) {
      if (superseded.has(device) || manifest?.removed) continue;
      const row = {
        id: device, name: manifest?.device.name || `Device ${device.slice(0, 4)}`,
        state: Object.hasOwn(known, device) ? known[device].state : 'new',
        days: 0, from: '', to: '', seconds: 0, sharedRecords: 0, error,
      };
      if (manifest) {
        try {
          const { view, ...numbers } = await describePeer(ctx, device, manifest);
          Object.assign(row, numbers);
          for (const [domain, theirs] of Object.entries(view?.categoryMap || {})) {
            const mine = Object.hasOwn(settings.categoryMap, domain) ? settings.categoryMap[domain] : '';
            if (mine && mine !== theirs) conflicts.set(domain, { domain, mine, theirs, theirsName: view?.customCategories[theirs]?.name || '' });
          }
          for (const [name, domains] of Object.entries(view?.tags || {})) {
            if (!Object.hasOwn(settings.tags, name)) tagsAdded.add(name);
            else if ([...settings.tags[name]].sort().join() !== [...domains].sort().join()) tagsCombined.add(name);
          }
        } catch (e) {
          row.error = e.code || 'FAILED';
        }
      }
      peers.push(row);
    }
    peers.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return {
      channels: states, peers,
      categoryConflicts: [...conflicts.values()].sort((a, b) => a.domain.localeCompare(b.domain)),
      tagsCombined: [...tagsCombined].sort(), tagsAdded: [...tagsAdded].sort(),
    };
  });
}

// ---- leaving ----
/**
 * Delete this device's files from these channels; other devices' files are never touched. With
 * `goodbye` a manifest stays behind that says it stopped publishing, so the others keep the history
 * they have and stop expecting more.
 */
async function withdraw(settings, ids, { goodbye }) {
  const out = await readOut();
  const results = {};
  for (const id of ids) {
    try {
      const channel = await CHANNELS[id].open(settings);
      const ctx = await context(settings, out, channel, true);
      const names = await channel.list();
      const manifestName = fileName(ctx.self, 'manifest');
      let seq = channelState(out, id).manifestSeq || 0;
      if (goodbye) {
        seq = out.lastSeq = Math.max(Date.now(), out.lastSeq + 1);
        const writer = crypto.randomUUID();
        out.writers = [...out.writers, writer].slice(-KEPT_WRITERS);
        await saveOut(out);
        const device = { id: ctx.self, name: settings.merge.deviceName || `Device ${ctx.self.slice(0, 4)}` };
        await channel.write(manifestName, await encodeFile({
          kind: 'tt-merge', fmt: FORMAT, part: 'manifest', device, seq, writer, removed: true,
          coverageFrom: '', ancestors: (await getMeta()).ancestors || [], files: {}, days: {},
        }, ctx.cipher));
      } else if (names.includes(manifestName)) {
        await channel.remove(manifestName);       // first, so nobody reads a list of files that are going
      }
      for (const name of names) {
        const parsed = parseName(name);
        if (parsed?.device === ctx.self && parsed.part !== 'manifest') await channel.remove(name);
      }
      out.channels[id] = { manifestSeq: seq };
      results[id] = { ok: true };
    } catch (e) {
      results[id] = { ok: false, error: e.code || 'FAILED', message: errorText(e) };
    }
    await saveOut(out);
  }
  return results;
}

const allOk = (results) => Object.values(results).every((r) => r.ok);

/** Take this device's files off every channel, leaving a goodbye. */
export function unpublish() {
  return exclusive(async () => {
    const settings = await getSettings();
    await setLang(settings.language || 'he', settings.customCategories);
    return withdraw(settings, enabledChannels(settings), { goodbye: true });
  });
}

/**
 * Switch device sync off: withdraw from every channel and, unless the others' history is to be kept,
 * delete what was cached of it. All in one turn, so a scheduled sync can't publish again in between.
 * @param {{ keepOthers?: boolean, force?: boolean }} [options]  force: switch off although a channel
 *   could not be reached (this device's files stay there)
 * @returns {Promise<{ ok: boolean, disconnected: boolean, channels: Record<string, any> }>}
 */
export function disconnect({ keepOthers = true, force = false } = {}) {
  return exclusive(async () => {
    const settings = await getSettings();
    await setLang(settings.language || 'he', settings.customCategories);
    const channels = await withdraw(settings, enabledChannels(settings), { goodbye: true });
    const ok = allOk(channels);
    if (!ok && !force) return { ok, disconnected: false, channels };
    for (const [id, peer] of Object.entries((await getMergeState()).peers)) {
      if (peer.state === 'ignored') continue;                  // stays ignored if sync is switched on again
      if (!keepOthers) await forgetPeer(id);
      else if (peer.state === 'active') await setPeerState(id, 'archived', { resumable: true });
    }
    await saveSettings({ merge: { enabled: false } });
    return { ok, disconnected: true, channels };
  });
}

/** Stop using one channel. While others remain, this device is still publishing, so it says no goodbye. */
export function leaveChannel(id, { force = false } = {}) {
  return exclusive(async () => {
    const settings = await getSettings();
    await setLang(settings.language || 'he', settings.customCategories);
    const last = !enabledChannels(settings).some((other) => other !== id);
    const channels = settings.merge.enabled ? await withdraw(settings, [id], { goodbye: last }) : {};
    const ok = allOk(channels);
    if (!ok && !force) return { ok, left: false, channels };
    await saveSettings({ merge: { channels: { [id]: false } } });
    return { ok, left: true, channels };
  });
}

/** What the Devices screen shows. */
export async function syncStatus() {
  const settings = await getSettings();
  const out = await readOut();
  const merge = await getMergeState();
  const channels = {};
  for (const id of enabledChannels(settings)) {
    const { lastOk = 0, error = '', message = '', peerErrors = {}, strays = 0 } = out.channels[id] || {};
    channels[id] = { lastOk, error, message, peerErrors, strays };
  }
  const peers = Object.entries(merge.peers).map(([id, peer]) => {
    const keys = Object.keys(merge.remoteIndex).filter((key) => merge.remoteIndex[key].includes(id)).sort();
    return { id, name: peer.name, state: peer.state, days: keys.length, from: keys[0] || '', to: keys[keys.length - 1] || '', lastData: peer.lastData || 0 };
  });
  return { enabled: settings.merge.enabled, deviceId: await getDeviceId(), deviceName: settings.merge.deviceName, lastRun: out.lastRun, channels, peers };
}
