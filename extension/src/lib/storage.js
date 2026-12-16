// Persistence layer facade. Data is stored one record per day under `ttt_day_<key>` so each tracking commit
// only rewrites a small object, with a separate `ttt_index` listing the days that exist.
// Every data write goes through one lock (storage/lock.js).
// The code lives in storage/: keys -> settings -> days -> logs -> maintenance -> transfer, and migrations.
// Everything is re-exported here so the rest of the extension keeps importing ./storage.js.

export * from './storage/keys.js';
export { withDataLock } from './storage/lock.js';
export * from './storage/settings.js';
export * from './storage/days.js';
export { getDeviceId } from './storage/identity.js';
export { MAX_PEERS, getMergeState, applyRemote, removePeer, ignorePeer, forgetPeer, remoteSeqs, setPeerState, addAncestor, adoptNewDeviceId } from './storage/remote.js';
export * from './storage/combined.js';
export { startSharing, exportShared, applyShared } from './storage/sharing.js';
export * from './storage/logs.js';
export * from './storage/retention.js';
export * from './storage/pending.js';
export * from './storage/maintenance.js';
export * from './storage/transfer.js';
export * from './storage/migrations.js';
