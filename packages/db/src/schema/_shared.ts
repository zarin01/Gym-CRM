import { type SQL, sql } from "drizzle-orm";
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

// ---------------------------------------------------------------------------
// Access rules, enforced by Postgres itself.
//
// Each request runs in a transaction where the server sets app.tenant_id and
// app.user_id (see withContext). The SQL helpers below (migration 0000) read
// those settings and the caller's role_assignment rows:
//   app_tenant()        current gym
//   app_in_tenant()     caller holds any role at this gym
//   app_has_role(arr)   caller holds one of these roles here
//   app_my_person_ids() caller's own person rows plus their kids (household)
// Wrapping calls in (select ...) lets Postgres run them once per query.
// ---------------------------------------------------------------------------

export type Role = "owner" | "admin" | "front_desk" | "coach" | "member";

export const STAFF: Role[] = ["owner", "admin", "front_desk", "coach"];
export const OFFICE: Role[] = ["owner", "admin", "front_desk"];
export const MANAGERS: Role[] = ["owner", "admin"];

export const hasRole = (roles: Role[]): SQL =>
  sql.raw(`(select app_has_role(array[${roles.map((r) => `'${r}'`).join(",")}]))`);
export const inTenant: SQL = sql.raw("(select app_in_tenant())");
export const mine = (column: string): SQL => sql.raw(`${column} in (select unnest(app_my_person_ids()))`);
export const or = (...parts: SQL[]): SQL => sql.join(parts.map((p) => sql`(${p})`), sql` or `);

type Rules = { select?: SQL; insert?: SQL; update?: SQL; delete?: SQL };

/**
 * Policies for a gym-owned table:
 *  - one RESTRICTIVE tenant check that every other policy is ANDed with, so no
 *    rule below can ever reach another gym's rows;
 *  - one PERMISSIVE policy per operation saying who may do it.
 * An operation with no rule is denied.
 */
export function tenantPolicies(table: string, rules: Rules) {
  const tenantCheck = sql.raw("tenant_id = (select app_tenant())");
  const out = [
    pgPolicy(`${table}_tenant`, { as: "restrictive", for: "all", to: appRole, using: tenantCheck, withCheck: tenantCheck }),
  ];
  if (rules.select) out.push(pgPolicy(`${table}_select`, { for: "select", to: appRole, using: rules.select }));
  if (rules.insert) out.push(pgPolicy(`${table}_insert`, { for: "insert", to: appRole, withCheck: rules.insert }));
  if (rules.update)
    out.push(pgPolicy(`${table}_update`, { for: "update", to: appRole, using: rules.update, withCheck: rules.update }));
  if (rules.delete) out.push(pgPolicy(`${table}_delete`, { for: "delete", to: appRole, using: rules.delete }));
  return out;
}

/** Gym setup tables (plans, programs, classes, rank ladders): anyone at the gym reads, managers write. */
export const configPolicies = (table: string, writers: Role[] = MANAGERS) =>
  tenantPolicies(table, { select: inTenant, insert: hasRole(writers), update: hasRole(writers), delete: hasRole(writers) });
