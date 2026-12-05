import { type AnyPgColumn, boolean, date, index, integer, pgEnum, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { MANAGERS, STAFF, configPolicies, hasRole, id, mine, or, tenantPolicies, timestamps } from "./_shared.ts";
import { discipline, tenant } from "./tenancy.ts";
import { program } from "./billing.ts";
import { person } from "./people.ts";

export const rankAudience = pgEnum("rank_audience", ["kids", "adult", "all"]);

/** An editable ladder per program: "Kids Muay Thai", "Adult Muay Thai". Any art fits. */
export const rankTrack = pgTable(
  "rank_track",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    disciplineId: uuid("discipline_id").notNull().references(() => discipline.id),
    programId: uuid("program_id").references(() => program.id),
    name: text("name").notNull(),
    audience: rankAudience("audience").notNull().default("all"),
    presetSource: text("preset_source"),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId), ...configPolicies("rank_track")],
).enableRLS();

/** Main levels have no parent; stripes, tips and degrees are child ranks. */
export const rank = pgTable(
  "rank",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    trackId: uuid("track_id").notNull().references(() => rankTrack.id, { onDelete: "cascade" }),
    parentRankId: uuid("parent_rank_id").references((): AnyPgColumn => rank.id),
    order: integer("order").notNull(),
    name: text("name").notNull(),
    color: text("color"),
    ...timestamps,
  },
  (t) => [index().on(t.trackId, t.order), ...configPolicies("rank")],
).enableRLS();

export const requirementType = pgEnum("requirement_type", [
  "min_days_in_rank",
  "min_classes",
  "min_age",
  "skill",
  "exam_score",
  "custom",
]);

export const rankRequirement = pgTable(
  "rank_requirement",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    rankId: uuid("rank_id").notNull().references(() => rank.id, { onDelete: "cascade" }),
    type: requirementType("type").notNull(),
    value: integer("value"),
    /** Hard rules block promotion; soft rules only warn. */
    isHard: boolean("is_hard").notNull().default(true),
    ...timestamps,
  },
  (t) => [index().on(t.rankId), ...configPolicies("rank_requirement")],
).enableRLS();

export const memberRank = pgTable(
  "member_rank",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    personId: uuid("person_id").notNull().references(() => person.id, { onDelete: "cascade" }),
    trackId: uuid("track_id").notNull().references(() => rankTrack.id),
    currentRankId: uuid("current_rank_id").notNull().references(() => rank.id),
    sinceDate: date("since_date").notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.personId), ...tenantPolicies("member_rank", { select: or(hasRole(STAFF), mine("person_id")), insert: hasRole(["owner", "admin", "coach"]), update: hasRole(["owner", "admin", "coach"]), delete: hasRole(MANAGERS) })],
).enableRLS();

/** Append-only. Corrections are new rows. */
export const promotionEvent = pgTable(
  "promotion_event",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    personId: uuid("person_id").notNull().references(() => person.id),
    fromRankId: uuid("from_rank_id").references(() => rank.id),
    toRankId: uuid("to_rank_id").notNull().references(() => rank.id),
    promotedOn: date("promoted_on").notNull(),
    promotedByPersonId: uuid("promoted_by_person_id").references(() => person.id),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [index().on(t.personId), ...tenantPolicies("promotion_event", { select: or(hasRole(STAFF), mine("person_id")), insert: hasRole(["owner", "admin", "coach"]), delete: hasRole(MANAGERS) })],
).enableRLS();
