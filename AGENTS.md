# TimeTrack

TimeTrack is a Chrome extension (Manifest V3) that measures how much time the user actively spends on each website: a privacy-first, local-first alternative to Webtime Tracker, with analytics, categorization, goals/limits, cloud backup and data export. The UI ships in six languages (Hebrew is the default and source language; Hebrew and Arabic are RTL).

<!-- BEGIN core-rules v1 (generated from the shared core-rules.md; do not edit by hand) -->
## Core rules (apply to every agent)

- Read this file first. If `HANDOFF.local.md` exists next to it, read it too (local only, not in git).
- Never push, force-push or create remotes unless the owner explicitly asks. Work on a branch named `agent/<tool>-<topic>`; merge to `main` only through a pull request.
- Never commit or print secrets (`.env`, keys, tokens). Keep personal paths, emails and private repo names out of tracked files.
- Package managers: JavaScript uses `pnpm`, Python uses `uv`. Do not switch without being asked.
- Dev servers listen on `127.0.0.1` only, unless the owner asks otherwise.
- Do not delete or overwrite user data. Move it to an archive folder or ask first, and do a dry run before bulk changes.
- Make the smallest change that solves the task. Run this project's own check and test commands (see Run and Test in this file) and say what you ran and what you could not verify.
- If you have no access to the repository (a chat-only agent), return a unified diff or complete files, and list what the owner should verify.
<!-- END core-rules -->

**`CLAUDE.md` is the detailed guide** (repository layout, build and test commands, conventions). Read it before changing anything. This file gives agents that do not read `CLAUDE.md` (Codex, Gemini, Cursor, Grok) an entry point and does not repeat it.

## Rules

- All data stays local in `chrome.storage.local`. Nothing is sent anywhere unless the user enables a backup target. Do not add network calls, telemetry or analytics.
- `extension/` is what ships; `dist/` is dev tooling and build output (the zip is git-ignored). `archive/` is not part of the current release.
- User-visible strings must exist in all six languages.
- Changes go through a branch and a pull request; CI ("Checks") must pass; do not push to `main` and do not force-push. Do not publish a release without the owner's approval.
