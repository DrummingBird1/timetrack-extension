// Storage keys and the schema version.
// Part of the persistence layer; import from ../storage.js (the facade).

// v2: per-domain hourly map `dh`.  v3: optional per-day session logs (ttt_sess_<day>).
// Both are additive — old records need no rewrite.
// v5: other devices' days may be cached beside this device's (ttt_remote_*), and backups carry them
// in a `remote` section. This device's own records are unchanged.
// v6: retention is off unless chosen, and held back while the date is in doubt (retention.js). Records may
// say how their time was counted (`w`, `g`, day `bg`: ../record.js); older ones simply don't.
export const SCHEMA_VERSION = 6;

export const K = {
  SETTINGS: 'ttt_settings',
  OPEN: 'ttt_open',               // the segment being measured (see ../engine.js); never exported
  INDEX: 'ttt_index',
  META: 'ttt_meta',
  PREV: 'ttt_prev_snapshot',      // one-step undo for a replace import (see savePreReplaceSnapshot)
  blocked: (tabId) => `ttt_blocked_${tabId}`,   // storage.session: { d, u } of the page a tab was redirected away from
  day: (key) => `ttt_day_${key}`,
  sess: (key) => `ttt_sess_${key}`,
  FOCUS_LOG: 'ttt_focuslog',
  MIGRATION_BACKUP: 'ttt_migration_backup',   // the copy a running migration can fall back to
  FOCUS: 'ttt_focus',             // the running focus session; survives a browser restart
  PENDING: 'ttt_pending',         // loosened rules that wait (see ../commitment.js)
  EXTENDED: 'ttt_extended',       // today's "5 more minutes": { day, used: { limit key: { times, allow } } }
  NOTIFIED: 'ttt_notified',       // limit notifications already sent
  SNOOZED: 'ttt_snoozed',         // storage.session: snoozed limit notifications
  BACKUP_STATE: 'ttt_backup_state',   // per-target backup records (see ../backup/state.js)
  MERGE: 'ttt_merge',             // other devices: who they are and which days are cached (see remote.js)
  remote: (device, key) => `ttt_remote_${device}_${key}`,
  MERGE_OUT: 'ttt_merge_out',     // what this device has published, and each channel's state (see ../sync/engine.js)
  SHARED: 'ttt_shared',           // history of tag and category changes (see sharing.js)
};
export const SESS_PREFIX = 'ttt_sess_';
export const REMOTE_PREFIX = 'ttt_remote_';
export const DAY_PREFIX = 'ttt_day_';
