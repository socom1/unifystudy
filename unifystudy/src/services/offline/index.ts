// Public API for the offline sync layer.
//
// Use cases:
//   • Replace `firebase/database` import paths with
//     `@/services/offline/safeDatabase` to make writes durable across
//     reloads and offline sessions.
//   • Import `startSyncEngine` once at app boot to spin up the queue
//     drainer and network monitor.
//   • Import `useOnlineStatus` / `useSyncStatus` to drive UI.

export { startSyncEngine, subscribeSyncStatus, getSyncStatus, drainQueue } from "./syncEngine";
export { isOnline, subscribeOnline, startNetworkMonitor } from "./networkStatus";
export { getPendingCount, subscribePendingCount } from "./opQueue";
export { subscribePending, getPending } from "./pendingDeltas";
export type { SyncStatus, SyncState } from "./types";
