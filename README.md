<p align="center">
  <img src="store-assets/promo/readme-banner.svg" alt="TimeTrack" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/DrummingBird1/timetrack-extension/actions/workflows/test.yml"><img src="https://github.com/DrummingBird1/timetrack-extension/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="https://github.com/DrummingBird1/timetrack-extension/releases/latest"><img src="https://img.shields.io/github/v/release/DrummingBird1/timetrack-extension?label=release" alt="Latest release"></a>
  <a href="https://drummingbird1.github.io/timetrack-extension/"><img src="https://img.shields.io/badge/website-live-6366f1" alt="Website"></a>
</p>

<p align="center">
  <b>English</b> ·
  <a href="docs/readme/README.he.md">עברית</a> ·
  <a href="docs/readme/README.ar.md">العربية</a> ·
  <a href="docs/readme/README.ru.md">Русский</a> ·
  <a href="docs/readme/README.es.md">Español</a> ·
  <a href="docs/readme/README.fr.md">Français</a>
</p>

# TimeTrack — a privacy-first browsing-time tracker

A modern Chrome extension that measures how much active time you spend on each
website — a privacy-first, local-first alternative to Webtime Tracker, with deep
analytics, goals, cloud backup, and data export.

**[🧩 Add to Chrome](https://chromewebstore.google.com/detail/icdbdpbaikdclkmichehckncihdgaofp)** ·
**[🌐 Website](https://drummingbird1.github.io/timetrack-extension/)** ·
**[📋 Changelog](CHANGELOG.md)** ·
**[🔒 Privacy Policy](docs/PRIVACY.md)**

*Built with the help of AI and reviewed by the developer.*

> All data is stored **locally** on your device. Nothing is sent anywhere unless you
> turn on a backup, or sync between your own computers, to a place you control.

🗺 **Planned work: see [ROADMAP.md](docs/ROADMAP.md).**

<p align="center"><img src="docs/images/demo.webp" width="800" alt="The overview of a week"></p>

<p align="center">
  <img src="store-assets/screenshots/en/02-site-detail.jpg" width="49%" alt="The details of one site">
  <img src="store-assets/screenshots/en/03-insights.jpg" width="49%" alt="Insights: when you browse">
</p>
<p align="center">
  <img src="store-assets/screenshots/en/04-popup.jpg" width="49%" alt="The popup">
  <img src="store-assets/screenshots/en/05-time-limit.jpg" width="49%" alt="When the time is up">
</p>

## ✨ Features

- **See where your time goes**, for every site: by hour, by day and over a year.
- **Focus sessions** that block distracting sites, with breaks.
- **Limits and goals** that warn you, or close the site until it resets.
- **A daily focus score** from categories that you can change.
- **Sync and encrypted backup** to a place you control. Both are off until you turn them on.
- **Private:** no account, and all data stays on your device.

<details>
<summary><b>Every feature</b></summary>

- **Smart, automatic tracking** — counts the site in front of you while you use it,
  and also while you watch or listen without touching anything. A locked screen,
  a sleeping computer and a window behind others are not counted, and every total
  shows how it was counted: active, watching or unsure.
- **Modern design** — dark/light/auto themes, full RTL support, smooth
  hand-rolled charts.
- **Rich dashboard** with 4 tabs:
  - **Overview** — summary cards (today / range / average / focus score /
    streak), a trend chart over time, category breakdown, and top sites.
  - **Sites** — a searchable, sortable table with time, visits, share, and a
    per-site limit; **pin** sites to the top, and search **all history**, not
    just the selected range.
  - **Smart insights** — a weekday × hour heatmap, hourly distribution,
    productive vs. distracting time, and your busiest hour.
  - **Settings** — full control, with a **settings search box** to find
    anything fast.
- **Smart categories** — automatic classification of about 1,000 popular sites (productivity, social
  media, entertainment, news, and more) + a **0–100 focus score**. Every
  classification is editable.
- **Focus mode (Pomodoro)** — work→break cycles that block distracting sites,
  an "allow-list" mode (block everything except what you allow), **long
  breaks** every few cycles, block/allow by **specific domain** (not just
  category), and keyboard shortcuts (Alt+Shift+F).
- **Untracked sites** — a list of sites that are never counted, managed from
  Settings or straight from a site's detail view ("Don't track this site"),
  where you can also **merge history between domains** (e.g. when a site
  rebrands) and see **first/last visit**.
- **Automated insights** — "Social media up 30% from last week", your busiest
  day, and more.
- **CSV import & real site icons (optional)** — a migration path from other
  trackers.
- **Goals & limits** — a daily time limit, a per-site limit, daily and weekly
  goals, an **80%-approaching warning** before the over-limit alert (with a
  1-hour snooze button on the notification itself), and an automatic weekly
  summary.
- **Period comparison & site detail** — this week vs. last week, and clicking a
  site opens a daily timeline **plus an hourly breakdown** (that site's peak
  hours).
- **Custom date ranges** — alongside the quick ranges (today / 7 / 30 / 90 /
  all).
- **Encrypted cloud backup** — sync to Google or a custom server (HTTPS), with
  optional AES-256 passphrase encryption (zero-knowledge, with a **passphrase
  strength meter**), and a **preview before restoring** (day range, total time,
  site count) so you never restore blind.
- **Tags, achievements & command palette** — group sites into your own tags with daily limits and weekly budgets, earn local achievements, jump anywhere with Ctrl/Cmd+K, and get smarter insights (late-night use, new sites, your most productive hour).
- **More ways to protect your data** — scheduled backups to a folder on your computer or a WebDAV server with version history, verify a backup file without restoring it, restore just a date range or just the settings, weekly or monthly HTML reports, and a warning when backups stop working.
- **Sync between your computers** — optional and off by default: through your WebDAV folder, a folder that Dropbox or Drive keeps in step, or Google sync (recent days only). Time, tags and categories appear together, limits and goals count the total, you see what each computer brings before connecting, and it follows your backup encryption.
- **Export/import** — JSON (full backup) and CSV (everything, or just the
  current view).
- **Six languages** — Hebrew, English, Arabic, Russian, Spanish, and French,
  with live switching.
- **Privacy** — no required host permissions, no external tracking, no involuntary
  network calls (icons are generated locally), automatic deletion of old data.
- **Weekly category budgets** — cap the time per category each week, with progress bars on the Overview and 80% / 100% notifications.
- **More analytics** — a weekly focus-score trend with your best week, a goal-met streak, and a comparison of any two date ranges with the biggest per-site changes.
- **Smarter focus sessions** — scheduled auto-start, a strict mode with no early exit, a "pause for 10 minutes" option on the block page, and a session history.
- **Optional session log** — off by default: record each visit's start and length to see how long your visits to a site last. It stays on your device.
- **Built for large histories** — thousands of sites render instantly; select many at once to categorize, limit, pin, or stop tracking them in one go.
- **Flexible CSV import & demo data** — import TimeTrack or RescueTime-style CSVs, or try the dashboard on demo data you can remove with one click.
- **Accessible** — keyboard navigation, screen-reader labels and AA text contrast, checked automatically with axe-core.
- **Limits that can really stop you** — each limit can just notify, or close the site until it resets, with a few "5 more minutes" a day if you want them. **Blocked hours** close sites, categories or tags at set times, also past midnight.
- **A pause before loosening a rule (optional)** — with the rule lock on, a longer limit or fewer blocked sites waits 10 minutes, an hour or until tomorrow. It helps you keep a decision; it can't stop you from removing the extension.
- **Categories of your own** — add categories with a name, colour and score, change the score of any category or site, and sort the sites that have no category yet with one click.
- **A year at a glance** — year and all-time ranges drawn by month, a map of the last 12 months, and deleting one site's history, with Undo.
- **Import from other trackers** — reads common JSON and CSV history exports and shows what is in the file before anything is added.

</details>

## 🚀 Installation

**From the Chrome Web Store (recommended):** [Add to Chrome](https://chromewebstore.google.com/detail/icdbdpbaikdclkmichehckncihdgaofp).

**Developer mode:** to run the code in this repository (it may be newer than the
Store version), load it unpacked:

1. Open `chrome://extensions`
2. Enable **Developer mode** (top-right corner)
3. Click **Load unpacked**
4. Select the **`extension/`** folder (this is the folder loaded/uploaded to
   the store)
5. Pin the extension to your toolbar — and start browsing 🎉

Clicking the icon opens a quick popup; the "Open full dashboard" button opens
the dashboard.

## ☁️ Setting up cloud backup

- **Google Sync** — enable "Sync to Google account" in Settings. Data backs up
  automatically through Chrome's own sync mechanism (capped at ~100KB; oldest
  days are trimmed if needed, but your local data stays complete).
- **Custom server** — enter a URL (and optional token) for an endpoint you
  control; the extension `POST`s the full backup to it.
- **WebDAV or a folder** — every backup to your WebDAV server, or to a folder on your computer, is a new file, so earlier versions are kept.
- **Sync between computers** — under "Sync between your devices" in Settings, choose a channel and press "Connect"; a preview comes first. Do the same on each computer.
- **File** — you can always export JSON/CSV manually and save it wherever you
  like.

## 🔧 Development

No build step, no extension dependencies — pure modular JavaScript. Dev tooling runs from the repository root (unit, integration, real-browser and accessibility tests, plus a type-check):

```bash
pnpm test                                    # unit + integration tests (no browser needed)
pnpm install                                 # dev tooling: Puppeteer, TypeScript, axe-core
pnpm typecheck                               # tsc --checkJs over the extension
pnpm exec puppeteer browsers install chrome  # one-time: download Chrome for Testing
pnpm test:e2e                                # real-browser tests
pwsh scripts/build.ps1                       # builds the upload zips into dist/
```

For architecture, the data model, and a full file map, see **[AGENTS.md](AGENTS.md)**; to contribute (or add a language), see **[CONTRIBUTING.md](docs/CONTRIBUTING.md)**.

## 📁 Structure

```
extension/               ← the shippable extension (load/upload this folder)
  manifest.json          — extension config (MV3)
  _locales/              — name, description and shortcut labels per language (Web Store listing)
  background.js          — the tracking engine (service worker)
  src/lib/                — shared logic (storage, stats, charts, backup, crypto, i18n)
  src/lib/locales/        — UI languages (JSON, one file each)
  src/popup/               — the quick popup
  src/dashboard/            — the full dashboard
  src/blocked/              — the focus-mode block page
  icons/                  — icons
store-assets/            ← store assets: listing copy, screenshots, promo images, icons
docs/                    ← documents: privacy policy, contributing, roadmap; translated READMEs in docs/readme/
site/                    ← marketing website source (published to GitHub Pages)
scripts/                 ← build scripts and generators
tests/                   ← unit, integration and real-browser (e2e/) tests
dist/                    ← the packages to upload, one folder per browser: chrome/, edge/, firefox/ (git-ignored)
archive/                 ← superseded assets (old images/build versions)
```

## 🔒 Permissions and why they're needed

| Permission | Use |
|---|---|
| `storage` / `unlimitedStorage` | Store time data and settings locally |
| `tabs` | Identify the active tab's domain |
| `idle` | Stop counting while you're inactive |
| `alarms` | Periodic saving and automatic backup |
| `notifications` | Alerts for time limits |
| `favicon` (optional) | Real site icons from Chrome's local cache — only if manually enabled |

No required `host` permission, and no access to page content, only the domain name. Access to your own WebDAV or backup server is optional: Chrome asks only when you press the button for it. It is used for your backups and device sync only.

<!-- solvaris-links:start -->

---

<p align="center">
  <b>Made by Solvaris</b><br>
  <a href="https://solvaris-website.pages.dev/projects/timetrack/">Project page</a> · <a href="https://solvaris-website.pages.dev/">More apps, games and extensions</a>
</p>

<p align="center">
  <a href="https://www.youtube.com/@solvaris-studio"><img src="https://img.shields.io/badge/YouTube-FF0000?logo=youtube&amp;logoColor=white" alt="YouTube"></a>
  <a href="https://www.instagram.com/sol.varis/"><img src="https://img.shields.io/badge/Instagram-E4405F?logo=instagram&amp;logoColor=white" alt="Instagram"></a>
  <a href="https://www.tiktok.com/@solvaris1"><img src="https://img.shields.io/badge/TikTok-000000?logo=tiktok&amp;logoColor=white" alt="TikTok"></a>
</p>

<p align="center">
  This project is free. If it helps you, you can support its development:
</p>

<p align="center">
  <a href="https://ko-fi.com/solvaris1"><img src="https://img.shields.io/badge/Ko--fi-FF5E5B?logo=kofi&amp;logoColor=white" alt="Ko-fi"></a>
  <a href="https://buymeacoffee.com/solvaris"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?logo=buymeacoffee&amp;logoColor=black" alt="Buy Me a Coffee"></a>
  <a href="https://www.patreon.com/c/Solvaris"><img src="https://img.shields.io/badge/Patreon-FF424D?logo=patreon&amp;logoColor=white" alt="Patreon"></a>
</p>

<!-- solvaris-links:end -->
