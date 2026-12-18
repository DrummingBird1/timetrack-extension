// "How the time was counted": active, watching and unsure, for a period or for one site. The three
// parts always add up to the total beside them.
import { getMeta } from '../lib/storage.js';
import { backgroundTime, countedParts } from '../lib/stats.js';
import { formatDuration, parseDayKey, esc } from '../lib/utils.js';
import { t, locale } from '../lib/i18n.js';
import { $, cache, settings } from './core.js';

const PARTS = ['active', 'watching', 'unsure'];

/** The bar and its legend. '' when there is nothing to show. */
export function countedBar(parts) {
  const total = parts.active + parts.watching + parts.unsure;
  if (!total) return '';
  const text = PARTS.map((p) => `${t(`how.${p}`)}: ${formatDuration(parts[p])}`).join(', ');
  return `
    <div class="how-bar" role="img" aria-label="${esc(text)}">
      ${PARTS.filter((p) => parts[p] > 0).map((p) => `<span class="how-${p}" style="width:${(parts[p] / total) * 100}%"></span>`).join('')}
    </div>
    <ul class="how-legend">
      ${PARTS.map((p) => `<li><span class="how-dot how-${p}"></span><span><b>${t(`how.${p}`)} · ${formatDuration(parts[p])}</b><span class="set-desc">${t(`how.${p}Desc`)}</span></span></li>`).join('')}
    </ul>`;
}

export async function renderHowCounted() {
  const bar = countedBar(countedParts(cache.days));
  $('#howWrap').classList.toggle('hidden', !bar);
  if (!bar) return;
  const { mediaCountedFrom = '' } = await getMeta();
  const older = mediaCountedFrom && Object.keys(cache.days).some((key) => key < mediaCountedFrom);
  const sites = Object.entries(backgroundTime(cache.days)).sort((a, b) => b[1] - a[1]).slice(0, 5);
  $('#howPanel').innerHTML = bar
    + (settings.strictCounting ? `<p class="set-desc">${t('how.strictOn')}</p>` : '')
    + (older ? `<p class="set-desc">${t('how.since', { d: parseDayKey(mediaCountedFrom).toLocaleDateString(locale(), { dateStyle: 'medium' }) })}</p>` : '')
    + (sites.length ? `<h4 class="how-bg-title">${t('how.background')}</h4><p class="set-desc">${t('how.backgroundDesc')}</p>
      <ul class="how-bg">${sites.map(([site, s]) => `<li><span>${esc(site)}</span><span>${formatDuration(s)}</span></li>`).join('')}</ul>` : '');
}
