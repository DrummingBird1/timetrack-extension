# TimeTrack

Guidance for AI agents and developers working in this repository. This file is the source of truth;
`CLAUDE.md` only imports it.

<!-- BEGIN core-rules v2 (generated from the shared core-rules.md; do not edit by hand) -->

## Core rules (apply to every agent)

- Read this file first. If `HANDOFF.local.md` or `NOTES.local.md` exist next to it, read them too (local only, not in git).
- Never push, force-push or create remotes unless the owner explicitly asks. Work on a branch named `agent/<tool>-<topic>`; merge to `main` only through a pull request.
- Never commit or print secrets (`.env`, keys, tokens). Keep personal paths, emails and private repo names out of tracked files.
- Package managers: JavaScript uses the one the repo's lockfile shows (`npm` for `package-lock.json`, otherwise `pnpm`), Python uses `uv`. Do not switch without being asked.
- Dev servers listen on `127.0.0.1` only, unless the owner asks otherwise.
- Do not delete or overwrite user data. Move it to an archive folder or ask first, and do a dry run before bulk changes.
- Make the smallest change that solves the task. Run this project's own check and test commands (see Run and Test in this file) and say what you ran and what you could not verify.
- If you have no access to the repository (a chat-only agent), return a unified diff or complete files, and list what the owner should verify.

<!-- END core-rules -->

## What this is

**TimeTrack** is a Chrome extension (Manifest V3) that measures how much time the
user actively spends on each website — a privacy-first, local-first alternative
to Webtime Tracker. It adds deep analytics, smart categorization, goals/limits,
cloud backup, and data export.

All data lives **locally** in `chrome.storage.local`. Nothing is sent anywhere
unless the user explicitly enables a backup target. The UI is available in six
languages (Hebrew is the default and the source language; Hebrew and Arabic are RTL).
Current version: **3.0.0** (see `CHANGELOG.md`).

## Rules

- All data stays local in `chrome.storage.local`. Nothing is sent anywhere unless the user enables a backup target. Do not add network calls, telemetry or analytics.
- `extension/` is what ships; `scripts/` and `tests/` are dev tooling; `dist/` holds only the packages to upload and `archive/` older versions (both git-ignored).
- User-visible strings must exist in all six languages.
- Changes go through a branch and a pull request; CI ("Checks") must pass; do not push to `main` and do not force-push. Do not publish a release without the owner's approval.

## Repository layout

A uniform root (R-AI-41): at the top level only `README.md`, `LICENSE`, `CHANGELOG.md` (the extension links to
it), the agent files (`AGENTS.md`, `CLAUDE.md`, `HANDOFF.local.md`), `package.json` with `pnpm-lock.yaml` and
`pnpm-workspace.yaml`, `tsconfig.json` and `.gitignore`. Everything else is in fixed folders:

- **`extension/`** — the shippable extension (this is what you load-unpacked and
  zip for the store). Self-contained: `manifest.json`, `background.js`, `icons/`,
  `_locales/`, `src/`.
- **`store-assets/`** — everything for the store listings themselves: `STORE_LISTING.md` (English) and
  `FIREFOX_LISTING.md`, `icon/` (the Store icon, a 512 px logo and the SVG), `promo/` (promo graphics +
  per-release banners), `screenshots/` (every language, generated), `listing-text/` (one paste-ready plain-text
  description per language; the English one is generated from `STORE_LISTING.md`, the other five are edited by hand).
- **`docs/`** — every other document: `PRIVACY.md` (English, primary) and `PRIVACY.he.md`, `BROWSER_SUPPORT.md`
  (Edge/Firefox notes), `CONTRIBUTING.md`, `ROADMAP.md`, `SECURITY.md`, and the translated READMEs in `docs/readme/`.
- **`site/`** — the website's home page source; `scripts/build-site.mjs` builds the whole site from it (see below).
- **`scripts/`** — the build scripts (`build.ps1`, `build-firefox.mjs`, `make-release-banner.mjs`) and the generators
  and checks (see the file map). Nothing here ships inside the extension.
- **`tests/`** — every test: unit and integration (`*.test.js`, `helpers/`), real-browser (`e2e/`), the typecheck's
  `types/`, and generated data in `fixtures/` (git-ignored).
- **`dist/`** — only the packages that get uploaded, one folder per browser (R-AI-40):
  `chrome/timetrack-v<version>.zip`, the same zip in `edge/`, and `firefox/timetrack-firefox-v<version>.zip`.
  Git-ignored and nothing else goes there; a new build moves older versions' zips to
  `archive/<version>/<browser>/`. Every asset (screenshots, promo, icons, descriptions, banners) lives in
  `store-assets/`; old ones go to `archive/<version>/`.
- **`.github/`** — CI (`workflows/`: `test.yml`, `e2e.yml` named "Checks", `release.yml`,
  `pages.yml`), issue forms and the PR template.
- **`archive/`** — older versions' packages and assets, by version (R-AI-38). Git-ignored: it lives on the
  owner's disk only, and the official copy of every release is the zip on its GitHub Release.
- **`.artifacts/`** — local working files (git-ignored).

Paths below are relative to `extension/`.

## Marketing site (GitHub Pages)

`site/index.html` is the source of the home page of the public site at
`https://drummingbird1.github.io/timetrack-extension/` — a self-contained file (inline CSS/SVG/JS, no external
requests), matching the extension's own no-dependency ethos. `node scripts/build-site.mjs` (`pnpm build:site`,
into `.artifacts/site/`) builds the site from it: English at the root and Hebrew in `he/` (right to left, its text
already in Hebrew), `privacy.html` from `docs/PRIVACY.md` and `he/privacy.html` from `PRIVACY.he.md`,
`changelog.html` from `CHANGELOG.md` (released versions only), and the screenshots copied from
`store-assets/screenshots/<lang>/` into `img/` at build time (never committed twice). The store listings link to
the root and to `#privacy` on it, so the home page keeps its six-language privacy section with that id;
`site.test.js` checks those addresses, every link, the two policies and the changelog against their sources,
and that no page loads anything remote (no analytics, fonts or CDNs). It has a runtime language switcher (a
`STR` dict + `data-t` attributes, `localStorage`-persisted) covering the same
six languages as the extension itself (he/en/ar/ru/es/fr) — deliberately a
separate, much smaller pattern from `extension/src/lib/i18n.js` (the site isn't
part of the shippable extension bundle, so it has its own compact dictionary,
~25 keys vs. the extension's ~800). The privacy-policy section shows only the
currently-selected language's card (translated per language, not just en/he
shown side-by-side); its content mirrors `docs/PRIVACY.md` (and `PRIVACY.he.md`) — keep them
in sync (across **all six languages**) when the policy changes. Any change to what
data is stored or where it can go (e.g. the optional session log, the focus
history) **must** update the policy, the six site cards and `STORE_LISTING.md`'s
data disclosures together; `docs.test.js` guards the parts it can.
**Deploying:** `.github/workflows/pages.yml` runs the site and docs tests, builds the site and publishes it to
the `gh-pages` branch whenever its sources change on `main` (or via "Run workflow"). First run (the 1.5.0 merge) succeeded and the live site matched
`site/index.html` byte for byte; the old manual fallback — copy the files to
the `gh-pages` root and push — should not be needed.

## READMEs and release banners

**READMEs are per-language**: `README.md` (English, primary/canonical — GitHub
renders this one by default and it's what search engines index) plus
`docs/readme/README.he.md`/`README.ar.md`/`README.ru.md`/`README.es.md`/`README.fr.md`,
all cross-linked via the language-switcher row at the top of each file. When
the feature list or any other shared section changes, **update all six** — the
English one first (it's the source), then propagate. `tests/docs.test.js`
fails if the six files diverge in structure (sections, feature-bullet count, the
language switcher) or mention a stale test command; it can't check that the
translations say the same thing, so that part is still on you.

**Every GitHub Release gets its own banner image** at the top of its notes —
this is deliberate, not decorative: it makes the releases page scannable and
gives each version a distinct identity while keeping one consistent brand (same
mark, palette, and wordmark across all of them; only the version number and a
theme icon change). Generate one with:

```bash
node scripts/make-release-banner.mjs <version> <themeKey> "<tagline>"
```

This writes `store-assets/promo/releases/v<version>.svg`. Pick (or add) a
`themeKey` in that script that reflects what the release actually shipped —
e.g. `cloud` for a backup-focused release, `globe` for a languages/i18n
release, `shield` for a security/hardening release, `tag` for a categories release —
the same way v1.1.0–v1.6.0 were themed (see the script's `THEMES` map; add a new icon there for a release
that doesn't fit the existing ones, rather than reusing a mismatched theme).

**The banner must be committed and pushed to `main` before referencing it in
release notes** — release notes embed it via the raw-content URL
(`https://raw.githubusercontent.com/DrummingBird1/timetrack-extension/main/store-assets/promo/releases/v<version>.svg`),
which only resolves once the file exists on `main`.

**Releasing** is now mostly automated. The steps for a new version `X.Y.Z`:

0. **Iron rule — descriptions.** The extension's descriptions are always the most up-to-date account of what
   it offers, and are formatted and ordered: the short descriptions (`extension/_locales/*/messages.json`, ≤132
   characters), the detailed ones (English in `store-assets/STORE_LISTING.md`: one opening line, then sections
   titled with an emoji and made of one-line "•" bullets, then Privacy, "New in <version>" (3-5 lines) and the
   Links block: the Solvaris page and site, the privacy policy, support, Ko-fi, Buy Me a Coffee and Patreon;
   regenerate `listing-text/description-en.txt` with `node scripts/listing-text.mjs`; the other five
   languages are full translations in `listing-text/description-<lang>.txt`, and Firefox has its own six in
   `listing-text/firefox/`), the six READMEs' feature lists and
   the site copy. Before every release re-read them against what the extension now
   does, fix what is stale, then bump the `descriptions-reviewed-for` marker in `STORE_LISTING.md`;
   `docs.test.js` fails until the marker equals the manifest version and the descriptions keep their shape.
1. Bump `version` in `extension/manifest.json`, add a `## [X.Y.Z] — date` section to
   `CHANGELOG.md`, generate the banner (above). `docs.test.js` fails until all three
   agree.
2. Regenerate the store screenshots (the sidebar shows the version):
   `node scripts/screenshots.mjs --langs all` and `promo-tiles.mjs`: every language has its own
   set (`screenshots/<lang>/`, `promo/<lang>/`), re-taken in all of them whenever a screen changes.
3. Merge to `main`, then push the tag `vX.Y.Z`. `release.yml` verifies tag == manifest
   version and that the banner exists, runs the unit tests, builds the zip with
   `pwsh scripts/build.ps1`, composes the release notes from the CHANGELOG section
   (`scripts/release-notes.mjs`, banner pinned to the tag) and runs
   `gh release create`. First run (v1.5.0) succeeded: the Release has the banner and a zip whose
   45 files are identical to `extension/`.
4. Upload the zip to the Chrome Web Store by hand (`store-assets/STORE_LISTING.md`).

## Trello roadmap board

There's a dedicated Trello board mirroring this roadmap:
**[TimeTrack — Roadmap](https://trello.com/b/xwEI2Qz8/timetrack-roadmap)**
(workspace "Projects"), with four lists: **✅ Done** (one card per shipped
version/milestone, e.g. "v1.4.0 — Backup & sites trust"), **🔜 Next up** (mirrors
this file's "Ideas / not-yet-done" section below, one card per item), **🗄️
Backlog / later**, and **❌ Cut / won't do** (documents rejected ideas with the
reasoning, so they aren't re-litigated). Keep the board in sync whenever the
roadmap changes here: moving a card from "Next up" to "Done" when a feature
ships (and adding a version-summary card there), adding new cards when new
ideas come up, and updating "Ideas / not-yet-done" below and the board
together — they should never drift apart.

## Run (load it in Chrome)

There is **no build step** — it's plain ES modules, no bundler, no dependencies.

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select the **`extension/`** folder
4. Pin the extension; click it for the popup, or open the dashboard from the
   popup's "Open full dashboard" button (it's the `options_ui` page).

After editing code: click the **reload** icon on the extension card. For the
service worker, use the "service worker" link on that card to open its DevTools
and see logs. Popup/dashboard each have their own DevTools (right-click → Inspect).

Dev tooling runs from the repository root and uses **pnpm** (never npm — see the core rules above):

```bash
pnpm install
pnpm exec puppeteer browsers install chrome   # once — Chrome for Testing, for the E2E suite
pnpm test            # unit + integration (node --test), ~560 tests, seconds
pnpm typecheck       # tsc --checkJs over the extension, 0 errors expected
pnpm test:e2e        # real extension in Chrome for Testing, ~150 tests, about eight minutes
```

`pnpm-workspace.yaml` sets `allowBuilds: puppeteer: false` (pnpm 11 otherwise
aborts the install on puppeteer's postinstall).

## Architecture (data flow)

```
                 ┌────────────────────────────────────────────┐
 browser events  │           background.js  (SW)              │
 ───────────────▶│  tracking engine: one "current segment"    │
 tabs/windows/   │  commit elapsed → addTime()/addVisit()     │
 idle/alarms     │  state in chrome.storage.session           │
                 └───────────────┬───────────────┬────────────┘
                                 │ messages       │ writes
                  getLive/flush/ │                ▼
                  setEnabled/    │        chrome.storage.local
                  runBackup/...  │        ttt_day_<YYYY-MM-DD>, ttt_index,
                                 │        ttt_settings, ttt_meta
        ┌────────────────────────┴───────────┐
        ▼                                     ▼
   popup/ (quick view)              dashboard/ (full analytics + settings)
   read storage + getLive           read storage, render charts, edit settings
```

The **background service worker is the only writer of tracked time.** The dashboard also changes
history (merge, import, delete, demo), so **every data write takes one lock** (`storage/lock.js`,
`withDataLock`, a Web Lock shared by all extension pages). It is not re-entrant: a public storage
function takes it, and code already holding it calls the `*Unlocked` variant (migration steps too).
It may take the settings lock inside, never the reverse. Popup and
dashboard read `chrome.storage.local` directly for rendering and send messages to
the worker for actions (toggle tracking, flush, run backup, prune, focus control).

**The UI ⇄ worker protocol lives in one file, `src/lib/messages.js`**: `MessageMap`
types every request/response (checked by `tsc`), `sendMessage()` is the only way the
UI sends, and `parseMessage()` is the gate the worker validates through (it also
ignores messages from other senders). Adding a message means adding it to
`MessageMap` + `MESSAGE_TYPES` there and a `case` in `handleMessage()`;
`messages.test.js` fails if the two lists drift.

### The tracking engine (`background.js`)

- **All decisions are in `src/lib/engine.js`, which is pure**: `step(state, context, clock, options)` gets what the
  browser reports and returns the next state and what to add to history. `background.js` only reads the browser,
  calls it under the mutex (`locked`) and stores the result (`commitSegment`: time, visit and open segment in one write).
- One segment is open at a time, saved as `ttt_open` in `storage.local`, so a closed browser loses little. Every
  event and the **30-second tick** (`ttt_tick`, `TICK_SECONDS`) commits it and opens the next one.
- A segment is `active` (window in focus, input within `idleSeconds`) or `watching` (window in focus, the page plays
  sound, nobody touches the computer; up to `media.maxMinutes`, with a minute of grace for silence). A locked
  screen never counts. The stretch before going idle is recorded as *unsure* (`g`); `strictCounting` leaves it out.
- **A gap** (sleep, a closed browser; anything over 90 s without a sign of life) credits at most 15 s, the middle
  of one tick. Clocks: `performance.now()` inside one worker run, wall time across runs.
- `engine.test.js` and `simulation.test.js` simulate days of use with known truth; `truth.e2e.mjs` compares a real
  browser with a real clock. Change the engine only with both green.
- `checkLimits` raises notifications; `worker/blocking.js` closes sites (below); `checkFocusSchedule` (run from
  the tick) starts scheduled focus sessions. A 60-minute `ttt_backup` alarm runs auto-backup when due.

### Blocking (`lib/rules.js`, `lib/commitment.js`, `worker/blocking.js`)

- `ruleReason(domain, settings, usage, now)` (pure) is the only place that decides whether a limit or blocked
  hours close a site. Limits come from `stats.limitsFor`; only those in `limitActions` block. Focus sessions are
  decided in `lib/focus.js`. `worker/blocking.js` redirects tabs, sets a precise alarm for the moment a limit runs
  out, and lets tabs go when nothing blocks them. All three share one block page, which asks the worker (`getBlock`).
- **The rule lock**: `commitment.js` (pure) says whether a settings change loosens a rule. Loosening goes to
  `ttt_pending` (`storage/pending.js`) and is applied by the worker when due; tightening applies at once. It is
  enforced where settings are written, so a new way to loosen a rule must be known to `commitment.js`. Known gaps,
  by choice: changes received from another device, and deleting a site's history or merging
  it into another site (both take its used time away).

## Data model

One record **per day**, keyed `ttt_day_<YYYY-MM-DD>` (local date, no UTC drift):

```js
{
  domains: { "youtube.com": { t: 3600, v: 5, dh: { "20": 3600 } }, ... },
  // t = seconds, v = visits, dh = sparse per-domain hourly map (schema v2)
  // optional parts of t (v6): w = watching, g = unsure; missing on days recorded before 3.0
  hours:   [/* 24 numbers */]                           // seconds per hour-of-day
}
```

Supporting keys in `chrome.storage.local`:

- `ttt_index` — sorted array of day-keys that exist (avoids scanning all storage).
- `ttt_settings` — see `DEFAULT_SETTINGS` in `src/lib/storage.js`.
- `ttt_meta` — `{ version, firstDay, installedAt }`.
- `ttt_sess_<YYYY-MM-DD>` — **optional** (schema v3, only while `settings.sessionLog`
  is on): that day's visits as `[domain, startSecond, seconds]`, adjacent segments of
  the same site merged when the gap is ≤ `SESSION_GAP_SECONDS`. Powers the per-site
  visit-length distribution. Not part of the day record; file export includes them by
  default, the `storage.sync` backup does not (`exportAll({ sessions: false })` — they
  wouldn't fit the quota).
- `ttt_open` — the open segment; `ttt_pending` — loosened rules that wait for the rule lock.
- `ttt_focuslog` — finished focus sessions (capped at 300), for the focus history.

Schema is **v6** (`SCHEMA_VERSION`; v2 added the per-domain `dh` map, v3 the optional
session keys, v4 per-product buckets for multi-product hosts, v5 the cache of other devices' days,
v6 how the time was counted: `w` and `g` inside a record and `bg`, background listening, beside `domains`).
`storage.migrate()` runs on `init()`. The v3 and v5 steps are intentionally no-ops; the v4 step rewrites
no history and only records `meta.productSplitFrom`, the day the split began.

### Other devices (merge)

**The one rule: `ttt_day_*` holds only this device's own data, and nothing merged is ever written into it.**
Other devices' days are cached as `ttt_remote_<device>_<day>` (`{domains, hours, seq}`), described by
`ttt_merge` (peers, which days exist, site-merge aliases). Reads come in two kinds:

- **Combined** (`getDay`, `getDays`, `getIndex`, `countPrunable`: `storage/combined.js`) for everything that
  *shows* data. With no peers it returns exactly what is stored.
- **Local** (`getLocalDay`, `getLocalDays`, `getLocalIndex`: `storage/days.js`) for everything that *writes*,
  exports or backs up. Using a combined read there would store other devices' time as this device's and count
  it twice from then on; `remote.test.js` fails if a writer module does.

`lib/merge.js` (`combineDay`, pure) adds devices up, but counts once what two devices share exactly (history
restored on both, or a copied profile): a whole record, or a fractional hour, equal to a tenth of a second.
Short whole values are never treated as shared. `applyRemote` is idempotent (per-day `seq`), treats ids and
records as untrusted, ignores this install's own and former ids (`meta.ancestors`), and caps peers at 10.
A backup carries the cache in a separate `remote` section (not the sync copy or the undo copy), and a restore
puts it back into the cache only. `settings.merge` is device-local like `settings.backup`
(`DEVICE_LOCAL_SETTINGS`). Retention, "delete all" (which also turns merge off) and site merges (as aliases,
applied before combining) cover the cache.

**Sync engine** (`lib/sync/`, run only by the worker: the tick via `maybeSync`, `syncNow`, `settingsChanged`;
outside the tracking mutex, its own `ttt_merge` lock). Channels: `dav` (the backups' WebDAV folder and
credentials) and `folder` (a handle saved as `SYNC_FOLDER`; `NEEDS_PERMISSION` when the worker may not use
it). Files per device: `-manifest`, one per month, `-shared` (`format.js`); gzip, plus the backup passphrase
when `encrypt` is on (`createCipher`: one salt per writer, a fresh IV per file, keys derived once).
Rules to keep: one writer per file; **the manifest is written last** and a file that doesn't match its
checksum is left for later; with encryption on, readable files are refused; a manifest under our id with a
`writer` nonce we never wrote means a copied profile (`fork`: new id, old one in `ancestors`, which also
tells every device to drop that id); a history that shrank to under half is not published without
`confirmShrink`; `ttt_merge_out` keeps writers and published counts through "delete all"; a device deletes
files left under its own former ids.

**Connecting and leaving.** `previewSync(channels)` reads what is on the channels and **writes nothing**
(per device: days, time, records already here, tag and category differences). `disconnect` and
`leaveChannel` run inside the sync lock, so a tick can't publish again in between. A goodbye
(`removed: true` manifest) is written only when this device stops publishing altogether: leaving one of
several channels just deletes the files there, or the others would stop its updates. A peer archived
because it said goodbye (or came from a backup) is `restored`, so hearing from it makes it active again;
one the user stopped or removed (`ignored`) stays that way.

**The Devices screen** (`dashboard/devices.js`) is the only place sync is switched on: preview first, and for
each device found include, leave out (`ignorePeer`) or "this was this computer" (`addAncestor`, which deletes
that id's files). Around it: importing an active peer's backup, importing a CSV while paired and "this was
this computer?" after restoring a synced install's backup into an empty one are asked about (`dataio.js`),
and "Delete all" offers to withdraw this device's files first. `lib/mergeNote.js` is the "includes your
other devices" line in the popup and dashboard: wherever combined totals are new, show it.

**The Google Sync channel** (`sync/googleSync.js`, quota rules in `lib/syncQuota.js`) shares ~100 KB with
the cloud backup: 48 KB are reserved for device sync (12 KB per device for up to four; more devices shrink
every share) and the backup takes the rest, so with it on the backup keeps about half the history. The
engine publishes only the newest days that fit (never under 8, else `SYNC_NO_ROOM`), without per-site
hours, at most every 10 minutes; `coverageFrom` keeps peers from deleting what merely left the window.
Test sizes with `tests/helpers/sync-area-mock.js` (UTF-8 bytes, items, write rate), never string length.
**Switching this channel on** must say that the cloud backup gets shorter and run one forced backup first
(`makeRoomInGoogleSync`), or the old large backup can leave no room (the shrink guard refuses an automatic
shorter one).

**Shared tags and categories** (`lib/shared.js`, pure; `storage/sharing.js`). `ttt_shared` exists only after
`startSharing()` (or the first `applyShared`). It holds a last-writer-wins register per site category, per tag
and per tag member; deletions are remembered for 180 days, and a rename is a deletion with `to`, which
redirects edits made under the old name (two different renames of one tag leave both names). The stamp is
taken in `writeSettingsUnlocked`, the one place settings are written, so write settings no other way;
`applyShared` writes directly so received changes aren't stamped again. Stamps are wall-clock but always
later than anything seen. **Do not clamp incoming times to "now"** (see the comment in `shared.js`). Limits and
budgets stay per device; a rename or delete received from a peer moves or drops this device's tag budget and
daily limit. Editor limits (30 tags, 200 sites) block additions only: never truncate a merged result.

Why per-day records: each tracking commit rewrites only one small object instead
of one giant blob, which keeps writes cheap as history grows. Measured: reading three
years of history takes ~90 ms, so pre-aggregated rollups were deliberately not built —
revisit only if `scale.e2e.mjs` starts failing its budget.

**Rules** (`blacklist`, the focus block and allow lists, `siteLimits`) are matched with
`utils.ruleCovers(rule, domain)`, never with `includes()` or a direct key lookup: a rule on a
`PRODUCT_HOSTS` domain also covers its products, and a site limit sums everything it covers.

**Domains** are bucketed by registrable domain when `groupSubdomains` is on
(`blog.example.com` → `example.com`), except for the known product subdomains of
multi-product hosts (`PRODUCT_HOSTS` in `utils.js`: `mail.google.com` stays its own
bucket). The registrable domain comes from the real **Public Suffix List**, baked into
`src/lib/psl.js` (generated by `scripts/build-psl.mjs`; refresh it every few
months, it is a normal reviewed commit — the extension never fetches it). Because the
private section is included, `alice.github.io` and `bob.github.io` are separate sites.
IPv4/IPv6 addresses and single-label hosts (`localhost`) are never grouped.

## File map

| File | Responsibility |
|------|----------------|
| `manifest.json` | MV3 manifest. Permissions: storage, tabs, idle, alarms, notifications, unlimitedStorage; optional: favicon and `https://*/*` (see `hostAccess.js`). Name, description and shortcut labels are `__MSG_…__` keys. |
| `_locales/{he,en,ar,ru,es,fr}/messages.json` | Chrome's manifest localization (5 keys each): the store title/summary and shortcut labels. Not the in-app UI strings. |
| `background.js` | Service worker entry = tracking engine + focus state machine + message router + alarms and event wiring. The self-contained parts live in `src/worker/`: `notifications.js` (limit/budget notifications, dedupe, snooze, storage warning), `jobs.js` (hourly jobs: auto backup, weekly summary, stale-backup warning, scheduled report), `focusState.js` (focus-session state helpers). |
| `src/lib/utils.js` | Pure helpers: dates/day-keys, domain extraction (`registrableDomain`), duration formatting, favicons. No chrome/DOM. |
| `src/lib/psl.js` | **Generated** Public Suffix List rules (`scripts/build-psl.mjs`) — don't edit by hand. |
| `src/lib/storage.js` | Facade over `src/lib/storage/`, which holds all `chrome.storage.local` access, layered `keys`, `lock` -> `settings` (defaults, write lock, map-setting helpers) -> `days` (day records, index, meta, tracking commits) -> `logs` (focus log, session logs) -> `maintenance` (prune, delete, alias merge) -> `transfer` (export/import, undo, settings-only restore); `migrations` (snapshot + rollback). Import from `storage.js`, not the parts. |
| `src/lib/snapshot.js` | **Pure** validation of everything imported (JSON export, cloud backup, CSV-built snapshot): day keys, hostnames, numbers, sessions, focus log, settings. `importAll` runs it first; `backup.*` is never taken from a file. |
| `src/lib/categories.js` | Category definitions + default domain→category map + `categorize()`. `categoryTable(settings)` adds the person's own categories and scores; pass it wherever categories are shown or scored. |
| `src/lib/engine.js` | **Pure** measuring engine (see "The tracking engine"). |
| `src/lib/record.js` | **Pure** helpers for the parts of a record (`w`, `g`, `bg`), and leaving them out for older readers. |
| `src/lib/{rules,commitment,focus}.js`, `src/worker/blocking.js`, `src/lib/storage/pending.js` | Limits that block, blocked hours, the rule lock and focus decisions (see "Blocking"). |
| `src/lib/importers.js` | Recognizes other trackers' exports by shape (JSON and CSV); falls back to `csvimport.js`. Built from made-up files. |
| `src/lib/storage/retention.js` | Deleting old days only for a period the person chose, and never because the clock jumped. |
| `src/lib/rating.js` | **Pure**: when the popup may ask for a rating (once, after 14 days with 7 days of use). |
| `src/dashboard/{howCounted,blocking,categories,retentionNote}.js` | How a total was counted; the Blocking panel; own categories and the queue of uncategorized sites; the note about kept history. |
| `src/lib/stats.js` | **Pure** analytics over day records (aggregation, categories, focus score + weekly trend, heatmap, streaks, trends, budgets, session stats, any-range comparison). |
| `src/lib/charts.js` | Dependency-free SVG charts (bar, donut, heatmap, sparkline). CSP-safe; gradient ids are unique per chart. |
| `src/lib/backup.js` | Facade over `src/lib/backup/`: `payload` (serialize, compress, encrypt), the targets `sync` (`storage.sync`, chunked by *stored* size), `endpoint` (custom REST), `folder` (local folder) and `dav` (WebDAV with versions), and `run` (`runAutoBackup`, staleness). Import from `backup.js`, not the parts. |
| `src/lib/crypto.js` | Optional AES-256-GCM backup encryption (PBKDF2 key from passphrase), optionally gzipping first. |
| `src/lib/compress.js` | gzip/gunzip via the platform's CompressionStream (size-capped on read), base64 helpers, the plaintext compressed wrapper. |
| `src/lib/i18n.js` | Small core: `t()`, `localize()`, direction/locale tables, lazy per-language loading. |
| `src/lib/locales/{he,en,ar,ru,es,fr}.json` | The UI strings (~800 keys each), `fetch()`ed on demand. Add keys with `scripts/add-strings.mjs`. |
| `src/lib/messages.js` | The typed UI ⇄ worker protocol (`MessageMap`, `sendMessage`, `parseMessage`). |
| `src/lib/csvimport.js` | Tolerant CSV parser/mapper for imports (aliased headers, RescueTime-style, hourly detail). |
| `src/lib/achievementContext.js` | Evaluates and records achievements from storage (the worker, hourly; the dashboard announces them). The catalog stays pure in `achievements.js`. |
| `src/dashboard/liveRefresh.js` | Re-reads settings and data when something else changes them, without overwriting a field being typed in. |
| `src/lib/hostAccess.js` | The optional access to one backup server: `originPattern`, `hasHostAccess`, `requestHostAccess` (only from a click in `dashboard/serverAccess.js`; the worker never asks) and `releaseUnusedHostAccess`. |
| `src/lib/sync/{format,channels,googleSync,engine}.js` | Device sync: the file format, the WebDAV, folder and Google Sync channels, and the engine (`syncNow`, `maybeSync`, `previewSync`, `disconnect`, `leaveChannel`, `unpublish`, `syncStatus`). |
| `src/lib/mergeNote.js` | **Pure**: which line to show when totals include other devices, from `syncStatus()`. |
| `src/lib/shared.js` | **Pure** rules for tags and categories shared between devices (registers, tombstones, renames). Stored by `storage/sharing.js`. |
| `src/lib/merge.js` | **Pure** `combineDay`: one day across devices, shared history counted once. |
| `src/lib/storage/{identity,remote,combined}.js` | This install's id and former ids; the cache of other devices' days; the combined view that readers use. |
| `src/lib/{platform,dataConsent}.js`, `src/dashboard/{unsupported,dataConsent}.js` | What differs in browsers without a folder picker or site-icon API, and Firefox's consent before anything is sent. Anything new that sends data must call `assertDataConsent` (HTTP goes through `backup/request.js`, which does). Feature checks only. |
| `src/lib/releaseNotes.js`, `src/whatsnew/*` | What each version brought (keys into the locale files) and the page an update opens. Every version, a patch too, needs an entry in `RELEASES` (`releaseNotes.test.js`). `ttt_meta.updateNote` (`{version, from, at, closed}`) keeps the popup's summary until it is closed. |
| `src/lib/demo.js` | Removable demo data for the welcome screen (`loadDemo` / `removeDemo`). |
| `src/popup/*` | Toolbar popup: today total, live counter, top sites, 7-day mini chart, tracking toggle, focus session. |
| `src/dashboard/dashboard.js` | Entry: tab roles & keyboard, wiring; registers handlers in `core.js`'s `actions`. |
| `src/dashboard/core.js` | Shared state (`settings`, `currentRange`, `cache`… exported as ES live bindings with setters), `$`/`$$`, `send`, `actions` registry (avoids import cycles), modal helpers. |
| `src/dashboard/{overview,compare,budgets,sites,siteDetail,insights,settings,settingsEditors,dataio,demo}.js` | One module per area of the Overview / Sites / Insights / Settings tabs. |
| `src/dashboard/devices.js` | The Settings panel for sync between devices (connect with a preview, channels, peers, disconnect) and the note above the totals. |
| `src/blocked/*` | Focus-mode block page (with "allow 10 minutes"; none in strict mode). |
| `tests/*.test.js` | `node:test` unit + integration tests (`pnpm test`); `helpers/` holds the chrome.* mocks. |
| `tests/e2e/*.e2e.mjs` | Puppeteer end-to-end tests against the real extension; `harness.mjs` launches Chrome for Testing with it loaded. |
| `scripts/` | `brand` (the logo mark and palette, one source), `icons` (toolbar icons + `src/brand-mark.svg`), `brand-apply` (mark into the README banner, hero and site), `add-strings` (add a UI string to all six locales), `build-psl`, `fixture` (deterministic synthetic history), `screenshots` + `promo-tiles` (store graphics), `release-notes` (CHANGELOG → release body), `listing-text` (the English description in STORE_LISTING.md → `store-assets/listing-text/description-en.txt`). |
| `tsconfig.json`, `tests/types/` | `tsc --checkJs` setup; `chrome-storage.d.ts` fixes `storage.get()` result typing. |
| `package.json` | Dev-only (scripts + devDependencies, `"type":"module"`); the extension has no deps/build. |
| `scripts/build-firefox.mjs`, `scripts/firefox-strings.json` | The Firefox package: manifest rewrite and reworded strings (`firefox.test.js`). See `docs/BROWSER_SUPPORT.md` and `FIREFOX_LISTING.md`. |
| `scripts/build.ps1` | Builds `timetrack-v<version>.zip` from `extension/` into `dist/chrome/` and `dist/edge/` (store uploads) and moves earlier versions' zips to `archive/<version>/<browser>/`. |
| `scripts/build-site.mjs` | Builds the website (en at the root, he in `he/`, privacy and changelog pages) into `.artifacts/site/`; `site.test.js`. |
| `scripts/make-release-banner.mjs` | Generates a themed per-version GitHub Release banner SVG — see "READMEs and release banners". |
| `docs/PRIVACY.md` / `PRIVACY.he.md` / `docs/BROWSER_SUPPORT.md` / `store-assets/STORE_LISTING.md` | Privacy policy (English primary, Hebrew in its own file), Chrome Web Store submission pack (English; other languages in `listing-text/description-<lang>.txt`), Edge/Firefox notes. |
| `icons/*` | Generated gradient clock icons (16/32/48/128). |

## Conventions & constraints

- **No external dependencies, no build step.** Everything is native ES modules
  loaded via `<script type="module">` and the SW's `"type": "module"`. Keep it
  that way unless there's a strong reason; charts are hand-rolled SVG precisely to
  avoid a Chart.js-style dependency and CSP headaches.
- **Errors and text:** an error of ours carries a `code` (plain English `message`); what the user sees is
  chosen at display time with `errorText()` (`lib/errors.js`). `translation.test.js` fails on Hebrew
  written into code outside the per-language tables in `utils.js`.
- **CSP:** extension pages forbid inline scripts. No inline `onclick`, no `eval`.
  Inline `style="..."` attributes are fine and used for data-driven styling.
- **Pure vs. effectful split:** `utils.js` and `stats.js` must stay free of
  `chrome.*` and DOM so they're trivially testable and reusable. Storage access
  goes through `storage.js`; only `background.js` *writes* tracking data.
- **Theming:** all colors are CSS variables; charts read them via
  `getComputedStyle`. Light/dark/auto handled by `data-theme` on `<html>`.
- **Accessibility is enforced, not aspirational.** axe-core runs over every screen, in
  both themes and an RTL language (`a11y.e2e.mjs`), and `contrast.test.js` computes
  WCAG AA ratios straight from the CSS tokens. Use the *text-safe* tokens for text
  (`--accent-text`, `--dim`, `--faint`, …) and the plain `--accent` only for fills and
  borders; give every control an accessible name (`data-i18n-aria` / `data-i18n-ph`,
  or `aria-labelledby` on settings rows); keep tabs/rows/dialogs keyboard-operable
  (modals go through `watchModals`: focus trap, Escape, focus restore). Inline
  `<span>`s ignore `width`/`height` — progress fills need `display:block`.
- **Types:** the code is plain JS, type-checked with `pnpm typecheck` (`tsc --checkJs`,
  `noUnusedLocals`, 0 errors expected). Annotate with JSDoc; DOM lookups in the
  dashboard use the `any`-typed `$`/`$$` from `core.js`.
- **i18n:** UI text lives in `src/lib/locales/<lang>.json` — six languages: `he`
  (default, source, RTL), `en`, `ar` (RTL), `ru`, `es`, `fr`. They are `fetch()`ed
  lazily (the service worker can't `import()` JSON), so `setLang()` is **async** —
  always `await` it. In HTML use `data-i18n` / `data-i18n-ph` (also becomes the
  `aria-label`) / `data-i18n-title` / `data-i18n-aria` and call `localize()`; in JS use
  `t(key, vars)`. **Add strings with `node scripts/add-strings.mjs new.json`**, which
  writes all six files and refuses a missing language or a `{placeholder}` mismatch;
  `i18n.test.js` fails the build if any language's key set or placeholders drift from
  `he`, and an E2E test loads every language and fails on a raw key in the UI.
  Direction/locale come from the
  `LANG_META` lookup (`dir()`/`locale()`) — extend that table, don't hardcode a
  he-or-not binary anywhere; the same applies to `utils.js`'s
  `weekdaysShort()`/`weekdaysFull()`/`DURATION_UNITS`, which use the same
  per-language lookup pattern. `setLang()` also flips `formatDuration` units.
  **Manifest strings are separate:** the extension's name, description and shortcut labels
  use Chrome's `_locales/<lang>/messages.json` (`__MSG_…__` in `manifest.json`,
  `default_locale: "en"`), which follows the *browser* language, not the in-app setting.
  The Web Store dashboard only offers a per-language listing for languages that exist
  there, and takes the title and short description from these files. A new UI language
  needs a `_locales` folder too (`package.test.js` fails otherwise); keep the short
  descriptions equal to `store-assets/STORE_LISTING.md` (`docs.test.js`).
  When setting `document.documentElement.lang` from settings, use
  `i18n.getLang()` (the normalized/fallback-applied value), not
  `settings.language` directly — three UI entry points do this correctly now
  (`dashboard.js`, `popup.js`, `blocked.js`); don't reintroduce a raw binary
  check when adding a fourth. Durations format via `formatDuration`/
  `formatClock`; dates via `locale()`.
- **Documents are English-primary.** READMEs, the roadmap, the changelog, guides, the privacy policy, the store
  listing and these instruction files are written in English. Another language is only a separate file named by
  language code (`README.he.md`, `PRIVACY.he.md`, `listing-text/description-ar.txt`); the main file is always
  English. Internal working notes in Hebrew do not belong in this public repository.
- **Time math:** all day-keys are **local** dates. Use `dayKey()` / `parseDayKey()`,
  never hand-roll date strings (UTC drift bugs).

## Settings shape

See `DEFAULT_SETTINGS` in `src/lib/storage.js`. Notable fields: `idleSeconds`
(min 15 — Chrome's `idle.setDetectionInterval` floor), `groupSubdomains`,
`retentionDays`, `dailyLimitMinutes` / `siteLimits` (notifications),
`categoryMap` (user overrides), `blacklist` (never-tracked domains, edited from
the Settings "untracked sites" panel and the per-site drill-down), `pinnedSites`
(domains pinned to the top of the Sites table), the `focus` sub-object
(work/break/`longBreakMinutes`+`longBreakEvery`, `mode`, and the
`blockCategories`/`blockDomains`/`allowCategories`/`allowDomains` lists — all
editable in the focus panel), and the `backup` sub-object (`syncEnabled`,
`endpointUrl`, `endpointToken`, `autoIntervalHours`, `lastBackup`,
`lastBackupStatus`). When settings change from the dashboard, it sends
`settingsChanged` so the worker re-applies the idle interval and refreshes.

1.5.0 added: `sessionLog` (opt-in visit log, off by default), `categoryBudgets`
(weekly seconds-per-category caps), and under `focus`: `strict` (no early exit /
pause) and `schedule` (auto-start entries, fired by `checkFocusSchedule` with a
10-minute grace window).

`categoryMap`, `siteLimits` and `categoryBudgets` are **plain objects**, not arrays
(the list is `MAP_SETTINGS`) — `deepMerge` (the engine behind `saveSettings`) only
ever *adds or overwrites* keys it sees in a patch; it can't delete one, since the
merge starts from a full copy of the old object and only touches keys present in the
new one. So **`saveSettings` throws for a map key**: use
`setSettingsMapEntry(key, entryKey, value)` / `removeSettingsMapEntry(key, entryKey)`
(and the `…Entries` batch forms), or `saveSettingsKey(key, wholeValue)`. Arrays
(`blacklist`, `focus.blockDomains`, `pinnedSites`, `focus.schedule`…) don't have this
problem — `deepMerge` replaces an array wholesale via `patch.slice()`. This bit two
features (category-mapping removal, site-limit clearing) before v1.4.0 and was made
unrepresentable in 1.5.0.

**List settings** (`blacklist`, `pinnedSites`, the focus lists and schedule: `LIST_SETTINGS`) are edited with
`updateSettingsList(path, change)`, which applies the change to what is stored now. Building the whole array
from a page's cached `settings` and saving it overwrites another page's edit.

Every settings write goes through `withSettingsLock`: read-modify-write without it
lost updates when two changes landed together (`backup.integration.test.js`:
"concurrent settings writes…"), so don't read settings, mutate and `chrome.storage.local.set` them yourself.

## Cloud backup

Two zero-infra targets plus manual file I/O:

1. **`chrome.storage.sync`** (`backupToSync`/`restoreFromSync`): serializes the
   snapshot (without session logs), **gzips it** (`compress.js`; encrypted backups gzip
   *before* encrypting — `encryptJSON(obj, pass, { gzip: true })` sets `zip: 'gzip'` on the
   envelope), and splits the result into chunks (`ttt_sync_<n>` + `ttt_sync_meta`) to
   respect the 8,192-byte/item, 102,400-byte/total sync quota.
   **The quota counts key + `JSON.stringify(value)` in UTF-8 bytes** — a JSON string
   full of `"` roughly doubles in size once escaped, which is why chunks are sized by
   their real *stored* size (`chunkForSync`, `SYNC_ITEM_BYTES`/`SYNC_TOTAL_BYTES`),
   the total is verified. `daysThatFit` picks how many of the newest days fit (binary
   search on the *compressed* size, estimated without encrypting since PBKDF2 is slow),
   then the real packed size is checked and the day count tightened if the estimate was
   optimistic. If history still exceeds the quota, **oldest days are left out** of the
   sync copy (local data is untouched): ~365 days survive on the synthetic 3-year fixture,
   up from 83 (plaintext) / 59 (encrypted) before compression. gzip only gets ~4.6× on
   this data, so it is a year of history, not a decade.
   The write is **all-or-nothing and non-destructive**: one `set()` overwrites the old
   chunks and the meta, *then* leftover chunks are removed (only a quota error falls back
   to freeing the old copy first). `meta.sha` (SHA-256 of the payload) is verified on
   restore, because another device receives the items one by one and could otherwise read
   a mix of two backups. Restore understands every format ever written (plain, encrypted,
   compressed, compressed + encrypted). `sync.e2e.mjs` checks all of this against real
   Chrome's quotas; what no local test can show is Google actually delivering the items
   to a second signed-in device.
   The old character-count chunking passed the mock and failed in real Chrome with
   `kQuotaBytesPerItem` — keep the sync mock in `backup.integration.test.js` (`measure`) byte-accurate.
2. **Custom REST endpoint** (`backupToEndpoint`): `POST` the snapshot to an
   **HTTPS-only** URL (enforced) with an optional `Authorization: Bearer <token>`.
3. **File export/import** (`exportAll`/`importAll` in `storage.js`, wired in the
   dashboard): JSON (full, re-importable) and CSV (full or current-view rows).
   Import modes: `merge` (keeps the larger time/visits per domain/day — safe to
   re-import) or `replace` (wipe first). Import auto-detects encrypted envelopes.
   The CSV importer (`csvimport.js`) accepts aliased headers, RescueTime-style
   exports and optional hourly columns, and reports skipped rows.

**Secrets never travel in snapshots.** `exportAll` strips `backup.passphrase` and
`backup.endpointToken` (`stripSecrets`) from every target (file, sync, endpoint);
`importAll` keeps this device's own credentials instead of overwriting them, and
forces `encrypt` off when there is no passphrase (so a restore can't silently turn
encryption into a no-op). Before 1.5.0 both were exported in clear text.

**Checked before anything changes:** `importAll` and `importSettingsOnly` verify the snapshot's checksums
(`integrity.sha` over the days, `restSha` over sessions, focus log and settings) and throw `CHECKSUM`
unless `allowDamaged` (the UI asks first). Anything that cuts a snapshot down must recompute or delete
`integrity`. Restored settings are laid over the local ones key by key (`restoreSettings`), never over the
defaults. The UI defaults to merge without settings, and asks for a passphrase on `ENCRYPTED` and
`BAD_PASSPHRASE` alike (`withPassphrase`).

**Replace is safe, and undoable (1.7.0):** `importAll` validates the snapshot, saves the current
data as a one-step undo copy (`ttt_prev_snapshot`, `undoLastReplace()`, the Settings button), writes the
new days in one `set()` and only then removes what the snapshot lacks. History older than the retention
setting makes retention "keep everything" instead of being pruned.

**Each target runs on its own** (`backup/state.js`, `ttt_backup_state`; never exported): `lastOk`, `fails`,
`nextAt`, `days` and `enabledAt` per target. `runAutoBackup()` runs only the targets that are due (retry
after 1, 2, 4… hours, capped at the interval); `force` ("Back up now") runs all of them. Stale warnings are
per target, counted from its last success or from when it was configured; a changed address starts a fresh
record. `settings.backup.lastBackup` is only "the last time anything was stored". Call `syncBackupTargets`
after backup settings change (the worker does it on `settingsChanged`). Runs are serialized.

**Shrink guard:** an automatic sync, WebDAV or folder backup with under half the days of the last one is
refused (`SHRINK`); a forced one goes through, and for WebDAV and folder then deletes no older file.

**Files** (WebDAV and folder) are `timetrack-backup-<date>-<HHMMSS>-<install id8>.json`. Rotation matches
only this install's id; other installs' files and pre-2.1 names are listed and restorable, never deleted.

**Network and failure rules:** every request goes through `backup/request.js` (30 s timeout that covers the
body, `redirect: 'error'`, `credentials: 'omit'`). `encrypt` without a passphrase throws
`NEEDS_PASSPHRASE` in the payload builders: never fall back to plaintext.

**Encryption (`crypto.js`):** when `backup.encrypt` + `backup.passphrase` are set,
the snapshot is AES-256-GCM encrypted (PBKDF2-SHA256 key) before it leaves the
device, for both sync and endpoint targets — the server/sync see only ciphertext.
`isEncrypted()`/`decryptJSON()` handle restore; `restoreFromSync` throws
`{code:'ENCRYPTED'}` when a passphrase is needed so the UI can prompt. File export
stays plaintext by design (a local file the user already controls).

## Focus mode (Pomodoro + blocking)

Runtime session lives in `storage.local` (`ttt_focus`), so it survives a browser restart; snapshotted at start so
editing settings mid-session doesn't change it. It runs a **Pomodoro state
machine** (`checkFocusExpiry`): `work → break → work … → done` across `totalCycles`
(fields `phase`, `cycle`, `workMs`, `breakMs`; plus `longBreakMs`/`longBreakEvery`
— every Nth completed work cycle earns the longer break when configured, else the
normal break). Blocking is enforced only during `work` phases via `blockingLive()`.
Two modes (`mode`): **block** (block the chosen categories/domains) or **allow**
(block everything *except* the allowed ones). Both modes combine categories with an
explicit per-domain list (`blockDomains`/`allowDomains`), all edited in the focus
Settings panel. While a work phase is live, `chrome.tabs.onUpdated` (and `enforceAllTabs`
at start / on each work resume) redirect any blocked tab to `src/blocked/blocked.html` (a web-accessible resource, `use_dynamic_url`). The
address is bare: the page the tab was on is kept in `storage.session` under `K.blocked(tabId)` (removed with the
tab) and the block page never reads a URL from its own query string. The popup starts/stops sessions via
`startFocus`/`stopFocus`/`getFocus`; `chrome.commands` also toggles focus/tracking.
No host permission is needed for it: redirection uses the existing `tabs` API.

1.5.0 additions: **strict mode** (`focus.strict`, snapshotted into the session) removes
every escape hatch during a work phase — `stopFocus` is refused (`{refused:true}`),
the popup hides "end", the keyboard command does nothing, and the block page shows no
snooze. Otherwise the block page offers **"allow 10 minutes"** (`snoozeFocus` sets
`pausedUntil`; `blockingLive` honours it and `checkFocusExpiry` resumes enforcement).
**Scheduled sessions** (`focus.schedule`) start from the 30-second tick
(`checkFocusSchedule`; fired entries are deduped in `storage.session` so a worker
restart can't double-start). Finished sessions are appended to `ttt_focuslog`
(`logFocusSession`) and summarised by `stats.focusLogStats` on the Insights tab.

## Migrations & weekly summary

- **Migrations:** `storage.migrate()` runs on `init()`, applying any registered
  `MIGRATIONS` (`src/lib/storage/migrations.js`) whose target exceeds the stored
  `meta.version`, then stamps `meta.version = SCHEMA_VERSION`. Existing data is
  snapshotted first and restored if a step throws. The snapshot holds the settings with their
  secrets, so it is deleted when the migration ends. A snapshot found at startup is restored only if it
  is marked `pending` and the version never advanced; **never restore any other one** (2.0 kept its
  snapshot after succeeding, and restoring it would erase everything tracked since). Append future data
  transforms there.
- **Weekly summary:** the hourly backup alarm also calls `maybeWeeklySummary()`,
  which fires one digest notification on the configured `weekStart` weekday
  (deduped via `meta.lastWeeklySummary`).

> **Google Drive note:** a true Drive backup needs an OAuth2 client_id configured
> in Google Cloud Console and added to the manifest (`oauth2` + `identity`
> permission). It's intentionally **not** wired up here to keep the extension
> install-and-go. The custom-endpoint option covers self-hosted cloud backup
> without per-user OAuth setup. If asked to add Drive, extend `backup.js` with a
> `backupToDrive()` using `chrome.identity.getAuthToken` and the Drive `files`
> API, and surface it next to the other targets in the Settings panel.

## Analytics features (where they live)

- **Limits and budgets** (`stats.limitsFor` / `limitProgress`): the one pure calculation of what applies to
  a site and how much is used, shared by `checkLimits` and the popup. A new kind of limit goes there, in
  `TEXTS` in `worker/notifications.js` and in `SNOOZABLE`. A tag changes only through `saveTag` /
  `removeTag`, so its weekly budget and daily limit move with it.
- **Focus score** (`stats.focusScore`): weights each category's time by its
  `score` (+1 productive / 0 neutral / −1 distracting) → 0–100.
- **Heatmap** (`stats.weekHourHeatmap` + `charts.heatmap`): weekday × hour-of-day.
- **Trends** (`stats.trend`): current vs. previous equal-length period (% change).
- **Insights** (`stats.generateInsights`): plain-language this-week-vs-last-week
  observations; returns raw `{key, vars}` that the UI localizes (cat/weekday).
- **Per-site hourly** (`stats.domainHourly` → the full 24h shape;
  `stats.domainPeakHour` → its busiest hour): both from the per-domain `dh` map.
  The drill-down charts the hourly shape next to the daily timeline.
- **Categories** (`categories.js`): defaults + user overrides via the Settings
  category editor; everything else falls back to `other`.
- **Weekly focus-score trend / best week** (`stats.weeklyFocusScores`, `bestWeek`) and
  the **goal-met streak** (`stats.goalStreak`, distinct from the tracking streak).
- **Category budgets** (`stats.categorySeconds`, `budgetStatus`): weekly caps; progress
  bars on Overview (`budgets.js`), 80% / 100% notifications from `checkLimits`.
- **Any-range comparison** (`compare.js` → `stats.trend` + `stats.siteChanges`): the
  Overview compares this-vs-previous period, or any two custom ranges, with the
  biggest per-site movers.
- **Visit-length distribution** (`stats.sessionStats` over the optional session log,
  rendered in the site drill-down).

## Common gotchas

- **Firefox has `notifications.onButtonClicked` but refuses a notification with `buttons`** (it throws, so the
  whole notification is lost). Detecting the event tells nothing: `worker/notifications.js` retries without buttons.
- **Puppeteer can't open `moz-extension://` pages in Firefox** (WebDriver BiDi refuses). Drive a real Firefox
  through Marionette instead.
- **A picked folder does not stay allowed by itself.** After a real browser restart `queryPermission` answers
  `prompt` again and the worker can't ask, so folder backup, reports and folder sync stop (`NEEDS_PERMISSION`).
  `requestPermission` from a click then offers "this time / every visit"; only **every visit** survives later
  restarts. Every message that asks for access says so (`sync.test.js` checks the strings).
- **Puppeteer's `enableExtensions` is not a restart or an update.** Each launch installs the extension again
  (`onInstalled` reason `install`, which resets the language), and after swapping files the old service-worker
  script can keep running. To check a restart, install once with `chrome.developerPrivate.loadUnpacked` and
  relaunch without loading anything; to check an update, swap the files and call
  `chrome.developerPrivate.reload(id)` with developer mode on (what the reload button does).
- **Chrome returns stored objects with their keys sorted**, so never compare a stored object with an
  in-memory one through `JSON.stringify`; compare fields. The Node mocks keep insertion order, so only
  the E2E suite catches this.
- The service worker is **ephemeral**. Don't keep important state only in module
  variables — persist to `storage.session` (hot state) or `storage.local` (data).
  The `state` variable is a cache that's reloaded from `storage.session`.
- `idle.setDetectionInterval` minimum is **15 s**; `idleSeconds` is clamped to it.
- Reading `tab.url` requires the `tabs` permission (we have it) — no host
  permissions are requested, by design.
- Charts need a visible (non-`display:none`) container to measure `clientWidth`;
  that's why tab panels are rendered **after** being made active. If you add a
  chart, render it from `renderCurrentTab()` for the active tab, and re-render on
  resize/theme change via `rerenderCharts()`. SVG ids must be unique per chart:
  `url(#id)` resolves to the first match in the document, and a gradient inside a
  hidden tab doesn't render (this made every later chart's bars invisible until 1.5.0).
- **Tests and sound:** Puppeteer mutes Chrome, and a muted browser reports no `audible` tabs. `launch({ sound: true })`
  turns that off. `TT_BROWSER=<path>` runs the E2E suite in another Chromium browser (Edge passes);
  `TT_EXTENSION_PATH` runs it on an unpacked package; `TT_TRUTH_SECONDS=300` makes the accuracy run longer.
- **Branded Chrome ≥ 137 ignores `--load-extension`**, so the E2E suite uses *Chrome for
  Testing* (`pnpm exec puppeteer browsers install chrome`) with `enableExtensions`.
  The SW's in-memory `lastDomain`, and the real `chrome.idle` state of the machine
  ("locked" when you're away), can affect tracking tests — see `tracking` in
  `focus.e2e.mjs` for the idle-aware assertion.
- **Site icons are generated locally** (`utils.favicon` → a `data:` SVG letter
  avatar). This is deliberate: a remote favicon service would leak every visited
  domain off-device, breaking the privacy promise. If you ever want real brand
  icons without that leak, use Chrome's local `_favicon/` API (needs the
  `favicon` permission) — never a third-party URL.
- **Never reset the open segment on start.** The worker cold-starts on most ticks; `ttt_open` is what the next
  step credits. A gap is recognized by its length and by whether the browser was restarted (a mark in `storage.session`).
- **`getLive` is read-only.** It reports the open segment but does **not** commit
  or reset `state.since` — only browser events and the 30-second tick commit time.
  This keeps the popup/dashboard live poll from amplifying writes. Use `flush` when you actually want
  to force a commit (the dashboard does this once on load).
- **`chrome.alarms.create()` with an existing name restarts its countdown**, and `init()` runs on most
  ticks (the worker cold-starts), so alarms are created only when missing (`ensureAlarm`) and the hourly
  jobs (auto-backup, weekly summary, storage warning) also run from the 30-second tick (`runHourlyJobs`,
  throttled by `meta.lastHourlyJobs`). Mocks hide this class of bug: `tracking.integration.test.js` has a
  registry-backed alarms mock and `safety.e2e.mjs` really stops the worker (`ext.restartWorker()`, which
  first drops the harness's debugger, because an attached debugger keeps an MV3 worker alive).
- **Stored strings are untrusted.** The tracker only stores hosts that pass `utils.isTrackableHost`;
  imports go through `snapshot.sanitizeSnapshot`; every `innerHTML` that interpolates a stored string
  (domains, backup status, schedule text) wraps it in `utils.esc()`. Domain input boxes and importers all
  use `utils.cleanDomain`.
- **Positioning uses logical properties** (`inset-inline-start`, not `right`): a switch is "on" at the far
  end in both text directions. The Theme setting travels as `data-theme` on `<html>` in the dashboard,
  the popup and the block page; a `prefers-color-scheme` media query alone ignores an explicit setting.

## Test

Four layers, all from the repository root (pnpm — see "Run"):

- **Unit** — `pnpm test` (`node --test`, ~560 cases, seconds). The pure modules are
  imported directly: `utils`, `stats`, `analytics` (budgets, weekly trend, goal streak,
  comparison), `sessions`, `csvimport`, `demo`, `psl`, `categories`, `messages`, and cross-language
  key/placeholder parity across the six locale files (`i18n.test.js`).
- **Integration** (`backup.integration.test.js`, `tracking.integration.test.js`,
  `focus.integration.test.js`) — the real `storage.js`/`backup.js`/`crypto.js` and the
  `background.js` tracking + focus engines against an in-memory **mock of the chrome.*
  APIs**. The sync mock enforces Google's real quotas (8,192 B/item, 102,400 B total,
  measured as key + JSON in UTF-8 bytes); the tracking/focus mocks drive tabs/idle
  events and the Pomodoro state machine with a controllable clock, record
  `chrome.notifications.create` calls, and can fire `onButtonClicked` and the
  `ttt_backup` alarm — so limit/budget notifications, snooze, scheduled focus and the
  storage-quota warning are driven end-to-end. Keep them green when touching backup,
  tracking or focus.
- **Guards** — `package.test.js` (the permission set is exactly the documented one, no
  required host permissions, CSP-safe pages, every import resolves), `contrast.test.js` (WCAG AA
  from the CSS tokens), `docs.test.js` (READMEs, site translations and privacy cards
  in parity; manifest/CHANGELOG/banner agree on the version), `release-notes.test.js`.
- **End-to-end** — `pnpm test:e2e` (`--test-concurrency=1`, ~150 cases, about eight
  minutes): Puppeteer drives the *real* extension in Chrome for Testing. `smoke`
  (loads, manifest localized in every browser language, popup, every tab), `dashboard` (every tab and feature: charts, sites,
  bulk actions, settings, backup→restore, export/import, budgets, compare, demo
  data…), `focus` (popup session, block/allow redirects, tracking, strict/snooze),
  `scale` (3 years of synthetic history stays within time budgets), `merge` and `devicesync` (two browsers: the
  Devices screen over a local WebDAV server; a folder and Google Sync quotas), `sync` (cloud backup against real Chrome's storage.sync quotas), `a11y` (axe-core
  on every screen in both themes and RTL, plus keyboard behaviour), `safety` (hostile strings, the switches, the theme setting, comparison colours, the narrow layout, retention and undo flows, and a real worker restart against the backup alarm). When you fix a bug
  here, add the regression test and run it against the old code to see it fail first
  (the unique-gradient-id test was checked that way). `pnpm typecheck` is the fifth check.

Test data comes from `scripts/fixture.mjs` (deterministic, seeded — never `Math.random`).

CI (`.github/workflows/`) runs the unit tests (`test.yml`) and typecheck + E2E
(`e2e.yml`, check name "Checks") on every PR to `main` — both ran green on the 1.5.0 PR
(#1, Ubuntu / UTC). `release.yml` (fires on a `v*.*.*` tag) and `pages.yml` (fires on a merge to
`main` that touches `site/`) cannot be executed locally; both ran successfully for the
first time on 1.5.0, but a new release is still the real test of any change to them.

What isn't covered: a final human look at a fresh profile, other browsers (see
`docs/BROWSER_SUPPORT.md`), and anything that needs real Google Sync or a real
backup endpoint.

## Ideas / not-yet-done

Kept in sync with the Trello board's **🔜 Next up** and **🗄️ Backlog** lists.

- **Chrome Web Store:** 2.1.0 is live (checked 2026-12-08 on chrome-stats; item ID
  `icdbdpbaikdclkmichehckncihdgaofp`). Uploads are done by hand: Chrome blocks browser extensions on the
  Store's pages. Listing pack: `store-assets/STORE_LISTING.md`.
- **Still unverified for 3.0.0:** the upgrade of a real person's profile; a laptop's sleep and a locked screen by
  hand (both are simulated); video sites with an account, such as Netflix; real export files of other trackers;
  Google sync between two signed-in computers; a real WebDAV server; a folder delivered between computers by
  Dropbox or Drive. Upgrades from 1.7.0, 2.0.1 and 2.1.1, and sync and backups between 3.0.0 and 2.1.1, pass.
- **Firefox:** `node scripts/firefox-check.mjs <firefox> <package folder> [<older package folder>]` checks the package
  in a real Firefox (counting, the event page being stopped, blocking, screens, an update from an older version).
- **Edge Add-ons listing** (same zip) and **Firefox** (the package's main flows pass in Firefox 156; not used by hand or submitted) — see
  `docs/BROWSER_SUPPORT.md`; none of it is tested.
- Google Drive OAuth backup (see note above).
- Keep extending `DEFAULT_DOMAIN_CATEGORY` (`categories.js`) as sites turn up under "Other";
  1.6.0 took it from 93 to 565 entries, 3.0.0 to 1,033 (compiled by hand, no third-party list). Keys must be registrable domains
  (`categories.test.js` enforces it).
- Refresh `psl.js` every few months (`node scripts/build-psl.mjs`); last refreshed in
  3.0.0 (list version 2026-12-17).
- Deferred ideas: carrying site merges and visit logs across devices,
  incremental backup upload, S3-style targets, a weekly email summary (only an in-browser notification
  and the HTML report exist today).

Done in 1.2.0: per-site **hourly** timeline in the drill-down (uses the per-domain `dh`
map), and reaching the blacklist / focus per-domain settings from the UI. Done in 1.3.0:
UI translated into Arabic, Russian, Spanish, and French (6 languages total); the
marketing/privacy site. Done in 1.4.0: preview-before-restore, passphrase strength
meter, merge-conflict counts, 80%-approaching limit warnings + snooze, first/last-visit
timestamps, the settings search box, pinned sites, and domain rename/alias-merge.
Done in 1.5.0: see `CHANGELOG.md` — real-browser E2E + typecheck + a11y foundations,
secret-free backups and a fixed sync quota, the full PSL, category budgets, weekly
focus-score trend / best week / goal streak, any-range comparison, scheduled / strict /
snoozable focus + history, opt-in session log, bulk site actions at scale, tolerant CSV
import, demo-data onboarding, lazy locales, a typed worker protocol, and CI/release/site
automation. Done in 1.6.0: 472 more built-in site categories for the he/es/fr/ru/ar
markets (plus the registrable-domain fix for subdomain-keyed defaults), a refreshed PSL,
and a translatable store listing (`_locales` + detailed descriptions in all six languages). Done in 1.7.0:
reliability and data safety — see `CHANGELOG.md` (alarms that actually fire, atomic and undoable replace,
validated imports, escaped output, and the visible defects from the live test).
Done in 2.0.0: tags with weekly budgets and a change-vs-previous panel, a Ctrl/Cmd+K command palette, achievements, smarter insights (`stats.smartInsights`), scheduled HTML reports (`lib/report.js`, `lib/reportjob.js`), backup to a local folder (`lib/localbackup.js`) and a WebDAV server with version history (`backup.js`), integrity checksums with verify-without-restoring and partial restore (`lib/integrity.js`), a stale-backup warning, per-product buckets for multi-product hosts (schema v4, `PRODUCT_HOSTS` in `utils.js`), snapshot-and-rollback migrations, a three-step welcome, and the split of `storage.js` / `background.js` into `storage/` and `src/worker/`. Done in 2.1.0: sync between the user's own devices (`lib/merge.js`, `lib/shared.js`,
`lib/sync/`, the Devices screen), daily limits for tags, tag editing, popup limits, and the fixes from a review
of 2.0 (see `CHANGELOG.md`): backup targets with their own state, a data lock, checked restores, rules that cover
products, translated errors and the optional server access. Done in 3.0.0: the measuring engine (`lib/engine.js`), blocking limits, blocked hours and the rule lock,
own categories and the queue, the year view, deleting one site, importers by file shape, history kept by default.
