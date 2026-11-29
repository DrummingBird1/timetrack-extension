// Tags and categories shared between devices. The rules must give every device the same answer
// whatever order the changes arrive in: the newest change wins, per category, per tag and per
// tag member. Limits and budgets stay on each device (a rename carries them along).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
const shared = await import('../../extension/src/lib/shared.js');
const storage = await import('../../extension/src/lib/storage.js');

beforeEach(() => { installChrome(); });

const DAY = 86_400_000;
const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const C = 'cccccccc-0000-4000-8000-000000000003';

// ------------------------------------------------------------ the pure rules
const settings = (categoryMap = {}, tags = {}) => ({ categoryMap, tags });
const view = (doc) => shared.materialize(doc);
/** A change made on a device: from its current view to `next`. */
const change = (doc, next, by, now, hint) => shared.stamp(doc, view(doc), next, { by, now, ...hint });
const NOW = 1_800_000_000_000;

function allOrders(docs) {
  if (docs.length < 2) return [docs];
  return docs.flatMap((d, i) => allOrders(docs.filter((_, j) => j !== i)).map((rest) => [d, ...rest]));
}
/** Merge in every order and nesting; all must agree. Returns the common view. */
function converge(...docs) {
  const results = allOrders(docs).map((order) => order.reduce((acc, d) => shared.mergeDocs(acc, d)));
  results.push(docs.reduceRight((acc, d) => shared.mergeDocs(d, acc)));
  for (const other of results) assert.deepEqual(view(other), view(results[0]));
  assert.deepEqual(view(shared.mergeDocs(results[0], results[0])), view(results[0]), 'merging twice changes nothing');
  return view(results[0]);
}

const base = () => shared.initDoc(settings({ 'a.com': 'productivity' }, { Work: ['a.com', 'b.com'] }));

test('first pairing: existing entries are joined; a category both set differently is decided the same way everywhere', () => {
  const left = shared.initDoc(settings({ 'x.com': 'news', 'only-left.com': 'social' }, { Work: ['a.com'] }), A);
  const right = shared.initDoc(settings({ 'x.com': 'finance' }, { Work: ['b.com'], Play: ['c.com'] }), B);
  const out = converge(left, right);
  assert.deepEqual(out.tags, { Play: ['c.com'], Work: ['a.com', 'b.com'] });
  assert.equal(out.categoryMap['only-left.com'], 'social');
  assert.equal(out.categoryMap['x.com'], 'finance', 'equal age: the higher device id wins');
});

test('the newest change wins, per category and per tag member', () => {
  const start = base();
  const a = change(start, settings({ 'a.com': 'news' }, { Work: ['a.com', 'b.com', 'from-a.com'] }), A, NOW);
  const b = change(start, settings({ 'a.com': 'finance' }, { Work: ['a.com', 'b.com', 'from-b.com'] }), B, NOW + 1000);
  const out = converge(start, a, b);
  assert.equal(out.categoryMap['a.com'], 'finance');
  assert.deepEqual(out.tags.Work, ['a.com', 'b.com', 'from-a.com', 'from-b.com'], 'additions on both sides survive');
});

test('a deletion beats an older value, and a later addition beats the deletion', () => {
  const start = base();
  const removed = change(start, settings({}, {}), A, NOW);
  assert.deepEqual(converge(start, removed), { categoryMap: {}, tags: {} });
  const back = change(removed, settings({ 'a.com': 'social' }, { Work: ['z.com'] }), B, NOW + 1000);
  assert.deepEqual(converge(start, removed, back), { categoryMap: { 'a.com': 'social' }, tags: { Work: ['z.com'] } },
    'a tag made again holds only what it was made with');
});

test('removing one member keeps the others, even against an older copy', () => {
  const start = base();
  const a = change(start, settings({ 'a.com': 'productivity' }, { Work: ['a.com'] }), A, NOW);
  assert.deepEqual(converge(start, a).tags.Work, ['a.com']);
});

test('a rename wins over the old name, and changes made under the old name follow it', () => {
  const start = base();
  const renamed = change(start, settings({ 'a.com': 'productivity' }, { Job: ['a.com', 'b.com'] }), A, NOW, { renamed: { from: 'Work', to: 'Job' } });
  // B hadn't heard of the rename: it adds one site and removes another under the old name, later.
  const edited = change(start, settings({ 'a.com': 'productivity' }, { Work: ['a.com', 'late.com'] }), B, NOW + 1000);
  const out = converge(start, renamed, edited);
  assert.deepEqual(out.tags, { Job: ['a.com', 'late.com'] });
});

test('two different renames of one tag: both names remain, and late edits follow the later rename', () => {
  const start = base();
  const toX = change(start, settings({}, { X: ['a.com', 'b.com'] }), A, NOW, { renamed: { from: 'Work', to: 'X' } });
  const toY = change(start, settings({}, { Y: ['a.com', 'b.com'] }), B, NOW + 1000, { renamed: { from: 'Work', to: 'Y' } });
  const late = change(start, settings({}, { Work: ['a.com', 'b.com', 'late.com'] }), C, NOW + 2000);
  const out = converge(start, toX, toY, late);
  assert.deepEqual(out.tags, { X: ['a.com', 'b.com'], Y: ['a.com', 'b.com', 'late.com'] });
});

test('renaming back and forth cannot loop', () => {
  const one = change(base(), settings({}, { Job: ['a.com'] }), A, NOW, { renamed: { from: 'Work', to: 'Job' } });
  const two = change(one, settings({}, { Work: ['a.com'] }), A, NOW + 10, { renamed: { from: 'Job', to: 'Work' } });
  assert.deepEqual(converge(one, two).tags, { Work: ['a.com'] });
});

test('a device whose clock is far ahead cannot freeze an entry: a change made after seeing it still wins', () => {
  const start = base();
  const wild = change(start, settings({ 'a.com': 'social' }, {}), A, NOW + 400 * DAY);
  const merged = shared.mergeDocs(start, wild);
  const mine = change(merged, settings({ 'a.com': 'news' }, {}), B, NOW + 2 * DAY);
  // the fast device keeps publishing the same document, sync after sync
  assert.equal(converge(mine, wild).categoryMap['a.com'], 'news');
});

test('an absurd time is refused, so it cannot stop the clock', () => {
  const doc = shared.sanitizeDoc({ cats: { 'a.com': { v: 'news', at: 1e300, by: A } }, tags: {}, members: {} });
  assert.deepEqual(doc.cats, {});
});

test('a change made after seeing another is newer than it, even if this clock is behind', () => {
  const start = base();
  const a = change(start, settings({ 'a.com': 'news' }, {}), A, NOW + 3_600_000);
  const bSawIt = shared.mergeDocs(start, a);
  const b = change(bSawIt, settings({ 'a.com': 'finance' }, {}), B, NOW);
  assert.equal(converge(a, b).categoryMap['a.com'], 'finance');
});

test('deletions are forgotten after 180 days', () => {
  const removed = change(base(), settings({}, {}), A, NOW);
  assert.ok(Object.hasOwn(shared.expire(removed, NOW + 179 * DAY).cats, 'a.com'), 'the removal is still remembered');
  const old = shared.expire(removed, NOW + 181 * DAY);
  assert.deepEqual([old.cats, old.tags, old.members], [{}, {}, {}]);
});

test('hostile documents are reduced to what is valid', () => {
  const clean = shared.sanitizeDoc({
    cats: { '<img>': { v: 'news', at: 1, by: A }, 'ok.com': { v: 'nonsense', at: 1, by: A }, 'good.com': { v: 'news', at: 5, by: A }, 'x.com': { v: 'news', at: -1, by: A }, 'y.com': { v: 'news', at: 2, by: '../..' } },
    tags: { '<b>': { on: true, at: 1, by: A }, __proto__x: 5, Fine: { on: true, at: 1, by: A }, Gone: { on: false, at: 1, by: A, to: '<x>' } },
    members: { Fine: { 'good.com': { on: true, at: 1, by: A }, 'bad host': { on: true, at: 1, by: A } }, '<b>': { 'a.com': { on: true, at: 1, by: A } } },
    clock: 'soon',
  });
  assert.deepEqual(view(clean), { categoryMap: { 'good.com': 'news' }, tags: { Fine: ['good.com'] } });
  assert.equal(clean.tags.Gone.to, undefined);
  assert.equal(shared.sanitizeDoc(null), null);
  assert.equal(shared.sanitizeDoc({ cats: 'x' }), null);
});

// ------------------------------------------------------------ two devices, through storage
/** Two installs, each with its own storage; `on(device, fn)` runs fn as that install. */
function twoDevices() {
  const stores = {};
  for (const name of ['left', 'right']) { installChrome(); stores[name] = globalThis.chrome; }
  const on = async (name, run) => { globalThis.chrome = stores[name]; return run(); };
  const send = async (from, to) => {
    const doc = await on(from, () => storage.exportShared());
    return on(to, () => storage.applyShared(doc));
  };
  const sync = async () => { await send('left', 'right'); await send('right', 'left'); await send('left', 'right'); };
  const shown = (name) => on(name, async () => { const s = await storage.getSettings(); return { categoryMap: s.categoryMap, tags: s.tags, tagBudgets: s.tagBudgets, tagDailyLimits: s.tagDailyLimits }; });
  const pair = async () => { for (const name of ['left', 'right']) await on(name, () => storage.startSharing()); await sync(); };
  return { on, send, sync, shown, pair };
}
const sameShared = (a, b) => assert.deepEqual({ c: a.categoryMap, t: a.tags }, { c: b.categoryMap, t: b.tags });

test('until sharing starts, settings writes store nothing extra', async () => {
  await storage.setSettingsMapEntry('categoryMap', 'a.com', 'news');
  await storage.saveTag({ name: 'Work', domains: ['a.com'] });
  assert.deepEqual(Object.keys(await chrome.storage.local.get(null)).sort(), ['ttt_settings']);
});

test('edits, deletions and a rename travel between two devices; budgets and limits stay per device', async () => {
  const d = twoDevices();
  await d.on('left', () => storage.saveTag({ name: 'Work', domains: ['a.com'], weekly: 300 }));
  await d.on('right', () => storage.saveTag({ name: 'Work', domains: ['b.com'], daily: 45 }));
  await d.pair();
  sameShared(await d.shown('left'), await d.shown('right'));
  assert.deepEqual((await d.shown('left')).tags.Work, ['a.com', 'b.com']);
  assert.deepEqual((await d.shown('left')).tagBudgets, { Work: 300 });
  assert.deepEqual((await d.shown('right')).tagDailyLimits, { Work: 45 });
  assert.deepEqual((await d.shown('right')).tagBudgets, {});

  await d.on('left', () => storage.saveTag({ previousName: 'Work', name: 'Job', domains: ['a.com', 'b.com'] }));
  await d.on('left', () => storage.setSettingsMapEntry('categoryMap', 'a.com', 'news'));
  await d.sync();
  const right = await d.shown('right');
  sameShared(await d.shown('left'), right);
  assert.deepEqual(Object.keys(right.tags), ['Job']);
  assert.deepEqual(right.tagDailyLimits, { Job: 45 }, 'the peer moved its own limit to the new name');

  await d.on('right', () => storage.removeTag('Job'));
  await d.on('right', () => storage.removeSettingsMapEntry('categoryMap', 'a.com'));
  await d.sync();
  const left = await d.shown('left');
  assert.deepEqual([left.tags, left.categoryMap, left.tagBudgets], [{}, {}, {}], 'a deleted tag takes its local budget along');
});

test('receiving the same document again changes nothing', async () => {
  const d = twoDevices();
  await d.on('left', () => storage.saveTag({ name: 'Work', domains: ['a.com'] }));
  await d.pair();
  const before = await d.on('right', () => chrome.storage.local.get(null));
  assert.equal((await d.send('left', 'right')).changed, false);
  assert.deepEqual(await d.on('right', () => chrome.storage.local.get(null)), before);
});

test('restoring settings from a backup is a change like any other: it reaches the other device', async () => {
  const d = twoDevices();
  await d.pair();
  await d.on('left', () => storage.importAll({ app: 'TimeTrack', days: {}, settings: { categoryMap: { 'restored.com': 'finance' } } }, { mode: 'merge' }));
  await d.sync();
  assert.deepEqual((await d.shown('right')).categoryMap, { 'restored.com': 'finance' });
});

test('a merged tag over the editor limits is kept whole, also through a backup', async () => {
  const d = twoDevices();
  const many = (prefix) => Array.from({ length: 150 }, (_, i) => `${prefix}${i}.com`);
  await d.on('left', () => storage.saveTag({ name: 'Big', domains: many('l') }));
  await d.on('right', () => storage.saveTag({ name: 'Big', domains: many('r') }));
  await d.pair();
  assert.equal((await d.shown('left')).tags.Big.length, 300);
  await d.on('left', async () => {
    const snapshot = JSON.parse(JSON.stringify(await storage.exportAll()));
    await storage.importAll(snapshot, { mode: 'merge', includeSettings: true });
  });
  assert.equal((await d.shown('left')).tags.Big.length, 300);
});

test('"delete all data" forgets the sharing history, so pairing again starts fresh', async () => {
  await storage.saveTag({ name: 'Work', domains: ['a.com'] });
  await storage.startSharing();
  await storage.removeTag('Work');
  await storage.clearAllData();
  assert.equal((await chrome.storage.local.get('ttt_shared')).ttt_shared, undefined);
});
