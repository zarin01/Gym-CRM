import { date, index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { id, tenantIsolation, timestamps } from "./_shared.ts";
import { location, tenant } from "./tenancy.ts";
import { user } from "./auth.ts";

export const lifecycleStage = pgEnum("lifecycle_stage", ["lead", "trial", "member", "former"]);

/** One record from lead to former member. Converting a lead never copies data. */
export const person = pgTable(
  "person",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email"),
    phone: text("phone"),
    dob: date("dob"),
    lifecycleStage: lifecycleStage("lifecycle_stage").notNull().default("lead"),
    homeLocationId: uuid("home_location_id").references(() => location.id),
    customFields: jsonb("custom_fields").$type<Record<string, unknown>>().notNull().default({}),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId, t.lifecycleStage), index().on(t.tenantId, t.email), tenantIsolation("person")],
).enableRLS();

/** Every stage change, timestamped. Powers the lead funnel report. */
export const personStageEvent = pgTable(
  "person_stage_event",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    personId: uuid("person_id").notNull().references(() => person.id, { onDelete: "cascade" }),
    fromStage: lifecycleStage("from_stage"),
    toStage: lifecycleStage("to_stage").notNull(),
    source: text("source"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.tenantId, t.at), tenantIsolation("person_stage_event")],
).enableRLS();

/** Family billing: one payer, many members. */
export const household = pgTable(
  "household",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    name: text("name").notNull(),
    billingOwnerPersonId: uuid("billing_owner_person_id").references(() => person.id),
    stripeCustomerId: text("stripe_customer_id"),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId), tenantIsolation("household")],
).enableRLS();

export const householdRelation = pgEnum("household_relation", ["self", "spouse", "child", "other"]);

export const householdMember = pgTable(
  "household_member",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    householdId: uuid("household_id").notNull().references(() => household.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull().references(() => person.id, { onDelete: "cascade" }),
    relation: householdRelation("relation").notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.householdId), tenantIsolation("household_member")],
).enableRLS();
