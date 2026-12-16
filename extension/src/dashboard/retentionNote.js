// Deleting old history is held back in two cases, and this note says so and asks: after upgrading with
// the old default that nobody chose, and when the date moved further than a normal absence explains.
import { answerRetention, confirmClock, countPrunable, retentionState } from '../lib/storage.js';
import { t, locale } from '../lib/i18n.js';
import { $, settings, setSettings, send, toast, actions } from './core.js';

let held = '';

export async function updateRetentionNote() {
  ({ held } = await retentionState(settings));
  $('#retentionNote').classList.toggle('hidden', !held);
  if (!held) return;
  const date = new Date().toLocaleDateString(locale(), { dateStyle: 'long' });
  $('#retentionNoteText').textContent = held === 'ask'
    ? t('retention.ask', { n: settings.retentionDays })
    : t('retention.clock', { d: date, n: settings.retentionDays });
  $('#retentionContinue').textContent = held === 'ask'
    ? t('retention.continue', { n: settings.retentionDays })
    : t('retention.dateRight');
}

async function choose(days) {
  const doomed = days ? await countPrunable(days) : 0;
  if (doomed > 0 && !confirm(t('confirm.retention', { d: days, n: doomed }))) return;
  if (held === 'clock' && days) await confirmClock();
  setSettings(await answerRetention(days));
  const { removed } = await send('prune');
  await actions.refresh();
  if (removed) toast(t('toast.pruned', { n: removed }), 'success');
}

export function wireRetentionNote() {
  $('#retentionKeep').addEventListener('click', () => choose(0));
  $('#retentionContinue').addEventListener('click', () => choose(settings.retentionDays));
}
