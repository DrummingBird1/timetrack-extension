# Roadmap

A status list for **TimeTrack**, the privacy-first, local-first time tracker for Chrome. It shows what has shipped, what needs a decision and what is only an idea. There are no dates, and items can change or be dropped. The detailed history is in the [CHANGELOG](../CHANGELOG.md).

## Shipped

- **v3.0.0 — True Time.** Counting that includes watching and shows how each total was counted; limits that can close a site, blocked hours and an optional rule lock; categories of your own with editable scores; a year view, a map of 12 months and deleting one site's history; import from other trackers; history kept by default.
- **v2.1.0 — Your computers together.** Optional sync between your own computers through WebDAV, a shared folder or Google sync, with limits and goals that count the total, a preview before connecting and shared history counted once. Daily limits for tags, tag editing, limit progress in the popup, and fixes for privacy rules on multi-product sites, encrypted backups, backup retention and restore safety.
- **v2.0.1 — Store text.** Refreshed short and detailed descriptions in all six languages.
- **v2.0.0 — Tags, achievements and a broader backup story.** Tags with weekly budgets, a Ctrl/Cmd+K command palette, achievements, smarter insights and scheduled HTML reports; backup to a folder on your computer or a WebDAV server with version history, verify-without-restoring, partial restore and a warning when backups stop; Google, Microsoft and similar products counted separately (schema v4); a three-step welcome.
- **v1.7.0 — Reliability and data safety.** Automatic backups that actually run, replace imports that cannot lose history (with a one-step undo), validated imports, and fixes for reversed switches, an ignored theme setting and wrong comparison colours.
- **v1.6.0 — Categories for six markets.** 472 more built-in site categories (565 in total) for Israel, Spanish- and French-speaking countries, Russia and the Arab world; subdomain defaults now match correctly; the extension name and shortcut labels are localized; store listing in six languages.
- **v1.5.0 — Foundations and depth.** Real-Chrome end-to-end tests, typecheck, an accessibility pass and keyboard support; category budgets, comparison across any range, focus-score trend and best week, goal streak, scheduled / strict / snoozable focus with history, an opt-in visit log, bulk site actions, tolerant CSV import, demo-data onboarding.
- **v1.4.0 — Backup and sites trust.** Preview before restore, passphrase strength meter, merge-conflict counts, 80% limit warnings with snooze, settings search, pinned sites, domain rename and alias merge.
- Interface languages: Hebrew, English, Arabic, Russian, Spanish and French.

## Needs a decision

None of these is a small change; each starts with a choice.

- **Importers for specific trackers** — common JSON and CSV layouts import since 3.0.0, but they were built without real files. A real export (with the sites replaced) in an issue would let us confirm or fix each one.
- **Edge listing** — the same package passes the test suite in Edge; it needs a store submission.
- **Backup or sync through Google Drive** — needs a per-user OAuth client, which conflicts with the install-and-go promise. A folder that Drive keeps in step already works with both.

## Backlog

- More for device sync: carry site merges and the visit log across computers, and upload only what changed in a backup.
- S3-style backup targets.
- A weekly summary by email (today: a notification and the HTML report).
- A chime on focus phase changes, and a shareable weekly recap image.
- Keep growing the default categories as new sites turn up.
- Refresh the Public Suffix List every few months.

## Deliberately not planned

- **Toggl CSV importer** — Toggl tracks manual project time, not website domains.
- **A server of our own for sync** — sync goes only through places you already control.
- **Versioned history inside Google sync** — its quota is too small; WebDAV and folder backups keep earlier versions.

Ideas and bug reports are welcome as [issues](https://github.com/DrummingBird1/timetrack-extension/issues).
