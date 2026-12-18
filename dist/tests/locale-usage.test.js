// Every UI string is used: a key in the source language is named somewhere in the extension, either literally
// or through a key built from a prefix (`cat.${id}`, lines('wn.300.s', 4)). Unused strings only cost translators.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = new URL('../../extension/', import.meta.url);
const he = JSON.parse(fs.readFileSync(new URL('src/lib/locales/he.json', root), 'utf8'));

function sources(dir) {
  const out = [];
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) { if (f.name !== 'locales' && f.name !== '_locales') out.push(...sources(p)); }
    else if (/\.(js|html)$/.test(f.name)) out.push(fs.readFileSync(p, 'utf8'));
  }
  return out;
}

test('every UI string is used by the extension', () => {
  const src = sources(new URL('.', root).pathname.replace(/^\/([A-Za-z]:)/, '$1')).join('\n');
  // Prefixes of keys built at run time: `cat.${id}`, 'wn.300.s' + n and the like.
  const prefixes = [...src.matchAll(/[`'"]([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)*\.[a-zA-Z0-9_]*)(?:\$\{|['"],\s*\d)/g)].map((m) => m[1]);
  const unused = Object.keys(he).filter((k) =>
    !src.includes(`'${k}'`) && !src.includes(`"${k}"`) && !src.includes('`' + k + '`') && !prefixes.some((p) => k.startsWith(p)));
  assert.deepEqual(unused, []);
});
