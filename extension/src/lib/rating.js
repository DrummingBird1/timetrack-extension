// One request for a rating, in the popup. Pure (no chrome, no DOM): when to ask, and where the link goes.
// Nothing is sent: the button opens the store's own page, and either answer ends it for good.

const DAY_MS = 86_400_000;
const AFTER_DAYS = 14;                          // since the install
const DAYS_USED = 7;                            // and really used

/** The store page of this install, or '' where it isn't known (an unpacked copy, another store). */
export function ratingUrl({ id, manifest }) {
  if (id === 'icdbdpbaikdclkmichehckncihdgaofp') return `https://chromewebstore.google.com/detail/${id}/reviews`;
  if (manifest?.browser_specific_settings?.gecko) return 'https://addons.mozilla.org/firefox/addon/timetrack-browsing-time/';
  return '';
}

/**
 * @param {{ meta: { installedAt?: number, demoDays?: string[], ratingAnswered?: number }, index: string[], url: string, now?: number }} facts
 */
export function shouldAskRating({ meta, index, url, now = Date.now() }) {
  if (!url || meta.ratingAnswered || !meta.installedAt || now - meta.installedAt < AFTER_DAYS * DAY_MS) return false;
  const demo = new Set(meta.demoDays || []);
  return index.filter((key) => !demo.has(key)).length >= DAYS_USED;
}
