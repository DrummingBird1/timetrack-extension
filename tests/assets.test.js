// Store pictures for every language (R-AI-37) and an archive by version (R-AI-38): each _locales language
// has its own full set, and dist/ holds no package of an older version.
// R-AI-40: dist/ holds only the packages to upload, one folder per browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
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

test('dist/ holds only packages of the current version, one folder per browser', () => {
  assert.deepEqual(list('dist/').filter((f) => !['chrome', 'edge', 'firefox'].includes(f)), [], 'dist/ has only chrome/, edge/ and firefox/');
  const allowed = { chrome: `timetrack-v${version}.zip`, edge: `timetrack-v${version}.zip`, firefox: `timetrack-firefox-v${version}.zip` };
  for (const [browser, name] of Object.entries(allowed)) {
    assert.deepEqual(list(`dist/${browser}/`).filter((f) => f !== name && f !== 'SHA256SUMS.txt'), [], `dist/${browser}/ holds only ${name}`);
  }
});

test('assets live in store-assets/, not next to the tooling or at the top', () => {
  const assets = /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov)$/i;
  const walk = (dir) => list(dir).flatMap((f) => (f === 'node_modules' || f === 'fixtures' ? [] : fs.statSync(new URL(dir + f, root)).isDirectory() ? walk(`${dir}${f}/`) : [dir + f]));
  assert.deepEqual([...walk('scripts/'), ...walk('tests/'), ...list('').filter((f) => assets.test(f))].filter((f) => assets.test(f)), []);
});

// R-AI-41: a uniform root. Only what tools or GitHub look for there, and the fixed folders.
test('the root holds only the files tools look for there, and the fixed folders', () => {
  const allowed = new Set(['README.md', 'LICENSE', 'CHANGELOG.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'HANDOFF.local.md',
    'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.json', '.gitignore', '.gitattributes', '.github', '.git',
    'extension', 'store-assets', 'docs', 'site', 'scripts', 'tests', 'dist', 'archive', '.artifacts', '.claude', 'node_modules']);
  assert.deepEqual(list('').filter((f) => !allowed.has(f)), [], 'move it into docs/, scripts/, tests/ or .artifacts/');
});
