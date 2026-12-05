import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb, type Db } from "./client.ts";

export type RateRule = { window: number; max: number };
export type RateResult = { allowed: boolean; retryAfter: number };

/** Keys are hashed before they reach the database, so emails and IPs aren't stored. */
export const rateKey = (...parts: string[]) => createHash("sha256").update(parts.join("\u0000")).digest("base64url");

/** Count one hit against `key`. Atomic across all server instances. */
export async function rateLimitHit(key: string, rule: RateRule, db: Db = getDb()): Promise<RateResult> {
  const rows = await db.execute<{ allowed: boolean; retry_after: number }>(
    sql`select allowed, retry_after from app_rate_limit_hit(${rateKey(key)}, ${rule.window}, ${rule.max})`,
  );
  const r = rows[0]!;
  return { allowed: r.allowed, retryAfter: r.retry_after };
}
