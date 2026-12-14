import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgEnum, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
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
    /**
     * Family pricing: what each additional person in the same household pays on
     * this plan (siblings, a spouse). Null = full price for everyone.
     */
    familyPriceCents: integer("family_price_cents"),
    publicDescription: text("public_description"),
    /** Archived plans stay on existing memberships but can't be sold. */
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    index().on(t.tenantId),
    check("membership_plan_price_ok", sql`${t.priceCents} >= 0 and (${t.familyPriceCents} is null or ${t.familyPriceCents} between 0 and ${t.priceCents})`),
    ...configPolicies("membership_plan"),
  ],
).enableRLS();

/**
 * Who pays, and the card on file. One per paying adult: a household's billing
 * adult pays for the whole family on one invoice. Card details are display
 * only (brand, last 4); the card itself lives in Stripe, on the gym's account.
 * Card fields are written by the server after Stripe confirms, never from a form.
 */
export const billingCustomer = pgTable(
  "billing_customer",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    personId: uuid("person_id").notNull().references(() => person.id),
    stripeCustomerId: text("stripe_customer_id"),
    paymentMethodId: text("payment_method_id"),
    cardBrand: text("card_brand"),
    cardLast4: text("card_last4"),
    cardExpMonth: integer("card_exp_month"),
    cardExpYear: integer("card_exp_year"),
    ...timestamps,
  },
  (t) => [
    unique().on(t.tenantId, t.personId),
    unique().on(t.stripeCustomerId),
    ...tenantPolicies("billing_customer", { select: or(hasRole(OFFICE), mine("person_id")), insert: hasRole(OFFICE), update: hasRole(OFFICE), delete: hasRole(MANAGERS) }),
  ],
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
    /**
     * Price locked in when the membership started (family price already
     * applied). Later plan price changes don't touch existing members.
     */
    priceCents: integer("price_cents"),
    /** Who pays: the household's billing adult, or the member. Set for recurring plans. */
    billingCustomerId: uuid("billing_customer_id").references(() => billingCustomer.id),
    /** Next autopay date for recurring plans, in the gym's time zone. */
    nextBillDate: date("next_bill_date"),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId, t.status), index().on(t.personId), index().on(t.tenantId, t.nextBillDate), ...tenantPolicies("membership", { select: or(hasRole(OFFICE), mine("person_id")), insert: hasRole(OFFICE), update: hasRole(OFFICE), delete: hasRole(MANAGERS) })],
).enableRLS();
