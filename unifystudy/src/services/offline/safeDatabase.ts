// Drop-in replacement for `firebase/database` write functions.
//
// API surface mirrors firebase/database so existing call sites can swap
// their import path with no code changes:
//
//   - import { ref, set, update, push, remove, runTransaction, onValue, ... } from "firebase/database";
//   + import { ref, set, update, push, remove, runTransaction, onValue, ... } from "@/services/offline/safeDatabase";
//
// Reads (`onValue`, `get`, `query`, etc.) are passed through untouched —
// Firebase RTDB already serves the last-known value from its in-memory
// cache while offline.
//
// Writes (`set`, `update`, `push`, `remove`) are wrapped:
//   1. The op is persisted to IndexedDB *before* the network call (durability).
//   2. The Firebase write is fired. If the SDK resolves quickly, we drop
//      the durable copy. If it hangs (offline) or the tab is closed before
//      it resolves, the sync engine replays from IndexedDB on next boot.
//
// `runTransaction` is passed through. Per-field counters (XP, study time)
// rely on Firebase's in-session offline queue for short disconnects and
// reconcile naturally on reconnect. Page reload while offline mid-
// transaction is a known limitation — non-transactional writes are the
// primary path users will hit.

import {
  push as fbPush,
  set as fbSet,
  update as fbUpdate,
  remove as fbRemove,
  ref as fbRef,
  type DatabaseReference,
  type ThenableReference,
} from "firebase/database";
import { auth } from "@/services/firebaseConfig";
import { enqueue, markDone, newOpId } from "./opQueue";
import { scheduleDrain } from "./syncEngine";
import { addPending } from "./pendingDeltas";
import type { IncrementOp, PushOp, RemoveOp, SetOp, UpdateOp } from "./types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function refPath(r: DatabaseReference): string {
  // toString() returns the absolute URL. Strip the databaseURL host so we
  // store a stable, portable path that doesn't depend on the project.
  const url = r.toString();
  const m = url.match(/^https?:\/\/[^/]+\/(.*)$/);
  return m ? decodeURIComponent(m[1]).replace(/\/$/, "") : url;
}

function currentUserId(): string | null {
  try {
    return auth.currentUser?.uid ?? null;
  } catch {
    return null;
  }
}

/**
 * Record an op in IDB, fire the real Firebase write, and remove the op
 * once Firebase acknowledges it. If Firebase never acknowledges (network
 * down, tab closes), the sync engine replays the op on next boot.
 *
 * We resolve the returned Promise as soon as the op is durably persisted
 * — this matches Firebase's own "optimistic" semantics, where local
 * listeners reflect the change immediately and the server confirms later.
 */
async function durableWrite(
  op: SetOp | UpdateOp | RemoveOp | PushOp,
  fire: () => Promise<void>
): Promise<void> {
  await enqueue(op);

  // Fire the real Firebase call. Don't await it here — we resolve the
  // caller as soon as the op is durable. The Firebase promise may take a
  // long time (or never resolve) while offline; that's fine.
  fire()
    .then(() => markDone(op.id))
    .catch((err) => {
      // Leave the op in the queue for the sync engine to retry. Schedule
      // a drain pass shortly so transient errors get retried promptly.
      console.warn("[offline/safeDb] direct write failed, will retry:", err);
      scheduleDrain(1000);
    });
}

// ---------------------------------------------------------------------------
// Write wrappers
// ---------------------------------------------------------------------------

export async function set(reference: DatabaseReference, value: unknown): Promise<void> {
  const op: SetOp = {
    id: newOpId(),
    type: "set",
    path: refPath(reference),
    value: value as unknown,
    userId: currentUserId(),
    createdAt: Date.now(),
    attempts: 0,
  };
  await durableWrite(op, () => fbSet(reference, value));
}

export async function update(reference: DatabaseReference, values: Record<string, unknown>): Promise<void> {
  const op: UpdateOp = {
    id: newOpId(),
    type: "update",
    path: refPath(reference),
    value: values,
    userId: currentUserId(),
    createdAt: Date.now(),
    attempts: 0,
  };
  await durableWrite(op, () => fbUpdate(reference, values));
}

export async function remove(reference: DatabaseReference): Promise<void> {
  const op: RemoveOp = {
    id: newOpId(),
    type: "remove",
    path: refPath(reference),
    userId: currentUserId(),
    createdAt: Date.now(),
    attempts: 0,
  };
  await durableWrite(op, () => fbRemove(reference));
}

/**
 * Mirrors `firebase/database` `push()` overloads:
 *   - push(parent)          → returns a ThenableReference at a new key (no write)
 *   - push(parent, value)   → returns a ThenableReference at a new key, AND
 *                              durably sets value at that key.
 *
 * The returned reference's `.key` is available synchronously (client-
 * generated by Firebase), so existing code that reads `pushed.key`
 * keeps working.
 */
export function push(parent: DatabaseReference, value?: unknown): ThenableReference {
  // Use firebase's real push to mint a client-side key + reference.
  const childRef = fbPush(parent) as ThenableReference;

  if (value === undefined) {
    return childRef;
  }

  const op: PushOp = {
    id: newOpId(),
    type: "push",
    path: refPath(parent),
    key: childRef.key as string,
    value,
    userId: currentUserId(),
    createdAt: Date.now(),
    attempts: 0,
  };

  // Fire-and-forget durable write. Replace the existing `.then` chain on
  // the ThenableReference so awaiters resolve once the op is durable.
  const durable = durableWrite(op, () => fbSet(childRef, value));

  const proxy = childRef as ThenableReference;
  proxy.then = ((onFulfilled, onRejected) =>
    durable.then(() => childRef).then(onFulfilled, onRejected)) as ThenableReference["then"];

  return proxy;
}

/**
 * Atomically increment one or more numeric counter fields stored under
 * `reference`. Works offline: deltas are queued in IndexedDB and replayed
 * via Firebase `runTransaction` once the network is back, so XP and coin
 * gains survive even an offline page reload.
 *
 * Local listeners should layer `subscribePending(refPath)` on top of
 * Firebase's `onValue` to display the optimistic total immediately.
 *
 * Example:
 *   await incrementCounters(ref(db, `users/${uid}/stats`), { xp: 5 });
 */
export async function incrementCounters(
  reference: DatabaseReference,
  deltas: Record<string, number>
): Promise<void> {
  // Drop zero-deltas; they would just be noise in the queue.
  const filtered: Record<string, number> = {};
  for (const [k, v] of Object.entries(deltas)) {
    if (typeof v === "number" && v !== 0 && Number.isFinite(v)) filtered[k] = v;
  }
  if (Object.keys(filtered).length === 0) return;

  const path = refPath(reference);
  const op: IncrementOp = {
    id: newOpId(),
    type: "increment",
    path,
    deltas: filtered,
    userId: currentUserId(),
    createdAt: Date.now(),
    attempts: 0,
  };

  // Optimistic: surface the delta locally before we even touch the network.
  addPending(path, filtered);

  await enqueue(op);
  // Kick the sync engine; if we're online it'll flush immediately.
  scheduleDrain(0);
}

// ---------------------------------------------------------------------------
// Pass-through re-exports
//
// Reads, references, queries, transactions, server timestamps, etc. are
// unchanged. Re-exporting them from here lets a single import path replace
// `firebase/database` across the entire codebase.
// ---------------------------------------------------------------------------

export {
  ref,
  child,
  get,
  onValue,
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  off,
  query,
  orderByChild,
  orderByKey,
  orderByValue,
  limitToFirst,
  limitToLast,
  startAt,
  endAt,
  equalTo,
  runTransaction,
  serverTimestamp,
  onDisconnect,
  getDatabase,
  goOnline,
  goOffline,
} from "firebase/database";

export type {
  Database,
  DatabaseReference,
  DataSnapshot,
  Query,
  ThenableReference,
  Unsubscribe,
} from "firebase/database";

// Provide a no-op alias to firebase's `ref` so callers that destructure
// `ref` get the real implementation.
export { fbRef as _internalRef };
