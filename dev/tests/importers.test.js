// Histories from other trackers. The files here are synthetic, written to the documented shapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { parseTrackerFile, parseTrackerJson } = await import('../../extension/src/lib/importers.js');
const { parseUsageCsv } = await import('../../extension/src/lib/csvimport.js');
const { sanitizeSnapshot } = await import('../../extension/src/lib/snapshot.js');
const { DEFAULT_SETTINGS } = await import('../../extension/src/lib/storage/settings.js');

const times = (days) => Object.fromEntries(Object.entries(days).map(([key, day]) => [key, Object.fromEntries(Object.entries(day.domains).map(([d, r]) => [d, r.t]))]));

test('JSON with a days table per site', () => {
  const file = { content: { domains: {
    'www.github.com': { alltime: { seconds: 999 }, days: { '2026-03-05': { seconds: 120 }, '2026-03-06': { seconds: 0 } } },
    'github.com': { days: { '2026-03-05': { seconds: 30 } } },
    newtab: { days: { '2026-03-05': { seconds: 50 } } },
    'a.com': { days: { '2026-02-31': { seconds: 5 }, '2026-03-05': { seconds: -4 }, '2026-03-06': { seconds: 1e9 } } },
  } } };
  const r = parseTrackerFile(JSON.stringify(file));
  assert.deepEqual(times(r.days), { '2026-03-05': { 'github.com': 150 } }, 'www and the bare name are one site');
  assert.deepEqual([r.rows, r.skipped], [2, 4]);
});

test('JSON list of sites with US dates, and with day-first dates when a number above 12 gives them away', () => {
  const list = (dates) => [{ url: 'youtube.com', days: dates.map((date, i) => ({ date, summary: 60 * (i + 1), counter: i + 1 })) }];
  const us = parseTrackerFile(JSON.stringify(list(['3/5/2026', '3/14/2026'])));
  assert.deepEqual(times(us.days), { '2026-03-05': { 'youtube.com': 60 }, '2026-03-14': { 'youtube.com': 120 } });
  assert.equal(us.days['2026-03-14'].domains['youtube.com'].v, 2);
  const eu = parseTrackerFile(JSON.stringify(list(['5/3/2026', '14/3/2026'])));
  assert.deepEqual(Object.keys(eu.days), ['2026-03-05', '2026-03-14']);
});

test('a wide CSV: one row per site, one column per day, totals ignored', () => {
  const csv = '﻿Domain,2026-03-05,2026-03-06,Total\nwww.github.com,60,,60\n"a.com",0,1:02:03,3723\nnot a site,5,5,10\n';
  const r = parseTrackerFile(csv);
  assert.deepEqual(times(r.days), { '2026-03-05': { 'github.com': 60 }, '2026-03-06': { 'a.com': 3723 } });
  assert.equal(r.skipped, 2);
  assert.throws(() => parseUsageCsv(csv), { code: 'NO_COLUMNS' }, 'the plain reader could not read it');
  const excel = parseTrackerFile('Site;05/03/2026;25/03/2026\r\na.com;1,5;90\r\n');
  assert.deepEqual(times(excel.days), { '2026-03-05': { 'a.com': 2 }, '2026-03-25': { 'a.com': 90 } });
});

test('a CSV without a header, and everything the plain reader knows', () => {
  assert.deepEqual(times(parseTrackerFile('a.com,3/5/2026,60\nb.com,3/5/2026,30\n').days), { '2026-03-05': { 'a.com': 60, 'b.com': 30 } });
  const plain = 'date,domain,seconds,visits\n2026-03-05,a.com,600,3\n';
  assert.deepEqual(parseTrackerFile(plain), parseUsageCsv(plain));
  assert.deepEqual(Object.keys(parseUsageCsv('date,site,minutes\n13/2/2026,a.com,1\n').days), ['2026-02-13']);
});

test('anything else is refused, and a TimeTrack backup is never taken for another tracker\'s file', () => {
  for (const text of ['', '{}', '[]', '[1,2]', '{"days":{}}', '{broken', 'foo,bar\n1,2\n']) assert.throws(() => parseTrackerFile(text), { code: 'NO_COLUMNS' }, text);
  assert.throws(() => parseTrackerFile('{"content":{"domains":{"a.com":{"days":{}}}}}'), { code: 'NO_ROWS' });
  for (const value of [null, 5, 'x', { app: 'TimeTrack', version: 6, days: {} }]) assert.equal(parseTrackerJson(value), null);
});

test('hostile names and values never reach the day records, and one site never passes a day', () => {
  const file = '{"content":{"domains":{"__proto__":{"days":{"2026-03-05":{"seconds":5}}},"<img src=x>":{"days":{"2026-03-05":{"seconds":5}}},'
    + '"a.com":{"days":{"2026-03-05":{"seconds":80000},"__proto__":{"seconds":5}}},"www.a.com":{"days":{"2026-03-05":{"seconds":80000}}}}}}';
  const { days } = parseTrackerFile(file);
  assert.deepEqual(times(days), { '2026-03-05': { 'a.com': 86400 } });
  const clean = sanitizeSnapshot({ app: 'TimeTrack', version: 4, days }, DEFAULT_SETTINGS);
  assert.equal(clean.dropped, 0);
});
