// Upgrading a real profile: an older release creates and fills a Chrome profile, the same profile is
// then opened by the current build (same folder, so the same extension id and the same storage), and
// nothing may be lost. From 1.7.0, 2.0.1 and 2.1.1. Local check: it needs the release tags (CI checks
// out without tags and skips it). TT_EXTENSION_PATH upgrades to the unpacked release package instead.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, waitFor, EXT_PATH } from './harness.mjs';
import { buildSnapshot } from '../tools/fixture.mjs';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../..');
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
const hasTag = (tag) => { try { git('rev-parse', '--verify', tag); return true; } catch { return false; } };

// schema: what that release writes. split: its history predates counting Gmail, Docs and so on separately.
const RELEASES = [
  { tag: 'v1.7.0', schema: 3, split: true },
  { tag: 'v2.0.1', schema: 4, split: false, tags: true },
  // 2.1.1 has no tag of its own, so it is named by its release commit.
  { tag: '9eb3ffb', name: 'v2.1.1', schema: 5, split: false, tags: true },
];

for (const release of RELEASES) test(`a ${release.name || release.tag} profile opens in the current build with all history and settings`, { skip: hasTag(release.tag) ? false : `the ${release.tag} tag is not available here` }, async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-upgrade-'));
  const extDir = path.join(work, 'ext');
  const profile = path.join(work, 'profile');
  try {
    // 1) the old build, installed into extDir
    fs.mkdirSync(extDir);
    // write the tagged files one by one (git show), so nothing in the repository is touched
    for (const file of git('ls-tree', '-r', '--name-only', release.tag, 'extension').split(/\r?\n/).filter(Boolean)) {
      const target = path.join(extDir, file.replace(/^extension\//, ''));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, execFileSync('git', ['show', `${release.tag}:${file}`], { cwd: repo, maxBuffer: 64 * 1024 * 1024 }));
    }

    let ext = await launch({ extPath: extDir, userDataDir: profile });
    try {                                             // closed whatever fails, or the run would hang
      const snapshot = buildSnapshot({ days: 120, seed: 11 });
      // a real-looking multi-product history: before 2.0, Gmail, Docs and Search were all counted under google.com
      for (const day of Object.values(snapshot.days)) day.domains['google.com'] = { t: 900, v: 4 };
      await ext.seed(snapshot);
      await ext.saveSettings({ language: 'en', dailyGoalMinutes: 90, blacklist: ['ignored.example'] });
      if (release.tags) {
        await ext.saveSettings({ backup: { passphrase: 'kept secret', encrypt: true } });
        await ext.run(async (url) => {                  // map settings go through their own helper
          const s = await import(url);
          await s.setSettingsMapEntry('tags', 'Work', ['github.com']);
          await s.setSettingsMapEntry('tagBudgets', 'Work', 600);
        }, `${ext.base}src/lib/storage.js`);
        // 2.0 kept the copy it took before its own upgrade, with the secrets of that time. Restoring it now
        // would put months-old data back: it has to be deleted, never restored.
        await ext.run(() => chrome.storage.local.set({ ttt_migration_backup: { fromVersion: 3, at: Date.now() - 86400000 * 90, data: { ttt_index: [], ttt_settings: { backup: { passphrase: 'old secret' } } } } }));
      }
      const before = await ext.run(async (url) => {
        const s = await import(url);
        const meta = await s.getMeta();
        const days = await s.getDays(await s.getIndex());
        let total = 0;
        for (const d of Object.values(days)) for (const r of Object.values(d.domains)) total += r.t;
        return { version: meta.version, days: Object.keys(days).length, total };
      }, `${ext.base}src/lib/storage.js`);
      assert.equal(before.version, release.schema, `${release.tag} writes schema v${release.schema}`);
      // 2) the update: the files in the SAME folder become the current build. Chrome cannot re-register the
      //    extension's worker inside this headless session (reload() leaves it blocked), so the current code is
      //    run from a fresh extension page instead: the same migrate() the worker calls at start, over this
      //    profile's real chrome.storage.local, then the current dashboard on top of it.
      fs.rmSync(extDir, { recursive: true, force: true });
      fs.cpSync(EXT_PATH, extDir, { recursive: true });
      const ops = await ext.openPage('src/popup/popup.html');      // a new page loads the new modules (the old page keeps its cached ones)
      ext.run = (fn, ...args) => ops.evaluate(fn, ...args);
      const after = await waitFor(async () => {
        const r = await ext.run(async (url) => {
          const s = await import(url);
          await s.migrate();
          const meta = await s.getMeta();
          if (meta.version !== s.SCHEMA_VERSION) return null;
          const days = await s.getDays(await s.getIndex());
          let total = 0;
          for (const d of Object.values(days)) for (const rec of Object.values(d.domains)) total += rec.t;
          const backup = (await chrome.storage.local.get('ttt_migration_backup')).ttt_migration_backup;
          return { version: meta.version, split: meta.productSplitFrom, days: Object.keys(days).length, total, backupFrom: backup && backup.fromVersion, settings: await s.getSettings(), held: (await s.retentionState(await s.getSettings())).held };
        }, `${ext.base}src/lib/storage.js`);
        return r;
      }, { timeout: 20000, message: 'the profile to be migrated' });

      assert.equal(after.version, 6);
      assert.equal(after.days, before.days, 'no day lost');
      assert.equal(after.total, before.total, 'not one second lost');
      assert.equal(after.backupFrom, undefined, 'the rollback snapshot (with the settings secrets) is gone after success');
      if (release.split) assert.match(after.split, /^\d{4}-\d{2}-\d{2}$/);
      if (release.tags) {
        assert.deepEqual([after.settings.tags, after.settings.tagBudgets, after.settings.tagDailyLimits], [{ Work: ['github.com'] }, { Work: 600 }, {}]);
        assert.equal(after.settings.backup.passphrase, 'kept secret', "today's settings, not those of the old copy");
        assert.equal(after.settings.merge.enabled, false, 'sync is off until someone connects');
      }
      assert.equal(after.held, 'ask', 'the old 365-day default deletes nothing before the person answers');
      assert.equal(after.settings.dailyGoalMinutes, 90, 'settings survive');
      assert.deepEqual(after.settings.blacklist, ['ignored.example']);
      if (release.tag === 'v1.7.0') assert.deepEqual(after.settings.tags, {}, 'new settings get their defaults');

      // the dashboard opens, explains the product split once, and has no errors
      const page = await ext.openPage('src/dashboard/dashboard.html');
      await page.waitForSelector('#summaryCards .stat-card');
      if (release.split) {
        await page.waitForSelector('#productNote:not(.hidden)');
        await page.click('#productNoteDismiss');
        await page.waitForSelector('#productNote.hidden');
      }
      await page.waitForSelector('#retentionNote:not(.hidden)');
      await page.click('#retentionKeep');
      await page.waitForSelector('#retentionNote.hidden');
      assert.equal((await ext.run(async (url) => (await (await import(url)).getSettings()).retentionDays, `${ext.base}src/lib/storage.js`)), 0);
      await page.click('.nav-item[data-tab="settings"]');
      await page.waitForSelector('#devConnect:not(.hidden)');
      await page.close();
      assert.deepEqual(ext.errors, [], ext.errors.join('\n'));
    } finally {
      await ext.close();
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
