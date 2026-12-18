// Documentation that exists in six languages drifts silently unless something checks it.
// These tests fail the build when the READMEs, the marketing site or the release metadata
// fall out of step — the discipline AGENTS.md asks for, enforced.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEnglishListingText, readListingTexts, LISTING_LINKS } from '../scripts/listing-text.mjs';

const root =path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const LANGS = ['he', 'en', 'ar', 'ru', 'es', 'fr'];
const README = { en: 'README.md', he: 'docs/readme/README.he.md', ar: 'docs/readme/README.ar.md', ru: 'docs/readme/README.ru.md', es: 'docs/readme/README.es.md', fr: 'docs/readme/README.fr.md' };

// ---------------------------------------------------------------- READMEs
test('all six READMEs link to each other from a language switcher, and mark their own language', () => {
  for (const [lang, file] of Object.entries(README)) {
    const text = read(file);
    const start = text.search(/<p align="center">\n  (?:<a href="[^"]*README|<b>)/);
    const switcher = text.slice(start > -1 ? start : text.indexOf('<b>'));
    for (const [other, otherFile] of Object.entries(README)) {
      if (other === lang) assert.match(switcher, /<b>[^<]+<\/b>/, `${file}: own language is not bolded`);
      else assert.ok(switcher.includes(`href="${path.posix.relative(path.posix.dirname(file), otherFile)}"`), `${file} does not link to ${otherFile}`);
    }
  }
});

test('all six READMEs have the same structure: sections and feature bullets', () => {
  const shape = (file) => {
    const text = read(file);
    const sections = text.split(/^## /m).slice(1);
    const features = sections[0].split('\n').filter((l) => /^- \*\*/.test(l)).length;
    const subBullets = sections[0].split('\n').filter((l) => /^ {2}- \*\*/.test(l)).length;
    return { sections: sections.length, features, subBullets, codeBlocks: (text.match(/^```/gm) || []).length };
  };
  const reference = shape(README.en);
  for (const [lang, file] of Object.entries(README)) {
    assert.deepEqual(shape(file), reference, `${file} differs in structure from README.md — update all six together`);
  }
});

test('every README mentions the current test setup instead of a stale command', () => {
  for (const file of Object.values(README)) {
    assert.doesNotMatch(read(file), /bnpm test/, `${file} still says "npm test" (the project uses pnpm)`);
  }
});

// ------------------------------------------------------------ marketing site
const site = read('site/index.html');

function siteStrings() {
  const start = site.indexOf('var STR = ');
  const end = site.indexOf('\n  };', start);
  assert.ok(start > 0 && end > start, 'could not locate STR in the site');
  return new Function(`return ${site.slice(start + 'var STR = '.length, end + 4)}`)();
}

test('the site has the same translation keys in all six languages', () => {
  const STR = siteStrings();
  assert.deepEqual(Object.keys(STR).sort(), [...LANGS].sort());
  const reference = Object.keys(STR.en).sort();
  for (const lang of LANGS) assert.deepEqual(Object.keys(STR[lang]).sort(), reference, `site STR.${lang} keys differ from en`);
  for (const lang of LANGS) {
    for (const [key, value] of Object.entries(STR[lang])) assert.ok(String(value).trim(), `STR.${lang}.${key} is empty`);
  }
});

test('the privacy policy is present in all six languages with the same shape, and each language is selectable', () => {
  const cards = [...site.matchAll(/<div class="card (?:rtl )?privacy-card" data-lang="(\w+)"[^>]*>([\s\S]*?)\n    <\/div>/g)];
  assert.deepEqual(cards.map((c) => c[1]).sort(), [...LANGS].sort());
  const shape = (html) => ({ headings: (html.match(/<h3>/g) || []).length, bullets: (html.match(/<li>/g) || []).length });
  const en = shape(cards.find((c) => c[1] === 'en')[2]);
  for (const [, lang, html] of cards) assert.deepEqual(shape(html), en, `privacy card "${lang}" differs from the English one`);
  for (const lang of LANGS) assert.ok(site.includes(`<option value="${lang}"`), `no <option> for ${lang} in the language picker`);
});

test('PRIVACY.md (English, primary) and PRIVACY.he.md list the same data categories', () => {
  const bullets = (md) => {
    const section = md.split(/^### /m).find((s) => /^(What data is collected|אילו נתונים נאספים)/.test(s)) || '';
    return section.split('\n').filter((l) => /^- /.test(l)).length;
  };
  const en = read('docs/PRIVACY.md');
  const he = read('docs/PRIVACY.he.md');
  assert.ok(bullets(en) >= 4, 'the English "what data is collected" list looks too short');
  assert.equal(bullets(he), bullets(en), 'PRIVACY.he.md lists a different number of data categories than PRIVACY.md');
  assert.ok(!/[֐-׿]/.test(en), 'PRIVACY.md must be English only: put Hebrew text in PRIVACY.he.md');
});

// ----------------------------------------------------------------- store listing pack
test('STORE_LISTING.md is English only; its short description equals the packaged one and the detailed description is one English block', () => {
  const listing = read('store-assets/STORE_LISTING.md');
  assert.ok(!/[֐-׿؀-ۿЀ-ӿ]/.test(listing), 'STORE_LISTING.md must be English only: other languages live in listing-text/description-<lang>.txt and extension/_locales/<lang>');
  const shortStart = listing.indexOf('### Short description');
  const detailedStart = listing.indexOf('### Detailed description');
  const short = [...listing.slice(shortStart, detailedStart).matchAll(/^- \*\*([A-Z]{2}) \((\d+)\):\*\* (.+)$/gm)];
  assert.deepEqual(short.map((m) => m[1]), ['EN']);
  const [, , count, text] = short[0];
  const { appDescription } = JSON.parse(read('extension/_locales/en/messages.json'));
  assert.equal(text, appDescription.message, 'STORE_LISTING.md and _locales/en/messages.json disagree on the short description');
  assert.equal(Number(count), [...text].length, 'the character count label is wrong');
  assert.doesNotThrow(() => buildEnglishListingText(listing), 'the detailed description must be a single "**English**" block');
});

test('store-assets/listing-text/ has a paste-ready description for every language, and the English one is up to date', () => {
  const generated = buildEnglishListingText(read('store-assets/STORE_LISTING.md'));
  const texts = readListingTexts();
  assert.deepEqual(Object.keys(texts).sort(), [...LANGS].sort());
  assert.equal(texts.en, generated, 'store-assets/listing-text/description-en.txt is stale — run: node scripts/listing-text.mjs');
  for (const [lang, text] of Object.entries(texts)) {
    assert.doesNotMatch(text, /^>|\*\*/m, `${lang}: Markdown leaked into the plain-text description`);
    assert.ok([...text].length <= 16000, `${lang}: the Store's description limit is 16,000 characters`);
  }
});

// -------------------------------------------------------------------- release metadata
test('manifest, CHANGELOG and the release banner agree on the current version', () => {
  const { version } = JSON.parse(read('extension/manifest.json'));
  const changelog = read('CHANGELOG.md');
  assert.match(changelog, new RegExp(`^## \\[${version.replace(/\./g, '\\.')}\\]`, 'm'), `CHANGELOG.md has no [${version}] entry`);
  const top = changelog.match(/^## \[(\d+\.\d+\.\d+)\]/m)[1];
  assert.equal(top, version, 'the newest CHANGELOG entry must be the manifest version');
  assert.ok(fs.existsSync(path.join(root, `store-assets/promo/releases/v${version}.svg`)),
    `missing release banner — run: node scripts/make-release-banner.mjs ${version} <theme> "<tagline>"`);
});

// ----------------------------------------------------- descriptions: current, tidy, in every language
// Iron rule: the extension's descriptions are always the most up-to-date account of what it offers, and are formatted
// and ordered. The version marker forces a re-read at every release; the shape tests keep them tidy in all six languages.
const manifestVersion = () => JSON.parse(read('extension/manifest.json')).version;

test('the descriptions were reviewed for the current version (bump the marker in STORE_LISTING.md after re-reading them)', () => {
  const m = read('store-assets/STORE_LISTING.md').match(/<!-- descriptions-reviewed-for: (\d+\.\d+\.\d+) -->/);
  assert.ok(m, 'STORE_LISTING.md has no "descriptions-reviewed-for" marker');
  assert.equal(m[1], manifestVersion(),
    `manifest.json is ${manifestVersion()} but the descriptions were last reviewed for ${m[1]}. Re-read them against what the extension offers now: `
    + 'the short descriptions (_locales), the detailed ones (STORE_LISTING.md, then node scripts/listing-text.mjs), the six READMEs and the site copy; fix what is stale, then update the marker.');
});

// Rule: one full description per language in _locales, for every store; an opening line, sections titled with an
// emoji and made of "• " bullets, then Privacy, "New in <version>" and the Links block; every link in every language;
// plain text, because Chrome and Edge show Markdown as it is typed.
const EMOJI_TITLE = /^\p{Extended_Pictographic}️? \S/u;
for (const store of ['chrome', 'firefox']) {
  test(`${store}: every language has a full description with the same structure, the links, and no Markdown`, () => {
    const locales = fs.readdirSync(path.join(root, 'extension/_locales')).sort();
    assert.deepEqual([...LANGS].sort(), locales, 'the description languages must be exactly the _locales languages');
    const texts = readListingTexts(store);
    const NL = String.fromCharCode(10);
    const shapeOf = (text) => {
      const blocks = text.trim().split(NL + NL);
      return { intro: blocks[0], sections: blocks.slice(1).map((b) => b.split(NL)) };
    };
    const reference = shapeOf(texts.en);
    assert.ok(reference.sections.length >= 6, 'the English description should have at least six sections');
    const titles = reference.sections.map((lines) => lines[0]);
    assert.match(titles.at(-3), /^🔒 /, 'third from the end: the Privacy section');
    assert.ok(titles.at(-2).startsWith('✨ ') && titles.at(-2).includes(manifestVersion()), 'second from the end: "New in <current version>"');
    assert.match(titles.at(-1), /^🔗 /, 'last: the Links section');
    const news = reference.sections.at(-2).length - 1;
    assert.ok(news >= 3 && news <= 5, `"New in" has 3 to 5 lines, not ${news}`);
    for (const lang of LANGS) {
      const text = texts[lang];
      const { intro, sections } = shapeOf(text);
      assert.ok(intro.length > 40 && !intro.includes(NL) && !intro.startsWith('•'), `${lang}: the description must open with one introductory line`);
      assert.equal(sections.length, reference.sections.length, `${lang}: a different number of sections than English`);
      sections.forEach((lines, i) => {
        assert.match(lines[0], EMOJI_TITLE, `${lang}: section ${i + 1} must start with an emoji title, got "${lines[0].slice(0, 30)}"`);
        assert.equal([...lines[0]][0], [...titles[i]][0], `${lang}: section ${i + 1} must use the same emoji as English`);
        assert.equal(lines.length, reference.sections[i].length, `${lang}: section ${i + 1} has a different number of bullets than English`);
        for (const bullet of lines.slice(1)) {
          assert.ok(bullet.startsWith('• '), `${lang}: "${bullet.slice(0, 40)}" is not a "• " bullet`);
          assert.ok(bullet.length <= 300, `${lang}: a bullet is ${bullet.length} characters; split it`);
        }
      });
      for (const link of LISTING_LINKS) assert.ok(text.includes(link), `${lang} (${store}): the link ${link} is missing`);
      assert.ok([...text].length <= 16000, `${lang}: the Store allows 16,000 characters, this is ${[...text].length}`);
      assert.ok(!/\*\*|`|^#|^>|\]\(|  +$/m.test(text), `${lang}: the plain-text description contains Markdown or trailing spaces`);
      assert.ok(!text.includes(String.fromCharCode(13)), `${lang}: stray carriage returns`);
    }
  });
}

test('the short descriptions fit the Store limit and say something about the main features', () => {
  for (const lang of LANGS) {
    const { appDescription } = JSON.parse(read(`extension/_locales/${lang}/messages.json`));
    const len = [...appDescription.message].length;
    assert.ok(len >= 60 && len <= 132, `${lang}: the short description is ${len} characters (60-132)`);
  }
});

// ----------------------------------------------------- the Store icon lives with the other Store assets
test('store-assets/icon has the Store icon, identical to the extension icon, plus the large logo', () => {
  const same = (a, b) => fs.readFileSync(path.join(root, a)).equals(fs.readFileSync(path.join(root, b)));
  assert.ok(same('store-assets/icon/store-icon-128.png', 'extension/icons/icon128.png'), 'store-icon-128.png differs from extension/icons/icon128.png: run node scripts/icons.mjs');
  const png = fs.readFileSync(path.join(root, 'store-assets/icon/store-icon-512.png'));
  assert.equal(png.readUInt32BE(16), 512, 'store-icon-512.png is not 512 px wide');
  assert.ok(read('store-assets/icon/logo.svg').startsWith('<svg'), 'logo.svg is missing');
  assert.ok(read('store-assets/STORE_LISTING.md').includes('icon/store-icon-128.png'), 'STORE_LISTING.md does not point at the Store icon');
});

test('the website shows the same effective date as the privacy policy', () => {
  const date = (text, label) => text.match(new RegExp(`${label}[^0-9]{0,20}(\\d{4}-\\d{2}-\\d{2})`))?.[1];
  const policy = date(read('docs/PRIVACY.md'), 'Effective date');
  assert.ok(policy);
  assert.equal(date(site, 'Effective date'), policy, 'update the date on the website card too');
  assert.equal(date(read('docs/PRIVACY.he.md'), 'תאריך תחילה'), policy);
});
