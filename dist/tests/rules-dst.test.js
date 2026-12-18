// Blocked hours keep to the wall clock across daylight-saving changes, in a time zone that has them.
process.env.TZ = 'America/New_York';
const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { windowEnd, nextWindowStart } = await import('../../extension/src/lib/rules.js');

const local = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const ALL = [0, 1, 2, 3, 4, 5, 6];
const rule = (from, to) => ({ days: ALL, from, to, sites: ['a.com'], categories: [], tags: [] });

test('an overnight window ends at its wall-clock time on the night the clocks go back (25 hours)', () => {
  const night = rule('22:00', '07:00');
  assert.equal(windowEnd(night, local(2026, 11, 1, 6, 30)), local(2026, 11, 1, 7));
  assert.equal(windowEnd(night, local(2026, 11, 1, 7, 1)), 0, 'and is over after it');
  assert.equal(new Date(windowEnd(night, local(2026, 10, 31, 23))).getHours(), 7);
});

test('on the night the clocks go forward, a window still ends at its wall-clock time', () => {
  const early = rule('01:00', '04:00');
  assert.equal(windowEnd(early, local(2026, 3, 8, 1, 30)), local(2026, 3, 8, 4));
  assert.equal(windowEnd(early, local(2026, 3, 8, 3, 30)), local(2026, 3, 8, 4), 'right after the skipped hour');
  assert.equal(new Date(nextWindowStart([rule('09:00', '10:00')], local(2026, 3, 7, 12))).getHours(), 9, 'the next start is 9:00 on the clock');
});
