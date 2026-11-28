// Scheduled backup to a folder: file naming, writing and rotation, against a fake directory handle
// (the real File System Access API and IndexedDB only exist in the browser; see local-backup.e2e.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupFileName, writeBackupToFolder, BACKUP_FILE } from '../../extension/src/lib/localbackup.js';

function fakeDir(initial = {}) {
  const files = new Map(Object.entries(initial));
  return {
    files,
    async getFileHandle(name) {
      return { async createWritable() { let buf = ''; return { async write(s) { buf += s; }, async close() { files.set(name, buf); } }; } };
    },
    async *entries() { for (const name of [...files.keys()]) yield [name, { kind: 'file' }]; },
    async removeEntry(name) { files.delete(name); },
  };
}

const ID = 'abcdef12-0000-4000-8000-000000000000';
const own = (stamp) => `timetrack-backup-${stamp}-abcdef12.json`;

test('file names sort by time and match the pattern that listing and restore accept', () => {
  const a = backupFileName(new Date(2026, 10, 5, 9, 7, 3), ID);
  const b = backupFileName(new Date(2026, 10, 5, 14, 30), ID);
  assert.equal(a, own('2026-11-05-090703'));
  assert.ok(a < b);
  assert.ok(BACKUP_FILE.test(a));
  assert.ok(BACKUP_FILE.test('timetrack-backup-2026-11-05-0907.json'), 'names written before 2.1 are still accepted');
  assert.ok(!BACKUP_FILE.test('notes.json'));
});

test('writes the backup and keeps only the newest N of this install, never touching other files', async () => {
  const dir = fakeDir({
    [own('2026-11-01-080000')]: '1',
    [own('2026-11-02-080000')]: '2',
    [own('2026-11-03-080000')]: '3',
    'timetrack-backup-2026-10-01-0800.json': 'written before 2.1',
    'timetrack-backup-2026-10-02-080000-deadbeef.json': 'another computer',
    'holiday-photos.json': 'keep me',
    'timetrack-backup-old.txt': 'not ours',
  });
  const r = await writeBackupToFolder(dir, '{"x":1}', { keep: 3, deviceId: ID, now: new Date(2026, 10, 4, 8, 0) });
  assert.equal(r.name, own('2026-11-04-080000'));
  assert.equal(r.removed, 1);
  assert.deepEqual([...dir.files.keys()].sort(), [
    'holiday-photos.json',
    'timetrack-backup-2026-10-01-0800.json',
    'timetrack-backup-2026-10-02-080000-deadbeef.json',
    own('2026-11-02-080000'),
    own('2026-11-03-080000'),
    own('2026-11-04-080000'),
    'timetrack-backup-old.txt',
  ]);
  assert.equal(dir.files.get(r.name), '{"x":1}');
});

test('keep is at least 1: the file just written is never deleted', async () => {
  const dir = fakeDir({ [own('2026-11-01-080000')]: '1' });
  const r = await writeBackupToFolder(dir, '{}', { keep: 0, deviceId: ID, now: new Date(2026, 10, 2, 8, 0) });
  assert.deepEqual([...dir.files.keys()], [own('2026-11-02-080000')]);
  assert.equal(r.removed, 1);
});
