// The public website (scripts/build-site.mjs): English at the root and Hebrew in he/, a privacy page and a
// changelog built from their sources, links that resolve, the addresses the store listings use, and no
// external requests.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite, releasedChangelog } from '../scripts/build-site.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
let out = '';
let files = [];
const page = (rel) => fs.readFileSync(path.join(out, rel), 'utf8');
const html = () => files.filter((f) => f.endsWith('.html'));

before(() => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-site-'));
  files = buildSite(out);
});

/** Applies `re` until the text stops changing, so a removal can't leave a new match behind. */
function untilStable(value, re, by) {
  for (let previous = ''; previous !== value;) { previous = value; value = value.replace(re, by); }
  return value;
}

/** The visible text of one of our built pages (a test helper, not a sanitizer), entities decoded, spaces collapsed. */
function text(source) {
  let s = untilStable(source, /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  s = untilStable(s, /<\/?(?:p|li|ul|ol|h\d|br|div|section|main|header|footer|nav|figure|figcaption|hr)\b[^>]*>/gi, ' ');
  s = untilStable(s, /<[^<>]*>/g, '');
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
}

/** A Markdown file's prose as plain text blocks: headings, paragraphs and list items. */
function blocks(md) {
  const plain = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim();
  const result = [];
  let current = '';
  const flush = () => { if (plain(current)) result.push(plain(current)); current = ''; };
  for (const line of md.split('\n')) {
    if (!line.trim() || /^-{3,}$/.test(line.trim()) || /^<\/?[a-z][^>]*>$/i.test(line.trim())) flush();
    else if (/^#{1,6}\s/.test(line) || /^\s*([-*]|\d+\.)\s/.test(line) || /^\*\*[^*]+:\*\*/.test(line)) {
      flush();
      current = line.replace(/^#{1,6}\s+|^\s*([-*]|\d+\.)\s+/, '');
      if (/^#/.test(line)) flush();
    } else current += ' ' + line;
  }
  flush();
  return result;
}

test('English pages are at the root and Hebrew ones in he/, right to left', () => {
  for (const name of ['index.html', 'privacy.html', 'changelog.html']) {
    assert.ok(files.includes(name), `${name} is missing`);
    assert.ok(files.includes(`he/${name}`), `he/${name} is missing`);
    assert.match(page(name), /<html lang="en" dir="ltr"/);
    assert.match(page(`he/${name}`), /<html lang="he" dir="rtl"/);
  }
  assert.ok(files.includes('.nojekyll'));
});

test('every page links to the same page in the other language', () => {
  assert.match(page('index.html'), /<select id="langSelect"[\s\S]*?<option value="he"/);
  assert.match(page('he/index.html'), /<option value="he" selected>/);
  for (const name of ['privacy.html', 'changelog.html']) {
    assert.ok(page(name).includes(`href="he/${name}"`), `${name} has no link to its Hebrew page`);
    assert.ok(page(`he/${name}`).includes(`href="../${name}"`), `he/${name} has no link to its English page`);
  }
});

test('the Hebrew home page is in Hebrew without running its script', () => {
  const source = read('site/index.html');
  const start = source.indexOf('var STR = ');
  const STR = new Function(`return ${source.slice(start + 'var STR = '.length, source.indexOf('\n  };', start) + 4)}`)();
  const he = text(page('he/index.html'));
  for (const key of ['heroTitle', 'featuresTitle', 'shotsTitle', 'supportTitle', 'privacyTitle']) {
    assert.ok(he.includes(STR.he[key]), `he/index.html does not show ${key} in Hebrew`);
  }
  assert.match(page('he/index.html'), /privacy-card" data-lang="he"(?! style)/);
  assert.match(page('he/index.html'), /privacy-card" data-lang="en" style="display:none"/);
});

test('the addresses the store listings use still resolve: the root and #privacy on it', () => {
  const listed = new Set();
  for (const file of ['store-assets/STORE_LISTING.md', 'store-assets/FIREFOX_LISTING.md', 'scripts/listing-text.mjs',
    ...fs.readdirSync(path.join(ROOT, 'store-assets/listing-text')).filter((f) => f.endsWith('.txt')).map((f) => `store-assets/listing-text/${f}`),
    ...fs.readdirSync(path.join(ROOT, 'store-assets/listing-text/firefox')).map((f) => `store-assets/listing-text/firefox/${f}`)]) {
    for (const m of read(file).matchAll(/https:\/\/drummingbird1\.github\.io\/timetrack-extension\/([^\s)"'<>`]*)/g)) listed.add(m[1]);
  }
  assert.ok(listed.size > 0);
  for (const address of listed) {
    const [file, hash] = address.split('#');
    const target = file === '' || file.endsWith('/') ? `${file}index.html` : file;
    assert.ok(files.includes(target), `the listed address /${address} has no page`);
    if (hash) assert.ok(page(target).includes(`id="${hash}"`), `the listed address /${address} has no #${hash}`);
  }
});

test('every link and image inside the site resolves', () => {
  for (const name of html()) {
    for (const m of page(name).matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      const ref = m[1];
      if (/^(https?:|mailto:|data:)/.test(ref)) continue;
      const [file, hash] = ref.split('#');
      let target = file ? path.posix.normalize(path.posix.join(path.posix.dirname(name), file)) : name;
      if (file && (file.endsWith('/') || target === '.')) target = `${target === '.' || target === './' ? '' : target.replace(/\/?$/, '/')}index.html`;
      assert.ok(files.includes(target), `${name} links to ${ref}, which does not exist`);
      if (hash) assert.ok(page(target).includes(`id="${hash}"`), `${name} links to ${ref}, which has no such anchor`);
    }
    for (const m of page(name).matchAll(/data-shot="([^"]+)"/g)) {
      for (const lang of ['en', 'he', 'ar', 'ru', 'es', 'fr']) {
        assert.ok(files.includes(`img/${lang}/${m[1]}`), `no ${lang} screenshot ${m[1]}`);
      }
    }
  }
});

test('the privacy pages say what docs/PRIVACY.md and PRIVACY.he.md say', () => {
  for (const [source, name] of [['docs/PRIVACY.md', 'privacy.html'], ['docs/PRIVACY.he.md', 'he/privacy.html']]) {
    const shown = text(page(name));
    const expected = blocks(read(source));
    assert.ok(expected.length > 20);
    for (const block of expected) assert.ok(shown.includes(block), `${name} is missing: "${block.slice(0, 80)}"`);
    assert.ok(!/&lt;\/?div/.test(page(name)), `${name} shows raw HTML from its source`);
  }
});

test('the changelog pages show every released version and all of its notes', () => {
  const md = releasedChangelog(read('CHANGELOG.md'));
  assert.ok(!/\[Unreleased\]/.test(md));
  const versions = [...read('CHANGELOG.md').matchAll(/^## \[(\d+\.\d+\.\d+)\]/gm)].map((m) => m[1]);
  assert.ok(versions.length > 10);
  for (const name of ['changelog.html', 'he/changelog.html']) {
    const shown = text(page(name));
    for (const v of versions) assert.ok(shown.includes(`[${v}]`), `${name} is missing ${v}`);
    for (const block of blocks(md)) assert.ok(shown.includes(block), `${name} is missing: "${block.slice(0, 80)}"`);
    assert.ok(!shown.includes('Unreleased'), `${name} shows unreleased changes`);
  }
});

test('the site makes no external requests: no remote scripts, styles, fonts, images or frames', () => {
  for (const name of html()) {
    const source = page(name);
    assert.doesNotMatch(source, /<(?:script|img|iframe|source|video|audio|embed)\b[^>]*\ssrc="(?:https?:)?\/\//i, `${name} loads something remote`);
    assert.doesNotMatch(source, /<link\b(?![^>]*rel="alternate")[^>]*href="(?:https?:)?\/\//i, `${name} links a remote resource`);
    assert.doesNotMatch(source, /@import|url\(\s*["']?(?:https?:)?\/\//i, `${name} pulls CSS from elsewhere`);
    assert.doesNotMatch(source, /\bfetch\(|XMLHttpRequest|sendBeacon|navigator\.connection|googletagmanager|gtag\(/, `${name} sends requests`);
  }
});

test('the script swaps screenshots from its own fixed list, which matches the images on the page', () => {
  const home = page('index.html');
  const list = JSON.parse(/var SHOTS = (\[[^\]]*\])/.exec(home)[1].replace(/'/g, '"'));
  assert.deepEqual(list, [...home.matchAll(/data-shot="([^"]+)"/g)].map((m) => m[1]));
  assert.doesNotMatch(home, /getAttribute\('data-shot'\)/, 'no image address may be built from text read out of the page');
});

test('the page links to its Solvaris page and the donation pages, and the images are not committed twice', () => {
  const home = page('index.html');
  for (const url of ['https://solvaris-website.pages.dev/projects/timetrack/', 'https://ko-fi.com/solvaris1',
    'https://buymeacoffee.com/solvaris', 'https://www.patreon.com/c/Solvaris',
    'https://chromewebstore.google.com/detail/icdbdpbaikdclkmichehckncihdgaofp']) {
    assert.ok(home.includes(`href="${url}"`), `the home page has no link to ${url}`);
  }
  const he = 'https://solvaris-website.pages.dev/he/projects/timetrack/';
  for (const name of ['he/index.html', 'he/privacy.html', 'he/changelog.html']) {
    assert.ok(page(name).includes(`href="${he}"`), `${name} does not link to the Hebrew Solvaris page`);
    assert.ok(!page(name).includes('href="https://solvaris-website.pages.dev/projects/timetrack/"'), `${name} links to the English Solvaris page`);
  }
  for (const name of ['privacy.html', 'changelog.html']) {
    assert.ok(page(name).includes('href="https://solvaris-website.pages.dev/projects/timetrack/"'), `${name} does not link to the Solvaris page`);
  }
  const committed = fs.readdirSync(path.join(ROOT, 'site'), { recursive: true }).map(String);
  assert.deepEqual(committed.filter((f) => /\.(jpe?g|png|webp|gif)$/i.test(f)), [], 'images belong in store-assets/, copied at build time');
});
