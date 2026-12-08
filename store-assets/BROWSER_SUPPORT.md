# Browser support

| Browser | Status | Effort |
|---------|--------|--------|
| **Chrome** (≥ 111) | ✅ Supported and tested (unit, integration and Puppeteer E2E against Chrome for Testing) | — |
| **Microsoft Edge** | 🟡 Expected to work unchanged — **not tested** | Submit the same zip to Edge Add-ons |
| **Firefox** (≥ 140, desktop) | 🟡 Main flows checked in Firefox 156 (headless, Windows) — **not yet used by hand** | See below |
| Safari | ⚪ Out of scope (needs an Xcode wrapper app and an Apple developer account) | — |

Only Chrome is verified. Everything below for other browsers is reasoned from the
manifest and the `chrome.*` APIs the extension uses, **not from running it there** —
treat it as a plan, and test before promising anything.

## Edge

Edge is Chromium, runs Manifest V3 and implements every API TimeTrack uses
(`storage`, `tabs`, `idle`, `alarms`, `notifications`, `commands`). The Chrome zip
should install as-is (`edge://extensions` → Developer mode → Load unpacked).

To publish: Microsoft Partner Center → Edge Add-ons (free, no registration fee),
upload `dist/timetrack-v<version>.zip`, reuse the store text and screenshots from
[`STORE_LISTING.md`](STORE_LISTING.md).

Things to check on a real Edge before submitting:

- **Cloud backup** uses `chrome.storage.sync`; in Edge this syncs through the Microsoft
  account and is quota-limited in the same way, but verify the 8 KB/item and ~100 KB
  limits actually match (the chunking is sized for Chrome's).
- **Real site icons** (optional `favicon` permission and the `_favicon/` URL) is a Chrome
  feature; confirm it, or hide the toggle, in Edge.
- The `commands` default shortcuts (`Alt+Shift+T/F/D`) may collide with Edge's own.

The E2E harness could target Edge by pointing Puppeteer's `executablePath` at it, but
extension loading flags differ between builds; not done.

## Firefox

`node dist/build-firefox.mjs` (or `pnpm build:firefox` in `dist/`) makes `dist/timetrack-firefox-v<version>.zip`
from the same `extension/` folder. Its main flows were checked on 2026-11-29 in a real Firefox 156.0.1 (headless,
Windows, a throwaway profile, synthetic data); `dist/tests/firefox.test.js` covers the differences with stand-in
APIs. Nobody has used it by hand yet.

### What the build changes

| Change | Why |
|--------|-----|
| `background.scripts` (an event page) instead of `service_worker` | Firefox has no extension service worker |
| `browser_specific_settings.gecko`: id `timetrack@drummingbird1.github.io`, minimum Firefox 140 | required by addons.mozilla.org and by `storage.sync`; 140 has the built-in data consent |
| `data_collection_permissions`: required `none`; optional `browsingActivity`, `authenticationInfo` | see below |
| no `favicon` permission, no `use_dynamic_url`, no `minimum_chrome_version` | Chrome only. Without `use_dynamic_url` the block page has a stable address per profile |
| a few UI strings reworded (`dist/firefox-strings.json`) | "Google Sync" is Firefox Sync there |

Android is not declared and not supported.

### What the extension does differently (feature checks, no browser detection)

- **Data consent** (`src/lib/dataConsent.js`). Nothing goes to browser sync, a WebDAV server or a custom
  endpoint until the user allows `browsingActivity` (and `authenticationInfo` when a user name or token goes
  with it). A button in the backup and sync panels opens Firefox's prompt; the background page only checks.
  It is checked at the three places data leaves: `backup/request.js`, `backupToSync` and `openGoogleSync`.
  In Chrome the check does nothing.
- **No folder picker** (`showDirectoryPicker`): folder backup, the scheduled report and folder sync are not
  shown. The report can still be downloaded by hand.
- **No notification buttons:** Firefox has `notifications.onButtonClicked` but **refuses a notification that has
  `buttons`** (a type error), so limit notifications are retried without them. There is no "snooze 1h".
- **No local site-icon API:** the "Real site icons" switch is hidden; letter avatars are used.

### Checked in Firefox 156.0.1

- Installs as a temporary add-on; the welcome tab opens; the three keyboard shortcuts are registered; no
  extension errors in the browser log during the runs.
- Time is counted. With the event page's idle timeout shortened to 5 s, it was stopped and woken repeatedly over
  155 s on one page, and exactly 155 s were recorded; a later tab change was counted too.
- The four dashboard tabs render with 338 days of synthetic data, without page errors or raw string keys; folder
  rows are hidden. Focus mode redirects a blocked tab to the block page.
- A limit notification: refused with the button, accepted without it.
- Consent: before it, backup and sync preview fail with the consent message and the test server receives **no**
  request. Firefox's prompt says the extension wants to collect "browsing activity, authentication information"
  (Allow / Deny). Deny grants nothing; Allow grants both and hides the row. After
  `permissions.remove` nothing is sent again.
- Against a local HTTPS WebDAV test server (self-signed, certificate errors ignored): backup, listing and reading
  a version; without CORS a clear failure, then success after the "Allow access to this server" prompt.
- Firefox Sync's storage: plain and encrypted backups fit (342 and 340 of 346 days), the plain one reads back with
  a matching checksum. Device sync over WebDAV and browser sync, then disconnect, which left only the goodbye file.

The prompts were answered through Firefox's own notification callbacks, because a headless window does not draw
the panel. The runs used Marionette: Puppeteer's WebDriver BiDi refuses to open `moz-extension://` pages.

### Not checked

- Anything by hand: the toolbar popup as a popup, how the prompts and notifications look, shortcuts being pressed.
- Firefox 140–155, Linux, macOS; idle or a locked computer; a real browser restart; an update of the add-on.
- Syncing between two computers with a Mozilla account (only local `storage.sync`), a real WebDAV product, a
  custom endpoint.
- Removing the permission in the add-on manager (tested through the API only).
- The E2E suite runs only in Chrome.

`addons-linter` 10.16.0: 0 errors, 48 warnings: 47 "unsafe assignment to innerHTML" (stored strings are escaped
with `utils.esc()`, see `AGENTS.md`) and 1 about a manifest key and Firefox for Android, which isn't targeted.

## Recommendation

Chrome and Edge share one zip. Before submitting the Firefox package, use it by hand once: the popup, a prompt, a notification.
