import { boolean, index, numeric, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { MANAGERS, STAFF, configPolicies, hasRole, id, mine, or, tenantPolicies, timestamps } from "./_shared.ts";
import { discipline, tenant } from "./tenancy.ts";
import { person } from "./people.ts";

export const benchmarkUnit = pgEnum("benchmark_unit", ["kg", "lb", "reps", "seconds", "meters", "calories", "rounds", "points"]);

/**
 * A repeatable test a member tracks: Back Squat 1RM, 2k Row, Max Pull-ups.
 * The progress model for fitness gyms, the way rank_track is for martial arts.
 */
export const benchmark = pgTable(
  "benchmark",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    disciplineId: uuid("discipline_id").references(() => discipline.id),
    name: text("name").notNull(),
    unit: benchmarkUnit("unit").notNull(),
    /** False for timed efforts, where lower is better. */
    higherIsBetter: boolean("higher_is_better").notNull().default(true),
    category: text("category"),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId), ...configPolicies("benchmark", ["owner", "admin", "coach"])],
).enableRLS();

/** Members log their own results; coaches can log for anyone. */
export const benchmarkResult = pgTable(
  "benchmark_result",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    benchmarkId: uuid("benchmark_id").notNull().references(() => benchmark.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull().references(() => person.id, { onDelete: "cascade" }),
    /** Stored in the benchmark's unit. numeric keeps 102.5 kg exact. */
    value: numeric("value", { precision: 10, scale: 2 }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    note: text("note"),
    ...timestamps,
  },
  (t) => [
    index().on(t.tenantId, t.personId, t.benchmarkId),
    ...tenantPolicies("benchmark_result", {
      select: or(hasRole(STAFF), mine("person_id")),
      insert: or(hasRole(STAFF), mine("person_id")),
      update: or(hasRole(STAFF), mine("person_id")),
      delete: or(hasRole(MANAGERS), mine("person_id")),
    }),
  ],
).enableRLS();
