import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.ts";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

let _db: Db | undefined;

/** Lazily connects with the app role (DATABASE_URL). Row-level security always applies to it. */
export function getDb(): Db {
  if (!_db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    // Serverless (Vercel) uses Neon's pooled endpoint; keep per-instance connections low.
    const max = Number(process.env.DATABASE_POOL_MAX ?? 10);
    _db = drizzle(postgres(url, { max, prepare: process.env.DATABASE_PREPARE !== "false" }), { schema });
  }
  return _db;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Context = {
  /** Gym being accessed. Omit for cross-gym calls like "list my gyms". */
  tenantId?: string;
  /** Signed-in login, from the verified session. Never from request input. */
  userId: string;
};

/**
 * The only way app code should touch data. Opens a transaction and sets
 * app.tenant_id / app.user_id for it (set_config(..., true) is transaction-local,
 * so nothing leaks to the next request on a pooled connection). Postgres then
 * applies the tenant check and role rules on every query.
 */
export async function withContext<T>(ctx: Context, fn: (tx: Tx) => Promise<T>, db: Db = getDb()): Promise<T> {
  if (ctx.tenantId !== undefined && !UUID_RE.test(ctx.tenantId)) throw new Error("withContext: tenantId must be a UUID");
  if (!ctx.userId) throw new Error("withContext: userId is required");
  if (RESERVED_USER.test(ctx.userId)) throw new Error("withContext: reserved user id");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${ctx.tenantId ?? ""}, true), set_config('app.user_id', ${ctx.userId}, true)`);
    return fn(tx);
  });
}

const RESERVED_USER = /^(system|kiosk):/;
export const SYSTEM_BILLING_USER = "system:billing";

/**
 * Billing work with no signed-in user (autopay, retries, Stripe webhooks,
 * reconciliation). Acts with owner rights at this one gym (app_roles(),
 * migration 0018) and the audit log records "system:billing". Only call it
 * after verifying who asked: a Stripe signature, the cron secret, or a
 * permission check in the caller's own context.
 */
export async function withSystemContext<T>(tenantId: string, fn: (tx: Tx) => Promise<T>, db: Db = getDb()): Promise<T> {
  if (!UUID_RE.test(tenantId)) throw new Error("withSystemContext: tenantId must be a UUID");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true), set_config('app.user_id', ${SYSTEM_BILLING_USER}, true)`);
    return fn(tx);
  });
}
