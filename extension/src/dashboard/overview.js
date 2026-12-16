// Overview tab: summary cards, trend chart, category donut, insights, week-over-week comparison.
import { getIndex, getDays, getDay } from '../lib/storage.js';
import { dayKey, rangeKeys, keysBetween, parseDayKey, addDays, formatDuration, sum, weekdaysFull, esc } from '../lib/utils.js';
import {
  totalTime, topSites, byCategory, focusScore, dailyTotals,
  activeDaysCount, currentStreak, goalStreak, trend, generateInsights, smartInsights, usualForWeekday, byMonth, MONTHLY_ABOVE,
} from '../lib/stats.js';
import { categorize, categoryDef, categoryTable } from '../lib/categories.js';
import { barChart, donutChart, yearMap } from '../lib/charts.js';
import { t, locale, categoryLabel } from '../lib/i18n.js';
import { $, settings, currentRange, cache, rangeLabel, iconFor, statCard, timeBars, ICONS } from './core.js';
import { openSiteDetail } from './siteDetail.js';
import { renderCompare } from './compare.js';
import { renderBudgetPanel } from './budgets.js';
import { renderTagPanel } from './tags.js';
import { renderHowCounted } from './howCounted.js';

export async function renderOverview() {
  const { days, agg } = cache;
  const total = totalTime(days);
  const activeDays = activeDaysCount(days) || 1;
  const todayDay = await getDay(dayKey());
  const todayTotal = todayDay ? sum(Object.values(todayDay.domains).map((r) => r.t)) : 0;

  // Previous equal-length window (only for fixed day-count ranges).
  let deltaPct = null;
  if (typeof currentRange === 'number' && currentRange !== 1) {
    const curKeys = rangeKeys(currentRange);
    const prevEnd = addDays(parseDayKey(curKeys[0]), -1);
    const prevKeys = rangeKeys(currentRange, prevEnd);
    // A period that began before there was any history is not a fair comparison.
    const [firstDay] = await getIndex();
    if (firstDay && firstDay <= prevKeys[0]) deltaPct = trend(total, totalTime(await getDays(prevKeys)));
  }

  // "Today vs your usual": the same weekday over the last 8 weeks (hidden until there are two such days).
  const usual = usualForWeekday(await getDays(rangeKeys(57)), new Date());
  const usualNote = usual
    ? t('card.usual', { v: formatDuration(usual.seconds), d: weekdaysFull(settings.language)[new Date().getDay()] })
    : '';

  const cats = byCategory(agg, categoryTable(settings));
  const score = focusScore(cats);
  const idx = await getIndex();
  const streak = currentStreak(idx, dayKey());
  const goalSeconds = settings.dailyGoalMinutes * 60;
  const goalDays = goalSeconds > 0 ? goalStreak(await getDays(idx.slice(-180)), goalSeconds, categoryTable(settings), dayKey()) : null;

  $('#summaryCards').innerHTML = [
    statCard({ icon: ICONS.clock, val: formatDuration(todayTotal), lbl: t('card.today'), note: esc(usualNote) }),
    statCard({ icon: ICONS.cal, val: formatDuration(total), lbl: rangeLabel(), delta: deltaPct }),
    statCard({ icon: ICONS.avg, val: formatDuration(total / activeDays), lbl: t('card.avg') }),
    statCard({ icon: ICONS.focus, val: score == null ? '—' : `${score}`, lbl: t('card.focus') }),
    statCard({ icon: ICONS.globe, val: Object.keys(agg).length, lbl: t('card.sites') }),
    statCard({ icon: ICONS.fire, val: `${streak} ${t('unit.days')}`, lbl: t('card.streak') }),
    goalDays == null ? '' : statCard({ icon: ICONS.goal, val: `${goalDays} ${t('unit.days')}`, lbl: t('card.goalStreak') }),
  ].join('');

  // Trend chart
  let trendKeys;
  let trendDays;
  if (currentRange === 1) { trendKeys = rangeKeys(7); trendDays = await getDays(trendKeys); }
  else if (currentRange === 'all') { trendKeys = cache.keys.length ? keysBetween(parseDayKey(cache.keys[0]), new Date()) : []; trendDays = days; }
  else { trendKeys = cache.keys; trendDays = days; }
  const totals = dailyTotals(trendDays, trendKeys);
  const noData = `<div class="empty">${t('empty.range')}</div>`;
  const months = totals.length > MONTHLY_ABOVE ? byMonth(totals) : null;
  if (!total) $('#trendChart').innerHTML = noData;
  else barChart($('#trendChart'), timeBars(totals), { height: 240, goal: months ? 0 : settings.dailyGoalMinutes * 60, valueFmt: formatDuration });
  const shown = months || totals;
  $('#trendHint').textContent = t(months ? 'hint.avgPerMonth' : 'hint.avgPerDay', { v: formatDuration(shown.length ? sum(shown.map((x) => x.t)) / shown.length : 0) });

  $('#yearWrap').classList.toggle('hidden', !months || !total);
  if (months && total) {
    const year = rangeKeys(365);
    yearMap($('#yearMap'), dailyTotals(currentRange === 365 ? days : await getDays(year), year), {
      weekStart: settings.weekStart, label: t('panel.yearMap'),
      dayFmt: (d) => d.toLocaleDateString(locale()), monthFmt: (d) => d.toLocaleDateString(locale(), { month: 'short' }),
    });
  }

  if (!total) { $('#categoryDonut').innerHTML = noData; $('#categoryLegend').innerHTML = ''; }
  else donutChart($('#categoryDonut'), cats.map((c) => ({ label: categoryLabel(c.key), value: c.t, color: c.color })),
    { size: 180, thickness: 26, legend: $('#categoryLegend') });

  await renderInsightsPanel();
  await renderHowCounted();
  await renderCompare();
  await renderBudgetPanel();
  await renderTagPanel();
  renderTopList($('#overviewTop'), topSites(agg, 8), total);
}

async function renderInsightsPanel() {
  const thisKeys = rangeKeys(7);
  const lastKeys = rangeKeys(7, addDays(parseDayKey(thisKeys[0]), -1));
  const [tw, lw] = await Promise.all([getDays(thisKeys), getDays(lastKeys)]);
  const items = [...generateInsights(tw, lw, categoryTable(settings)), ...smartInsights(tw, lw, { categoryMap: categoryTable(settings), tags: settings.tags })].slice(0, 6);
  const host = $('#insightsPanel');
  host.innerHTML = '';
  if (!items.length) { host.innerHTML = `<div class="empty">${t('insight.none')}</div>`; return; }
  for (const it of items) {
    const vars = { ...it.vars };
    if (vars.cat != null) vars.cat = categoryLabel(vars.cat);
    if (vars.wd != null) vars.wd = weekdaysFull(settings.language)[vars.wd];
    const row = document.createElement('div');
    row.className = 'insight-item';
    for (const k of Object.keys(vars)) if (typeof vars[k] === 'string') vars[k] = esc(vars[k]);   // site and tag names are user data
    row.innerHTML = `<span class="insight-ic">💡</span><span>${t(it.key, vars)}</span>`;
    host.appendChild(row);
  }
}

function renderTopList(host, list, total) {
  host.innerHTML = '';
  if (!list.length) { host.innerHTML = `<div class="empty">${t('empty.range')}</div>`; return; }
  const max = list[0].t || 1;
  for (const s of list) {
    const catKey = categorize(s.domain, categoryTable(settings));
    const def = categoryDef(catKey, categoryTable(settings));
    const row = document.createElement('div');
    row.className = 'tl-row';
    row.innerHTML = `
      <img src="${iconFor(s.domain)}" loading="lazy" alt="" />
      <span class="tl-name" title="${esc(s.domain)}">${esc(s.domain)}</span>
      <span class="tl-bar"><span class="tl-fill" style="width:${Math.max(3, (s.t / max) * 100)}%"></span></span>
      <span class="tl-cat" style="--c:${def.color}">${categoryLabel(catKey)}</span>
      <span class="tl-time">${formatDuration(s.t)}</span>`;
    row.addEventListener('click', () => openSiteDetail(s.domain));
    host.appendChild(row);
  }
}
