// The course of a focus session. Pure (no chrome, no clock of its own).
// Phases end at the time they were due, however late somebody looks: after a night's sleep the session
// is over, not just beginning its break. Time without a sign of life isn't counted as work.

const AWAY_AFTER_MS = 90_000;
const CLOCK_BACK_MS = 60_000;

export const sessionLive = (focus, now = Date.now()) => !!(focus?.active && now < focus.endsAt);
export const strictNow = (focus, now = Date.now()) => sessionLive(focus, now) && !!focus.strict && focus.phase === 'work';

const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));

/**
 * The session as it stands at `now`.
 * @returns {{ focus: any, steps: Array<'break' | 'longBreak' | 'work' | 'resume' | 'done'> }}
 *   resume: the pause ("allow 10 minutes") is over
 */
export function advance(focus, now) {
  if (!focus.active) return { focus, steps: [] };
  const next = { doneMs: 0, completed: 0, awayMs: 0, ...focus };
  const steps = [];
  let seen = next.seenAt || next.startedAt || now;
  if (now < seen - CLOCK_BACK_MS) {                       // the clock was set back: the session moves with it
    const shift = now - seen;
    for (const key of ['startedAt', 'endsAt', 'pausedUntil']) if (next[key]) next[key] += shift;
    seen = now;
  }
  const away = now - seen > AWAY_AFTER_MS ? [seen, now] : null;
  if (next.pausedUntil && now >= next.pausedUntil) { next.pausedUntil = 0; steps.push('resume'); }

  for (;;) {
    if (next.phase === 'work' && away) next.awayMs += overlap(away[0], away[1], next.endsAt - next.workMs, next.endsAt);
    if (now < next.endsAt) break;
    if (next.phase === 'break') {
      next.phase = 'work';
      next.cycle = (next.cycle || 0) + 1;
      next.endsAt += next.workMs;
      steps.push('work');
      continue;
    }
    const worked = Math.max(0, next.workMs - next.awayMs);
    next.doneMs += worked;
    if (worked >= next.workMs / 2) next.completed += 1;
    next.awayMs = 0;
    const finished = (next.cycle || 0) + 1;
    if (finished >= (next.totalCycles || 1)) {
      next.active = false;
      next.endedAt = next.endsAt;
      steps.push('done');
      break;
    }
    const isLong = next.longBreakMs > 0 && next.longBreakEvery > 0 && finished % next.longBreakEvery === 0;
    const breakMs = isLong ? next.longBreakMs : next.breakMs;
    if (breakMs > 0) {
      next.phase = 'break';
      next.breakLengthMs = breakMs;
      next.endsAt += breakMs;
      steps.push(isLong ? 'longBreak' : 'break');
    } else {
      next.cycle = finished;
      next.endsAt += next.workMs;
      steps.push('work');
    }
  }
  next.seenAt = now;
  return { focus: next, steps };
}

/** The history entry of a session that finished, or was ended now. Sessions under 30 s of work are noise (null). */
export function logEntry(focus, now) {
  const early = !!focus.active;
  const partial = early && focus.phase === 'work' ? Math.max(0, now - (focus.endsAt - focus.workMs) - (focus.awayMs || 0)) : 0;
  const workedMs = Math.round((focus.doneMs || 0) + partial);
  if (workedMs < 30000) return null;
  return {
    start: focus.startedAt || now, end: early ? now : focus.endedAt || now,
    cycles: focus.totalCycles || 1, completedCycles: focus.completed || 0, workedMs, endedEarly: early,
  };
}
