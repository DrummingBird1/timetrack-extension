// Insights tab: the achievements panel, and a one-time toast when something new is reached.
import { ACHIEVEMENTS } from '../lib/achievements.js';
import { evaluateAchievements, takeUnannounced } from '../lib/achievementContext.js';
import { parseDayKey, esc } from '../lib/utils.js';
import { t, locale } from '../lib/i18n.js';
import { $, toast } from './core.js';

export async function renderAchievements() {
  const host = $('#achievementList');
  const { recorded } = await evaluateAchievements();
  const names = (await takeUnannounced())
    .map((id) => ACHIEVEMENTS.find((a) => a.id === id))
    .filter(Boolean)
    .map((a) => t(`ach.${a.kind}.name`, { n: a.n }));
  if (names.length) toast(t('ach.toast', { n: names.join(', ') }), 'success');

  host.innerHTML = '';
  for (const a of ACHIEVEMENTS) {
    const when = recorded[a.id];
    const li = document.createElement('li');
    li.className = `ach${when ? ' on' : ''}`;
    const date = when ? parseDayKey(when).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    li.innerHTML = `<div class="ach-name">${esc(t(`ach.${a.kind}.name`, { n: a.n }))}</div>
      <div class="ach-desc">${esc(t(`ach.${a.kind}.desc`, { n: a.n }))}</div>
      <div class="ach-state">${esc(when ? t('ach.unlockedOn', { d: date }) : t('ach.locked'))}</div>`;
    host.appendChild(li);
  }
}
