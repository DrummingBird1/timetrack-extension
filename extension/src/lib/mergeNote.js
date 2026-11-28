// What to say, wherever totals are shown, when they include other devices. Pure: it reads the answer
// of syncStatus() and returns which line to show.

/** A device with nothing new for this long is named: its totals may be behind. */
export const STALE_PEER_MS = 3 * 86400000;

/**
 * @param {any} status  the answer of syncStatus()
 * @returns {{ key: string, at: number, stale: string[] } | null}  null: the totals are this device's own
 */
export function mergeNote(status, now = Date.now()) {
  const counted = (status?.peers || []).filter((p) => p.state !== 'ignored' && p.days > 0);
  if (!counted.length) return null;
  if (!status.enabled) return { key: 'devices.noteOff', at: 0, stale: [] };
  const channels = Object.values(status.channels || {});
  const at = Math.max(0, ...channels.map((c) => c.lastOk || 0));
  const stale = counted.filter((p) => p.state === 'active' && p.lastData && now - p.lastData > STALE_PEER_MS).map((p) => p.name);
  const key = channels.some((c) => c.error) ? 'devices.noteFailing' : at ? 'devices.note' : 'devices.noteNever';
  return { key, at, stale };
}

/**
 * The note in the active language.
 * @param {ReturnType<typeof mergeNote>} note
 * @param {(key: string, vars?: Record<string, any>) => string} t
 */
export function mergeNoteText(note, t, localeName) {
  if (!note) return '';
  const today = new Date(note.at).toDateString() === new Date().toDateString();
  const when = note.at ? new Date(note.at).toLocaleString(localeName, today ? { hour: '2-digit', minute: '2-digit' } : { dateStyle: 'short', timeStyle: 'short' }) : '';
  const lines = [t(note.key, { when })];
  if (note.stale.length) lines.push(t('devices.noteStale', { names: note.stale.join(', ') }));
  return lines.join(' · ');
}
