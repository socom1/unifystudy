// Generic React hook for subscribing to a Firebase Realtime Database
// path. Replaces the ~50 hand-rolled `useEffect + onValue + cleanup`
// patterns scattered across the codebase with a single typed API.
//
// Usage (read a single path):
//   const { data, loading, error } = useFirebaseQuery<Folders>(
//     userId ? `users/${userId}/folders` : null
//   );
//
// Usage (with transform + query refinement):
//   const { data: tasks } = useFirebaseQuery<Task[]>(
//     userId ? `users/${userId}/folders/${folderId}/tasks` : null,
//     {
//       transform: (raw) =>
//         raw && typeof raw === "object"
//           ? Object.entries(raw).map(([id, val]) => ({ id, ...(val as object) }))
//           : [],
//       query: (r) => query(r, orderByChild("order"), limitToLast(200)),
//     }
//   );
//
// Behaviour:
//   • A `null` / `undefined` path is treated as "no subscription"
//     (returns { data: null, loading: false }). This lets callers gate
//     on auth without sprinkling `if (!userId) return;` everywhere.
//   • The subscription is torn down on unmount or when `path` changes.
//   • `transform` defaults to `(raw) => raw as T`. It runs on every
//     snapshot, so it should be cheap or memoised by the caller.
//   • Firebase already serves the last known value from its in-memory
//     cache while offline, so `loading` is only true on the very first
//     read of a new path.

import { useEffect, useRef, useState } from "react";
import {
  off,
  onValue,
  ref as fbRef,
  type DatabaseReference,
  type Query,
} from "firebase/database";
import { db } from "@/services/firebaseConfig";

export interface UseFirebaseQueryOptions<T> {
  /** Optional transform applied to the raw snapshot value. */
  transform?: (raw: unknown) => T;
  /** Optional query refinement (e.g. orderByChild + limitToLast). */
  query?: (reference: DatabaseReference) => Query;
  /** If true, errors are swallowed and only logged to console. Default: false. */
  swallowErrors?: boolean;
}

export interface UseFirebaseQueryResult<T> {
  data: T | null;
  loading: boolean;
  error: Error | null;
}

const NULL_TRANSFORM = <T,>(v: unknown): T => v as T;

export function useFirebaseQuery<T = unknown>(
  path: string | null | undefined,
  options?: UseFirebaseQueryOptions<T>
): UseFirebaseQueryResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  // Loading is "true" while we wait for the first snapshot of a new path.
  // We initialise based on whether we have a path; if not, there's
  // nothing to wait for.
  const [loading, setLoading] = useState<boolean>(!!path);

  // Store transform/query in refs so changes don't re-trigger the
  // subscription effect — only `path` should cause a re-subscribe.
  const transformRef = useRef(options?.transform ?? NULL_TRANSFORM<T>);
  const queryRef = useRef(options?.query);
  const swallowRef = useRef(options?.swallowErrors ?? false);
  transformRef.current = options?.transform ?? NULL_TRANSFORM<T>;
  queryRef.current = options?.query;
  swallowRef.current = options?.swallowErrors ?? false;

  useEffect(() => {
    if (!path) {
      // Clear any previous data so a sign-out doesn't leak the previous
      // user's values into the view.
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const baseRef = fbRef(db, path);
    const subscription: DatabaseReference | Query =
      queryRef.current ? queryRef.current(baseRef) : baseRef;

    const unsubscribe = onValue(
      subscription,
      (snap) => {
        try {
          const next = transformRef.current(snap.val());
          setData(next);
        } catch (err) {
          if (!swallowRef.current) {
            const e = err instanceof Error ? err : new Error(String(err));
            console.error("[useFirebaseQuery] transform failed for", path, e);
            setError(e);
          }
        } finally {
          setLoading(false);
        }
      },
      (err) => {
        if (!swallowRef.current) {
          console.error("[useFirebaseQuery] read failed for", path, err);
          setError(err);
        }
        setLoading(false);
      }
    );

    return () => {
      // Firebase's `onValue` returns its own unsubscriber; call it
      // explicitly. `off` is belt-and-braces in case the SDK version
      // returns a non-cleanup callback.
      try {
        unsubscribe();
      } catch {
        off(subscription);
      }
    };
  }, [path]);

  return { data, loading, error };
}
