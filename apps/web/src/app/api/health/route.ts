import type { Health } from "@gym/api";
import { deployVersion } from "./version";

export const dynamic = "force-dynamic";

/**
 * Liveness: the app is up and serving. No database call, so it stays cheap
 * enough for a check every minute. Use /api/health/ready for the database.
 */
export function GET() {
  return Response.json({ status: "ok", version: deployVersion() } satisfies Health, { headers: { "cache-control": "no-store" } });
}
