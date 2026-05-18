// Types shared across the offline sync layer.

export type WriteOpType = "set" | "update" | "remove" | "push" | "increment";

export interface BaseOp {
  /** Unique idempotency key. */
  id: string;
  /** Type of mutation. */
  type: WriteOpType;
  /** RTDB path (absolute, no leading slash convention up to caller). */
  path: string;
  /** uid of user when the op was created; ops are only replayed for the same user. */
  userId: string | null;
  /** ms epoch when op was created locally. */
  createdAt: number;
  /** ms epoch when op was last attempted. */
  lastAttemptAt?: number;
  /** Number of retry attempts so far. */
  attempts: number;
  /** If true, op has been successfully flushed and is awaiting cleanup. */
  done?: boolean;
}

export interface SetOp extends BaseOp {
  type: "set";
  value: unknown;
}

export interface UpdateOp extends BaseOp {
  type: "update";
  value: Record<string, unknown>;
}

export interface RemoveOp extends BaseOp {
  type: "remove";
}

export interface PushOp extends BaseOp {
  type: "push";
  /** The child key generated client-side at push time. */
  key: string;
  value: unknown;
}

/**
 * Atomic numeric counter delta applied via Firebase `runTransaction`.
 * `deltas` maps each child field under `path` to the amount to add. Negative
 * values subtract. Missing fields are treated as zero on the server.
 *
 * Idempotency note: ops are removed from the queue only after the
 * transaction acknowledges, so the worst-case duplicate window (between
 * server ack and IDB delete) is tiny. For the counters this app tracks
 * (XP, coins), a rare double-count is acceptable; if that ever changes
 * we can extend the op with an `appliedKey` server-side marker.
 */
export interface IncrementOp extends BaseOp {
  type: "increment";
  deltas: Record<string, number>;
}

export type AnyOp = SetOp | UpdateOp | RemoveOp | PushOp | IncrementOp;

export type SyncState = "idle" | "syncing" | "offline" | "error";

export interface SyncStatus {
  state: SyncState;
  pendingCount: number;
  lastSyncedAt: number | null;
  lastError: string | null;
}
