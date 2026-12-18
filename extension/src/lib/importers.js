// Histories exported by other time trackers, read into day records. Pure functions (no DOM, no chrome).
//
// Understood: a JSON with a days table per site, a JSON list of sites with their days, a "wide" CSV
// (one row per site, one column per day), a CSV without a header (site, date, seconds), and every CSV
// csvimport.js reads. Whatever comes out is checked again by sanitizeSnapshot when it is imported.

import { MAX_ROW_SECONDS, cleanSite, detectDelimiter, fail, isDayFirst, parseCsv, parseDate, parseUsageCsv, toNumber } from './csvimport.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Collects (site, date, seconds) facts into day records. Parts of one site on one day add up. */
function collector() {
  const days = {};
  let rows = 0;
  let skipped = 0;
  return {
    add(site, date, seconds, visits = 0) {
      const domain = cleanSite(site);
      if (seconds === 0) return;                                   // "nothing that day" is not a bad row
      if (!domain || !date || !(seconds > 0) || seconds > MAX_ROW_SECONDS) { skipped++; return; }
      const day = (days[date.key] ||= { domains: {}, hours: new Array(24).fill(0) });
      const rec = (day.domains[domain] ||= { t: 0, v: 0 });
      rec.t = Math.min(MAX_ROW_SECONDS, rec.t + Math.round(seconds));
      rec.v += Number.isInteger(visits) && visits > 0 ? visits : 0;
      rows++;
    },
    result(format) {
      if (!rows) throw fail('NO_ROWS', 'no usable rows');
      return { days, rows, skipped, format };
    },
  };
}

const number = (v) => (typeof v === 'number' ? v : toNumber(v, false));

/** The parsed JSON of another tracker's export, or null when it isn't one we know. */
export function parseTrackerJson(data) {
  const sites = isObj(data?.content?.domains) ? data.content.domains : null;
  if (sites) {                                                     // { content: { domains: { site: { days: { "2026-03-05": { seconds } } } } } }
    const out = collector();
    for (const [site, entry] of Object.entries(sites)) {
      for (const [date, value] of Object.entries(isObj(entry?.days) ? entry.days : {})) out.add(site, parseDate(date), number(value?.seconds));
    }
    return out.result('days-per-site');
  }
  if (Array.isArray(data) && data.length && data.every((e) => isObj(e) && typeof e.url === 'string' && Array.isArray(e.days))) {
    const out = collector();                                       // [{ url, days: [{ date: "3/5/2026", summary, counter }] }]
    const dayFirst = isDayFirst(data.flatMap((e) => e.days.map((d) => d?.date)));
    for (const { url, days } of data) for (const d of days) out.add(url, parseDate(d?.date, dayFirst), number(d?.summary), d?.counter);
    return out.result('site-list');
  }
  return null;
}

/** "90" (seconds) or "1:02:03" → seconds; an empty cell is 0. */
function cellSeconds(raw, decimalComma) {
  const text = String(raw ?? '').trim();
  if (!text) return 0;
  const clock = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(text);
  return clock ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) : toNumber(text, decimalComma);
}

export function parseTrackerCsv(text) {
  const body = text.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(body);
  const rows = parseCsv(body, delimiter);
  const header = rows[0] || [];
  const comma = delimiter === ';';

  const dateColumns = header.slice(1);
  const dayFirst = isDayFirst(dateColumns);
  const dates = dateColumns.map((cell) => parseDate(cell, dayFirst));
  if (!parseDate(header[0]) && !cleanSite(header[0]) && dates.length && dates.filter(Boolean).length >= dates.length / 2) {
    const out = collector();                                       // site | 2026-03-05 | 2026-03-06 | ... (a total column is not a date)
    for (const cells of rows.slice(1)) dates.forEach((date, i) => { if (date) out.add(cells[0], date, cellSeconds(cells[i + 1], comma)); });
    return out.result('wide-csv');
  }
  if (cleanSite(header[0]) && parseDate(header[1]) && Number.isFinite(toNumber(header[2], comma))) {
    const out = collector();                                       // site, date, seconds from the first line on
    const order = isDayFirst(rows.map((cells) => cells[1]));
    for (const cells of rows) out.add(cells[0], parseDate(cells[1], order), toNumber(cells[2], comma));
    return out.result('bare-csv');
  }
  return parseUsageCsv(text);
}

/**
 * Read a file exported by another tracker, whichever of the known shapes it has.
 * @param {string} text
 * @returns {{ days: Record<string, any>, rows: number, skipped: number, format: string }}
 * @throws Error with `code` NO_COLUMNS (not a known shape) or NO_ROWS (nothing usable in it)
 */
export function parseTrackerFile(text) {
  if (!/^\s*[[{]/.test(text.replace(/^\uFEFF/, ''))) return parseTrackerCsv(text);
  let data = null;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { /* not JSON after all: reported just below */ }
  const parsed = parseTrackerJson(data);
  if (!parsed) throw fail('NO_COLUMNS', 'not a known export');
  return parsed;
}
