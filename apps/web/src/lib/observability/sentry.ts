// Minimal Sentry reporter: builds an event and posts it to Sentry's envelope API.
// No SDK on purpose (the official Next.js SDK pulls in ~100 packages). We send
// errors only: type, message, stack frames, environment, release, route and a
// user id. Never request bodies, headers, cookies, query strings or emails.
//
// Swap for @sentry/nextjs later if we want tracing, replays or source maps.

export type Dsn = { publicKey: string; host: string; projectId: string; envelopeUrl: string };

export function parseDsn(dsn: string | undefined): Dsn | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\/+|\/+$/g, "");
    if (u.protocol !== "https:" || !u.username || !/^\d+$/.test(projectId)) return null;
    return {
      publicKey: u.username,
      host: u.host,
      projectId,
      envelopeUrl: `https://${u.host}/api/${projectId}/envelope/?sentry_key=${u.username}&sentry_version=7`,
    };
  } catch {
    return null;
  }
}

export type Frame = { function?: string; filename: string; lineno?: number; colno?: number; in_app: boolean };

/** Parses a V8 stack ("at fn (file:1:2)") into Sentry frames, oldest call first. */
export function parseStack(stack: string | undefined): Frame[] {
  if (!stack) return [];
  const frames: Frame[] = [];
  for (const line of stack.split("\n").slice(0, 60)) {
    const m = /^\s*at (?:(.+?) \((.+?):(\d+):(\d+)\)|(.+?):(\d+):(\d+))\s*$/.exec(line);
    if (!m) continue;
    const filename = (m[2] ?? m[5] ?? "").replace(/^file:\/\//, "");
    frames.push({
      function: m[1] || undefined,
      filename,
      lineno: Number(m[3] ?? m[6]),
      colno: Number(m[4] ?? m[7]),
      in_app: !/node_modules|^node:|^internal\//.test(filename),
    });
  }
  return frames.reverse();
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Drops query strings and fragments: they can carry tokens (invite links, reset links). */
export function stripQuery(url: string | undefined): string | undefined {
  if (!url) return undefined;
  return url.split(/[?#]/)[0];
}

export type ErrorReport = {
  type: string;
  message: string;
  stack?: string;
  platform: "node" | "javascript";
  /** Route pattern or path, without query string. */
  route?: string;
  method?: string;
  userId?: string;
  digest?: string;
  tags?: Record<string, string>;
};

export function buildEvent(r: ErrorReport, env: { environment: string; release?: string }) {
  const eventId = crypto.randomUUID().replaceAll("-", "");
  return {
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: r.platform,
    level: "error",
    environment: env.environment,
    release: env.release,
    transaction: r.route ? stripQuery(r.route) : undefined,
    exception: {
      values: [{ type: clip(r.type, 200), value: clip(r.message, 2000), stacktrace: { frames: parseStack(r.stack) } }],
    },
    request: r.route ? { url: stripQuery(r.route), method: r.method } : undefined,
    user: r.userId ? { id: r.userId } : undefined,
    tags: { ...r.tags, ...(r.digest ? { digest: r.digest } : {}) },
  };
}

export function envelope(dsn: string, event: ReturnType<typeof buildEvent>): string {
  return [
    JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString(), dsn }),
    JSON.stringify({ type: "event" }),
    JSON.stringify(event),
  ].join("\n");
}

export function sentryEnv() {
  return {
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
    release: process.env.SENTRY_RELEASE ?? process.env.VERCEL_GIT_COMMIT_SHA,
  };
}

/**
 * Report an error. Without SENTRY_DSN (local dev, tests) it only logs.
 * Never throws: error reporting must not cause errors.
 */
export async function reportError(r: ErrorReport, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const env = sentryEnv();
  const dsn = parseDsn(env.dsn);
  if (!dsn || !env.dsn) {
    if (process.env.NODE_ENV !== "test") console.error(`[error] ${r.type}: ${r.message}${r.route ? ` (${r.route})` : ""}`);
    return null;
  }
  try {
    const event = buildEvent(r, env);
    const res = await fetchImpl(dsn.envelopeUrl, {
      method: "POST",
      headers: { "content-type": "application/x-sentry-envelope" },
      body: envelope(env.dsn, event),
      signal: AbortSignal.timeout(3000),
    });
    return res.ok ? event.event_id : null;
  } catch {
    return null;
  }
}
