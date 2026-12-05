import { bigint, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { MANAGERS, hasRole, tenantPolicies } from "./_shared.ts";

/**
 * Who changed what, per gym. Append-only.
 *
 * Rows are written by Postgres triggers (migration 0003), not by app code, so a
 * forgotten log call can't skip it. The app role has no insert, update or delete
 * grant here, and a trigger blocks updates and deletes even for the owner role.
 *
 *  action      insert | update | delete, or an app event like "invite.email_queued"
 *  changes     insert/delete: the row; update: { column: [old, new] } for changed columns.
 *              Secrets (token hashes, Stripe ids) are stored as "[redacted]".
 *  actorUserId the signed-in login (app.user_id), or null for system jobs and migrations
 *  dbRole      the database login that made the change (gymcrm_app for the app)
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    // No foreign key: history must outlive the rows (and users) it describes.
    tenantId: uuid("tenant_id").notNull(),
    actorUserId: text("actor_user_id"),
    dbRole: text("db_role").notNull(),
    action: text("action").notNull(),
    tableName: text("table_name"),
    rowId: text("row_id"),
    changes: jsonb("changes").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.tenantId, t.createdAt.desc()),
    index().on(t.tenantId, t.tableName, t.rowId),
    // Owners and admins read their gym's history. No write policies: only triggers write.
    ...tenantPolicies("audit_log", { select: hasRole(MANAGERS) }),
  ],
).enableRLS();


