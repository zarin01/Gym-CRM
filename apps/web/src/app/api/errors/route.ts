import { reportError } from "@/lib/observability/sentry";

// Browser error reports, forwarded to Sentry. Same-origin only, small bodies,
// and a per-instance rate limit so it can't be used to flood our Sentry quota.
const MAX_BYTES = 16_000;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;
const hits = new Map<string, { n: number; reset: number }>();

function limited(key: string): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    if (hits.size > 5_000) hits.clear();
    hits.set(key, { n: 1, reset: now + WINDOW_MS });
    return false;
  }
  h.n += 1;
  return h.n > MAX_PER_WINDOW;
}

function sameOrigin(req: Request): boolean {
  try {
    const origin = req.headers.get("origin");
    return !!origin && new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);

export async function POST(req: Request) {
  if (!sameOrigin(req)) return new Response(null, { status: 403 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (limited(ip)) return new Response(null, { status: 429 });

  const text = await req.text();
  if (text.length > MAX_BYTES) return new Response(null, { status: 413 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const message = str(body.message, 2000);
  if (!message) return new Response(null, { status: 400 });

  await reportError({
    platform: "javascript",
    type: str(body.type, 200) ?? "Error",
    message,
    stack: str(body.stack, 10_000),
    route: str(body.route, 500),
    tags: { source: "browser" },
  });
  return new Response(null, { status: 204 });
}
