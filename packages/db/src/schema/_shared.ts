import { sql } from "drizzle-orm";
import { pgPolicy, pgRole, timestamp, uuid } from "drizzle-orm/pg-core";
import { uuidv7 } from "../uuid.ts";

/** Runtime role. Created outside migrations (sql/00_roles.sql), so marked existing. */
export const appRole = pgRole("gymcrm_app").existing();

export const id = () => uuid("id").primaryKey().$defaultFn(uuidv7);

export const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** Current tenant, set per transaction by withTenant(). Null when unset, which matches no rows. */
export const currentTenant = sql`nullif(current_setting('app.tenant_id', true), '')::uuid`;

/**
 * Every tenant-owned table gets this one policy: rows are only visible and writable
 * when tenant_id matches the transaction's app.tenant_id.
 */
export const tenantIsolation = (table: string) =>
  pgPolicy(`${table}_tenant_isolation`, {
    as: "permissive",
    for: "all",
    to: appRole,
    using: sql`tenant_id = ${currentTenant}`,
    withCheck: sql`tenant_id = ${currentTenant}`,
  });
