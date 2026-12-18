// Windows high contrast (forced colors) drops backgrounds. A switch is only a background, so every page that has one
// must draw its state with system colours, or "on" and "off" look the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = (p) => readFileSync(new URL(`../../extension/src/${p}`, import.meta.url), 'utf8');

for (const page of ['dashboard/dashboard.css', 'popup/popup.css']) {
  test(`${page}: switches keep their state in forced colours`, () => {
    const s = css(page);
    assert.match(s, /\.switch-thumb/, 'the page has switches');
    const block = s.slice(s.indexOf('@media (forced-colors: active)'));
    assert.ok(s.includes('@media (forced-colors: active)'), 'there is a forced-colors block');
    assert.match(block, /input:checked \+ \.switch-track[^}]*Highlight/);
    assert.match(block, /\.switch-thumb[^}]*forced-color-adjust: none/);
  });
}
