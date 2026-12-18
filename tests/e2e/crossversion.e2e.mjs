// A computer on this build next to one still on 2.1.1: sync in both directions, and backups in both
// directions. Local check: it needs the 2.1.1 commit (CI has no history and skips it).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, hasRelease, unpackRelease } from './harness.mjs';
import { startDavServer, USER, PASSWORD } from './davserver.mjs';
import { buildSnapshot } from '../../scripts/fixture.mjs';
import { dayKey } from '../../extension/src/lib/utils.js';

const OLD = '9eb3ffb';                                    // the 2.1.1 release commit; it has no tag
const skip = hasRelease(OLD) ? false : 'the 2.1.1 commit is not available here';
const ARGS = ['--ignore-certificate-errors'];
const WORK = 'c_00000001';
let dir; let dav; let now; let old;

before(async () => {
  if (skip) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-cross-'));
  unpackRelease(OLD, dir);
  dav = await startDavServer();
  now = await launch({ args: ARGS });
  old = await launch({ args: ARGS, extPath: dir });
  for (const [ext, deviceName] of [[now, 'New'], [old, 'Old']]) {
    await ext.saveSettings({ language: 'en', merge: { deviceName }, backup: { davUrl: dav.url(), davUser: USER, davPassword: PASSWORD } });
  }
});
after(async () => {
  await now?.close(); await old?.close(); await dav?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const call = (ext, fn, ...args) => ext.run(async (url, name, list) => (await import(url))[name](...list), `${ext.base}src/lib/storage.js`, fn, args);
const sync = async (...list) => { for (const ext of list) { const r = await ext.message('syncNow'); assert.equal(r.ok, true, JSON.stringify(r)); } };
const day = (domains) => ({ app: 'TimeTrack', version: 5, days: { [dayKey()]: { domains, hours: new Array(24).fill(0) } } });

test('sync: times add up on both, and the old version cannot undo what only the new one knows', { skip }, async () => {
  await now.seed(day({ 'shared.example': { t: 100.5, v: 2, w: 60 }, 'mine.example': { t: 30, v: 1 } }));
  await old.seed(day({ 'shared.example': { t: 40.2, v: 1 } }));
  await call(now, 'saveSettingsKey', 'customCategories', { [WORK]: { name: 'My work', color: '#112233', score: 1 } });
  await call(now, 'setSettingsMapEntry', 'categoryMap', 'mine.example', WORK);
  await call(now, 'setSettingsMapEntry', 'categoryMap', 'shared.example', 'news');
  for (const ext of [now, old]) await ext.saveSettings({ merge: { enabled: true, channels: { dav: true } } });
  await sync(now, old, now, old);

  for (const ext of [now, old]) assert.equal((await call(ext, 'getDay', dayKey())).domains['shared.example'].t.toFixed(1), '140.7');
  assert.equal((await call(now, 'getDay', dayKey())).domains['shared.example'].w, 60, 'the watched part stays');
  assert.equal((await old.getSettings()).categoryMap['shared.example'], 'news');

  await call(old, 'setSettingsMapEntry', 'tags', 'From the old one', ['shared.example']);
  await call(old, 'setSettingsMapEntry', 'categoryMap', 'shared.example', 'social');
  await sync(old, now, old, now);
  const settings = await now.getSettings();
  assert.deepEqual(settings.tags, { 'From the old one': ['shared.example'] });
  assert.equal(settings.categoryMap['shared.example'], 'social');
  assert.equal(settings.customCategories[WORK]?.name, 'My work', 'the own category survives');
  assert.equal(settings.categoryMap['mine.example'], WORK, 'and so does what was put in it');
  assert.deepEqual([now.errors, old.errors], [[], []]);
});

test('backups: each version restores the other\'s, with the checksum intact and the same total', { skip }, async () => {
  for (const ext of [now, old]) await ext.reset();
  await now.saveSettings({ language: 'en', retentionDays: 0 });
  await old.saveSettings({ language: 'en', retentionDays: 0 });
  await now.seed(buildSnapshot({ days: 60, seed: 5 }));
  const total = (snap) => Math.round(Object.values(snap.days).flatMap((d) => Object.values(d.domains)).reduce((a, r) => a + r.t, 0));
  const fromNew = await call(now, 'exportAll');
  await call(old, 'importAll', fromNew, { mode: 'replace', includeSettings: true });    // throws on a wrong checksum
  const fromOld = await call(old, 'exportAll');
  assert.equal(total(fromOld), total(fromNew));
  await now.reset();
  await call(now, 'importAll', fromOld, { mode: 'replace', includeSettings: true });
  assert.equal(total(await call(now, 'exportAll')), total(fromNew));
  assert.deepEqual([now.errors, old.errors], [[], []]);
});
