# Chrome Web Store — Listing & Submission Pack

<!-- descriptions-reviewed-for: 3.0.0 -->
<!-- Iron rule: every release re-reads the descriptions (short, detailed, READMEs, site copy) against what the extension now offers,
     fixes what is stale, and only then bumps the version above. tests/docs.test.js fails until it matches manifest.json. -->

Everything you need to paste into the Developer Dashboard, plus the answers the
review form expects. Store-listing text can be entered per language in the
dashboard (no manifest changes needed). Current version: **3.0.0** (prepared; 2.1.0 was the last one
confirmed [live in the Store](https://chromewebstore.google.com/detail/icdbdpbaikdclkmichehckncihdgaofp)).

---

## 1. Basic listing

- **Name:** TimeTrack — Smart Browsing Time Tracker (`appName`, translated in
  `extension/_locales/<lang>/messages.json`)
- **Category:** Productivity
- **Default language:** English — it matches `default_locale` in the manifest. Then add
  Hebrew, Arabic, Russian, Spanish and French as listing languages: the dashboard only
  offers languages that exist under `extension/_locales/`, and each one needs its own
  detailed description (below). Screenshots can be localized per language too:
  `screenshots/he/*` for Hebrew, `screenshots/en/*` for the others.
- **Publisher:** Solvaris.
- **Form fields** (support and privacy are also in the Links block of every description; the Website field is the
  extension's own site, while the descriptions link to its Solvaris page):

  | Field | Chrome Web Store | Edge Add-ons | Firefox (AMO) | Address |
  |-------|------------------|--------------|---------------|---------|
  | Website | Store listing → Homepage URL | Properties → Website URL | Homepage | https://drummingbird1.github.io/timetrack-extension/ (a Hebrew form or locale: https://drummingbird1.github.io/timetrack-extension/he/) |
  | Support | Store listing → Support URL | Properties → Support contact | Support website | https://github.com/DrummingBird1/timetrack-extension/issues |
  | Privacy policy | Privacy → Privacy policy URL | Properties → Privacy policy URL | Privacy policy (the text, see `FIREFOX_LISTING.md`) | https://drummingbird1.github.io/timetrack-extension/#privacy |

  The privacy page is hosted on GitHub Pages and holds no personal data. It must be redeployed
  (merge to `main` → `pages.yml`) so it matches the current policy text before you submit.

### Short description (≤132 chars)

The Store takes the title and this summary from the package, not from a dashboard field:
they are `appName` / `appDescription` in `extension/_locales/<lang>/messages.json`, one file per
language (`en`, `he`, `ar`, `ru`, `es`, `fr`). The English one is shown here; edit them in the
package. `docs.test.js` fails if the English text here and `_locales/en` disagree, and checks that every
language's summary is 60-132 characters.

- **EN (127):** See where your time really goes, watching included. Limits that can block, focus mode, device sync. Private, local, no account.

### Detailed description

Plain text: the Store's description box has no Markdown. English is written here and is the primary text;
`listing-text/description-en.txt` is generated from it with `node scripts/listing-text.mjs`, and
`docs.test.js` fails if it goes stale. Every other language is its own plain-text file by language code,
`listing-text/description-<lang>.txt` (`he`, `ar`, `ru`, `es`, `fr`), translated in full and kept to the same
structure: one opening line, sections titled with an emoji and made of `•` bullets, then Privacy, "New in
<version>" and the Links block (the Solvaris page, the Solvaris site, the privacy policy, support, Ko-fi, Buy Me
a Coffee and Patreon). The same text is pasted into Edge Add-ons. Firefox has its own set in
`listing-text/firefox/`. `docs.test.js` checks the structure, the links and that there is no Markdown.

**English**

> TimeTrack shows where your time online really goes, for anyone who wants to spend it better. It works on your device, with no account, and nothing leaves it unless you turn on a backup or sync to a place you control.
>
> ⏱️ TRACKING & INSIGHTS
> • Time you can trust: the site in front of you counts while you use it, and also while you watch or listen without touching anything. A locked screen, a sleeping computer and a window behind others don't count
> • Every total shows how it was counted: active, watching or unsure. Strict counting leaves the unsure part out
> • Smart categories for about a thousand popular sites in every supported language, all editable, plus a 0–100 focus score with a weekly trend and your best week
> • Categories of your own, with a name, colour and score, and a short list of sites without a category that you sort with one click
> • Weekday × hour heatmap, plain-language insights (late-night use, new sites, your most productive hour) and a comparison of any two date ranges
> • Year and all-time views by month, a map of the last 12 months, and deleting one site's history with Undo
> • Per-site details with daily and hourly timelines, and an optional visit log
> • A Sites tab built for big histories: search everything, pin sites, merge a renamed site, and categorize, limit or untrack many at once
>
> 🎯 GOALS & FOCUS
> • Daily and weekly goals, per-site limits, daily limits for your tags, and weekly budgets for categories and tags, with 80% and 100% alerts
> • Choose what a limit does: only notify, or close the site until it resets, with a few "5 more minutes" a day if you allow them
> • Blocked hours for sites, categories or tags, also past midnight
> • Optional rule lock: loosening a rule waits 10 minutes, an hour or until tomorrow. It is a pause to think, not a wall: you can always remove the extension
> • The toolbar popup shows how much of each limit and budget is used, opens a site's details, and can stop tracking a site, with Undo
> • Focus mode (Pomodoro): block distracting sites or allow only what you need; schedule sessions, use strict mode or take a 10-minute pass
> • Achievements for streaks, focus sessions and more, kept on your device only
>
> 🧩 MAKE IT YOURS
> • Tags: group sites your own way (Work, Study…) with a time-by-tag view, daily limits and weekly budgets; rename or edit them any time
> • Command palette (Ctrl/Cmd+K): jump to any screen or site, or run an action from the keyboard
> • Weekly or monthly HTML reports, saved to a folder you choose or downloaded on demand
>
> 💻 YOUR COMPUTERS TOGETHER
> • Optional sync between your own computers, off by default: through your WebDAV server, a folder that Dropbox, Drive or a similar service keeps in step, or your browser's sync (your Google account in Chrome)
> • Time, tags and categories appear together, and limits, budgets and goals count the total
> • See what each computer would bring before you connect; stop or remove one at any time, or disconnect and delete this computer's files from the shared place
> • History that two computers share, such as the same backup restored on both, is counted once; sync follows your backup encryption
> • Browser sync has little room: only recent days are synced there, and the cloud backup then keeps about half as much
>
> 💾 BACKUP & YOUR DATA
> • Back up to your browser's sync storage, your own HTTPS server, a WebDAV server with version history, or a folder on your computer, on a schedule and with optional AES-256 encryption
> • Verify a backup without restoring it, preview a restore, undo a replace, restore only a date range or only your settings, and get a warning when backups stop working
> • Import history files from other trackers (common JSON and CSV exports, including RescueTime-style files) and see what is in them first; export JSON or CSV any time
>
> 🌍 FOR EVERYONE
> • Six languages with live switching: Hebrew, English, Arabic, Russian, Spanish, French (right-to-left supported)
> • Light and dark themes, keyboard shortcuts, keyboard and screen-reader accessibility, and a short first-run setup
> • Built with the help of AI and reviewed by the developer
>
> 🔒 PRIVACY
> • Your history stays on your device. No account, no analytics, no remote code, no third-party trackers
> • Site icons are drawn on your device, so no site you visit is sent anywhere
> • No required access to any website; access to your own backup server is optional and asked for only when you press its button
> • Your history is kept until you delete it, or for a period you choose. The full policy is linked below
>
> ✨ NEW IN 3.0.0
> • Watching counts: video or sound in the window you use counts even when you don't touch anything, and every total shows how it was counted
> • Limits can close a site, with blocked hours and an optional rule lock
> • Categories of your own, a year view and a map of the last 12 months
> • Import history from other trackers, and a "What's new" page after every update
> • History is kept until you delete it, and time is saved every 30 seconds
>
> 🔗 LINKS
> • TimeTrack on the Solvaris site: https://solvaris-website.pages.dev/projects/timetrack/
> • Solvaris: https://solvaris-website.pages.dev/
> • Privacy policy: https://drummingbird1.github.io/timetrack-extension/#privacy
> • Help and bug reports: https://github.com/DrummingBird1/timetrack-extension/issues
> • Support the project on Ko-fi: https://ko-fi.com/solvaris1
> • Buy Me a Coffee: https://buymeacoffee.com/solvaris
> • Patreon: https://www.patreon.com/c/Solvaris

---

## 2. Single-purpose statement (review form)

> TimeTrack's single purpose is to help users understand and manage the time they
> spend browsing websites. All features — analytics, goals/limits/budgets, focus
> mode, backup/export and optional sync between the user's own devices — serve that one purpose.

---

## 3. Permission justifications (review form)

| Permission | Justification to paste |
|------------|------------------------|
| `tabs` | Read the **domain** of the active tab to attribute browsing time to a site. We read only the hostname, never page content; no host permission is required and there are no content scripts. |
| `storage` / `unlimitedStorage` | Store time records and settings locally; `unlimitedStorage` allows long browsing histories without hitting the default quota. |
| `idle` | Tell whether the user is at the computer: pause counting when they are away or the screen is locked, and tell active use from watching. |
| `alarms` | Periodically commit elapsed time, close a site at the moment a limit the user set runs out, start scheduled focus sessions, and run optional automatic backups and device sync. |
| `notifications` | Notify the user when a time limit or category budget is reached and deliver the optional weekly summary. |
| `favicon` *(optional)* | Requested **only at runtime** if the user turns on "Real site icons". Displays site icons from Chrome's **local** favicon cache (`_favicon/`) instead of the generated letter avatars. No network requests and no extra data access; off by default, and removed when the user turns it off. |
| `optional_host_permissions` `https://*/*` | **Nothing is granted at install and tracking never uses it.** The user can back up to a server they run (a WebDAV folder or their own HTTPS endpoint), and can sync their own devices through that WebDAV folder. The address is only known once they type it, so no narrower pattern can be declared. Access is requested **at runtime, only from the "Allow access to this server" button in Settings, only for that one host** (`https://<host>/*`), is used only to send and download the user's own backups and device-sync files, and is removed when the address is changed or cleared. Servers that allow CORS work without it. |
| `web_accessible_resources` (block page) | During a focus session, during hours the user blocked, or when a limit the user chose to block runs out, redirect the tab to the extension's own block page. Uses `use_dynamic_url`, so sites cannot probe for the extension. |

1.5.0, 1.6.0, 1.7.0, 2.0.0 and 2.0.1 added **no new permissions**. 2.1.0 adds the **optional** host permission
above and no required one (enforced by `tests/package.test.js`). 2.1.1 and 3.0.0 add none.

---

## 4. Data-usage disclosures (Privacy practices tab)

- **Data collected:** *Web history* — the list of website domains and time spent
  (and, only if the user enables the optional visit log, when each visit started
  and how long it lasted). Also how that time was counted (active, watching or unsure)
  and, only if enabled, which sites played sound in the background. (Disclose this category.)
- **Authentication / personal / financial / health / location / etc.:** None.
- **Certifications (must all be true and checked):**
  - ☑ I do **not** sell or transfer user data to third parties (outside the user's
    own opt-in backup or device-sync target).
  - ☑ I do **not** use or transfer data for purposes unrelated to the single purpose.
  - ☑ I do **not** use or transfer data to determine creditworthiness or for lending.
- **Data handling:** stored locally; transmitted only to a user-configured backup
  target (Google sync, the user's own HTTPS endpoint, or the user's own WebDAV
  server), optionally AES-256 encrypted. Backups and exports never contain the
  passphrase, the endpoint token or the WebDAV password (the WebDAV user name and
  password stay on the device and are sent only to that server, to sign in). Backup files and summary
  reports can also be written into a folder the user picks on their own computer.
  The extension stores a random install ID (included in backups) and the date each
  achievement was reached; neither identifies the user. The first eight characters of that
  ID are part of the names of WebDAV and local-folder backup files.
  **Device sync** (optional, off by default): when the user connects their own devices, each writes
  its per-day domain times and visit counts, how the time was counted, background listening if recorded, tags, site
  categories (names, colors, scores), device name and random install ID
  to a place the user chose (their WebDAV server, a folder on their computer, or their Chrome sync
  storage) and reads what their other devices wrote there. It is encrypted when backup encryption is
  on; file names, sizes and times are visible either way. The developer receives nothing.
  Link the privacy policy URL.

---

## 5. Required visual assets

| Asset | Spec | Status |
|-------|------|--------|
| Store icon | 128×128 PNG | ✅ `icon/store-icon-128.png` (the same file as the extension's `icon128.png`; a 512×512 version and the SVG are beside it) |
| Screenshots | 1280×800 JPEG/PNG, 1–5 images | ✅ `screenshots/<lang>/` for all six languages (5 each) |
| Small promo tile | 440×280 PNG/JPEG | ✅ `promo/<lang>/promo-tile-440x280.png`, one per language |
| Marquee promo (optional) | 1400×560 | ✅ `promo/<lang>/promo-marquee-1400x560.png`, one per language |

All of these are generated from the real UI and the brand mark, so they can be
refreshed after any UI change:

```bash
node scripts/screenshots.mjs --langs all   # all six languages
node scripts/promo-tiles.mjs          # tile and marquee per language, link preview (uses screenshots/<lang>/*.jpg)
node scripts/icons.mjs                # toolbar icons + icon/ (Store icon, 512 px logo, SVG)
```

Upload `screenshots/he/*` to the Hebrew listing and `screenshots/en/*` to the English one.

---

## 6. Pre-publish checklist

- [x] UI verified in a real browser — the Puppeteer end-to-end suite (`pnpm test:e2e`)
      drives the loaded extension: popup, every dashboard tab, charts, language
      switch, focus-mode redirect, backup → restore round-trip, export/import,
      accessibility (axe-core). A final manual smoke test of a fresh profile is still wise.
- [x] Host the privacy policy publicly — https://drummingbird1.github.io/timetrack-extension/
- [x] Screenshots and promo graphics captured / generated (section 5).
- [x] `version` in `extension/manifest.json` is **1.7.0**; `CHANGELOG.md` and the
      release banner are in place.
- [x] Merge `v2-foundations` into `main` (this also redeploys the site so the live
      privacy policy matches 1.5.0).
- [x] Chrome Web Store developer account — the owner already has one.
- [ ] Fill single-purpose, permission justifications, and data disclosures
      (sections 2–4).
- [x] Tag `v1.5.0` pushed: `release.yml` built the zip and attached it to the
      [GitHub Release](https://github.com/DrummingBird1/timetrack-extension/releases/tag/v1.5.0)
      (its 45 files are identical to `extension/`). Upload that zip — or build the same one
      with `pwsh dist/build.ps1` → `dist/timetrack-v1.5.0.zip`.
- [x] **Upload the zip** in the Developer Dashboard — 1.5.0 is in the Store.
- [x] **1.6.0:** merged to `main` and uploaded to the Store (2026-10-24, per the owner). The
      `v1.6.0` tag and GitHub Release are still to do.
- [x] **1.7.0:** merged, tagged `v1.7.0` and uploaded to the Store.
- [x] **2.0.0:** merged and tagged `v2.0.0` (GitHub Release); superseded by 2.0.1 before the Store upload.
- [ ] **2.0.1:** merged and tagged `v2.0.1`; upload that Release's `timetrack-v2.0.1.zip` (it carries the
      refreshed short descriptions) and paste the detailed descriptions. The notes below apply to it as they did to 2.0.0. No new permissions. Data disclosures (section 4) and the
      privacy policy are updated for the new local data (tags, achievements, install ID) and the
      two optional destinations (a local folder, a WebDAV server). In the Store's Privacy practices tab
      the declared category stays *Web history*; paste each language's
      `listing-text/description-<lang>.txt` again and use the new screenshots.
- [ ] **1.6.0 listing:** in the dashboard's Store listing tab, set the default language to
      English, add Hebrew, Arabic, Russian, Spanish and French from the language dropdown, and
      paste each language's `listing-text/description-<lang>.txt` into its Description box.
- [x] **2.1.0:** merged, tagged `v2.1.0` (GitHub Release) and submitted for review on 2026-11-29
      (per the owner). It has one **new optional** host permission (section 3), and device sync is new
      in the data disclosures (section 4). A broad optional host pattern can make the review take longer.
- [x] **2.1.0 approved and published** in the Store (checked 2026-12-08 on
      [chrome-stats](https://chrome-stats.com/d/icdbdpbaikdclkmichehckncihdgaofp): version 2.1.0, updated 2026-11-29).
- [ ] **3.0.0:** no new permissions. Check sections 3 and 4 against the form (the `idle`, `alarms` and block-page texts
      changed), paste each language's `listing-text/description-<lang>.txt`, and replace the screenshots.
- [ ] Bump `version` for every later upload.

### Already hardened

- `web_accessible_resources` uses `"use_dynamic_url": true`; the focus-mode redirect
  is covered by `tests/e2e/focus.e2e.mjs`.
- The manifest's name, description and shortcut labels are localized through
  `extension/_locales/` (six languages, `default_locale` is `en`), which is also what lets
  the dashboard offer a per-language listing. The in-app UI is separate: it switches language
  at runtime from `src/lib/locales/`, because `chrome.i18n` is locked to the browser language.
  `package.test.js` keeps the two language sets identical.

### Other browsers

See [`BROWSER_SUPPORT.md`](../docs/BROWSER_SUPPORT.md) (Edge uses the same zip; the Firefox texts are in [`FIREFOX_LISTING.md`](FIREFOX_LISTING.md)).
