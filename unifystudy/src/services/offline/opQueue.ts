// Durable operation queue, backed by IndexedDB.
// Each enqueued op is persisted before any network call so a crash/reload
// never loses user data.

import { idbOps } from "./indexedDb";
import type { AnyOp } from "./types";

type Listener = (count: number) => void;
const listeners = new Set<Listener>();

let cachedCount: number | null = null;

async function emitCount() {
  cachedCount = await idbOps.count().catch(() => 0);
  for (const l of listeners) {
    try {
      l(cachedCount!);
    } catch (err) {
      console.error("[offline/queue] listener error", err);
    }
  }
}

export function subscribePendingCount(l: Listener): () => void {
  listeners.add(l);
  if (cachedCount !== null) queueMicrotask(() => l(cachedCount!));
  else void emitCount();
  return () => listeners.delete(l);
}

export async function enqueue(op: AnyOp): Promise<void> {
  await idbOps.put(op);
  void emitCount();
}

export async function markDone(id: string): Promise<void> {
  await idbOps.delete(id);
  void emitCount();
}

export async function getAllPending(): Promise<AnyOp[]> {
  const ops = await idbOps.getAll<AnyOp>();
  // Replay in creation order.
  ops.sort((a, b) => a.createdAt - b.createdAt);
  return ops;
}

export async function getPendingCount(): Promise<number> {
  return idbOps.count();
}

export async function recordAttempt(id: string, mutate: (op: AnyOp) => AnyOp): Promise<void> {
  const existing = await idbOps.get<AnyOp>(id);
  if (!existing) return;
  await idbOps.put(mutate(existing));
}

export function newOpId(): string {
  // 8-byte random + timestamp; sufficient for client-side idempotency.
  const rand = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}_${rand}`;
}
