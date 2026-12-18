// The hourly jobs: auto backup, the weekly summary, the stale-backup warning and the scheduled report.
// Part of the service worker; background.js owns the event wiring.

import { categoryTable } from '../lib/categories.js';
import { getDays, getMeta, getSettings, observeClock, saveMeta, saveSettings } from '../lib/storage.js';
import { addDays, dayKey, formatDuration, rangeKeys } from '../lib/utils.js';
import { backupStaleDays, getBackupState, hasBackupTarget, runAutoBackup, syncBackupTargets } from '../lib/backup.js';
import { runScheduledReport } from '../lib/reportjob.js';
import { evaluateAchievements } from '../lib/achievementContext.js';
import { aggregateDomains, byCategory, focusScore, topSites, totalTime } from '../lib/stats.js';
import { setLang, t } from '../lib/i18n.js';
import { markNotified, maybeStorageWarning, notifiedSet, notify } from './notifications.js';
import { errorText } from '../lib/errors.js';

// Auto-backup, the weekly summary and the storage warning. Run from the 60-minute alarm and, as a
// safety net, from the 1-minute tick (throttled by meta.lastHourlyJobs).
const HOURLY_MS = 60 * 60 * 1000;
export async function runHourlyJobs({ force = false } = {}) {
  if (!force) {
    const meta = await getMeta();
    // abs: a mark left by a clock that was ahead must not keep the jobs off until that date
    if (Math.abs(Date.now() - (meta.lastHourlyJobs || 0)) < HOURLY_MS - 30000) return;
  }
  await observeClock();
  await saveMeta({ lastHourlyJobs: Date.now() });
  await maybeAutoBackup();
  await maybeWeeklySummary();
  await evaluateAchievements().catch(() => {});   // dated the day they are reached, not the day the panel is opened
  await runScheduledReport().catch(() => {});     // a report that can't be written is retried at the next hourly run
  await maybeStorageWarning(await getSettings());
}

// Fires once on the configured first day of the week, summarizing the prior 7
// days. Deduped via meta.lastWeeklySummary so the hourly alarm can't repeat it.
async function maybeWeeklySummary() {
  const settings = await getSettings();
  if (!settings.weeklySummary) return;
  if (new Date().getDay() !== settings.weekStart) return;
  const meta = await getMeta();
  if (Date.now() - (meta.lastWeeklySummary || 0) < 6 * 86400000) return;
  await setLang(settings.language || 'he', settings.customCategories);

  const keys = rangeKeys(7, addDays(new Date(), -1)); // previous 7 days
  const days = await getDays(keys);
  const total = totalTime(days);
  if (total <= 0) return;
  const agg = aggregateDomains(days);
  const top = topSites(agg, 1)[0];
  const score = focusScore(byCategory(agg, categoryTable(settings)));
  const parts = [t('notif.weekly.total', { v: formatDuration(total) })];
  if (top) parts.push(t('notif.weekly.top', { d: top.domain }));
  if (score != null) parts.push(t('notif.weekly.focus', { n: score }));
  notify(t('notif.weekly.title'), parts.join(' • '));
  await saveMeta({ lastWeeklySummary: Date.now() });
}

async function maybeAutoBackup() {
  const settings = await getSettings();
  if (!hasBackupTarget(settings.backup)) { await syncBackupTargets(settings.backup); return; }
  try {
    await runAutoBackup();                           // only the targets that are due
  } catch (e) {
    await saveSettings({ backup: { lastBackupStatus: `⚠️ ${errorText(e)}` } });
  }
  await warnIfBackupStale(await getSettings());
}

/** One notification a day while a configured backup keeps failing (or never ran) for backupWarnDays. */
async function warnIfBackupStale(settings) {
  const days = backupStaleDays(settings, (await getMeta()).installedAt, Date.now(), await getBackupState());
  if (!days) return;
  const key = `backupstale:${dayKey()}`;
  if ((await notifiedSet())[key]) return;
  await setLang(settings.language || 'he', settings.customCategories);
  notify(t('notif.backupStale.title'), t('notif.backupStale.body', { n: days }));
  await markNotified(key);
}
