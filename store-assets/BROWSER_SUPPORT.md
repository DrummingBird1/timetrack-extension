# Browser support

| Browser | Status | Effort |
|---------|--------|--------|
| **Chrome** (≥ 120) | ✅ Supported and tested (unit, integration and Puppeteer E2E against Chrome for Testing) | — |
| **Microsoft Edge** | ✅ The E2E suite passes in real Edge (3.0.0, Windows, headless) — not yet used by hand | Submit the same zip to Edge Add-ons |
| **Firefox** (≥ 140, desktop) | 🟡 On addons.mozilla.org since 2026-12-05 (2.1.0). 3.0.0: main flows checked in Firefox 153 (headless, Windows) | See below |
| Safari | ⚪ Out of scope (needs an Xcode wrapper app and an Apple developer account) | — |

Chrome is where development and most testing happen. What was and wasn't checked elsewhere is listed below.

## Edge

Edge is Chromium and runs the Chrome package unchanged. On 2026-12-16 the E2E suite ran in the installed Edge
(`TT_BROWSER=<path to msedge.exe> pnpm test:e2e`): counting, watching, closing the browser, blocking, focus, device
sync, backup quotas and accessibility. The accuracy test recorded 75.1 of 75.1 seconds. A few tests failed in the
full run and passed when their file was repeated: Edge keeps profile files open for a moment after closing, and
one test saved its settings before the install step had finished (the launcher now waits for it).

To publish: Microsoft Partner Center → Edge Add-ons (free, no registration fee),
upload `dist/chrome/timetrack-v<version>.zip`, reuse the store text and screenshots from
[`STORE_LISTING.md`](STORE_LISTING.md).

Things to check on a real Edge before submitting:

- **Cloud backup** syncs through the Microsoft account there. The quotas matched Chrome's in the tests; delivery
  to a second computer was not checked.
- **Real site icons** (optional `favicon` permission) by eye.
- The default shortcuts (`Alt+Shift+T/F/D`) may collide with Edge's own.

## Firefox

`node dev/build-firefox.mjs` (or `pnpm build:firefox` in `dev/`) makes `dist/firefox/timetrack-firefox-v<version>.zip`
from the same `extension/` folder. Its main flows were checked on 2026-11-29 in a real Firefox 156.0.1 (headless,
Windows, a throwaway profile, synthetic data); `dev/tests/firefox.test.js` covers the differences with stand-in
APIs. 3.0.0 was checked again on 2026-12-16 (below).

### What the build changes

| Change | Why |
|--------|-----|
| `background.scripts` (an event page) instead of `service_worker` | Firefox has no extension service worker |
| `browser_specific_settings.gecko`: id `timetrack@drummingbird1.github.io`, minimum Firefox 140 | required by addons.mozilla.org and by `storage.sync`; 140 has the built-in data consent |
| `data_collection_permissions`: required `none`; optional `browsingActivity`, `authenticationInfo` | see below |
| no `favicon` permission, no `use_dynamic_url`, no `minimum_chrome_version` | Chrome only. Without `use_dynamic_url` the block page has a stable address per profile |
| a few UI strings reworded (`dev/firefox-strings.json`) | "Google Sync" is Firefox Sync there |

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

### 3.0.0, checked in Firefox 153 (the build Playwright ships; headless, Windows)

`node dev/tools/firefox-check.mjs` repeats all of this: updating from 2.1.1 keeps history, limits and tags; 75.0 s on a
page with sound were recorded as 75.0; counting goes on after the event page is stopped; a limit and blocked hours
close a site, and "5 more minutes" opens it; every tab, the year view and the popup open; no extension errors.
The computer was in use, so most of that time was "active"; a page watched with nobody there was checked in Chrome and Edge only.

### Not checked

- Anything by hand: the toolbar popup as a popup, how the prompts and notifications look, shortcuts being pressed.
- Firefox 140–155, Linux, macOS; idle or a locked computer; a real browser restart; an update through addons.mozilla.org.
- Syncing between two computers with a Mozilla account (only local `storage.sync`), a real WebDAV product, a
  custom endpoint.
- Removing the permission in the add-on manager (tested through the API only).
- The E2E suite does not run in Firefox.

`addons-linter` (a dev dependency in `dev/`; `pnpm exec addons-linter timetrack-firefox-v<version>.zip`) 10.18.0 on 3.0.0:
0 errors, 57 warnings, all "unsafe assignment to innerHTML": stored strings are escaped with `utils.esc()` (see
`AGENTS.md`, and the hostile-strings tests in `safety.e2e.mjs`). The manifest sets the Firefox for Android minimum to
142, which `data_collection_permissions` needs there.

## Recommendation

Chrome and Edge share one zip. Before submitting a package, use it by hand once in that browser: the popup, a
limit that closes a site, a notification and, in Firefox, the consent prompt.
