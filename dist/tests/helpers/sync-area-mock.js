// chrome.storage.sync with Google's real limits, measured as Chrome measures them: the UTF-8 bytes of
// each key plus its JSON-encoded value, per item and in total, the number of items, and how many write
// operations a minute allows. Install the same area in two fake browsers to play two signed-in devices.

export const SYNC_LIMITS = { perItem: 8192, total: 102400, items: 512, writesPerMinute: 120 };

const utf8 = new TextEncoder();
export const storedBytes = (key, value) => utf8.encode(key).length + utf8.encode(JSON.stringify(value)).length;

export function makeSyncArea({ now = () => Date.now() } = {}) {
  const store = new Map();
  let writes = [];
  const countWrite = () => {
    const cutoff = now() - 60_000;
    writes = writes.filter((at) => at > cutoff);
    if (writes.length >= SYNC_LIMITS.writesPerMinute) throw new Error('This request exceeds the MAX_WRITE_OPERATIONS_PER_MINUTE quota.');
    writes.push(now());
  };
  const area = {
    _store: store,
    async get(keys) {
      if (keys == null) { const o = {}; for (const [k, v] of store) o[k] = structuredClone(v); return o; }
      const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const o = {};
      for (const k of list) if (store.has(k)) o[k] = structuredClone(store.get(k));
      return o;
    },
    async set(obj) {
      countWrite();
      const next = new Map(store);
      for (const [k, v] of Object.entries(obj)) {
        if (storedBytes(k, v) > SYNC_LIMITS.perItem) throw new Error(`QUOTA_BYTES_PER_ITEM quota exceeded ("${k}": ${storedBytes(k, v)} bytes)`);
        next.set(k, structuredClone(v));
      }
      if (next.size > SYNC_LIMITS.items) throw new Error('MAX_ITEMS quota exceeded');
      let total = 0;
      for (const [k, v] of next) total += storedBytes(k, v);
      if (total > SYNC_LIMITS.total) throw new Error(`QUOTA_BYTES quota exceeded (${total} bytes)`);
      for (const [k, v] of next) store.set(k, v);                 // all or nothing
    },
    async remove(keys) { countWrite(); for (const k of (Array.isArray(keys) ? keys : [keys])) store.delete(k); },
    async getBytesInUse(keys) {
      let total = 0;
      for (const [k, v] of store) if (keys == null || [].concat(keys).includes(k)) total += storedBytes(k, v);
      return total;
    },
    async clear() { store.clear(); },
  };
  return area;
}
