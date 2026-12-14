// Money: the gym's Stripe connection, invoices, payments and refunds.
//
// Our tables are the ledger (what is owed and why); Stripe is the source of
// truth for whether money moved. Every Stripe object we create carries our ids
// in metadata and an idempotency key derived from our row id, webhooks apply
// state changes idempotently, and a nightly reconciliation compares the two.
// See docs/billing.md.
import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, pgEnum, pgPolicy, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { MANAGERS, OFFICE, appRole, hasRole, id, mine, or, tenantPolicies, timestamps } from "./_shared.ts";
import { tenant } from "./tenancy.ts";
import { person } from "./people.ts";
import { billingCustomer, membership, membershipPlan } from "./billing.ts";

/** The gym's own Stripe account (Connect). One per gym. Office reads (desk needs to know cards work); owner connects. */
export const paymentAccount = pgTable(
  "payment_account",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    /** "stripe" or "fake" (local demo). A row from another mode is treated as not connected. */
    provider: text("provider").notNull(),
    stripeAccountId: text("stripe_account_id").notNull(),
    chargesEnabled: boolean("charges_enabled").notNull().default(false),
    payoutsEnabled: boolean("payouts_enabled").notNull().default(false),
    detailsSubmitted: boolean("details_submitted").notNull().default(false),
    disabledReason: text("disabled_reason"),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    unique().on(t.tenantId),
    unique().on(t.stripeAccountId),
    check("payment_account_provider", sql`${t.provider} in ('stripe', 'fake')`),
    ...tenantPolicies("payment_account", { select: hasRole(OFFICE), insert: hasRole(["owner"]), update: hasRole(["owner"]), delete: hasRole(["owner"]) }),
  ],
).enableRLS();

export const invoiceKind = pgEnum("invoice_kind", ["membership", "sale"]);
export const invoiceStatus = pgEnum("invoice_status", ["open", "paid", "void"]);

/**
 * What someone owes. Autopay creates one per payer per bill date (the whole
 * family on one invoice); the front desk creates one per sale.
 * Open + attempt_count > 0 = past due.
 */
export const invoice = pgTable(
  "invoice",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    /** Per-gym receipt number: 1, 2, 3... */
    number: integer("number").notNull(),
    kind: invoiceKind("kind").notNull(),
    status: invoiceStatus("status").notNull().default("open"),
    /** The payer. Null for a walk-in cash sale. */
    personId: uuid("person_id").references(() => person.id),
    billingCustomerId: uuid("billing_customer_id").references(() => billingCustomer.id),
    currency: text("currency").notNull(),
    totalCents: integer("total_cents").notNull(),
    paidCents: integer("paid_cents").notNull().default(0),
    refundedCents: integer("refunded_cents").notNull().default(0),
    /** Bill date for autopay invoices (gym's local date). */
    billDate: date("bill_date"),
    /** Failed charge attempts so far. */
    attemptCount: integer("attempt_count").notNull().default(0),
    /** When autopay tries again. Null = no more automatic tries. */
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    pastDueSince: timestamp("past_due_since", { withTimezone: true }),
    lastFailure: text("last_failure"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdByUserId: text("created_by_user_id"),
    ...timestamps,
  },
  (t) => [
    unique().on(t.tenantId, t.number),
    index().on(t.tenantId, t.status, t.nextAttemptAt),
    index().on(t.personId),
    check("invoice_amounts_ok", sql`${t.totalCents} >= 0 and ${t.paidCents} >= 0 and ${t.refundedCents} between 0 and ${t.paidCents}`),
    ...tenantPolicies("invoice", { select: or(hasRole(OFFICE), mine("person_id")), insert: hasRole(OFFICE), update: hasRole(OFFICE) }),
  ],
).enableRLS();

/** Can see a row that hangs off an invoice they can see. Invoice RLS applies inside the subquery. */
const viaInvoice = sql.raw("invoice_id in (select id from invoice)");

export const invoiceLine = pgTable(
  "invoice_line",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    invoiceId: uuid("invoice_id").notNull().references(() => invoice.id),
    /** Who the line is for (a child on a parent's invoice). */
    personId: uuid("person_id").references(() => person.id),
    planId: uuid("plan_id").references(() => membershipPlan.id),
    membershipId: uuid("membership_id").references(() => membership.id),
    /** The membership period this line pays for. With membership_id, the double-billing guard. */
    periodStart: date("period_start"),
    periodEnd: date("period_end"),
    /** This sale started the membership (voiding the sale cancels it). */
    startsMembership: boolean("starts_membership").notNull().default(false),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull().default(1),
    unitCents: integer("unit_cents").notNull(),
    amountCents: integer("amount_cents").notNull(),
    ...timestamps,
  },
  (t) => [
    index().on(t.invoiceId),
    // Never bill the same membership for the same period twice, whatever the code does.
    uniqueIndex("invoice_line_membership_period").on(t.membershipId, t.periodStart).where(sql`membership_id is not null and period_start is not null`),
    check("invoice_line_amount_ok", sql`${t.quantity} > 0 and ${t.unitCents} >= 0 and ${t.amountCents} = ${t.quantity} * ${t.unitCents}`),
    ...tenantPolicies("invoice_line", { select: or(hasRole(OFFICE), viaInvoice), insert: hasRole(OFFICE), update: hasRole(OFFICE) }),
  ],
).enableRLS();

export const paymentMethod = pgEnum("payment_method", ["card", "cash"]);
export const paymentStatus = pgEnum("payment_status", ["pending", "succeeded", "failed"]);

/**
 * One try at collecting an invoice. Card payments map 1:1 to a Stripe
 * PaymentIntent, created with idempotency key "pay_<id>", so a retry after a
 * crash can never charge twice.
 */
export const payment = pgTable(
  "payment",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    invoiceId: uuid("invoice_id").notNull().references(() => invoice.id),
    method: paymentMethod("method").notNull(),
    status: paymentStatus("status").notNull().default("pending"),
    amountCents: integer("amount_cents").notNull(),
    refundedCents: integer("refunded_cents").notNull().default(0),
    /** autopay | desk | member | retry */
    source: text("source").notNull(),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    stripeChargeId: text("stripe_charge_id"),
    cardBrand: text("card_brand"),
    cardLast4: text("card_last4"),
    failureCode: text("failure_code"),
    failureMessage: text("failure_message"),
    succeededAt: timestamp("succeeded_at", { withTimezone: true }),
    failedAt: timestamp("failed_at", { withTimezone: true }),
    createdByUserId: text("created_by_user_id"),
    ...timestamps,
  },
  (t) => [
    index().on(t.invoiceId),
    index().on(t.tenantId, t.status, t.createdAt),
    unique().on(t.stripePaymentIntentId),
    check("payment_amount_ok", sql`${t.amountCents} > 0 and ${t.refundedCents} between 0 and ${t.amountCents}`),
    ...tenantPolicies("payment", { select: or(hasRole(OFFICE), viaInvoice), insert: hasRole(OFFICE), update: hasRole(OFFICE) }),
  ],
).enableRLS();

export const refundStatus = pgEnum("refund_status", ["pending", "succeeded", "failed"]);

export const refund = pgTable(
  "refund",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    paymentId: uuid("payment_id").notNull().references(() => payment.id),
    amountCents: integer("amount_cents").notNull(),
    status: refundStatus("status").notNull().default("pending"),
    reason: text("reason"),
    stripeRefundId: text("stripe_refund_id"),
    createdByUserId: text("created_by_user_id"),
    ...timestamps,
  },
  (t) => [
    index().on(t.paymentId),
    unique().on(t.stripeRefundId),
    check("refund_amount_ok", sql`${t.amountCents} > 0`),
    ...tenantPolicies("refund", { select: or(hasRole(OFFICE), sql.raw("payment_id in (select id from payment)")), insert: hasRole(MANAGERS), update: hasRole(MANAGERS) }),
  ],
).enableRLS();

/**
 * Stripe events we've received, so a redelivered event is applied once.
 * Platform-level plumbing: no app access, only app_stripe_event_* (migration 0018).
 */
export const stripeEvent = pgTable(
  "stripe_event",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    account: text("account"),
    tenantId: uuid("tenant_id").references(() => tenant.id, { onDelete: "cascade" }),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
  },
  (t) => [
    index().on(t.receivedAt),
    pgPolicy("stripe_event_no_direct_access", { as: "restrictive", for: "all", to: appRole, using: sql`false`, withCheck: sql`false` }),
  ],
).enableRLS();

/** Nightly check that our ledger matches Stripe. Owners and admins see the results. */
export const reconciliationRun = pgTable(
  "reconciliation_run",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull().references(() => tenant.id),
    checked: integer("checked").notNull(),
    fixed: integer("fixed").notNull(),
    /** Differences found: [{ kind, stripeId, paymentId, detail }]. */
    issues: jsonb("issues").$type<{ kind: string; stripeId?: string; paymentId?: string; detail: string }[]>().notNull().default([]),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId, t.createdAt), ...tenantPolicies("reconciliation_run", { select: hasRole(MANAGERS), insert: hasRole(MANAGERS) })],
).enableRLS();
