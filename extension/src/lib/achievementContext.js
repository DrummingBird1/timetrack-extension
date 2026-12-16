// Reading the stored history to decide which achievements are reached, and recording them. The
// worker does this with the hourly jobs, so a milestone gets the day it was reached and one that
// doesn't last (a goal streak) isn't missed; the dashboard announces what is new. The catalog and
// its rules are pure and live in achievements.js.

import { categoryTable } from './categories.js';
import { getDays, getFocusLog, getIndex, getMeta, getSettings, updateMeta } from './storage.js';
import { dayKey } from './utils.js';
import { bestWeek, goalStreak, longestStreak, weeklyFocusScores } from './stats.js';
import { recordUnlocks, unlockedNow } from './achievements.js';

async function buildContext() {
  const settings = await getSettings();
  const idx = await getIndex();
  const days = await getDays(idx);
  let totalSeconds = 0;
  for (const rec of Object.values(days)) for (const d of Object.values(rec.domains || {})) totalSeconds += d.t || 0;
  const goalSeconds = settings.dailyGoalMinutes * 60;
  const recent = new Set(idx.slice(-180));
  const recentDays = Object.fromEntries(Object.entries(days).filter(([k]) => recent.has(k)));
  const weeks = weeklyFocusScores(days, { weekStart: settings.weekStart, weeks: 52, categoryMap: categoryTable(settings) });
  return {
    longestStreak: longestStreak(idx),
    goalStreak: goalSeconds > 0 ? goalStreak(recentDays, goalSeconds, categoryTable(settings), dayKey()) : 0,
    totalSeconds,
    focusSessions: (await getFocusLog()).filter((s) => !s.endedEarly).length,
    bestWeekScore: bestWeek(weeks)?.score || 0,
    hasBackup: (settings.backup.lastBackup || 0) > 0,
  };
}

/**
 * Record what is reached now. Demo data is not your history, so nothing is recorded while it is loaded.
 * @returns {Promise<{ recorded: Record<string, string>, added: string[] }>}
 */
export async function evaluateAchievements() {
  const meta = await getMeta();
  if (meta.demoDays?.length) return { recorded: meta.achievements || {}, added: [] };
  const unlocked = unlockedNow(await buildContext());
  let recorded = meta.achievements || {};
  let added = [];
  await updateMeta((current) => {
    const before = current.achievements || {};
    const result = recordUnlocks(before, unlocked, dayKey());
    recorded = result.merged;
    added = result.added;
    if (!added.length) return null;
    // Whatever was recorded before announcements were tracked (2.0) has already been seen.
    return { achievements: result.merged, achievementsAnnounced: current.achievementsAnnounced || Object.keys(before) };
  });
  return { recorded, added };
}

/** The recorded achievements the user hasn't been told about yet; they count as told from now on. */
export async function takeUnannounced() {
  /** @type {string[]} */
  let fresh = [];
  await updateMeta((current) => {
    const all = Object.keys(current.achievements || {});
    const told = new Set(current.achievementsAnnounced || all);
    fresh = all.filter((id) => !told.has(id));
    return fresh.length || !current.achievementsAnnounced ? { achievementsAnnounced: all } : null;
  });
  return fresh;
}
