import { getAuth } from "@/lib/auth";

/**
 * Our sign-in, sign-up, reset and 2FA forms are server actions, which add
 * bot checks and per-email limits. So the raw Better Auth HTTP endpoints are
 * closed except for what a browser actually needs; otherwise a script could
 * POST to /api/auth/sign-in/email and skip those checks.
 * Add a path here only when client code starts calling it.
 */
const OPEN = new Set(["GET /get-session", "GET /ok"]);

const PREFIX = "/api/auth";

function handle(req: Request) {
  const path = new URL(req.url).pathname.slice(PREFIX.length) || "/";
  if (!OPEN.has(`${req.method} ${path}`)) return new Response("Not found", { status: 404 });
  return getAuth().handler(req);
}

export const GET = handle;
export const POST = handle;
