// In-memory tally of pending counter deltas, keyed by RTDB path.
//
// When `incrementCounters(ref, { xp: 5 })` is called, the delta is added
// here immediately. UI components can subscribe to a path and add the
// pending sum on top of whatever Firebase's `onValue` last reported, so
// the user sees their XP increase the instant they earn it — even
// offline. When the sync engine successfully applies an increment op,
// the delta is subtracted from this tally.

type Listener = (deltas: Record<string, number>) => void;

const pending = new Map<string, Record<string, number>>();
const listeners = new Map<string, Set<Listener>>();

function emit(path: string) {
  const ls = listeners.get(path);
  if (!ls || ls.size === 0) return;
  const snapshot = { ...(pending.get(path) ?? {}) };
  for (const l of ls) {
    try {
      l(snapshot);
    } catch (err) {
      console.error("[offline/pendingDeltas] listener error", err);
    }
  }
}

export function addPending(path: string, deltas: Record<string, number>) {
  const existing = pending.get(path) ?? {};
  for (const [k, v] of Object.entries(deltas)) {
    existing[k] = (existing[k] ?? 0) + v;
  }
  pending.set(path, existing);
  emit(path);
}

export function removePending(path: string, deltas: Record<string, number>) {
  const existing = pending.get(path);
  if (!existing) return;
  for (const [k, v] of Object.entries(deltas)) {
    const next = (existing[k] ?? 0) - v;
    if (next === 0) delete existing[k];
    else existing[k] = next;
  }
  if (Object.keys(existing).length === 0) pending.delete(path);
  emit(path);
}

export function getPending(path: string): Record<string, number> {
  return { ...(pending.get(path) ?? {}) };
}

export function subscribePending(path: string, l: Listener): () => void {
  let set = listeners.get(path);
  if (!set) {
    set = new Set();
    listeners.set(path, set);
  }
  set.add(l);
  queueMicrotask(() => l(getPending(path)));
  return () => {
    set!.delete(l);
    if (set!.size === 0) listeners.delete(path);
  };
}
