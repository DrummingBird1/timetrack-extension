# Firefox Add-ons (addons.mozilla.org) — listing texts

For TimeTrack 3.0.0. What was and wasn't checked in a real Firefox is in
[`BROWSER_SUPPORT.md`](BROWSER_SUPPORT.md). The package is `dist/timetrack-firefox-v3.0.0.zip` (`node dist/build-firefox.mjs`).
Name and summary come from the package (`_locales`). The texts below are English only; the Chrome
descriptions in `listing-text/` name folders and Google sync, so don't paste them here.

- **Add-on ID:** `timetrack@drummingbird1.github.io`
- **Compatibility:** Firefox 140 or later, desktop only (leave Android off).
- **Homepage / support:** https://github.com/DrummingBird1/timetrack-extension
- **Privacy policy:** AMO asks for the text itself; use the section below.

## Description

> TimeTrack shows where your time really goes — privacy-first and local-first. Everything stays on your device; nothing is sent anywhere unless you turn on a backup, or sync between your own computers, and allow it in Firefox.
>
> ■ TRACKING & INSIGHTS
> • Time you can trust: the site in front of you counts while you use it, and also while you watch or listen without touching anything. A locked screen and a sleeping computer don't count
> • Every total shows how it was counted: active, watching or unsure
> • Smart categories for hundreds of popular sites, all editable, categories of your own, and a 0–100 focus score with a weekly trend
> • A year view by month, a map of the last 12 months, and deleting one site's history with Undo
> • Weekday × hour heatmap, plain-language insights and a comparison of any two date ranges
> • Per-site drill-down with daily and hourly timelines, and an optional visit log
> • Search, pin, merge, categorize, limit or untrack many sites at once
>
> ■ GOALS & FOCUS
> • Daily and weekly goals, per-site limits, daily limits for your tags, and weekly budgets for categories and tags, with 80% and 100% alerts
> • Choose what a limit does: only notify, or close the site until it resets, with a few "5 more minutes" a day if you allow them
> • Blocked hours for sites, categories or tags, and an optional rule lock: loosening a rule waits 10 minutes, an hour or until tomorrow. You can always remove the extension
> • Focus mode (Pomodoro): block distracting sites or allow only what you need; schedules, strict mode and a 10-minute pass
>
> ■ MAKE IT YOURS
> • Tags, a command palette (Ctrl/Cmd+K), achievements, and downloadable HTML summary reports
>
> ■ YOUR COMPUTERS TOGETHER
> • Optional sync between your own computers, off by default, through your WebDAV server or Firefox Sync
> • Limits, budgets and goals count the total; history two computers share is counted once
> • Firefox Sync has little room: only recent days are synced there, and the cloud backup then keeps less
>
> ■ BACKUP & YOUR DATA
> • Scheduled backup to Firefox Sync, your own HTTPS server or a WebDAV server with version history, with optional AES-256 encryption
> • Verify and preview backups, undo a replace, import history files from other trackers (common JSON and CSV layouts), export JSON or CSV any time
>
> ■ PRIVATE BY DESIGN
> • No account, no analytics, no remote code, no third-party trackers; site icons are generated locally
> • No required access to any website; access to your own backup server is optional
>
> ■ FOR EVERYONE
> • Six languages (Hebrew, English, Arabic, Russian, Spanish, French), right-to-left support, light and dark themes, keyboard and screen-reader accessibility
> • Built with the help of AI and reviewed by the developer

## Data collection (declared in the manifest)

Required: **none**. Optional, asked for with Firefox's own prompt only after the user has set up a backup or
sync that sends them:

| Type | What and when |
|------|---------------|
| `browsingActivity` | Domains with active time and visit counts (and the optional visit log in file-like backups), sent only to the destination the user set up: Firefox Sync, their WebDAV server or their HTTPS endpoint. |
| `authenticationInfo` | The WebDAV user name and password, or the endpoint token, that the user typed, sent only to that server to sign in. |

Nothing is sent to the developer or to anyone else.

## Privacy policy

> TimeTrack stores your browsing time (domains, time and how it was counted, visit counts, times of day, the site being counted now, your settings and blocking rules, tags, categories and focus history) on your device. It does not collect full addresses, page content, keystrokes or location. The developer runs no server and receives nothing; there is no analytics, advertising or remote code.
>
> Data leaves your device only if you set up a backup or sync between your own computers, and allow it in Firefox's consent prompt: to Firefox Sync, to a WebDAV server you enter, or to an HTTPS endpoint you enter. A user name, password or token you type for your server is sent only to that server. You can encrypt backups and sync with a passphrase (AES-256) before they leave; without encryption, whoever can read the destination can read the sites and times, and even with it file names, sizes and times stay visible. The passphrase is never sent.
>
> You can withdraw the permission at any time in Firefox's add-on manager, which stops further sending; it does not delete what was already written to your destination. Disconnecting device sync, while the permission is still given, deletes this computer's sync files there (a small file with its ID and name saying it stopped remains). Backup files stay until you delete them. You can export or delete your local data in Settings; uninstalling deletes it.
>
> Full policy: https://drummingbird1.github.io/timetrack-extension/ (written for the Chrome version: it names Google sync and local folders). Contact: https://github.com/DrummingBird1/timetrack-extension/issues

## Permissions (for the reviewer)

| Permission | Why |
|------------|-----|
| `tabs` | The domain of the active tab, to attribute time. No content scripts, no page content. |
| `storage`, `unlimitedStorage` | Records and settings, kept locally. |
| `idle` | Tell whether the user is at the computer, so that absence and a locked screen are not counted. |
| `alarms` | Commit time periodically; close a site when a limit runs out; scheduled focus, backup and sync. |
| `notifications` | Limit alerts and the optional weekly summary. |
| `https://*/*` (optional) | The address of the user's own backup server is only known once typed. Asked for from a button in Settings, for that one host. |

## Notes to the reviewer

> No bundler, no minification, no dependencies. The files are the ones in the repository's `extension/` folder, except that `dist/build-firefox.mjs` rewrites `manifest.json` and replaces the strings listed in `dist/firefox-strings.json` in the locale files. `src/lib/psl.js` is the Public Suffix List, generated by `dist/tools/build-psl.mjs`. To test sending: Settings → Cloud backup, enable sync or enter a server, press "Allow sending", then "Back up now".
