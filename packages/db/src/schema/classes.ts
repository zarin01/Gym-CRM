import { type AnyPgColumn, boolean, index, integer, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { MANAGERS, OFFICE, STAFF, configPolicies, hasRole, id, mine, or, tenantPolicies, timestamps } from "./_shared.ts";
import { discipline, location, tenant } from "./tenancy.ts";
import { program } from "./billing.ts";
import { person } from "./people.ts";
import { rank } from "./ranks.ts";

export const classType = pgTable(
  "class_type",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    disciplineId: uuid("discipline_id").notNull().references(() => discipline.id),
    programId: uuid("program_id").references(() => program.id),
    name: text("name").notNull(),
    capacity: integer("capacity"),
    isSparring: boolean("is_sparring").notNull().default(false),
    trialAllowed: boolean("trial_allowed").notNull().default(true),
    /** Lowest rank allowed to book (e.g. sparring from Green). Staff can still add anyone. */
    minRankId: uuid("min_rank_id").references((): AnyPgColumn => rank.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId), ...configPolicies("class_type")],
).enableRLS();

export const sessionStatus = pgEnum("session_status", ["scheduled", "cancelled", "completed"]);

export const classSession = pgTable(
  "class_session",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    classTypeId: uuid("class_type_id").notNull().references(() => classType.id),
    locationId: uuid("location_id").notNull().references(() => location.id),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    durationMin: integer("duration_min").notNull().default(60),
    status: sessionStatus("status").notNull().default("scheduled"),
    isPublic: boolean("is_public").notNull().default(true),
    /** Lead coach. Members see only the coach's display name (app_session_stats). */
    coachPersonId: uuid("coach_person_id").references(() => person.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId, t.startsAt), ...configPolicies("class_session", OFFICE)],
).enableRLS();

export const bookingStatus = pgEnum("booking_status", ["booked", "waitlisted", "cancelled", "no_show", "attended"]);

export const booking = pgTable(
  "booking",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    sessionId: uuid("session_id").notNull().references(() => classSession.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull().references(() => person.id),
    status: bookingStatus("status").notNull().default("booked"),
    isTrial: boolean("is_trial").notNull().default(false),
    ...timestamps,
  },
  (t) => [unique().on(t.sessionId, t.personId), index().on(t.tenantId, t.status), ...tenantPolicies("booking", { select: or(hasRole(STAFF), mine("person_id")), insert: or(hasRole(STAFF), mine("person_id")), update: or(hasRole(STAFF), mine("person_id")), delete: hasRole(OFFICE) })],
).enableRLS();

export const checkInMethod = pgEnum("check_in_method", ["kiosk", "qr", "coach", "app"]);

/** Feeds rank eligibility, punch-card credits and per-head coach pay. */
export const attendance = pgTable(
  "attendance",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    sessionId: uuid("session_id").notNull().references(() => classSession.id),
    personId: uuid("person_id").notNull().references(() => person.id),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }).notNull().defaultNow(),
    method: checkInMethod("method").notNull(),
    ...timestamps,
  },
  (t) => [unique().on(t.sessionId, t.personId), index().on(t.tenantId, t.personId), ...tenantPolicies("attendance", { select: or(hasRole(STAFF), mine("person_id")), insert: or(hasRole(STAFF), mine("person_id")), update: hasRole(OFFICE), delete: hasRole(OFFICE) })],
).enableRLS();

/**
 * A front iPad set up for member self check-in. The device holds a random
 * token in a cookie (only its SHA-256 is stored) instead of a staff login,
 * so members tapping it can't reach the desk or dashboard. Kiosk reads and
 * check-ins go through app_kiosk_* functions (migration 0015), which only
 * return first name, last initial and photo.
 */
export const kioskDevice = pgTable(
  "kiosk_device",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    createdByUserId: text("created_by_user_id"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId), ...tenantPolicies("kiosk_device", { select: hasRole(OFFICE), insert: hasRole(OFFICE), update: hasRole(OFFICE), delete: hasRole(MANAGERS) })],
).enableRLS();
