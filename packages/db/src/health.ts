import { sql } from "drizzle-orm";
import { getDb, type Db } from "./client.ts";

/**
 * Readiness check: can the app role reach Postgres and run a query?
 * Resolves false (never throws) on error or after timeoutMs.
 */
export async function pingDb(timeoutMs = 3000, db: Db = getDb()): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  try {
    return await Promise.race([db.execute(sql`select 1`).then(() => true as const), timeout]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
