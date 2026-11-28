// Nothing the user reads may be stuck in one language: no Hebrew text written into the code, and
// every error of our own that can reach the screen has a translation, chosen when it is shown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installChrome } from './helpers/chrome-storage-mock.js';

installChrome();
await import('./helpers/node-locales.js');
const i18n = await import('../../extension/src/lib/i18n.js');
const { errorText } = await import('../../extension/src/lib/errors.js');
const { decryptJSON, encryptJSON } = await import('../../extension/src/lib/crypto.js');
const storage = await import('../../extension/src/lib/storage.js');
const { durationShort } = await import('../../extension/src/lib/utils.js');

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../extension');
const HEBREW = /[֐-׿]/;
const files = (dir, ext) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const full = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === 'locales' || e.name === '_locales' ? [] : files(full, ext);
  return full.endsWith(ext) ? [full] : [];
});
const withoutComments = (code) => code
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ''))
  .replace(/(^|\s)\/\/.*$/gm, '$1');

// The only Hebrew allowed in code: the per-language tables of duration units and weekday names.
const ALLOWED = /^\s*(he: \{ h:|export const WEEKDAYS_(FULL_)?HE\b)/;

test('no Hebrew text is written into the code', () => {
  const found = [];
  for (const file of files(root, '.js')) {
    withoutComments(fs.readFileSync(file, 'utf8')).split('\n').forEach((line, i) => {
      if (HEBREW.test(line) && !ALLOWED.test(line)) found.push(`${path.relative(root, file)}:${i + 1}`);
    });
  }
  assert.deepEqual(found, []);
});

test('page titles are language-neutral in the HTML (the script adds the translated part)', () => {
  for (const file of files(path.join(root, 'src'), '.html')) {
    const title = /<title>([^<]*)<\/title>/.exec(fs.readFileSync(file, 'utf8'))?.[1] || '';
    assert.ok(!HEBREW.test(title), `${path.basename(file)}: ${title}`);
  }
});

test('short durations use the units of the active language', async () => {
  await i18n.setLang('en');
  assert.deepEqual([durationShort(5400), durationShort(120), durationShort(7)], ['1.5 h', '2 m', '7 s']);
  await i18n.setLang('ru');
  assert.equal(durationShort(120), '2 мин');
});

const oneDay = { '2026-01-01': { domains: { 'a.com': { t: 60, v: 1 } }, hours: new Array(24).fill(0) } };
const failureOf = (run) => run().then(() => assert.fail('expected an error'), (e) => e);

test('errors of our own are shown in the active language, whenever they were thrown', async () => {
  await i18n.setLang('en');
  const sealed = await encryptJSON({ days: oneDay }, 'right-pass');
  const failures = {
    'wrong passphrase': await failureOf(() => decryptJSON(sealed, 'wrong-pass')),
    'not encrypted': await failureOf(() => decryptJSON({ days: {} }, 'x')),
    'not a backup': await failureOf(() => storage.importAll({ nonsense: true })),
    'no days': await failureOf(() => storage.importAll({ app: 'TimeTrack', days: {} }, { mode: 'replace' })),
    'no settings': await failureOf(() => storage.importSettingsOnly({ days: {} })),
    damaged: await failureOf(() => storage.importAll({ days: oneDay, integrity: { days: 1, sha: 'nope' } })),
    'nothing to undo': await failureOf(() => storage.undoLastReplace()),
  };
  const english = Object.fromEntries(Object.entries(failures).map(([name, e]) => [name, errorText(e)]));
  for (const lang of i18n.SUPPORTED_LANGS) {
    await i18n.setLang(lang);
    for (const [name, error] of Object.entries(failures)) {
      const shown = errorText(error);
      assert.ok(shown && !shown.startsWith('err.'), `${lang} / ${name}: ${shown}`);
      if (lang !== 'en') assert.notEqual(shown, english[name], `${lang} / ${name} is still English`);
    }
  }
});

test('an error we do not know keeps its own message', () => {
  assert.equal(errorText(new Error('something the browser said')), 'something the browser said');
});
