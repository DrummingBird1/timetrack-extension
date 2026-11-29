// The Google Sync channel: the same "files" as the other channels, each cut into storage.sync items
// (`ttm1_<device>_<part>_<n>`; item 0 starts with the number of items). Room is small and shared, so
// the engine publishes only the newest days that fit this device's share, without per-site hourly
// detail, and not more than every ten minutes. Items reach another device one at a time: a file with
// a piece missing or out of date fails its checksum and is read at a later sync.

import { SYNC_DEVICE_PREFIX, SYNC_DEVICE_RESERVE, SYNC_ITEM_BYTES, SYNC_SHARE_DEVICES, chunkForSync, storedSize } from '../syncQuota.js';
import { fileName, parseName } from './format.js';
import { assertDataConsent } from '../dataConsent.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
const ITEM = new RegExp(`^${SYNC_DEVICE_PREFIX}([A-Za-z0-9-]+)_(manifest|shared|\\d{4}-\\d{2})_(\\d+)$`);

const stemOf = (name) => {
  const { device, part } = /** @type {{ device: string, part: string }} */ (parseName(name));
  return `${SYNC_DEVICE_PREFIX}${device}_${part}_`;
};

/** The items a file becomes. A few bytes of the first are left for the count it starts with. */
function itemsFor(name, text) {
  const stem = stemOf(name);
  const chunks = chunkForSync(text, (i) => `${stem}${i}`, SYNC_ITEM_BYTES - 16);
  return Object.fromEntries(chunks.map((chunk, i) => [`${stem}${i}`, i === 0 ? `${chunks.length}:${chunk}` : chunk]));
}

const keysOf = async (name) => {
  const stem = stemOf(name);
  return Object.keys(await chrome.storage.sync.get(null)).filter((k) => k.startsWith(stem) && /^\d+$/.test(k.slice(stem.length)));
};

/** @returns {Promise<import('./channels.js').Channel>} */
export async function openGoogleSync() {
  await assertDataConsent(['browsingActivity']);
  return {
    compact: true,                       // totals, visits and the day's hours; no per-site hours
    minPublishMs: 10 * 60 * 1000,        // far under Chrome's limit of 1,800 writes an hour

    /** This device's share of the reserved room, counting every device that has anything there. */
    async budget(self, names) {
      const devices = new Set([self, ...names.map((n) => parseName(n)?.device).filter(Boolean)]);
      return Math.floor(SYNC_DEVICE_RESERVE / Math.max(SYNC_SHARE_DEVICES, devices.size));
    },
    size: (name, text) => Object.entries(itemsFor(name, text)).reduce((sum, [k, v]) => sum + storedSize(k, v), 0),

    async list() {
      const keys = Object.keys(await chrome.storage.sync.get(null));
      return keys.map((k) => ITEM.exec(k)).filter((m) => m && m[3] === '0').map((m) => fileName(m[1], m[2]));
    },
    async read(name) {
      const stem = stemOf(name);
      const first = (await chrome.storage.sync.get(`${stem}0`))[`${stem}0`];
      const header = /^(\d{1,3}):/.exec(first || '');
      if (!header) throw fail('HASH_MISMATCH', `${name} has not fully arrived`);
      const rest = Array.from({ length: Number(header[1]) - 1 }, (_, i) => `${stem}${i + 1}`);
      const items = rest.length ? await chrome.storage.sync.get(rest) : {};
      if (rest.some((k) => typeof items[k] !== 'string')) throw fail('HASH_MISMATCH', `${name} has not fully arrived`);
      return first.slice(header[0].length) + rest.map((k) => items[k]).join('');
    },
    async write(name, text) {
      const items = itemsFor(name, text);
      const before = await keysOf(name);
      try {
        await chrome.storage.sync.set(items);          // all of it or none of it
      } catch (e) {
        if (/quota|MAX_ITEMS/i.test(String(e?.message))) throw fail('SYNC_NO_ROOM', e.message);
        throw e;
      }
      const stale = before.filter((k) => !(k in items));
      if (stale.length) await chrome.storage.sync.remove(stale);
    },
    async remove(name) {
      const keys = await keysOf(name);
      if (keys.length) await chrome.storage.sync.remove(keys);
    },
  };
}
