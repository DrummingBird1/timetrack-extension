// Store pictures for every language (R-AI-37) and an archive by version (R-AI-38): each _locales language
// has its own full set, and dist/ holds no package of an older version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../../', import.meta.url);
const list = (p) => (fs.existsSync(new URL(p, root)) ? fs.readdirSync(new URL(p, root)) : []);
const version = JSON.parse(fs.readFileSync(new URL('extension/manifest.json', root), 'utf8')).version;

test('every language has five screenshots, a promo tile and a marquee of its own', () => {
  const langs = list('extension/_locales/');
  assert.ok(langs.length >= 6);
  for (const lang of langs) {
    assert.deepEqual(list(`store-assets/screenshots/${lang}/`).filter((f) => f.endsWith('.jpg')).length, 5, `screenshots/${lang}`);
    assert.deepEqual(list(`store-assets/promo/${lang}/`).sort(), ['promo-marquee-1400x560.png', 'promo-tile-440x280.png'], `promo/${lang}`);
  }
});

test('dist/ holds only packages of the current version', () => {
  const zips = list('dist/').filter((f) => f.endsWith('.zip'));
  assert.deepEqual(zips.filter((f) => !f.includes(`-v${version}.zip`)), []);
});
