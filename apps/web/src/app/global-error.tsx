"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/observability/client";

// Last resort when the root layout itself fails, so it renders its own <html>.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportClientError(error), [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0 }}>
        <div style={{ textAlign: "center", maxWidth: 360 }}>
          <h1 style={{ fontSize: 20 }}>Something went wrong</h1>
          <p style={{ color: "#71717a", fontSize: 14 }}>We&apos;ve been notified. Please try again.</p>
          {error.digest && <p style={{ color: "#a1a1aa", fontSize: 12, fontFamily: "monospace" }}>Ref {error.digest}</p>}
          <button onClick={reset} style={{ marginTop: 16, padding: "8px 16px", borderRadius: 8, border: 0, background: "#18181b", color: "#fff" }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
