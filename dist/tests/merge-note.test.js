// The line shown wherever totals include other devices: which one, and when it names a device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeNote, STALE_PEER_MS } from '../../extension/src/lib/mergeNote.js';

const NOW = 1_800_000_000_000;
const peer = (over = {}) => ({ id: 'p', name: 'Laptop', state: 'active', days: 3, lastData: NOW - 1000, ...over });
const status = (over = {}) => ({ enabled: true, peers: [peer()], channels: { dav: { lastOk: NOW - 5000, error: '' }, folder: { lastOk: NOW - 9000, error: '' } }, ...over });

test('no line while the totals are this device\'s own', () => {
  assert.equal(mergeNote(undefined, NOW), null);
  assert.equal(mergeNote(status({ peers: [] }), NOW), null);
  assert.equal(mergeNote(status({ peers: [peer({ days: 0 }), peer({ state: 'ignored' })] }), NOW), null);
});

test('it says how fresh the others are: the newest successful sync', () => {
  assert.deepEqual(mergeNote(status(), NOW), { key: 'devices.note', at: NOW - 5000, stale: [] });
  assert.equal(mergeNote(status({ channels: { dav: { lastOk: 0 } } }), NOW).key, 'devices.noteNever');
});

test('a failing channel and a switched-off sync are said', () => {
  assert.equal(mergeNote(status({ channels: { dav: { lastOk: NOW, error: 'FAILED' } } }), NOW).key, 'devices.noteFailing');
  assert.equal(mergeNote(status({ enabled: false }), NOW).key, 'devices.noteOff');
});

test('a device with nothing new for days is named, unless the user stopped its updates', () => {
  const old = NOW - STALE_PEER_MS - 1;
  const note = mergeNote(status({ peers: [peer({ lastData: old }), peer({ name: 'Stopped', state: 'archived', lastData: old }), peer({ name: 'Fresh' })] }), NOW);
  assert.deepEqual(note.stale, ['Laptop']);
});
