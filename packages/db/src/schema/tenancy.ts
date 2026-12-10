import { sql } from "drizzle-orm";
import { type AnyPgColumn, check, index, jsonb, pgEnum, pgPolicy, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { BUSINESS_TYPES, DISCIPLINE_FAMILIES, type GymSettings } from "../business-types.ts";
import { MANAGERS, OFFICE, appRole, configPolicies, hasRole, id, tenantPolicies, timestamps } from "./_shared.ts";
import { user } from "./auth.ts";
import { person } from "./people.ts";

/** Martial arts, fitness, golf... Drives wording and features (see business-types.ts). */
export const businessType = pgEnum("business_type", BUSINESS_TYPES);

export const tenant = pgTable(
  "tenant",
  {
    id: id(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    timezone: text("timezone").notNull().default("America/Los_Angeles"),
    currency: text("currency").notNull().default("USD"),
    stripeAccountId: text("stripe_account_id"),
    businessType: businessType("business_type").notNull().default("martial_arts"),
    /** Per-gym overrides on top of the business type: features, terms, announcement. */
    settings: jsonb("settings").$type<GymSettings>().notNull().default({}),
    ...timestamps,
  },
  (t) => [
    // Settings are validated in app code (settings.ts); the database still refuses
    // anything that isn't a JSON object or is unreasonably large.
    check("tenant_settings_shape", sql`jsonb_typeof(${t.settings}) = 'object' and pg_column_size(${t.settings}) <= 32768`),
    // Visible only to people who belong to this gym; only owners edit it.
    // New gyms are created through app_create_tenant() (migration 0000).
    pgPolicy("tenant_select", { for: "select", to: appRole, using: sql.raw("id = (select app_tenant()) and (select app_in_tenant())") }),
    pgPolicy("tenant_update", {
      for: "update",
      to: appRole,
      using: sql.raw("id = (select app_tenant()) and (select app_has_role(array['owner']))"),
      withCheck: sql.raw("id = (select app_tenant()) and (select app_has_role(array['owner']))"),
    }),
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
  (t) => [index().on(t.tenantId), ...configPolicies("location")],
).enableRLS();

/**
 * Roles a login holds at a gym. "Parent" is not a role: a member who is an adult
 * in a household automatically gets access to the kids in it.
 */
export const roleEnum = pgEnum("gym_role", ["owner", "admin", "front_desk", "coach", "member"]);
export type InviteRole = (typeof roleEnum.enumValues)[number];

/** Managers can grant roles, but only an owner can grant or remove the owner role. */
const roleGrant = sql.raw(
  "(select app_has_role(array['owner','admin'])) and (role <> 'owner' or (select app_has_role(array['owner'])))",
);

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
    unique().on(t.tenantId, t.userId, t.role).nullsNotDistinct(),
    index().on(t.userId),
    ...tenantPolicies("role_assignment", {
      select: sql.raw("(select app_has_role(array['owner','admin'])) or user_id = (select app_user())"),
      insert: roleGrant,
      update: roleGrant,
      delete: roleGrant,
    }),
  ],
).enableRLS();

/** Front desk may invite members; staff invites need a manager; owner invites need an owner. */
const inviteGrant = sql.raw(
  "(role = 'member' and (select app_has_role(array['owner','admin','front_desk']))) or " +
    "((select app_has_role(array['owner','admin'])) and (role <> 'owner' or (select app_has_role(array['owner']))))",
);

/**
 * A one-time link to join a gym with a role. Only a SHA-256 hash of the token is
 * stored, so a database leak doesn't leak usable invite links. Accepted through
 * app_accept_invite(), which also checks the signed-in email matches.
 */
export const invite = pgTable(
  "invite",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    email: text("email").notNull(),
    role: roleEnum("role").notNull(),
    /** Optional: link the new login to an existing person (e.g. a member added at the desk). */
    personId: uuid("person_id").references((): AnyPgColumn => person.id, { onDelete: "set null" }),
    tokenHash: text("token_hash").notNull().unique(),
    invitedByUserId: text("invited_by_user_id").references(() => user.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedByUserId: text("accepted_by_user_id").references(() => user.id, { onDelete: "set null" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index().on(t.tenantId),
    ...tenantPolicies("invite", { select: hasRole(OFFICE), insert: inviteGrant, update: inviteGrant, delete: hasRole(MANAGERS) }),
  ],
).enableRLS();

export const disciplineFamily = pgEnum("discipline_family", DISCIPLINE_FAMILIES);

/** Disciplines are rows, not tables: Muay Thai, BJJ, strength, golf... */
export const discipline = pgTable(
  "discipline",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    name: text("name").notNull(),
    family: disciplineFamily("family").notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId), ...configPolicies("discipline")],
).enableRLS();
