# Archive

Older versions' packages and assets, one folder per version (`archive/<version>/`). Not part of the
current release; `dist/` and `store-assets/` keep only the latest version. Nothing here is deleted or
overwritten. The folder is git-ignored; the few files below were committed before that rule and stay
tracked, so `git log --follow` on any of them shows its full history.

- `1.2.0/screenshots/` — Chrome Web Store screenshots of the pre-1.3 dashboard, before the untracked-sites
  editor, the per-domain focus lists and the hourly drill-down chart existed.
- `1.2.0/promo/` — the original promo tile (440×280) and marquee (1400×560), replaced by the graphics made
  for the 1.3 marketing site (`store-assets/promo/`).
- `<version>/<browser>/` — the extension zips of that version (`chrome/`, `edge/`, `firefox/`), moved here from
  `dist/<browser>/` by `dev/build.ps1` and `dev/build-firefox.mjs` when a newer version is built. The official copy of each release is the zip
  attached to its GitHub Release.

Release banners (`store-assets/promo/releases/v*.svg`) stay where they are: each release's notes link to
its banner on `main`.
