// How chrome.storage.sync (about 100 KB for everything) is divided between the cloud backup and
// device sync. Used by both, so it lives outside either layer.

export const SYNC_DEVICE_PREFIX = 'ttm1_';                // device-sync items
export const SYNC_DEVICE_RESERVE = 48 * 1024;             // set aside for device sync while it uses this channel
export const SYNC_SHARE_DEVICES = 4;                      // up to this many devices get a full share each
export const SYNC_ITEM_BYTES = 8000;                      // per item (Chrome's limit is 8,192)

const utf8 = new TextEncoder();
/** The size Chrome counts for an item: UTF-8 bytes of the key and of the JSON-encoded value. */
export const storedSize = (key, value) => utf8.encode(key).length + utf8.encode(JSON.stringify(value)).length;
const isHighSurrogate = (code) => code >= 0xD800 && code <= 0xDBFF;

/**
 * Split `str` into pieces whose stored size fits one item. A serialized JSON string is full of `"`,
 * which costs two bytes once encoded again, so pieces are measured, not counted.
 * @param {(index: number) => string} keyFor
 */
export function chunkForSync(str, keyFor, limit = SYNC_ITEM_BYTES) {
  const chunks = [];
  let pos = 0;
  while (pos < str.length) {
    const key = keyFor(chunks.length);
    let lo = 1;
    let hi = Math.min(str.length - pos, limit);
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (storedSize(key, str.slice(pos, pos + mid)) <= limit) lo = mid; else hi = mid - 1;
    }
    let next = pos + lo;
    if (next < str.length && isHighSurrogate(str.charCodeAt(next - 1))) next--;   // never split a surrogate pair
    if (next <= pos) next = pos + 2;
    chunks.push(str.slice(pos, next));
    pos = next;
  }
  return chunks;
}
