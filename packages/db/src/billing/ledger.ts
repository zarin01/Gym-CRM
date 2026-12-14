// The ledger: invoices, payments and refunds in our database. No network calls
// here: everything runs inside one transaction, so a change and its follow-up
// (invoice paid, retry scheduled) commit together or not at all.
//
// Functions take the caller's transaction. RLS decides who may run them: front
// desk, owner/admin, or the billing system principal (withSystemContext).
import type { PaymentIntentView, RefundView } from "@gym/payments";
import { sql } from "drizzle-orm";
import type { Tx } from "../client.ts";
import { GymError } from "../tenant.ts";
import { addDays, addPeriod, anchorDayOf, type Interval, nextRetryAt, priceFor } from "./dates.ts";

const one = async <T>(p: Promise<T[]>): Promise<T | undefined> => (await p)[0];

/** Next receipt number for this gym. Serialized per gym with a transaction lock. */
export async function nextInvoiceNumber(tx: Tx): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('invoice_number:' || app_tenant()::text))`);
  const r = await one(tx.execute<{ n: number }>(sql`select coalesce(max(number), 0)::int + 1 as n from invoice where tenant_id = app_tenant()`));
  return r!.n;
}

/** Who pays for this person: their household's billing adult, else themselves. */
export async function payerFor(tx: Tx, personId: string): Promise<string> {
  const r = await one(
    tx.execute<{ payer: string }>(sql`
      select coalesce(
        (select h.billing_owner_person_id from household_member hm join household h on h.id = hm.household_id
          where hm.person_id = ${personId}::uuid and h.billing_owner_person_id is not null
          order by hm.relation = 'child' desc limit 1),
        ${personId}::uuid) as payer`),
  );
  return r!.payer;
}

export type BillingCustomerRow = {
  id: string;
  person_id: string;
  stripe_customer_id: string | null;
  payment_method_id: string | null;
  card_brand: string | null;
  card_last4: string | null;
};

/** The payer's billing record, created on first use. */
export async function ensureBillingCustomer(tx: Tx, payerPersonId: string): Promise<BillingCustomerRow> {
  await tx.execute(sql`
    insert into billing_customer (id, tenant_id, person_id) values (gen_random_uuid(), app_tenant(), ${payerPersonId}::uuid)
    on conflict (tenant_id, person_id) do nothing`);
  const r = await one(
    tx.execute<BillingCustomerRow>(sql`
      select id, person_id, stripe_customer_id, payment_method_id, card_brand, card_last4
      from billing_customer where tenant_id = app_tenant() and person_id = ${payerPersonId}::uuid`),
  );
  if (!r) throw new GymError("forbidden");
  return r;
}

/** Price a new membership for this payer (family price if they already pay for someone). */
export async function priceNewMembership(tx: Tx, plan: { id: string; priceCents: number; familyPriceCents: number | null }, billingCustomerId: string): Promise<number> {
  const r = await one(
    tx.execute<{ n: number }>(sql`
      select count(*)::int as n from membership m join membership_plan mp on mp.id = m.plan_id
      where m.billing_customer_id = ${billingCustomerId}::uuid and mp.type = 'recurring' and m.status in ('active', 'on_hold', 'pending_cancel')`),
  );
  return priceFor(plan, r!.n);
}

// --- Autopay invoices ----------------------------------------------------------

type DueRow = {
  id: string;
  person_id: string;
  billing_customer_id: string | null;
  next_bill_date: string;
  start_date: string;
  status: string;
  cancel_effective_at: string | null;
  price: number;
  interval: Interval;
  plan_id: string;
  plan_name: string;
  first_name: string;
  last_name: string;
};

/**
 * Bill every recurring membership whose bill date has come (gym's local
 * `today`): one invoice per payer per date, the whole family on it. Advances
 * each membership's next bill date in the same transaction, and the unique
 * (membership, period) index makes double-billing impossible even if this
 * runs twice at once. Memberships ending before the bill date are closed
 * instead of billed. Returns the new invoice ids.
 */
export async function createAutopayInvoices(tx: Tx, today: string, now = new Date()): Promise<string[]> {
  const due = await tx.execute<DueRow>(sql`
    select m.id, m.person_id, m.billing_customer_id, m.next_bill_date::text, m.start_date::text, m.status::text,
           m.cancel_effective_at::text, coalesce(m.price_cents, mp.price_cents) as price, mp.interval::text as interval,
           mp.id as plan_id, mp.name as plan_name, p.first_name, p.last_name
    from membership m
    join membership_plan mp on mp.id = m.plan_id
    join person p on p.id = m.person_id
    where m.tenant_id = app_tenant() and m.next_bill_date <= ${today}::date
      and m.status in ('active', 'pending_cancel') and mp.type = 'recurring' and mp.interval is not null
    order by m.next_bill_date, m.id
    limit 500
    for update of m skip locked`);

  const groups = new Map<string, { customerId: string; billDate: string; lines: (DueRow & { periodEnd: string })[] }>();
  for (const m of due) {
    if (m.status === "pending_cancel" && m.cancel_effective_at && m.cancel_effective_at <= m.next_bill_date) {
      await tx.execute(sql`update membership set status = 'cancelled', next_bill_date = null, updated_at = now() where id = ${m.id}::uuid`);
      continue;
    }
    let customerId = m.billing_customer_id;
    if (!customerId) {
      customerId = (await ensureBillingCustomer(tx, await payerFor(tx, m.person_id))).id;
      await tx.execute(sql`update membership set billing_customer_id = ${customerId}::uuid where id = ${m.id}::uuid`);
    }
    const next = addPeriod(m.next_bill_date, m.interval, anchorDayOf(m.start_date));
    await tx.execute(sql`update membership set next_bill_date = ${next}::date, updated_at = now() where id = ${m.id}::uuid`);
    // Already billed for this period (e.g. a bill date was edited back): skip, don't fail the run.
    const billed = await one(tx.execute<{ id: string }>(sql`select id from invoice_line where membership_id = ${m.id}::uuid and period_start = ${m.next_bill_date}::date`));
    if (billed) continue;
    const key = `${customerId}|${m.next_bill_date}`;
    const g = groups.get(key) ?? { customerId, billDate: m.next_bill_date, lines: [] };
    g.lines.push({ ...m, periodEnd: addDays(next, -1) });
    groups.set(key, g);
  }

  const ids: string[] = [];
  for (const g of groups.values()) {
    const cust = await one(tx.execute<{ person_id: string; payment_method_id: string | null }>(sql`select person_id, payment_method_id from billing_customer where id = ${g.customerId}::uuid`));
    const total = g.lines.reduce((s, l) => s + l.price, 0);
    const number = await nextInvoiceNumber(tx);
    const hasCard = !!cust!.payment_method_id;
    const inv = await one(
      tx.execute<{ id: string }>(sql`
        insert into invoice (id, tenant_id, number, kind, status, person_id, billing_customer_id, currency, total_cents, bill_date,
                             next_attempt_at, past_due_since, last_failure, paid_at)
        values (gen_random_uuid(), app_tenant(), ${number}, 'membership', ${total === 0 ? "paid" : "open"}::invoice_status, ${cust!.person_id}::uuid, ${g.customerId}::uuid,
                (select currency from tenant where id = app_tenant()), ${total}, ${g.billDate}::date,
                ${total > 0 && hasCard ? now.toISOString() : null}::timestamptz,
                ${total > 0 && !hasCard ? now.toISOString() : null}::timestamptz,
                ${total > 0 && !hasCard ? "No card on file" : null},
                ${total === 0 ? now.toISOString() : null}::timestamptz)
        returning id`),
    );
    for (const l of g.lines) {
      await tx.execute(sql`
        insert into invoice_line (id, tenant_id, invoice_id, person_id, plan_id, membership_id, period_start, period_end, description, quantity, unit_cents, amount_cents)
        values (gen_random_uuid(), app_tenant(), ${inv!.id}::uuid, ${l.person_id}::uuid, ${l.plan_id}::uuid, ${l.id}::uuid, ${l.next_bill_date}::date, ${l.periodEnd}::date,
                ${`${l.plan_name} · ${l.first_name} ${l.last_name}`}, 1, ${l.price}, ${l.price})`);
    }
    ids.push(inv!.id);
  }
  return ids;
}

// --- Payments ---------------------------------------------------------------------

export type CardCharge = {
  paymentId: string;
  invoiceId: string;
  invoiceNumber: number;
  amountCents: number;
  currency: string;
  stripeCustomerId: string;
  paymentMethodId: string;
};

/**
 * Start a card payment for what's left on an invoice. Creates the payment row
 * first (status pending) so its id can be the Stripe idempotency key; the
 * caller commits, then calls Stripe, then applyIntent(). If we crash in
 * between, reconciliation re-sends the same request and Stripe returns the
 * same PaymentIntent instead of charging again.
 */
export async function beginCardPayment(tx: Tx, invoiceId: string, source: string, userId: string | null): Promise<CardCharge> {
  const inv = await one(
    tx.execute<{ id: string; number: number; status: string; total_cents: number; paid_cents: number; currency: string; billing_customer_id: string | null }>(sql`
      select id, number, status::text, total_cents, paid_cents, currency, billing_customer_id from invoice where id = ${invoiceId}::uuid for update`),
  );
  if (!inv) throw new GymError("not_found");
  if (inv.status !== "open") throw new GymError("invoice_not_open");
  const due = inv.total_cents - inv.paid_cents;
  if (due <= 0) throw new GymError("invoice_not_open");
  const pending = await one(tx.execute<{ id: string }>(sql`select id from payment where invoice_id = ${invoiceId}::uuid and status = 'pending' limit 1`));
  if (pending) throw new GymError("payment_in_progress");
  const cust = inv.billing_customer_id
    ? await one(tx.execute<{ stripe_customer_id: string | null; payment_method_id: string | null }>(sql`select stripe_customer_id, payment_method_id from billing_customer where id = ${inv.billing_customer_id}::uuid`))
    : undefined;
  if (!cust?.stripe_customer_id || !cust.payment_method_id) throw new GymError("no_card");
  const p = await one(
    tx.execute<{ id: string }>(sql`
      insert into payment (id, tenant_id, invoice_id, method, status, amount_cents, source, created_by_user_id)
      values (gen_random_uuid(), app_tenant(), ${invoiceId}::uuid, 'card', 'pending', ${due}, ${source}, ${userId})
      returning id`),
  );
  return { paymentId: p!.id, invoiceId, invoiceNumber: inv.number, amountCents: due, currency: inv.currency, stripeCustomerId: cust.stripe_customer_id, paymentMethodId: cust.payment_method_id };
}

/** Cash at the desk: recorded as paid at once. */
export async function recordCashPayment(tx: Tx, invoiceId: string, userId: string | null): Promise<string> {
  const inv = await one(tx.execute<{ status: string; total_cents: number; paid_cents: number }>(sql`select status::text, total_cents, paid_cents from invoice where id = ${invoiceId}::uuid for update`));
  if (!inv) throw new GymError("not_found");
  const due = inv.total_cents - inv.paid_cents;
  if (inv.status !== "open" || due <= 0) throw new GymError("invoice_not_open");
  const p = await one(
    tx.execute<{ id: string }>(sql`
      insert into payment (id, tenant_id, invoice_id, method, status, amount_cents, source, succeeded_at, created_by_user_id)
      values (gen_random_uuid(), app_tenant(), ${invoiceId}::uuid, 'cash', 'succeeded', ${due}, 'desk', now(), ${userId})
      returning id`),
  );
  await creditInvoice(tx, invoiceId, due);
  return p!.id;
}

async function creditInvoice(tx: Tx, invoiceId: string, cents: number) {
  await tx.execute(sql`
    update invoice set paid_cents = paid_cents + ${cents},
      status = case when paid_cents + ${cents} >= total_cents and status = 'open' then 'paid'::invoice_status else status end,
      paid_at = case when paid_cents + ${cents} >= total_cents then coalesce(paid_at, now()) else paid_at end,
      next_attempt_at = case when paid_cents + ${cents} >= total_cents then null else next_attempt_at end,
      past_due_since = case when paid_cents + ${cents} >= total_cents then null else past_due_since end,
      last_failure = case when paid_cents + ${cents} >= total_cents then null else last_failure end,
      updated_at = now()
    where id = ${invoiceId}::uuid`);
}

export type ApplyResult = { changed: boolean; outcome: "succeeded" | "failed" | "pending" | "unknown"; paymentId?: string; invoiceId?: string };

const FAILED = new Set(["requires_payment_method", "requires_action", "canceled"]);

/**
 * Apply what Stripe says about a PaymentIntent. Called from the charge call's
 * response, from webhooks and from reconciliation, in any order and any number
 * of times: transitions only move forward (pending → succeeded | failed, and
 * failed → succeeded if Stripe later says so), so repeats are no-ops.
 */
export async function applyIntent(tx: Tx, pi: PaymentIntentView, now = new Date()): Promise<ApplyResult> {
  const pid = pi.metadata.payment_id;
  const pay = await one(
    tx.execute<{ id: string; invoice_id: string; status: string; amount_cents: number; source: string; kind: string; attempt_count: number }>(sql`
      select p.id, p.invoice_id, p.status::text, p.amount_cents, p.source, i.kind::text, i.attempt_count
      from payment p join invoice i on i.id = p.invoice_id
      where ${pid && /^[0-9a-f-]{36}$/i.test(pid) ? sql`p.id = ${pid}::uuid` : sql`p.stripe_payment_intent_id = ${pi.id}`}
      for update of p, i`),
  );
  if (!pay) return { changed: false, outcome: "unknown" };
  const base = { paymentId: pay.id, invoiceId: pay.invoice_id };
  if (pay.status === "succeeded") return { ...base, changed: false, outcome: "succeeded" };

  if (pi.status === "succeeded") {
    await tx.execute(sql`
      update payment set status = 'succeeded', stripe_payment_intent_id = ${pi.id}, stripe_charge_id = ${pi.chargeId},
        card_brand = ${pi.card?.brand ?? null}, card_last4 = ${pi.card?.last4 ?? null}, succeeded_at = now(), updated_at = now()
      where id = ${pay.id}::uuid`);
    await creditInvoice(tx, pay.invoice_id, pay.amount_cents);
    return { ...base, changed: true, outcome: "succeeded" };
  }

  if (FAILED.has(pi.status)) {
    if (pay.status === "failed") return { ...base, changed: false, outcome: "failed" };
    const code = pi.failureCode ?? (pi.status === "requires_action" ? "authentication_required" : pi.status);
    const msg = pi.failureMessage ?? (pi.status === "requires_action" ? "The bank wants the member to confirm this payment." : "Payment failed.");
    await tx.execute(sql`
      update payment set status = 'failed', stripe_payment_intent_id = ${pi.id}, card_brand = ${pi.card?.brand ?? null}, card_last4 = ${pi.card?.last4 ?? null},
        failure_code = ${code}, failure_message = ${msg}, failed_at = now(), updated_at = now()
      where id = ${pay.id}::uuid`);
    await failInvoice(tx, pay.invoice_id, pay.kind, pay.attempt_count, msg, now);
    return { ...base, changed: true, outcome: "failed" };
  }

  // processing / requires_confirmation / requires_capture: still in flight.
  await tx.execute(sql`update payment set stripe_payment_intent_id = coalesce(stripe_payment_intent_id, ${pi.id}), updated_at = now() where id = ${pay.id}::uuid`);
  return { ...base, changed: false, outcome: "pending" };
}

/** A charge that never reached Stripe or was refused before a PaymentIntent existed. */
export async function failPayment(tx: Tx, paymentId: string, code: string, message: string, now = new Date()): Promise<boolean> {
  const pay = await one(
    tx.execute<{ invoice_id: string; status: string; kind: string; attempt_count: number }>(sql`
      select p.invoice_id, p.status::text, i.kind::text, i.attempt_count from payment p join invoice i on i.id = p.invoice_id
      where p.id = ${paymentId}::uuid for update of p, i`),
  );
  if (pay?.status !== "pending") return false;
  await tx.execute(sql`update payment set status = 'failed', failure_code = ${code}, failure_message = ${message}, failed_at = now(), updated_at = now() where id = ${paymentId}::uuid`);
  await failInvoice(tx, pay.invoice_id, pay.kind, pay.attempt_count, message, now);
  return true;
}

async function failInvoice(tx: Tx, invoiceId: string, kind: string, attempts: number, message: string, now: Date) {
  // Autopay retries on a schedule; a declined desk sale waits for staff.
  const retry = kind === "membership" ? nextRetryAt(attempts + 1, now) : null;
  await tx.execute(sql`
    update invoice set attempt_count = attempt_count + 1, past_due_since = coalesce(past_due_since, ${now.toISOString()}::timestamptz),
      last_failure = ${message}, next_attempt_at = ${retry?.toISOString() ?? null}::timestamptz, updated_at = now()
    where id = ${invoiceId}::uuid and status = 'open'`);
}

/** After a new card: retry this payer's past-due invoices now. Returns their ids. */
export async function retryNowForCustomer(tx: Tx, billingCustomerId: string, now = new Date()): Promise<string[]> {
  const rows = await tx.execute<{ id: string }>(sql`
    update invoice set next_attempt_at = ${now.toISOString()}::timestamptz, updated_at = now()
    where billing_customer_id = ${billingCustomerId}::uuid and status = 'open' and total_cents > paid_cents
    returning id`);
  return rows.map((r) => r.id);
}

/** Cancel an unpaid invoice. Memberships the sale started are cancelled with it. */
export async function voidInvoice(tx: Tx, invoiceId: string): Promise<void> {
  const inv = await one(tx.execute<{ status: string; paid_cents: number }>(sql`select status::text, paid_cents from invoice where id = ${invoiceId}::uuid for update`));
  if (!inv) throw new GymError("not_found");
  if (inv.status !== "open" || inv.paid_cents > 0) throw new GymError("invoice_not_open");
  const pending = await one(tx.execute<{ id: string }>(sql`select id from payment where invoice_id = ${invoiceId}::uuid and status = 'pending' limit 1`));
  if (pending) throw new GymError("payment_in_progress");
  await tx.execute(sql`update invoice set status = 'void', voided_at = now(), next_attempt_at = null, updated_at = now() where id = ${invoiceId}::uuid`);
  await tx.execute(sql`
    update membership set status = 'cancelled', next_bill_date = null, cancel_effective_at = current_date, updated_at = now()
    where id in (select membership_id from invoice_line where invoice_id = ${invoiceId}::uuid and starts_membership and membership_id is not null)`);
}

// --- Refunds ----------------------------------------------------------------------------

export type RefundStart = { refundId: string; method: "card" | "cash"; stripePaymentIntentId: string | null; amountCents: number };

/** Record a refund request. Card refunds then go to Stripe; cash refunds are done at once. Owners and admins only (RLS). */
export async function beginRefund(tx: Tx, paymentId: string, amountCents: number, reason: string | null, userId: string | null): Promise<RefundStart> {
  const pay = await one(
    tx.execute<{ status: string; method: "card" | "cash"; amount_cents: number; stripe_payment_intent_id: string | null; held: number }>(sql`
      select p.status::text, p.method::text, p.amount_cents, p.stripe_payment_intent_id,
             (select coalesce(sum(amount_cents), 0)::int from refund r where r.payment_id = p.id and r.status <> 'failed') as held
      from payment p where p.id = ${paymentId}::uuid for update`),
  );
  if (!pay) throw new GymError("not_found");
  if (pay.status !== "succeeded") throw new GymError("not_refundable");
  if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > pay.amount_cents - pay.held) throw new GymError("refund_too_large");
  const r = await one(
    tx.execute<{ id: string }>(sql`
      insert into refund (id, tenant_id, payment_id, amount_cents, status, reason, created_by_user_id)
      values (gen_random_uuid(), app_tenant(), ${paymentId}::uuid, ${amountCents}, 'pending', ${reason}, ${userId}) returning id`),
  );
  if (pay.method === "cash") await settleRefund(tx, r!.id, "succeeded", null);
  return { refundId: r!.id, method: pay.method, stripePaymentIntentId: pay.stripe_payment_intent_id, amountCents };
}

async function settleRefund(tx: Tx, refundId: string, status: "succeeded" | "failed", stripeRefundId: string | null): Promise<boolean> {
  const r = await one(
    tx.execute<{ status: string; payment_id: string; amount_cents: number }>(sql`select status::text, payment_id, amount_cents from refund where id = ${refundId}::uuid for update`),
  );
  if (r?.status !== "pending") {
    if (r && stripeRefundId) await tx.execute(sql`update refund set stripe_refund_id = coalesce(stripe_refund_id, ${stripeRefundId}) where id = ${refundId}::uuid`);
    return false;
  }
  await tx.execute(sql`update refund set status = ${status}::refund_status, stripe_refund_id = coalesce(stripe_refund_id, ${stripeRefundId}), updated_at = now() where id = ${refundId}::uuid`);
  if (status === "succeeded") {
    await tx.execute(sql`update payment set refunded_cents = refunded_cents + ${r.amount_cents}, updated_at = now() where id = ${r.payment_id}::uuid`);
    await tx.execute(sql`update invoice set refunded_cents = refunded_cents + ${r.amount_cents}, updated_at = now() where id = (select invoice_id from payment where id = ${r.payment_id}::uuid)`);
  }
  return true;
}

/** Apply what Stripe says about a refund (response, webhook or reconciliation). Idempotent. */
export async function applyRefund(tx: Tx, refund: RefundView): Promise<boolean> {
  const rid = refund.metadata.refund_id;
  const row = await one(
    tx.execute<{ id: string }>(sql`
      select id from refund where ${rid && /^[0-9a-f-]{36}$/i.test(rid) ? sql`id = ${rid}::uuid` : sql`stripe_refund_id = ${refund.id}`}`),
  );
  if (!row) return false;
  if (refund.status === "succeeded") return settleRefund(tx, row.id, "succeeded", refund.id);
  if (refund.status === "failed" || refund.status === "canceled") return settleRefund(tx, row.id, "failed", refund.id);
  await tx.execute(sql`update refund set stripe_refund_id = coalesce(stripe_refund_id, ${refund.id}) where id = ${row.id}::uuid`);
  return false;
}
