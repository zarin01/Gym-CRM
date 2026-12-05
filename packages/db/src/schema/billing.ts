import { date, index, integer, pgEnum, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { MANAGERS, OFFICE, configPolicies, hasRole, id, mine, or, tenantPolicies, timestamps } from "./_shared.ts";
import { discipline, location, tenant } from "./tenancy.ts";
import { household, person } from "./people.ts";

export const ageGroup = pgEnum("age_group", ["kids", "teens", "adults", "all"]);

/** Adult Muay Thai, Kids Boxing, Fight Team... */
export const program = pgTable(
  "program",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    disciplineId: uuid("discipline_id").notNull().references(() => discipline.id),
    locationId: uuid("location_id").references(() => location.id),
    name: text("name").notNull(),
    ageGroup: ageGroup("age_group").notNull().default("adults"),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId), ...configPolicies("program")],
).enableRLS();

export const planType = pgEnum("plan_type", ["recurring", "punch_card", "drop_in", "private"]);
export const planInterval = pgEnum("plan_interval", ["week", "month", "year"]);

export const membershipPlan = pgTable(
  "membership_plan",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    name: text("name").notNull(),
    type: planType("type").notNull(),
    /** Minor units (cents). Never floats for money. */
    priceCents: integer("price_cents").notNull(),
    interval: planInterval("interval"),
    credits: integer("credits"),
    publicDescription: text("public_description"),
    stripePriceId: text("stripe_price_id"),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId), ...configPolicies("membership_plan")],
).enableRLS();

export const membershipStatus = pgEnum("membership_status", ["active", "on_hold", "pending_cancel", "cancelled"]);

export const membership = pgTable(
  "membership",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    personId: uuid("person_id").notNull().references(() => person.id),
    planId: uuid("plan_id").notNull().references(() => membershipPlan.id),
    householdId: uuid("household_id").references(() => household.id),
    status: membershipStatus("status").notNull().default("active"),
    startDate: date("start_date").notNull(),
    cancelEffectiveAt: date("cancel_effective_at"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId, t.status), index().on(t.personId), ...tenantPolicies("membership", { select: or(hasRole(OFFICE), mine("person_id")), insert: hasRole(OFFICE), update: hasRole(OFFICE), delete: hasRole(MANAGERS) })],
).enableRLS();
