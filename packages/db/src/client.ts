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
    _db = drizzle(postgres(url, { max: 10 }), { schema });
  }
  return _db;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The only way app code should touch tenant data. Opens a transaction and sets
 * app.tenant_id for it (set_config(..., true) is transaction-local, so it can't
 * leak to the next request on a pooled connection). RLS then filters every query.
 */
export async function withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>, db: Db = getDb()): Promise<T> {
  if (!UUID_RE.test(tenantId)) throw new Error("withTenant: tenantId must be a UUID");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    return fn(tx);
  });
}
