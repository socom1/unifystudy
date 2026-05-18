// Thin wrapper over Firebase Analytics + Sentry breadcrumbs.
//
// Why a wrapper:
//   • Centralised event names so we can audit what's tracked without
//     greping for raw `logEvent(...)` calls.
//   • Silent-fails if analytics initialisation hasn't completed yet
//     (e.g. cold start, blocked by ad-blockers, or running in Electron
//     where measurement is disabled).
//   • Also drops a Sentry breadcrumb for the same event so error
//     reports come with usage context attached.

import * as Sentry from "@sentry/react";
import { logEvent } from "firebase/analytics";
import { analytics } from "./firebaseConfig";

/**
 * The canonical list of product events. Add new event names here only —
 * never call `logEvent` directly from feature code, so this stays the
 * single source of truth for what we measure.
 */
export type AppEvent =
  | "login"
  | "signup"
  | "task_created"
  | "task_completed"
  | "habit_checked"
  | "pomodoro_completed"
  | "flashcard_reviewed"
  | "note_created"
  | "shop_purchase"
  | "xp_gained"
  | "achievement_unlocked";

export function track(event: AppEvent, params?: Record<string, unknown>): void {
  // Sentry breadcrumb first — cheap, helps diagnose errors that follow.
  try {
    Sentry.addBreadcrumb({
      category: "app",
      message: event,
      level: "info",
      data: params,
    });
  } catch {
    // Sentry not initialised (no DSN) — ignore.
  }

  try {
    // Firebase Analytics' typed signature only accepts a narrow set of
    // event names; cast to the generic string overload so our product
    // events (which are accepted at runtime) type-check.
    (logEvent as unknown as (a: typeof analytics, e: string, p?: Record<string, unknown>) => void)(
      analytics,
      event,
      params
    );
  } catch (err) {
    // Analytics may legitimately fail (ad-blockers, opt-out, etc.).
    // Failing telemetry should never break user-facing flows.
    if (import.meta.env.DEV) {
      console.warn("[telemetry] logEvent failed for", event, err);
    }
  }
}

/**
 * Install a global handler that pipes uncaught promise rejections into
 * Sentry. The Sentry SDK already auto-installs handlers for `error` and
 * `unhandledrejection`, but adding an explicit one here lets us also
 * dev-log the underlying reason — many silent rejections (offline
 * Firebase writes, missing permissions) would otherwise be invisible
 * during local testing.
 */
export function installGlobalErrorReporting(): void {
  if (typeof window === "undefined") return;

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    if (import.meta.env.DEV) {
      console.error("[unhandledrejection]", reason);
    }
    try {
      Sentry.captureException(reason instanceof Error ? reason : new Error(String(reason)), {
        tags: { source: "unhandledrejection" },
      });
    } catch {
      // Sentry not initialised — already logged to console above.
    }
  });
}
