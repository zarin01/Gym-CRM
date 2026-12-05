import type { Health } from "@gym/api";
import { pingDb } from "@gym/db";
import { deployVersion } from "../version";

export const dynamic = "force-dynamic";

// One database ping per instance every few seconds at most, however often this is hit.
const CACHE_MS = 5_000;
let last: { at: number; ok: boolean } | undefined;

/**
 * Readiness: the app can reach Postgres. 503 when it can't, so uptime monitors
 * page on it. Gives no error details (they'd help an attacker more than us;
 * the real error is in the logs and Sentry).
 */
export async function GET() {
  const now = Date.now();
  if (!last || now - last.at > CACHE_MS) last = { at: now, ok: await pingDb(3000) };
  const body: Health = { status: last.ok ? "ok" : "unavailable", version: deployVersion(), checks: { database: last.ok ? "ok" : "fail" } };
  return Response.json(body, { status: last.ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
