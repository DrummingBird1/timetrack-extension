# Changelog

All notable changes to TimeTrack are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/); this project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- The website has a Hebrew version (`he/`), its own privacy-policy and changelog pages built from the documents,
  real screenshots in every language, and links to the Solvaris page and to donations. It is built from `main`
  by the Pages workflow; the addresses the store listings use are unchanged.

### Changed

- Repository layout (for contributors; the extension is unchanged): the dev tooling moved from `dist/` to `dev/`,
  and `dist/` now holds only the packages to upload, one folder per browser (`dist/chrome/`, `dist/edge/`,
  `dist/firefox/`). Every asset stays in `store-assets/`; older packages and assets go to `archive/<version>/`.
- A uniform root (for contributors; the extension is unchanged): `dev/` is split into `scripts/` (build scripts and
  generators) and `tests/` (unit, integration, `e2e/`), with `package.json`, the lockfile and `tsconfig.json` at
  the root, so every command runs from there. Documents moved to `docs/` (translated READMEs in `docs/readme/`),
  the website source to `site/`, and `archive/` is no longer tracked in git.

## [3.0.0] - 2026-12-16

True Time: a new way of measuring that also counts watching, limits that can close a site, blocked hours,
categories of your own and a year at a glance. Your history is kept as it is; days recorded before this
version simply don't show how their time was counted. No new permissions.

### Added
- **Watching counts.** Video or sound in the window you are using is counted even when you don't touch the
  computer, up to 3 hours without any input (you can change that). Every total can show how it was counted:
  active, watching or unsure. "Strict counting" leaves the unsure part out of what you see and of limits.
- The popup says why counting is paused: the screen is locked, another window is in use, no input, and so on.
- **Limits that close a site.** Each limit can only notify, as before, or close the site until the limit
  resets, with "5 more minutes" a chosen number of times a day. **Blocked hours** close sites, categories or
  tags at set times, also past midnight. Sites can be marked as always open for the total daily limit.
- **Rule lock** (off by default). Loosening a rule waits 10 minutes, an hour or until tomorrow; tightening one is
  immediate, and a waiting change can be given up. It can't stop anyone from removing the extension.
- **Categories of your own**, with a name, colour and score; the score of any category or single site can be
  changed. A short list of sites without a category lets you sort them with a click or a number key.
- A one-year range, long ranges drawn by month, a map of the last 12 months, and deleting one site's history,
  with Undo while its card is open.
- Import of history files from other trackers in common JSON and CSV layouts, with a summary of the file
  before anything is added. These layouts were tested with made-up files; if yours is not read, please open an issue.
- Background listening can be recorded apart (off by default). It never enters totals, limits or the score.
- One request for a rating in the popup, after two weeks of use. Either answer ends it for good.
- **What's new after every update**, a patch too: a page in the extension shows what the version brought, in your
  language, with a link to the full history; the popup shows a short summary until you close it, then keeps a
  "What's new" link. The popup, Settings and that page link to the project's page on the Solvaris site and to
  Ko-fi, Buy Me a Coffee and Patreon: plain links, opened only when you click them. The new texts in Arabic,
  Russian, Spanish and French are machine translations.
- About 470 more sites in the built-in categories (1,033 in all), compiled by hand for this project.
- The Public Suffix List is refreshed (list version 2026-12-17), so newly added shared hosts are grouped correctly.

### Changed
- History is kept until you delete it. The old default deleted days after a year; if that default was never
  chosen by hand, it no longer applies. A period you choose is still respected.
- Time is saved every 30 seconds, so closing the browser loses little.
- A running focus session survives closing the browser and an update of the browser.
- "Keep counting while audio plays in the background" is gone: watching in the window in front always counts, and
  recording background listening starts off, because it covers every tab and not only the open one.
- Chrome 120 or later is needed (it was 111), because time is saved every 30 seconds.
- Comparison with the previous period appears only when there is history for all of it.

### Fixed
- Time watching a video without touching the mouse was not counted.
- Sleep, a closed browser and a computer clock that jumps are no longer counted as use. If you chose to delete old
  days after a period, nothing is deleted while the clock seems to have jumped ahead by more than five weeks.
- Going back and forth to the same site within half a minute is one visit, not several.

### Project
- The MIT license is now also a `LICENSE` file.

## [2.1.1] - 2026-12-14

### Added
- "More from Solvaris" link in the dashboard (under the version number; at the end of the page in a narrow
  window) and a "Support this project" panel in Settings with Ko-fi, Buy Me a Coffee and Patreon links.
  Plain links: no new permissions, nothing is loaded until you click.
- Firefox package (`dist/build-firefox.mjs`), its main flows checked in Firefox 156. In it, nothing is sent to a backup
  or sync destination until the user allows it in Firefox's own consent prompt, asked for from a button in
  Settings; folder features and real site icons, which Firefox lacks, are not shown; notifications have no
  snooze button; and "Google Sync" is called Firefox Sync. Chrome behaves as before.

## [2.1.0] — 2026-11-28

Your computers, together: optional sync between your own devices, through a place you choose, with
limits and goals that count the total. Alongside it, fixes for privacy, backup and restore problems
found in a review of 2.0, and a few small additions. Your tracked history is kept as it is.
**Upgrade soon if you use "never track", focus lists or site limits on google.com or another
multi-product site, or "Encrypt backup":** see the first fixes below. No new required permission; one
optional host permission, asked for only when you press its button.

### Added
- **Sync between your devices** (optional, off by default). Time, tags and categories from your computers are
  shown together, and limits, budgets and goals count the total. Sync goes through your own WebDAV folder, a
  folder that a service such as Dropbox or Drive keeps in step, or Google Sync (recent days only; the cloud
  backup then keeps about half as much). It follows backup encryption. Before connecting you see what each
  device brings and can leave one out; you can stop or remove a device, or disconnect, which deletes this
  computer's files from the channel. The popup and dashboard say when totals include other devices. Importing
  or restoring on a synced computer warns before anything would be counted twice.
- A daily time limit for a tag, with the same 80% warning, notification and snooze as the other limits.
- Tags can be edited and renamed; a rename keeps the tag's budget and limit, and an empty number field
  keeps its value (0 removes it).
- The popup shows how much of each limit and budget that applies right now is used, opens a site's details
  from its row, and can stop tracking a site, with Undo.
- "Show the welcome tour again" in Settings.
- "Allow access to this server" for a WebDAV folder or custom endpoint whose server does not allow CORS. The
  new host permission is optional: nothing is granted at install, Chrome asks only when you press the button,
  only for that one server, and the access is removed when you change or clear the address.

### Changed
- Data schema 5 keeps other devices' days apart from this device's own and adds them only when shown;
  file, folder and server backups carry them in a separate section. Days you tracked are not changed.
- The privacy policy describes sync between devices.
- Every restore is checked against the backup's checksum first (it now also covers sessions, focus history
  and settings). A damaged backup is restored only if you confirm.
- The cloud and server restore preview starts on "Merge" without settings; choosing "Replace" shows how many
  days of this device it would delete. "Replace" from a file or CSV asks for confirmation.
- Backup file names include seconds and a short install ID. Each install deletes only its own old files;
  files of other installs, and files named the old way, are never deleted automatically.
- WebDAV and folder backups have the same safeguard as Google sync: an automatic backup that lost most of
  its days is refused, and "Back up now" uploads it without deleting any older file.
- Internal: `backup.js` is split into one module per backup target under `src/lib/backup/`. No behaviour change.

### Fixed
- The messages that ask for folder access again now say to choose "Allow on every visit". With "this time"
  only, Chrome withdraws the access when the browser restarts and automatic folder backup stops until it is
  allowed again.
- Backup, decryption and file errors, heatmap tooltips and page titles that showed Hebrew or English in
  every language now follow the chosen language.
- A "never track", focus-list or daily-limit rule on a multi-product domain covers its products again:
  since 2.0 a rule on google.com no longer applied to Gmail or Docs, so they were recorded. A daily limit
  counts everything it covers. A rule on mail.google.com still covers only Gmail. Time already recorded
  is not removed.
- The snooze button on tag-budget notifications works.
- "Turn tracking on / off" in the command palette could not turn tracking off until Settings had been opened.
- An open dashboard now follows changes made in the popup, by shortcut or in another tab.
- Achievements are checked every hour, not only when Insights is opened, and all new ones are announced.
- One failing backup target no longer makes every target run again each hour, which pushed good versions
  out of the WebDAV and folder history. Each target now has its own schedule, retry delay (1, 2, 4… hours,
  never longer than the interval) and "no successful backup" warning.
- "Encrypt backup" without a passphrase now stops the backup instead of sending it unencrypted.
- "Back up now" no longer reports success when a target failed.
- Uploads treat a redirect as an error (a redirected upload could be reported as successful), never send
  browser cookies, and report a timeout during a download as a timeout.
- A failed write to the local folder leaves no partial file; a failed scheduled report is shown in Settings.
- Time tracked while a site merge, an import or "Delete all data" is running is no longer lost, and
  deleted data can't be written back by a commit that was already under way.
- A focus phase that ends while the popup is open is no longer handled twice.
- Two edits of the same list (never-track, pinned sites, focus lists, schedule) no longer overwrite each other.
- Merging two sites also renames them inside tags.
- The copy taken before a data upgrade is deleted when the upgrade ends. The one left over from the 2.0
  upgrade, which still held the backup passphrase and passwords, is deleted at the next start.
- "Delete all data" also removes notification history, achievements and old result messages.
- Demo data is no longer included in exports and backups.
- A Google sync copy that had to leave days out now carries the checksum of what it holds.
- A backup made with an older passphrase can be restored: you are asked for it when the stored one fails.
- Restoring settings changes only what the backup holds, so an older backup no longer resets newer settings.
- "Undo replace" also puts back the settings and the retention period that the replace changed.
- The dashboard tells the tracker to reload its settings after a restore.

## [2.0.1] — 2026-11-15

A small release so the Store shows accurate text: the one-line description that ships inside the
package (in all six languages) now mentions tags and backups you control, matching what 2.0.0 can do.
The detailed store description, the README feature lists and the site copy were rewritten at the same
time (they are not part of the package). No code, data or permission changes.

### Changed
- The short store description, in Hebrew, English, Arabic, Russian, Spanish and French, covers tags and
  backups you control.

## [2.0.0] — 2026-11-15

The biggest release so far: your own tags and budgets, achievements, a command palette, smarter
insights and reports, and a much broader backup and restore story. History is kept; one change
affects how Google, Microsoft and a few other multi-product sites are counted (see "Changed").
No new browser permissions.

### Added
- **Tags.** Group sites into your own tags (Work, Study, …) in Settings. The Overview shows time per
  tag with the change against the previous period, and a tag can have a **weekly budget** with the same
  80% / 100% notifications as category budgets. A tag covers a site and its subdomains.
- **Command palette (Ctrl/Cmd+K).** Jump to a screen, open a site's details, or run an action
  (turn tracking on/off, back up now, export) from the keyboard.
- **Achievements** on the Insights tab: eleven milestones from your own history (tracking streaks,
  daily-goal streaks, tracked hours, finished focus sessions, a high weekly focus score, a first
  backup). Kept on this device only; the first date each was reached is remembered.
- **Smarter insights:** late-night browsing, a site that is new near the top, the tag that moved most,
  and your most productive hour — each appears only when it passes a threshold. The "today" card also
  says what this weekday usually looks like.
- **Scheduled reports.** A weekly or monthly HTML summary is written into your backup folder (no
  scripts, no network, right-to-left aware), or download one on demand.
- **Backup to a folder on your computer** on the existing schedule (choose the folder once; encrypted
  when backup encryption is on; the newest N files are kept).
- **Backup to a WebDAV server with version history:** every backup is a new file, earlier ones are kept,
  and you can restore from any of them.
- **Verify a backup file without restoring it** (every export now carries a checksum), and **partial
  restore**: only a date range (never deletes other days) or only the settings.
- **A warning when backups keep failing** (default 7 days; one notification a day; configurable).
- **A three-step welcome:** what it is, a quick setup (language, week start, daily goal), and a few tips.

### Changed
- **Google, Microsoft, Office, Live, Yahoo and Amazon products are counted separately**
  (`mail.google.com`, `docs.google.com`, `outlook.office.com`, …) instead of as one site. The bare
  domain keeps its old meaning (Search for Google). History recorded before the upgrade stays under
  the general domain; the dashboard tells you once.
- Migrations take a snapshot first and roll back on failure (schema v4).
- Limit notifications are de-duplicated across browser restarts; the custom backup endpoint has a
  30-second timeout; backup error messages are translated; settings writes are serialised across the
  worker, popup and dashboard.
- **A new logo and icons** (a clock drawn as a progress ring), used in the toolbar, popup, dashboard,
  site and store graphics, plus a redesigned promo tile, marquee and link-preview image.
- Internals: `storage.js` and `background.js` are split into smaller modules (no behaviour change).

### Privacy
- Still no analytics and no remote code. New local data: your tags and budgets, the date each
  achievement was reached, and a random install ID that travels inside backups. New optional
  destinations you choose yourself: a folder on your computer and a WebDAV server. The WebDAV
  password stays on the device and is never part of an export or backup. The privacy policy, the
  store listing and the site are updated to say so.

### Known limits
- The WebDAV server must allow cross-origin PUT, GET, DELETE and PROPFIND requests (CORS). Chrome may
  ask you to allow access to the backup folder again from time to time; the backup then waits and
  Settings shows a button to allow it.

## [1.7.0] — 2026-11-07

A reliability and data-safety release, from an audit of 1.6.0's code and a live walk-through of the
real extension. Nothing here is a feature to learn: it makes automatic backups actually run, stops
imports from losing or corrupting history, and fixes things that looked wrong. No new permissions
and no new kind of data (the undo copy below is your own earlier data, kept on this device).

### Fixed
- **Automatic backup, the weekly summary and the storage warning almost never ran.** The 60-minute
  alarm was re-created every time the background worker started, which restarts its countdown, and
  the worker starts on most 1-minute ticks, so it never reached zero. Alarms are now created only when
  missing, and the 1-minute tick runs the hourly jobs as a safety net.
- **A failed or interrupted "Replace" could wipe your history.** Replace now validates the file first,
  writes the new data in one all-or-nothing step and only then removes what the file doesn't contain.
  The data it replaced is kept as a one-step undo (Settings → "Undo the last replace").
- **History older than your retention setting was deleted a minute after importing it.** Imported
  history is now kept (retention switches to "keep everything" and you are told). Lowering retention
  asks first and says how many days it will delete; 0 means keep everything.
- **An imported file could change where your backups go.** A settings block in a file could set the
  backup server address, and the next backup would send your history there. Imports no longer touch the
  backup settings (credentials never travelled in files). Imports are also checked field by field: bad
  days, domains, numbers and settings are skipped and counted, names like `__proto__` cannot become
  sites, and a file that is not a backup is refused.
- **An emptier device could overwrite a good cloud backup.** An automatic backup that would shrink the
  cloud copy to under half its days (a second device, a fresh profile) is refused; "Back up now" still
  overrides. A failed backup no longer shows a fresh "last backup" date and is retried.
- **A wrong passphrase on restore was a dead end.** You are asked again (three tries). A hostile backup
  file can no longer hang the page with a huge key-derivation count.
- **Private-browsing tabs were recorded** when the extension was allowed in incognito. They are skipped.
- **Stored text is escaped wherever it is drawn** (site names, backup status, schedule text), and only
  well-formed hostnames are stored, so an odd address cannot turn into markup in the dashboard.
- **The toggle switches were backwards** in left-to-right languages ("on" put the knob on the left).
- **The Theme setting was ignored** by the toolbar popup and the focus block page.
- **Period comparison colours were wrong:** less productive time and a lower focus score showed green.
- **The narrow dashboard** (under 920 px) stacked its tabs vertically with no labels. The focus and goal
  cards showed a dot instead of an icon, seven cards left an orphan, and an empty period drew bare grey
  charts.
- Smaller ones: the popup said "Not active" over "Active now"; "32 m 29 s" wrapped in the site detail;
  the block page returns to the page you were blocked from (kept per tab in session storage, so nothing in the
  page's own address can steer the redirect, which CodeQL flagged as an open redirect / XSS sink); the tracking streak no longer reads 0 until
  the first second of the day is tracked; `example.com.` is the same site as `example.com`; a custom
  range is capped at about ten years; a day and its index entry are written together, so a crash cannot
  leave an orphan day, and "Clear all data" also removes any that exist.

### Changed
- **CSV import** reads files saved by Excel in Hebrew, Russian, French, Spanish and other locales
  (semicolon-separated, decimal commas), rejects impossible dates and implausible durations, and accepts
  localhost and IP addresses.
- One validator for every domain input box and importer (accepts localhost, IPs and international names).
- A first install starts in the browser's language (English when it is not one of the six) instead of
  always Hebrew.
- New checks, each verified to fail on the old behaviour: unit tests for import safety, validation,
  alarms and CSV; a registry-backed alarms mock; E2E tests that stop the real service worker, render
  hostile site names, and measure the switches, theme, comparison colours and narrow layout.

Still open from the audit, for a later release: cross-context storage locks and a snapshotting migration
runner, the Hebrew-only backup and encryption error text, a timeout and CORS handling for the custom backup
endpoint, and notification de-duplication across browser restarts.

## [1.6.0] — 2026-10-23

Smarter defaults for the sites people actually visit, in all six UI languages. The
built-in category table was written for Hebrew/English-market sites, so a Russian, Spanish,
French or Arabic user saw most of their browsing under "Other". The Chrome Web Store listing
can now be translated too. No new permissions, no change to what is stored or where it can go
(the privacy policy is unchanged).

### Added
- **The extension's name, description and shortcut labels are localized** through Chrome's
  `_locales` (he, en, ar, ru, es, fr; `default_locale` is `en`). Chrome shows them in the
  browser's own language, and the Chrome Web Store dashboard only offers a per-language listing
  for languages the package ships, which is why it offered none before. The store pack
  (`STORE_LISTING.md`) now has a detailed description in all six languages (Arabic, Russian,
  Spanish and French are new). The in-app UI is unchanged: it still switches language live.
- **Paste-ready store descriptions:** `store-assets/listing-text/description-<lang>.txt`, one
  plain-text file per language, generated from `STORE_LISTING.md` by
  `dist/tools/listing-text.mjs` (and checked for staleness by `docs.test.js`).
- Tests that keep this honest: `package.test.js` checks every `__MSG_` key exists in every
  language and that `_locales` covers the same languages as the UI; `docs.test.js` checks the
  store pack's short descriptions equal the packaged ones; the smoke E2E launches Chrome once
  per UI language and checks the resolved name, description and shortcut labels.
- **472 more built-in site categories (93 → 565)**: news outlets, banks, shops, marketplaces,
  streaming and social networks common in Israel, Spanish- and French-speaking countries,
  Russia and the Arab world, plus more global sites (reference, developer and AI tools,
  messaging, gaming). Your own category overrides still win over every default.
- `categories.test.js`: guards the table's shape (valid categories, no silently duplicated
  keys) and pins the subdomain keys that can't match (below) so new ones can't slip in.

### Fixed
- **Some built-in categories could never match.** With the default "group subdomains"
  setting the tracker stores only the registrable domain (`chat.openai.com` is stored as
  `openai.com`), but 13 defaults were keyed by subdomain. `openai.com` and `mozilla.org`
  now have their own entries, so ChatGPT's legacy host and MDN are categorized. Gmail, Docs,
  Drive, Meet and Teams still show under "Other" with grouping on, on purpose: `google.com`
  is Gmail, Docs and Search at once, so there is no single honest category for it.

### Changed
- **The store description now matches what the extension does today** in all six languages:
  it was missing keyboard shortcuts, searching all history, merging a renamed site's history,
  the 80% warnings, optional counting while audio plays and the automatic data deletion, and it
  said "encrypted cloud backup" although encryption is an opt-in setting (it now says
  "optional AES-256 encryption").
- `dist/build.ps1` moves the zips of earlier versions to `archive/old-builds/` when it builds
  a new one, instead of leaving them in `dist/`.
- **The name Chrome shows is now English by default** (it was Hebrew-only): browsers set to
  Hebrew, Arabic, Russian, Spanish or French get that language, every other browser language
  gets the English name and description. The Hebrew description is the store-listing one.
- **The Public Suffix List is refreshed** (list version 2026-10-22), so newly added
  hosting suffixes group correctly.
- Categories are applied when stats are computed, so the extra defaults also re-categorize
  your existing history: sites that used to be "Other" can now count as shopping or social
  (distracting) or as productivity, which can move the focus score a little.

## [1.5.0] — 2026-10-10

A foundations-first release: a real-browser test suite that immediately exposed several
long-standing bugs (now fixed), a leaner and typed codebase, and the features that were
waiting on that groundwork — budgets, smarter focus sessions, an opt-in visit log, bulk
site actions, and an accessibility pass. No new permissions.

### Fixed
- **Backup no longer leaks secrets.** JSON exports, plaintext cloud backups and
  custom-endpoint payloads all contained `backup.passphrase` and `backup.endpointToken`
  in clear text. They are now stripped on export; restoring keeps this device's own
  credentials, and turns "encrypt backups" off if there is no passphrase rather than
  silently skipping encryption.
- **Cloud backup (Google Sync) failed on any realistic history** with
  `kQuotaBytesPerItem quota exceeded`: chunks were sized by character count, but the
  quota counts the JSON-escaped, UTF-8 form. Chunks are now sized by their real stored
  size, the total is verified against the quota, and old days are trimmed in one pass.
- **Charts lost their bars** when a bar chart was opened while another sat in a hidden
  tab: every chart reused the gradient id `barGrad`, so `url(#barGrad)` pointed at the
  hidden one. Ids are unique per chart.
- **Top-site bars were empty** in the popup and the Overview (an inline `<span>` ignores
  width/height).
- **IP addresses were "grouped"**: `192.168.1.5` collapsed to `1.5`. IPv4/IPv6 and dev
  hosts now stay whole.
- **A failed cloud backup could delete the previous one**: the old copy was removed before the
  new one was written. The new copy is now written in one all-or-nothing step first and leftover
  chunks are cleaned up afterwards; a restore also verifies a checksum, so catching another
  device's half-synced backup gives a clear "try again in a minute" instead of garbage.
- **Two quick settings changes could overwrite each other** (read-modify-write with no
  lock). Settings writes are serialized.
- The site's Hebrew privacy card was shorter than the other five languages (no "changes
  & children" section, backup targets as prose). Now at parity.

### Added
- **Cloud backup keeps ~4-6x more history.** The snapshot is gzip-compressed before it is
  chunked (and, if encryption is on, compressed *before* encrypting — ciphertext doesn't
  compress). Measured in real Chrome on 3 years of synthetic browsing: 365 days now fit the
  100 KB Google Sync quota where the old format kept 83 (plaintext) / 59 (encrypted).
  Older backups still restore.
- **Weekly category budgets** with progress bars on the Overview and 80% / 100%
  notifications (snoozable like the other limits).
- **Analytics:** weekly focus-score trend with your best week, a goal-met streak, and a
  comparison of any two date ranges with the biggest per-site changes.
- **Focus mode:** scheduled auto-start sessions, strict mode (no early exit, no pause),
  "Allow 10 minutes" on the block page, and a session history.
- **Optional session log** (off by default, schema v3): each visit's start and length,
  powering a per-site visit-length distribution.
- **Sites tab at scale:** rows render in chunks (about 3,000 domains paint in under 200 ms)
  and can be selected — including "everything matching the search" — to set a category or
  limit, pin, or stop tracking in one action.
- **CSV import** that recognizes aliased headers, RescueTime-style exports (with hourly
  detail) and any date/site/duration file, and reports skipped rows.
- **Demo data** on the welcome screen, removable with one click.
- **Accessibility:** zero axe-core violations on every screen in both themes and in RTL;
  keyboard-operable tabs, rows and dialogs (focus trap and restore); named form controls;
  AA text contrast; `prefers-reduced-motion`.
- Full **Public Suffix List** for grouping domains.

### Changed
- Sites on shared hosting suffixes are tracked separately (`alice.github.io` and
  `bob.github.io` are no longer both `github.io`). Existing history is not rewritten.
- UI languages load lazily from per-language JSON files; the service worker no longer
  parses all six dictionaries on every cold start.
- `dashboard.js` is split into focused modules.
- The popup/dashboard ⇄ service worker protocol is declared and validated in one place.
- Settings that are maps (`categoryMap`, `siteLimits`, `categoryBudgets`) are edited
  through dedicated helpers; `saveSettings` refuses them.

### Developer experience
- A real-browser E2E suite (Puppeteer + Chrome for Testing), `tsc --checkJs`, axe-core,
  WCAG contrast, store-readiness (permissions, CSP, imports) and documentation-parity
  tests; CI workflows for checks, release (tag → GitHub Release with the zip) and site
  deployment; CONTRIBUTING.md and issue/PR templates.
- Measured: reading three years of history takes ~90 ms, so pre-aggregated rollups were
  not built.

## [1.4.0] — 2026-08-27

The "backup & sites trust" release — the ten items proposed in the post-1.3.0
roadmap, closing out the last of the reachability gaps between what the engine
already did and what the UI actually exposed, plus two real bugs found along
the way.

### Added
- **Preview-before-restore.** Restoring from the cloud now shows a summary (day
  range, total time, site count, encrypted y/n) and lets you pick replace/merge,
  instead of a bare confirm dialog. New `backup.peekSync()` fetches and decrypts
  the snapshot without importing it.
- **Passphrase strength meter** under the encryption passphrase field — a small
  hand-rolled length/character-class heuristic (`utils.passphraseStrength`), no
  dependency.
- **Merge-conflict counts.** `importAll()` now reports how many domain-day
  records actually changed during a merge, surfaced in the import/restore toast.
- **80%-approaching warnings** for daily and per-site time limits, alongside the
  existing 100%-reached notification.
- **Snooze on limit notifications** — a button on both the warning and the
  reached notification suppresses that specific limit for an hour (the first
  interactive `chrome.notifications` buttons in this codebase).
- **First/last-visit timestamps** in the site drill-down (`stats.firstLastVisit`).
- **Settings-wide search box** — filters the whole Settings tab by text match;
  a panel whose header matches stays fully visible, otherwise its rows are
  filtered individually.
- **Pinned sites** — pin any site to the top of the Sites table
  (`settings.pinnedSites`).
- **Domain rename / alias-merge** — combine a rebranded site's history into
  another domain from its drill-down (`storage.mergeDomainAlias`); sums, not
  max-merges, since these are two distinct domains being combined, and migrates
  any categoryMap/siteLimits/blacklist/focus/pinned references too.
- **Storage-quota warning** — one heads-up notification (deduped for a week) if
  local storage crosses a soft 250MB threshold.

### Fixed
- **`saveSettings` couldn't delete a key from `categoryMap`/`siteLimits`.**
  `deepMerge` can only add/overwrite keys it sees in a patch — a patch built by
  locally deleting a key and passing the smaller object left the old key
  untouched in storage. This silently broke the existing "remove category
  mapping" and "clear site limit" UI actions (arrays like `blacklist` were never
  affected — `deepMerge` replaces those wholesale). Fixed with a new
  `storage.saveSettingsKey(key, value)` that replaces one top-level settings key
  exactly, bypassing the recursive add-only merge for that key.
- **All `background.js` notifications were Hebrew-only**, regardless of the
  selected UI language — every `notify()` call site used a hardcoded Hebrew
  string. The service worker now imports `i18n.js` and calls `setLang()` before
  building any notification, so focus-mode, limit, and weekly-summary
  notifications respect the other five languages shipped in v1.3.0.

### Housekeeping
- Renamed `store-assets/dev/` → `dist/` (repo root) — this is the folder holding
  the test suite, `package.json`, `build.ps1`, and the zip it produces for
  Chrome Web Store upload. Fixed the two places that hardcoded the old nesting
  depth: `build.ps1`'s project-root calculation (was two levels up, needed to
  be one) and every test file's `../../../extension/...` import (needed to be
  `../../extension/...`) — both verified by actually running the suite and the
  build from the new location, not just updating paths and assuming. Updated
  `.github/workflows/test.yml`, `CLAUDE.md`, `README.md`, and
  `store-assets/STORE_LISTING.md` to match.
- Moved `timetrack-v1.2.1.zip` into `archive/old-builds/` alongside the other
  superseded build zips.

### Notes
- Tests: 63 → 74. New coverage includes: the `saveSettingsKey` deletion fix
  (reproduces the bug against `saveSettings` first, then proves the fix),
  `mergeDomainAlias` (sum-not-max semantics + settings migration), `peekSync`,
  `summarizeSnapshot`, `firstLastVisit`, `passphraseStrength`, and integration
  tests driving the real 80%/100%/snooze notification flow and the storage
  warning through the actual background.js alarm handler.
- No schema change; no new permissions (notification buttons use the existing
  `notifications` permission).

## [1.3.0] — 2026-08-23

### Added
- **Four new UI languages**: Arabic, Russian, Spanish, and French, alongside the
  existing Hebrew (default) and English. The full interface — dashboard, popup,
  focus mode, block page — switches live between all six, same as before.
  Professionally translated (all 249 UI strings per language), with every
  `{placeholder}` token and emoji verified to match the source exactly.
- **Marketing website** at `store-assets/site/` (deployed to GitHub Pages),
  replacing the previous privacy-policy-only page. Bilingual (English/Hebrew)
  with a live toggle; the privacy policy is now presented as a section within
  the same site rather than a standalone page.
- **New promotional graphics** (`store-assets/promo/`): a hero illustration and
  four feature graphics (focus mode, insights, privacy, backup), hand-authored
  as SVG in the app's own visual language — dependency-free, matching the
  extension's existing hand-rolled-chart philosophy.

### Changed
- **`i18n.js`'s `dir()`/`locale()` generalized** from a hardcoded Hebrew-is-the-
  only-RTL-language binary to a per-language lookup table (`LANG_META`), so
  adding a language no longer requires touching direction/locale logic by hand.
  Same generalization applied to `utils.js`'s `weekdaysShort()`/`weekdaysFull()`
  and `DURATION_UNITS`.
- Fixed three call sites (`dashboard.js`, `popup.js`, `blocked.js`) that set
  `document.documentElement.lang` via the same old he/en-only binary — they now
  use the normalized language from `i18n.getLang()`, so Arabic/Russian/Spanish/
  French pages get a correct `lang` attribute instead of being mislabeled `he`.

### Housekeeping
- Old screenshots, promo images, and superseded build zips moved to a new
  `archive/` folder at the repo root (git history preserved for tracked files
  via `git mv`) — see `archive/README.md`.

### Notes
- Tests: 56 → 63. New `i18n.test.js` programmatically verifies all six
  languages have the exact same key set as the Hebrew source, identical
  placeholder tokens per key, and that no language is a silent untranslated
  copy — this is now a permanent regression guard, not a one-time manual check.
- No schema change; no changes to tracking/focus/backup engine logic in this
  release (see [1.2.1] for the most recent logic changes).
- Chrome Web Store screenshots still need a real in-browser capture pass before
  store submission (unchanged standing gap — see `store-assets/screenshots/README.md`).

## [1.2.1] — 2026-08-16

A small patch fixing two real issues found while auditing the encrypted-backup
path in detail, plus closing test-coverage gaps around cloud-backup failure
modes. No user-facing feature changes.

### Fixed
- **`crypto.js` error handling.** A malformed/corrupted encrypted envelope
  (specifically a bad `salt`) used to throw a raw, unhandled error instead of
  the intended friendly "backup corrupted" message — `fromB64(envelope.salt)`
  was evaluated *before* the function's `try` block. Now the whole decrypt path
  is covered, and `isEncrypted()` also requires `salt`/`iv` to be present.
- **`backup.js` corrupted-chunk restore.** `restoreFromSync()` already handled a
  *missing* `chrome.storage.sync` chunk gracefully, but a chunk that existed with
  *corrupted content* threw a raw `SyntaxError` from an unguarded `JSON.parse`.
  Both cases now produce the same friendly error.

### Changed
- **PBKDF2 iterations raised to 600,000** (from 150,000) for new encrypted
  backups, matching OWASP's current minimum for PBKDF2-HMAC-SHA256. Fully
  backward-compatible: every encrypted envelope already stores its own
  `iterations` value, and `decryptJSON` now reads that value instead of a
  hardcoded constant — old backups keep decrypting exactly as before.

### Notes
- Verified empirically, not just by reading the code: the new regression tests
  were run against the pre-fix source (via a temporary `git stash`) to confirm
  they actually fail without the fix and pass with it, before being finalized.
- Tests: 51 → 56 (missing vs. corrupted sync chunk, `restoreFromSync` merge mode
  end-to-end, legacy-iteration backward compatibility, malformed-envelope
  handling).
- Added GitHub Actions CI (`.github/workflows/test.yml`) running the suite on
  every push/PR to `main` — this repo had no CI before this release.

## [1.2.0] — 2026-07-17

This release closes the gaps where a setting worked in the engine but had no way
to reach it from the UI, and puts the per-domain hourly data (schema v2) to use.

### Added
- **Untracked-sites editor.** A Settings panel to manage the never-track
  blacklist, plus an "Don't track this site" action in the per-site drill-down.
  (The engine already honored `settings.blacklist`; now it's reachable.)
- **Focus: block/allow specific domains.** The focus panel now edits
  `blockDomains` / `allowDomains` alongside the category chips, so you can block
  or allow a single site without touching a whole category.
- **Per-site hourly timeline.** The site drill-down now charts a site's activity
  by hour-of-day (from the `dh` map), next to the existing daily timeline.
- **Sites: search all history.** A toggle in the Sites tab aggregates and
  searches the entire index, not just the selected date range.
- **Pomodoro long break.** Optional longer break every N cycles
  (`focus.longBreakMinutes` / `longBreakEvery`); off by default.

### Changed
- **`getLive` is now read-only.** Periodic live-status polling from the popup and
  dashboard no longer commits a storage write on every poll — time is committed
  by browser events and the 1-minute tick. The live counter is bounded by the
  same segment cap used for crediting.

### Fixed
- **Real favicons self-heal.** If the optional `favicon` permission is later
  revoked from Chrome, the popup and dashboard fall back to the generated letter
  avatars on load instead of showing broken icons.

### Notes
- Tests now cover the new pure logic and engine paths (51 cases, up from 48):
  `domainHourly`, blacklist tracking, and the long-break state machine.
- No schema change (still **v2**); the new `focus.longBreak*` settings default
  off, so existing data and sessions are unaffected.
- Deferred to a later release: Google Drive OAuth backup (needs a per-user OAuth
  client id), site-table virtualization, an onboarding tour, and a dedicated
  Webtime Tracker importer (the generic CSV import already covers migration).
- The UI still needs a manual in-browser pass before publishing — DOM rendering,
  chart output and the focus tab-redirect aren't covered by the automated tests.

## [1.1.0] — 2026-07-10

### Added
- **Focus mode — Pomodoro cycles.** Sessions now run configurable work→break
  cycles with notifications; blocking is enforced only during work phases.
- **Focus mode — allow-list.** New "allow only selected categories" mode that
  blocks everything except what you permit (stronger deep-work mode), alongside
  the existing block-list mode.
- **Automated insights.** The Overview shows plain-language insights comparing
  this week to last (time trend, top category, focus-score change, busiest day).
- **Per-site peak hour.** Day records now keep a per-domain hourly map (`dh`,
  schema v2), so the site drill-down shows a site's busiest *hour*, not just day.
- **Keyboard shortcuts** (`chrome.commands`): Alt+Shift+T toggle tracking,
  Alt+Shift+F start/stop focus, Alt+Shift+D open dashboard.
- **Real site icons (opt-in).** Optional `favicon` permission uses Chrome's local
  icon cache; still off by default (letter avatars stay the private default).
- **CSV import.** Import `date,domain,seconds,visits` CSVs — a migration path
  from other trackers and a round-trip for the CSV export.

### Changed
- Expanded the built-in public-suffix list for more accurate subdomain grouping
  across many more country TLDs.
- Dashboard version label now reads from the manifest; live-status poll relaxed
  from 15s to 30s.
- `web_accessible_resources` now uses `use_dynamic_url` to reduce fingerprinting.

### Fixed
- Focus block page: "back" no longer bounces onto the blocked site (which
  re-triggered the block); during a Pomodoro break the page releases to the site.

### Notes
- Schema bumped to **v2** (additive `dh` field); old data needs no migration.
- Google Drive OAuth backup remains documented-only (needs a per-user OAuth
  client id) — see the note in `CLAUDE.md`.
- The UI still needs a manual in-browser pass before publishing (logic is covered
  by 48 automated tests; DOM rendering is not).

## [1.0.0] — 2026-06-21

### Added
- Initial release: active browsing-time tracking, smart category breakdown and
  focus score, heatmap, trends and period comparison, per-site drill-down, daily
  & weekly goals and per-site limits, focus mode with site blocking, encrypted
  cloud backup (Google sync + custom endpoint), JSON/CSV export, Hebrew/English
  UI, light/dark themes. Local-first, no remote code, minimal permissions.
