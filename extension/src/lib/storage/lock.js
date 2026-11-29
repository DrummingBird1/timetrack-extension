// One lock for every write to tracking data: days, the index, meta, session and focus logs.
// Part of the persistence layer; import from ../storage.js (the facade).
//
// The worker commits time while the dashboard merges, imports or deletes. Each of those reads,
// changes and writes back, so without a lock the later write silently undoes the earlier one.
//
// Rules: the lock is not re-entrant. A public function takes it; code that already holds it calls
// the *Unlocked variant. Order: this lock may take the settings lock inside it, never the reverse.

let chain = /** @type {Promise<any>} */ (Promise.resolve());

/**
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
export function withDataLock(fn) {
  // The in-context chain orders writes inside one page or the worker; the Web Lock (when the
  // runtime has one) orders them across the worker, popup and dashboard, which share storage.
  const locked = () => (typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('ttt_data_write', fn)
    : fn());
  const run = chain.then(locked);
  chain = run.catch(() => {});
  return run;
}
