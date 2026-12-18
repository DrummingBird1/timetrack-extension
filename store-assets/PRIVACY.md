# Privacy Policy — TimeTrack

**Effective date:** 2026-12-16
**Contact:** via the project's GitHub repository — [open an issue](https://github.com/DrummingBird1/timetrack-extension/issues)
**Other languages:** [Hebrew](PRIVACY.he.md). The site shows the policy in all six interface languages.

---

TimeTrack is a browser extension that tracks how much time you spend on websites.
Privacy is the core principle of the product: **all data is stored locally on your
device, and nothing is sent anywhere** — unless you explicitly enable a backup,
or sync between your own devices, to a place you control.

### What data is collected

Locally, and only locally, the extension measures:

- The **domain name** of the active site (e.g. `youtube.com`) — **not** the full
  URL, query parameters, or page content.
- **Active time** and visit counts per domain, bucketed by day and hour-of-day.
- **How the time was counted** — how much of a site's time was active use, watching or listening, or uncertain. Sound playing in other tabs is recorded only if you turn that on.
- **What is running now** — the site being counted at this moment and since when, so closing the browser does not lose it; a running focus session; and your blocking rules, including a change that is waiting to take effect.
- **Session log (optional, off by default)** — if you turn it on: the start time and
  length of each visit to a site. It stays local and can be deleted at any time.
- **Focus-session history** — when each focus session started, how long it lasted and whether
  it was completed.
- **Your settings** (goals, limits, categories, theme, etc.).
- **Achievements and a device ID** — the date each milestone was first reached, and a random ID of this install that travels inside backups so a restore can tell devices apart. Neither identifies you. Its first eight characters are also part of the names of backup files written to a WebDAV server or a local folder, so each install deletes only its own files; a file name is readable there even when the file is encrypted.

The extension does **not** collect: full browsing history (URLs), page content,
titles, keystrokes, passwords, location, or any personal identifier.

### Where data is stored

All data lives locally via `chrome.storage.local` inside your browser. We operate
no server, have no access to your data, and run no analytics. The extension
contains no remote code and makes no involuntary network requests (even site
icons are generated locally).

If you choose a folder on your computer, backup files and summary reports are written there; they are ordinary files that you control.

### Cloud backup (optional, user-initiated only)

If you enable backup, data is sent **only** to a target you configure and control:

1. **Your Google account** via `chrome.storage.sync` — Chrome's built-in sync,
   tied to your account. We are not a party to it.
2. **A custom server** at an HTTPS URL you provide — data goes to your server.
3. **A WebDAV server** at an HTTPS address you provide — each backup is a new file there, so earlier ones are kept; data goes to your server. The user name and password are stored only on this device and sent only to that server to sign in; they are never part of a backup.

You may enable **AES-256 passphrase encryption**; data is then encrypted on your
device before leaving, and the target sees only ciphertext. The passphrase is
stored locally and never transmitted.

### Sync between your devices (optional, off by default)

If you connect your devices, each one writes its own data to a place you choose (your WebDAV server, a folder on your computer that a service such as Dropbox or Drive may copy between computers, or your Google account through Chrome sync) and reads what your other devices wrote there. We receive nothing.

- **What is sent** — for each day, the domains with their active time and visit counts, and the time per hour of day (over Google sync only recent days, without per-site hours); how that time was counted and, if you record background listening, the sites that played sound (neither over Google sync); your tags and site categories, with the names, colors and scores of categories and the scores you set for sites, including what you removed in the last 180 days; the device name; and random device IDs. Limits, budgets, other settings, the visit log, focus history, passwords and tokens are not sent.
- **Encryption** — sync follows the backup encryption setting. Without it, whoever can read that place can read the sites and times. With it the contents are encrypted, but file names (with a random device ID and the month), sizes and times remain visible.
- **What arrives** — data from your other devices is also stored on this computer, apart from its own records, and is included in file, folder, WebDAV and custom-server backups (not in the Google sync backup).
- **Stopping** — disconnecting a device deletes its files from that place; a small file with its ID and name, saying that it stopped, remains. Your other devices keep the history they already received until you remove it there. "Delete all data" offers to delete those files too. Uninstalling does not delete files already written there. Excluding a site from tracking stops new records; its existing history is still synced.

### Control and deletion

You control all data: export (JSON/CSV), import, set automatic deletion of old
data, or erase everything from the Settings screen. Uninstalling the extension
deletes all local data.

### Permissions

`storage`/`unlimitedStorage` (local storage), `tabs` (read the active tab's domain
— no content access), `idle` (pause counting when inactive), `alarms` (periodic
save/backup), `notifications` (limit and summary alerts). No host permission is required. If you back up to your own WebDAV server or custom endpoint, you can optionally allow access to that one server: Chrome asks you first, the access is used only to send and fetch your backups and device-sync files, and it is removed when you change or clear the address. No content scripts.

### Chrome Web Store: Limited Use

The use of information received from Google APIs will adhere to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including the Limited Use requirements.

The data is used only to provide the features described in this policy. It is never sold, never used for advertising or to assess creditworthiness, and we cannot read it.

### Changes & children

The product is not directed at children under 13 and does not knowingly collect
their data. Updates to this policy will be posted on this page with a revised
effective date.
