// The one request for a rating: not too early, never twice, and only where the store page is known.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ratingUrl, shouldAskRating } from '../../extension/src/lib/rating.js';

const DAY = 86_400_000;
const now = 1_000 * DAY;
const index = Array.from({ length: 10 }, (_, i) => `2026-03-${String(i + 1).padStart(2, '0')}`);
const ask = (patch = {}, days = index, url = 'x') => shouldAskRating({ meta: { installedAt: now - 15 * DAY, ...patch }, index: days, url, now });

test('asked after two weeks of real use, and never again after an answer', () => {
  assert.equal(ask(), true);
  assert.equal(ask({ installedAt: now - 13 * DAY }), false, 'too early');
  assert.equal(ask({ installedAt: 0 }), false, 'the install date is unknown');
  assert.equal(ask({}, index.slice(0, 6)), false, 'hardly used');
  assert.equal(ask({ demoDays: index.slice(0, 5) }), false, 'demo days are not use');
  assert.equal(ask({ ratingAnswered: now - DAY }), false);
});

test('the link is this store\'s own page, and without one nothing is asked', () => {
  assert.match(ratingUrl({ id: 'icdbdpbaikdclkmichehckncihdgaofp', manifest: {} }), /^https:\/\/chromewebstore\.google\.com\//);
  assert.match(ratingUrl({ id: 'x@y', manifest: { browser_specific_settings: { gecko: {} } } }), /^https:\/\/addons\.mozilla\.org\//);
  const unknown = ratingUrl({ id: 'abcdefghijklmnopabcdefghijklmnop', manifest: {} });
  assert.equal(unknown, '');
  assert.equal(ask({}, index, unknown), false);
});
