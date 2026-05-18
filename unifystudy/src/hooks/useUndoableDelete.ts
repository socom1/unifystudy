import { useCallback } from "react";
import { get, set, remove, type DatabaseReference } from "@/services/offline/safeDatabase";
import { toast } from "sonner";

/**
 * Soft-delete a Firebase RTDB node with a built-in undo window.
 *
 * Flow:
 *   1. Reads the current value at `reference` into memory.
 *   2. Removes the node.
 *   3. Shows a toast with an "Undo" button that, when clicked, writes
 *      the captured snapshot back via `set()`.
 *
 * Why a hook (not a util): so feature code stays declarative —
 * `softDelete({ ref, label })` rather than threading snapshot capture +
 * toast plumbing into every delete handler.
 *
 * Behaviour notes:
 *   • If the snapshot is empty (node didn't exist), we skip the toast.
 *   • The toast duration is the undo window. After it elapses the
 *     delete becomes permanent (Firebase has no soft-delete; the
 *     remove already happened the moment the toast appeared).
 *   • Errors during the underlying delete are surfaced via toast and
 *     the snapshot is discarded so we don't show a stale undo button.
 */
export interface UndoableDeleteOptions {
  /** RTDB reference to remove. */
  reference: DatabaseReference;
  /** Toast label, e.g. "Task deleted". */
  label: string;
  /** Optional ms duration for the undo window. Default 5000. */
  durationMs?: number;
  /** Optional callback after the delete is committed (undo not clicked). */
  onCommitted?: () => void;
  /** Optional callback after a successful undo. */
  onUndone?: () => void;
}

export function useUndoableDelete() {
  return useCallback(async (opts: UndoableDeleteOptions): Promise<void> => {
    const { reference, label, durationMs = 5000, onCommitted, onUndone } = opts;

    let snapshot: unknown = undefined;
    try {
      const snap = await get(reference);
      if (snap.exists()) snapshot = snap.val();
    } catch (err) {
      console.warn("[useUndoableDelete] snapshot read failed", err);
      // We still proceed with the delete; the user just won't have undo.
    }

    try {
      await remove(reference);
    } catch (err) {
      console.error("[useUndoableDelete] delete failed", err);
      toast.error(`Failed to delete: ${label}`);
      return;
    }

    if (snapshot === undefined) {
      // Nothing to restore — node was empty/non-existent.
      onCommitted?.();
      return;
    }

    let undone = false;
    toast(label, {
      duration: durationMs,
      action: {
        label: "Undo",
        onClick: async () => {
          undone = true;
          try {
            await set(reference, snapshot);
            onUndone?.();
            toast.success("Restored");
          } catch (err) {
            console.error("[useUndoableDelete] restore failed", err);
            toast.error("Could not restore — try again");
          }
        },
      },
      onDismiss: () => {
        if (!undone) onCommitted?.();
      },
      onAutoClose: () => {
        if (!undone) onCommitted?.();
      },
    });
  }, []);
}
