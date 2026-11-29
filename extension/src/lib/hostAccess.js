// Optional access to the one backup server the user configured (a WebDAV folder or a custom
// endpoint). Without it a request only works when the server allows cross-origin (CORS) requests;
// with it Chrome lets the extension talk to that host directly. It is asked for from a button in
// Settings, for that host only, and given back when no target uses the host any more.
// The service worker never asks.

/** "https://host/*" for an https address, else null. Ports are not part of a match pattern. */
export function originPattern(url) {
  try {
    const parsed = new URL(String(url || '').trim());
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.hostname.includes('*')) return null;
    return `https://${parsed.hostname}/*`;
  } catch {
    return null;
  }
}

/** true / false, or null when it can't be known (no permissions API, or not an https address). */
export async function hasHostAccess(url) {
  const pattern = originPattern(url);
  if (!pattern || !chrome.permissions?.contains) return null;
  try {
    return await chrome.permissions.contains({ origins: [pattern] });
  } catch {
    return null;
  }
}

/**
 * Ask Chrome to ask the user. Call it straight from a click, with nothing awaited before it:
 * Chrome only shows the prompt during a user gesture.
 */
export function requestHostAccess(url) {
  const pattern = originPattern(url);
  if (!pattern) return Promise.resolve(false);
  return chrome.permissions.request({ origins: [pattern] });
}

/** Give back access to hosts that neither WebDAV nor the custom endpoint points at any more. */
export async function releaseUnusedHostAccess(backup) {
  if (!chrome.permissions?.getAll) return;
  const needed = new Set([backup.davUrl, backup.endpointUrl].map(originPattern).filter(Boolean));
  const { origins = [] } = await chrome.permissions.getAll();
  const unused = origins.filter((origin) => /^https:\/\/[^/*]+\/\*$/.test(origin) && !needed.has(origin));
  for (const origin of unused) {
    await chrome.permissions.remove({ origins: [origin] }).catch(() => {});   // a required grant can't be removed
  }
}
