# Browser support

| Browser | Status | Effort |
|---------|--------|--------|
| **Chrome** (≥ 111) | ✅ Supported and tested (unit, integration and Puppeteer E2E against Chrome for Testing) | — |
| **Microsoft Edge** | 🟡 Expected to work unchanged — **not tested** | Submit the same zip to Edge Add-ons |
| **Firefox** (≥ 140, desktop) | 🟠 A package builds — **not run in a real Firefox** | See the checklist below |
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
from the same `extension/` folder. **It has not been run in a real Firefox yet.** What is known comes from
Mozilla's documentation (read on 2026-11-29), from unit tests with stand-in APIs (`dist/tests/firefox.test.js`)
and from the code.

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
- **No notification buttons:** no "snooze 1h"; notifications carry only the four basic fields.
- **No local site-icon API:** the "Real site icons" switch is hidden; letter avatars are used.

### To check in a real Firefox before submitting

1. It installs (`about:debugging` → This Firefox → Load Temporary Add-on) with no manifest warnings.
2. The background page starts without errors, and time is counted, also after the event page was stopped
   and woken (the segment-cap invariant in `AGENTS.md`) and after the computer was idle or locked.
3. Popup, every dashboard tab, charts, export and import, focus-mode blocking, keyboard shortcuts.
4. The consent button shows Firefox's prompt; before it nothing is sent, after it backup and sync work;
   removing the permission in the add-on manager stops sending.
5. Limit notifications appear.
6. Firefox Sync: the 8 KB per item and ~100 KB limits hold (the chunking is sized for Chrome's).
7. `addons-linter` (`web-ext lint`) reports no errors.

The E2E suite runs only in Chrome; running it in Firefox needs its own launch path.

## Recommendation

Chrome and Edge share one zip. Submit the Firefox package only after the list above has been checked.
