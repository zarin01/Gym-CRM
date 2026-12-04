import { sql } from "drizzle-orm";
import { pgEnum, pgPolicy, pgTable, text, unique, uuid, index } from "drizzle-orm/pg-core";
import { appRole, currentTenant, id, tenantIsolation, timestamps } from "./_shared.ts";
import { user } from "./auth.ts";

export const tenant = pgTable(
  "tenant",
  {
    id: id(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    timezone: text("timezone").notNull().default("America/Los_Angeles"),
    currency: text("currency").notNull().default("USD"),
    stripeAccountId: text("stripe_account_id"),
    ...timestamps,
  },
  () => [
    // A tenant can only see its own tenant row.
    pgPolicy("tenant_self", { for: "select", to: appRole, using: sql`id = ${currentTenant}` }),
  ],
).enableRLS();

export const location = pgTable(
  "location",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    name: text("name").notNull(),
    address: text("address"),
    timezone: text("timezone"),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId), tenantIsolation("location")],
).enableRLS();

export const roleEnum = pgEnum("staff_role", ["owner", "manager", "front_desk", "coach", "member"]);

/** Links a login (auth user) to a gym with a role. One login can hold roles at many gyms. */
export const roleAssignment = pgTable(
  "role_assignment",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    locationId: uuid("location_id").references(() => location.id),
    role: roleEnum("role").notNull(),
    ...timestamps,
  },
  (t) => [
    unique().on(t.tenantId, t.userId, t.locationId, t.role),
    index().on(t.userId),
    tenantIsolation("role_assignment"),
  ],
).enableRLS();

export const disciplineFamily = pgEnum("discipline_family", ["striking", "grappling", "mma", "movement"]);

/** Disciplines are rows, not tables: Muay Thai today, BJJ or parkour later. */
export const discipline = pgTable(
  "discipline",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    name: text("name").notNull(),
    family: disciplineFamily("family").notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId), tenantIsolation("discipline")],
).enableRLS();
