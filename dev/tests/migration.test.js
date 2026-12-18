// Schema migrations: a snapshot is taken before any transform on existing data, and a failing
// step puts everything back exactly as it was (2.0 foundation — schema v4 depends on this).

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
const storage = await import('../../extension/src/lib/storage.js');

beforeEach(() => { installChrome(); });

const day = { domains: { 'a.com': { t: 600, v: 2 } }, hours: new Array(24).fill(0) };

async function seed(version) {
  await chrome.storage.local.set({
    ttt_meta: { version, firstDay: '2026-01-01', installedAt: 1 },
    ttt_index: ['2026-01-01'],
    'ttt_day_2026-01-01': day,
    ttt_settings: { language: 'he' },
  });
}

test('a fresh install migrates without a snapshot', async () => {
  const r = await storage.migrate();
  assert.equal(r.snapshot, false);
  assert.equal((await chrome.storage.local.get('ttt_migration_backup')).ttt_migration_backup, undefined);
});

test('a failing migration is rolled back and the error is rethrown', async () => {
  await seed(3);
  const migrations = [{
    to: 4,
    run: async () => {
      await chrome.storage.local.set({ 'ttt_day_2026-01-01': { domains: {}, hours: [] }, 'ttt_day_2026-01-02': day });
      throw new Error('boom');
    },
  }];
  await assert.rejects(storage.migrate({ migrations, target: 4 }), /boom/);
  const all = await chrome.storage.local.get(null);
  assert.deepEqual(all['ttt_day_2026-01-01'], day, 'history is back to what it was');
  assert.equal('ttt_day_2026-01-02' in all, false, 'keys added by the failed step are removed');
  assert.equal(all.ttt_meta.version, 3, 'version is not advanced');
});

test('a successful migration reports the snapshot it took and removes it', async () => {
  await seed(3);
  const migrations = [{ to: 4, run: async () => { await chrome.storage.local.set({ 'ttt_day_2026-01-01': { domains: {}, hours: [] } }); } }];
  const r = await storage.migrate({ migrations, target: 4 });
  assert.equal(r.snapshot, true);
  assert.equal((await chrome.storage.local.get('ttt_meta')).ttt_meta.version, 4);
  assert.equal((await chrome.storage.local.get('ttt_migration_backup')).ttt_migration_backup, undefined);
});

test('an upgrade from v3 keeps all history as-is, snapshots first and records when the product split began', async () => {
  await seed(3);
  const r = await storage.migrate();
  assert.equal(r.to, storage.SCHEMA_VERSION);
  assert.equal(r.snapshot, true);
  const all = await chrome.storage.local.get(null);
  assert.deepEqual(all['ttt_day_2026-01-01'], day);
  assert.match(all.ttt_meta.productSplitFrom, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(all.ttt_meta.version, storage.SCHEMA_VERSION);
});

test('an upgrade from 2.1.1 (schema 5) with three years of history keeps every day as it was, in time', async () => {
  const { buildSnapshot } = await import('../tools/fixture.mjs');
  const snap = buildSnapshot({ days: 3 * 365, seed: 11 });
  const keys = Object.keys(snap.days).sort();
  const items = { ttt_meta: { version: 5, firstDay: keys[0], installedAt: 1 }, ttt_index: keys, ttt_settings: { language: 'en', retentionDays: 365 } };
  for (const k of keys) items[`ttt_day_${k}`] = snap.days[k];
  await chrome.storage.local.set(items);
  const before = structuredClone((await chrome.storage.local.get(keys.map((k) => `ttt_day_${k}`))));
  const started = performance.now();
  await storage.migrate();
  const ms = performance.now() - started;
  const after = await chrome.storage.local.get(keys.map((k) => `ttt_day_${k}`));
  assert.equal(Object.keys(after).length, keys.length);
  for (const k of Object.keys(before)) assert.deepEqual(after[k], before[k], k);
  assert.equal((await chrome.storage.local.get('ttt_meta')).ttt_meta.version, storage.SCHEMA_VERSION);
  assert.equal((await chrome.storage.local.get('ttt_migration_backup')).ttt_migration_backup, undefined, 'the snapshot is gone');
  assert.ok(ms < 5000, `took ${Math.round(ms)} ms`);
});
