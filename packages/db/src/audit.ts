import { desc, lt, sql } from "drizzle-orm";
import type { Tx } from "./client.ts";
import { auditLog } from "./schema/audit.ts";

/**
 * Record an app event that isn't a row change, e.g. "invite.email_queued" or "people.exported".
 * Row inserts, updates and deletes are logged by Postgres triggers automatically.
 * The gym and user come from the transaction context (withContext), not from arguments.
 */
export async function recordEvent(
  tx: Tx,
  action: `${string}.${string}`,
  target: { table?: string; rowId?: string; meta?: Record<string, unknown> } = {},
): Promise<void> {
  await tx.execute(
    sql`select app_audit_event(${action}, ${target.table ?? null}, ${target.rowId ?? null}, ${target.meta ? JSON.stringify(target.meta) : null}::jsonb)`,
  );
}

export type AuditEntry = typeof auditLog.$inferSelect;

/** Newest first. RLS limits this to owners and admins of the current gym. */
export function auditTrail(tx: Tx, opts: { limit?: number; beforeId?: number } = {}): Promise<AuditEntry[]> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  return tx
    .select()
    .from(auditLog)
    .where(opts.beforeId ? lt(auditLog.id, opts.beforeId) : undefined)
    .orderBy(desc(auditLog.id))
    .limit(limit);
}
