import { sql } from "drizzle-orm";
import { date, index, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { MANAGERS, OFFICE, STAFF, hasRole, id, mine, or, tenantPolicies, timestamps } from "./_shared.ts";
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
    /** Profile picture (front desk, rosters). Null shows a generated avatar. */
    photoUrl: text("photo_url"),
    dob: date("dob"),
    lifecycleStage: lifecycleStage("lifecycle_stage").notNull().default("lead"),
    homeLocationId: uuid("home_location_id").references(() => location.id),
    customFields: jsonb("custom_fields").$type<Record<string, unknown>>().notNull().default({}),
    /** Set when the gym erased this person's personal data (row kept for billing history). */
    erasedAt: timestamp("erased_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId, t.lifecycleStage), index().on(t.tenantId, t.email), unique().on(t.tenantId, t.userId), ...tenantPolicies("person", { select: or(hasRole(STAFF), mine("id")), insert: hasRole(OFFICE), update: hasRole(OFFICE), delete: hasRole(MANAGERS) })],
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
  (t) => [index().on(t.tenantId, t.at), ...tenantPolicies("person_stage_event", { select: hasRole(OFFICE), insert: hasRole(OFFICE) })],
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
  (t) => [index().on(t.tenantId), ...tenantPolicies("household", { select: or(hasRole(STAFF), sql.raw("id in (select unnest(app_my_household_ids()))")), insert: hasRole(OFFICE), update: hasRole(OFFICE), delete: hasRole(MANAGERS) })],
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
  (t) => [index().on(t.householdId), ...tenantPolicies("household_member", { select: or(hasRole(STAFF), sql.raw("household_id in (select unnest(app_my_household_ids()))")), insert: hasRole(OFFICE), update: hasRole(OFFICE), delete: hasRole(OFFICE) })],
).enableRLS();

/**
 * Sensitive details, kept apart from `person` and encrypted in the app before
 * they reach Postgres (see src/crypto.ts and src/sensitive.ts). The database,
 * its backups and the audit log only ever hold ciphertext. Columns ending in
 * _enc are redacted in the audit log.
 * Coaches can read (they need injuries and who to call); the member and their
 * household adults can read and edit their own.
 */
export const personSensitive = pgTable(
  "person_sensitive",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    personId: uuid("person_id").notNull().references(() => person.id, { onDelete: "cascade" }),
    medicalNotesEnc: text("medical_notes_enc"),
    emergencyContactsEnc: text("emergency_contacts_enc"),
    ...timestamps,
  },
  (t) => [unique().on(t.personId), index().on(t.tenantId), ...tenantPolicies("person_sensitive", { select: or(hasRole(STAFF), mine("person_id")), insert: or(hasRole(OFFICE), mine("person_id")), update: or(hasRole(OFFICE), mine("person_id")), delete: hasRole(MANAGERS) })],
).enableRLS();
