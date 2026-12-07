"use client";

/**
 * Sends a browser error to our own /api/errors, which forwards it to Sentry.
 * Errors with a digest came from the server and were already reported there.
 */
export function reportClientError(error: Error & { digest?: string }) {
  if (error.digest) return;
  try {
    const body = JSON.stringify({
      type: error.name,
      message: error.message,
      stack: error.stack,
      route: window.location.pathname,
    }).slice(0, 16_000);
    void fetch("/api/errors", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true });
  } catch {
    // Reporting must never throw.
  }
}
