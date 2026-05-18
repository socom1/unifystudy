// Sync engine: drains the persistent op queue against Firebase RTDB.
// Runs on app boot, on reconnect, and after every successful local mutation.
// Retries failed ops with exponential backoff.

import {
  ref,
  set as rtdbSet,
  update as rtdbUpdate,
  remove as rtdbRemove,
  runTransaction as rtdbRunTransaction,
} from "firebase/database";
import { db, auth } from "@/services/firebaseConfig";
import { idbMeta } from "./indexedDb";
import { getAllPending, markDone, recordAttempt } from "./opQueue";
import { isOnline, startNetworkMonitor, subscribeOnline } from "./networkStatus";
import { removePending } from "./pendingDeltas";
import type { AnyOp, SyncStatus } from "./types";

const META_LAST_SYNCED = "lastSyncedAt";
const MAX_ATTEMPTS = 12; // ~ exponential back-off saturates at ~5 minutes
const MAX_BACKOFF_MS = 5 * 60 * 1000;

type StatusListener = (s: SyncStatus) => void;
const statusListeners = new Set<StatusListener>();
let lastStatus: SyncStatus = {
  state: "idle",
  pendingCount: 0,
  lastSyncedAt: null,
  lastError: null,
};

function emitStatus(patch: Partial<SyncStatus>) {
  lastStatus = { ...lastStatus, ...patch };
  for (const l of statusListeners) {
    try {
      l(lastStatus);
    } catch (err) {
      console.error("[offline/sync] listener error", err);
    }
  }
}

export function subscribeSyncStatus(l: StatusListener): () => void {
  statusListeners.add(l);
  queueMicrotask(() => l(lastStatus));
  return () => statusListeners.delete(l);
}

export function getSyncStatus(): SyncStatus {
  return lastStatus;
}

function backoffMs(attempts: number): number {
  // 1s, 2s, 4s, 8s, … capped at MAX_BACKOFF_MS.
  return Math.min(MAX_BACKOFF_MS, 1000 * Math.pow(2, attempts));
}

async function applyOp(op: AnyOp): Promise<void> {
  const r = ref(db, op.path);
  switch (op.type) {
    case "set":
      await rtdbSet(r, op.value);
      return;
    case "update":
      await rtdbUpdate(r, op.value as Record<string, unknown>);
      return;
    case "push":
      // Push with a client-generated key collapses to a set at that key.
      await rtdbSet(ref(db, `${op.path}/${op.key}`), op.value);
      return;
    case "remove":
      await rtdbRemove(r);
      return;
    case "increment":
      // Atomically add each delta on top of whatever the server currently
      // holds. We use one transaction per op (rather than batching) so
      // each op's success/failure is tracked independently in the queue.
      await rtdbRunTransaction(r, (current) => {
        const base = (current && typeof current === "object" ? current : {}) as Record<string, unknown>;
        const next: Record<string, unknown> = { ...base };
        for (const [field, delta] of Object.entries(op.deltas)) {
          const cur = typeof base[field] === "number" ? (base[field] as number) : 0;
          next[field] = cur + delta;
        }
        return next;
      });
      // Clear the optimistic delta now that the server reflects it.
      removePending(op.path, op.deltas);
      return;
  }
}

let draining = false;
let drainScheduled: ReturnType<typeof setTimeout> | null = null;

export function scheduleDrain(delayMs = 0) {
  if (drainScheduled) clearTimeout(drainScheduled);
  drainScheduled = setTimeout(() => {
    drainScheduled = null;
    void drainQueue();
  }, delayMs);
}

export async function drainQueue(): Promise<void> {
  if (draining) return;
  if (!isOnline()) {
    emitStatus({ state: "offline" });
    return;
  }
  draining = true;
  try {
    const ops = await getAllPending();
    emitStatus({ state: ops.length ? "syncing" : "idle", pendingCount: ops.length });
    if (ops.length === 0) {
      draining = false;
      return;
    }

    const currentUid = auth.currentUser?.uid ?? null;
    let earliestRetryDelay = Infinity;

    for (const op of ops) {
      // Skip ops belonging to a different signed-in user. They will be
      // retried later if/when that user signs in again. (We keep them
      // queued rather than discarding to avoid data loss.)
      if (op.userId && currentUid && op.userId !== currentUid) {
        continue;
      }

      // Respect per-op back-off based on attempts.
      const since = op.lastAttemptAt ? Date.now() - op.lastAttemptAt : Infinity;
      const need = backoffMs(op.attempts);
      if (since < need) {
        earliestRetryDelay = Math.min(earliestRetryDelay, need - since);
        continue;
      }

      try {
        await applyOp(op);
        await markDone(op.id);
      } catch (err) {
        const attempts = op.attempts + 1;
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[offline/sync] op ${op.id} failed (attempt ${attempts}):`, message);

        if (attempts >= MAX_ATTEMPTS) {
          // Give up on this op but keep it for diagnostics. Mark as done
          // so it stops blocking the queue; surface the error.
          await markDone(op.id);
          // Don't let optimistic XP/coin gains haunt the UI forever if
          // the increment was abandoned.
          if (op.type === "increment") removePending(op.path, op.deltas);
          emitStatus({ lastError: `Dropped op after ${attempts} retries: ${op.type} ${op.path}` });
          continue;
        }

        await recordAttempt(op.id, (e) => ({
          ...e,
          attempts,
          lastAttemptAt: Date.now(),
        }));

        const delay = backoffMs(attempts);
        earliestRetryDelay = Math.min(earliestRetryDelay, delay);

        if (!isOnline()) {
          emitStatus({ state: "offline", lastError: message });
          break;
        }
      }
    }

    const remaining = await getAllPending();
    emitStatus({
      state: remaining.length ? (isOnline() ? "syncing" : "offline") : "idle",
      pendingCount: remaining.length,
      lastSyncedAt: remaining.length === 0 ? Date.now() : lastStatus.lastSyncedAt,
    });

    if (remaining.length > 0 && Number.isFinite(earliestRetryDelay)) {
      scheduleDrain(earliestRetryDelay);
    }

    if (remaining.length === 0) {
      await idbMeta.set(META_LAST_SYNCED, Date.now());
    }
  } finally {
    draining = false;
  }
}

let started = false;

export async function startSyncEngine() {
  if (started) return;
  started = true;

  startNetworkMonitor();

  const lastSynced = await idbMeta.get<number>(META_LAST_SYNCED).catch(() => undefined);
  emitStatus({ lastSyncedAt: lastSynced ?? null });

  // Re-drain whenever the network or auth changes.
  subscribeOnline((online) => {
    if (online) {
      scheduleDrain(0);
    } else {
      emitStatus({ state: "offline" });
    }
  });

  try {
    auth.onAuthStateChanged(() => {
      if (isOnline()) scheduleDrain(0);
    });
  } catch (err) {
    console.warn("[offline/sync] could not bind auth listener", err);
  }

  // Initial drain in case there are unsynced ops from a previous session.
  scheduleDrain(0);
}
