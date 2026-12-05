"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/observability/client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportClientError(error), [error]);
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-xl font-bold tracking-tight">Something went wrong</h1>
        <p className="mt-2 text-sm text-zinc-500">We&apos;ve been notified. Try again, and if it keeps happening, let us know.</p>
        {error.digest && <p className="mt-2 font-mono text-xs text-zinc-400">Ref {error.digest}</p>}
        <button onClick={reset} className="mt-5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700">
          Try again
        </button>
      </div>
    </main>
  );
}
