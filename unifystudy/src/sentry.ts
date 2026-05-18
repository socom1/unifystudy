import * as Sentry from "@sentry/react";

const dsn = import.meta.env.VITE_SENTRY_DSN;

// Warn loudly in dev if Sentry is silently disabled — easy to forget the
// env var on a fresh checkout, then production ships blind. Suppress in
// production builds so the console isn't polluted for end users.
if (!dsn && import.meta.env.DEV) {
  console.warn(
    "[Sentry] VITE_SENTRY_DSN is not set — error reporting is disabled. " +
    "Set it in .env to receive runtime errors and session replays."
  );
}

Sentry.init({
  dsn,
  integrations: [
    Sentry.browserTracingIntegration(),
    Sentry.replayIntegration(),
  ],
  // Drop reports entirely when no DSN is configured so we don't spend
  // CPU on serialising payloads that have nowhere to go.
  enabled: !!dsn,
  // Tracing
  tracesSampleRate: 1.0,
  // Session Replay
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,
});
