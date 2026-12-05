import { sql } from "drizzle-orm";
import { bigint, index, integer, pgPolicy, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { appRole } from "./_shared.ts";
import { tenant } from "./tenancy.ts";

/**
 * Fixed-window request counters for auth and invite flows, shared by every
 * server instance (serverless memory limits don't work across instances).
 * Not tenant-scoped. The app role has no table grants: it goes through
 * app_rate_limit_hit() (migration 0005), so it can't reset its own counters.
 */
export const rateLimit = pgTable("rate_limit", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}).enableRLS();

/**
 * Background jobs (email now; billing and reconciliation next). A small
 * Postgres queue instead of a new service: jobs can be enqueued in the same
 * transaction as the change that needs them, so nothing is lost if the
 * request dies halfway, and SKIP LOCKED lets many workers share it.
 * Payloads are encrypted (they hold things like password reset links).
 * The app role reaches this table only through app_job_* functions (migration 0010).
 */
export const job = pgTable(
  "job",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    tenantId: uuid("tenant_id").references(() => tenant.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    payloadEnc: text("payload_enc").notNull(),
    status: text("status", { enum: ["queued", "running", "done", "dead"] }).notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(8),
    runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastError: text("last_error"),
    idempotencyKey: text("idempotency_key").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("job_ready_index").on(t.status, t.runAt),
    index().on(t.tenantId, t.status),
    // Belt and braces: no grants either. Only the app_job_* functions touch rows.
    pgPolicy("job_no_direct_access", { as: "restrictive", for: "all", to: appRole, using: sql`false`, withCheck: sql`false` }),
  ],
).enableRLS();
