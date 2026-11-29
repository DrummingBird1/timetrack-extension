// What this browser can do. Feature checks only, never the browser's name.

/** Can the user pick a folder (folder backup, scheduled report, folder sync)? Not in Firefox. */
export const canPickFolder = () => typeof /** @type {any} */ (globalThis).showDirectoryPicker === 'function';

/** Does this package have Chrome's local site-icon API? The Firefox manifest has no `favicon` permission. */
export const hasFaviconApi = () => !!chrome.runtime.getManifest?.()?.optional_permissions?.includes('favicon');
