// Billing reads for the screens, plus front-desk sales. Run in the signed-in
// user's context: RLS decides what each role sees (members only their own).
import { sql } from "drizzle-orm";
import type { Tx } from "../client.ts";
import { GymError } from "../tenant.ts";
import { addPeriod, type Interval, localDate } from "./dates.ts";
import { ensureBillingCustomer, nextInvoiceNumber, payerFor, priceNewMembership, recordCashPayment } from "./ledger.ts";

export type Card = { brand: string; last4: string; expMonth: number | null; expYear: number | null };

export type PastDueInvoice = {
  id: string;
  number: number;
  payerId: string;
  payerName: string;
  payerPhoto: string | null;
  members: string[];
  dueCents: number;
  currency: string;
  attempts: number;
  lastFailure: string | null;
  pastDueSince: string;
  nextAttemptAt: string | null;
  card: Card | null;
};

/** Open invoices that failed or had no card, oldest first. The front desk's chase list. */
export async function pastDueInvoices(tx: Tx): Promise<PastDueInvoice[]> {
  const rows = await tx.execute<{
    id: string; number: number; person_id: string; payer: string; photo_url: string | null; members: string[] | null; due: number; currency: string;
    attempt_count: number; last_failure: string | null; past_due_since: string; next_attempt_at: string | null;
    card_brand: string | null; card_last4: string | null; card_exp_month: number | null; card_exp_year: number | null;
  }>(sql`
    select i.id, i.number, i.person_id, p.first_name || ' ' || p.last_name as payer, p.photo_url,
           (select array_agg(distinct lp.first_name order by lp.first_name) from invoice_line l join person lp on lp.id = l.person_id where l.invoice_id = i.id) as members,
           i.total_cents - i.paid_cents as due, i.currency, i.attempt_count, i.last_failure, i.past_due_since::text, i.next_attempt_at::text,
           bc.card_brand, bc.card_last4, bc.card_exp_month, bc.card_exp_year
    from invoice i
    join person p on p.id = i.person_id
    left join billing_customer bc on bc.id = i.billing_customer_id
    where i.status = 'open' and i.past_due_since is not null and i.total_cents > i.paid_cents
    order by i.past_due_since
    limit 200`);
  return rows.map((r) => ({
    id: r.id,
    number: r.number,
    payerId: r.person_id,
    payerName: r.payer,
    payerPhoto: r.photo_url,
    members: r.members ?? [],
    dueCents: r.due,
    currency: r.currency,
    attempts: r.attempt_count,
    lastFailure: r.last_failure,
    pastDueSince: new Date(r.past_due_since).toISOString(),
    nextAttemptAt: r.next_attempt_at ? new Date(r.next_attempt_at).toISOString() : null,
    card: r.card_last4 ? { brand: r.card_brand ?? "card", last4: r.card_last4, expMonth: r.card_exp_month, expYear: r.card_exp_year } : null,
  }));
}

export type PaymentRow = {
  id: string;
  invoiceId: string;
  invoiceNumber: number;
  at: string;
  payerName: string;
  description: string;
  method: "card" | "cash";
  status: "pending" | "succeeded" | "failed";
  amountCents: number;
  refundedCents: number;
  currency: string;
  card: string | null;
  failure: string | null;
  source: string;
};

export async function recentPayments(tx: Tx, limit = 50): Promise<PaymentRow[]> {
  const rows = await tx.execute<{
    id: string; invoice_id: string; number: number; created_at: string; payer: string | null; description: string | null; method: "card" | "cash";
    status: PaymentRow["status"]; amount_cents: number; refunded_cents: number; currency: string; card_brand: string | null; card_last4: string | null;
    failure_message: string | null; source: string;
  }>(sql`
    select pay.id, i.id as invoice_id, i.number, pay.created_at::text, p.first_name || ' ' || p.last_name as payer,
           (select string_agg(l.description, ', ' order by l.created_at) from invoice_line l where l.invoice_id = i.id) as description,
           pay.method::text, pay.status::text, pay.amount_cents, pay.refunded_cents, i.currency, pay.card_brand, pay.card_last4, pay.failure_message, pay.source
    from payment pay join invoice i on i.id = pay.invoice_id left join person p on p.id = i.person_id
    order by pay.created_at desc
    limit ${Math.min(Math.max(limit, 1), 200)}`);
  return rows.map((r) => ({
    id: r.id,
    invoiceId: r.invoice_id,
    invoiceNumber: r.number,
    at: new Date(r.created_at).toISOString(),
    payerName: r.payer ?? "Walk-in",
    description: r.description ?? "",
    method: r.method,
    status: r.status,
    amountCents: r.amount_cents,
    refundedCents: r.refunded_cents,
    currency: r.currency,
    card: r.card_last4 ? `${cap(r.card_brand ?? "card")} ${r.card_last4}` : null,
    failure: r.failure_message,
    source: r.source,
  }));
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export type BillingStats = { collectedThisMonthCents: number; pastDueCents: number; pastDueCount: number; upcomingCents: number; currency: string };

/** Header numbers for the billing page (owner/admin/front desk). */
export async function billingStats(tx: Tx, now = new Date()): Promise<BillingStats> {
  const [r] = await tx.execute<{ collected: number; past_due: number; past_due_n: number; upcoming: number; currency: string; timezone: string }>(sql`
    with t as (select currency, timezone from tenant where id = app_tenant())
    select
      (select coalesce(sum(pay.amount_cents - pay.refunded_cents), 0)::int from payment pay
        where pay.status = 'succeeded' and pay.succeeded_at >= date_trunc('month', ${now.toISOString()}::timestamptz at time zone (select timezone from t)) at time zone (select timezone from t)) as collected,
      (select coalesce(sum(total_cents - paid_cents), 0)::int from invoice where status = 'open' and past_due_since is not null) as past_due,
      (select count(*)::int from invoice where status = 'open' and past_due_since is not null) as past_due_n,
      (select coalesce(sum(coalesce(m.price_cents, mp.price_cents)), 0)::int from membership m join membership_plan mp on mp.id = m.plan_id
        where m.status in ('active', 'pending_cancel') and mp.type = 'recurring'
          and m.next_bill_date < ((${now.toISOString()}::timestamptz at time zone (select timezone from t))::date + 7)) as upcoming,
      (select currency from t) as currency, (select timezone from t) as timezone`);
  return { collectedThisMonthCents: r!.collected, pastDueCents: r!.past_due, pastDueCount: r!.past_due_n, upcomingCents: r!.upcoming, currency: r!.currency };
}

export type LastReconciliation = { at: string; checked: number; fixed: number; issues: { kind: string; detail: string; stripeId?: string; paymentId?: string }[] } | null;

export async function lastReconciliation(tx: Tx): Promise<LastReconciliation> {
  const [r] = await tx.execute<{ created_at: string; checked: number; fixed: number; issues: NonNullable<LastReconciliation>["issues"] }>(sql`
    select created_at::text, checked, fixed, issues from reconciliation_run order by created_at desc limit 1`);
  return r ? { at: new Date(r.created_at).toISOString(), checked: r.checked, fixed: r.fixed, issues: r.issues } : null;
}

// --- Plans -------------------------------------------------------------------------------

export type PlanRow = { id: string; name: string; type: string; interval: Interval | null; priceCents: number; familyPriceCents: number | null; credits: number | null; active: boolean; members: number };

export async function listBillingPlans(tx: Tx, opts: { activeOnly?: boolean } = {}): Promise<PlanRow[]> {
  const rows = await tx.execute<{ id: string; name: string; type: string; interval: Interval | null; price_cents: number; family_price_cents: number | null; credits: number | null; active: boolean; members: number }>(sql`
    select mp.id, mp.name, mp.type::text, mp.interval::text as interval, mp.price_cents, mp.family_price_cents, mp.credits, mp.active,
           (select count(*)::int from membership m where m.plan_id = mp.id and m.status in ('active', 'on_hold', 'pending_cancel')) as members
    from membership_plan mp
    where ${opts.activeOnly ? sql`mp.active` : sql`true`}
    order by mp.active desc, mp.type = 'recurring' desc, mp.price_cents desc, mp.name`);
  return rows.map((r) => ({ id: r.id, name: r.name, type: r.type, interval: r.interval, priceCents: r.price_cents, familyPriceCents: r.family_price_cents, credits: r.credits, active: r.active, members: r.members }));
}

/** Owners/admins (RLS). New prices apply to new memberships only; members keep the price they joined at. */
export async function updatePlanPricing(tx: Tx, planId: string, input: { priceCents: number; familyPriceCents: number | null; active: boolean }): Promise<void> {
  const ok = (n: number) => Number.isInteger(n) && n >= 0 && n <= 10_000_00;
  if (!ok(input.priceCents) || (input.familyPriceCents !== null && (!ok(input.familyPriceCents) || input.familyPriceCents > input.priceCents))) throw new GymError("invalid_price");
  const r = await tx.execute(sql`
    update membership_plan set price_cents = ${input.priceCents}, family_price_cents = ${input.familyPriceCents}, active = ${input.active}, updated_at = now()
    where id = ${planId}::uuid returning id`);
  if (!r.length) throw new GymError("forbidden");
}

// --- Front desk ---------------------------------------------------------------------------

export type CheckoutCustomer = {
  personId: string;
  name: string;
  payerId: string;
  payerName: string;
  card: Card | null;
  /** Recurring memberships the payer already pays for (family price applies to the next). */
  familyCount: number;
  pastDueCents: number;
};

export async function checkoutCustomer(tx: Tx, personId: string): Promise<CheckoutCustomer | null> {
  const [p] = await tx.execute<{ name: string }>(sql`select first_name || ' ' || last_name as name from person where id = ${personId}::uuid and erased_at is null`);
  if (!p) return null;
  const payerId = await payerFor(tx, personId);
  const [r] = await tx.execute<{ name: string; card_brand: string | null; card_last4: string | null; card_exp_month: number | null; card_exp_year: number | null; family: number; past_due: number }>(sql`
    select pp.first_name || ' ' || pp.last_name as name, bc.card_brand, bc.card_last4, bc.card_exp_month, bc.card_exp_year,
      (select count(*)::int from membership m join membership_plan mp on mp.id = m.plan_id
        where m.billing_customer_id = bc.id and mp.type = 'recurring' and m.status in ('active', 'on_hold', 'pending_cancel')) as family,
      (select coalesce(sum(total_cents - paid_cents), 0)::int from invoice i where i.billing_customer_id = bc.id and i.status = 'open' and i.past_due_since is not null) as past_due
    from person pp left join billing_customer bc on bc.person_id = pp.id
    where pp.id = ${payerId}::uuid`);
  return {
    personId,
    name: p.name,
    payerId,
    payerName: r!.name,
    card: r!.card_last4 ? { brand: r!.card_brand ?? "card", last4: r!.card_last4, expMonth: r!.card_exp_month, expYear: r!.card_exp_year } : null,
    familyCount: r!.family ?? 0,
    pastDueCents: r!.past_due ?? 0,
  };
}

export type SaleLine = { planId: string } | { description: string; unitCents: number; quantity: number };
export type SaleInput = { personId: string | null; lines: SaleLine[]; method: "card" | "cash" };
export type SaleCreated = { invoiceId: string; number: number; totalCents: number };

/**
 * A front-desk sale: one invoice, plan prices read from the database (never
 * from the browser), recurring plans start a membership whose first period
 * this sale pays for. Cash is recorded as paid here; card is charged by the
 * caller after commit (chargeInvoice), so a slow card never holds locks.
 */
export async function createSale(tx: Tx, input: SaleInput, userId: string, now = new Date()): Promise<SaleCreated> {
  if (!Array.isArray(input.lines) || input.lines.length === 0 || input.lines.length > 20) throw new GymError("empty_sale");
  const [t] = await tx.execute<{ currency: string; timezone: string }>(sql`select currency, timezone from tenant where id = app_tenant()`);
  const today = localDate(now, t!.timezone);
  const payer = input.personId ? await payerFor(tx, input.personId) : null;
  const customer = payer ? await ensureBillingCustomer(tx, payer) : null;
  const person = input.personId
    ? (await tx.execute<{ first_name: string; last_name: string }>(sql`select first_name, last_name from person where id = ${input.personId}::uuid and erased_at is null`))[0]
    : undefined;
  if (input.personId && !person) throw new GymError("not_found");

  type Out = { description: string; unitCents: number; quantity: number; planId?: string; membershipId?: string; periodStart?: string; periodEnd?: string; startsMembership?: boolean };
  const out: Out[] = [];
  for (const line of input.lines) {
    if ("planId" in line) {
      const [plan] = await tx.execute<{ id: string; name: string; type: string; interval: Interval | null; price_cents: number; family_price_cents: number | null; active: boolean }>(sql`
        select id, name, type::text, interval::text as interval, price_cents, family_price_cents, active from membership_plan where id = ${line.planId}::uuid`);
      if (!plan?.active) throw new GymError("plan_unavailable");
      // Memberships and class packs belong to someone; a drop-in can be a walk-in.
      if (plan.type !== "drop_in" && (!input.personId || !customer)) throw new GymError("person_required");
      if (plan.type === "recurring" && plan.interval && input.personId && customer) {
        const price = await priceNewMembership(tx, { id: plan.id, priceCents: plan.price_cents, familyPriceCents: plan.family_price_cents }, customer.id);
        const next = addPeriod(today, plan.interval);
        const [m] = await tx.execute<{ id: string }>(sql`
          insert into membership (id, tenant_id, person_id, plan_id, status, start_date, price_cents, billing_customer_id, next_bill_date)
          values (gen_random_uuid(), app_tenant(), ${input.personId}::uuid, ${plan.id}::uuid, 'active', ${today}::date, ${price}, ${customer.id}::uuid, ${next}::date)
          returning id`);
        await tx.execute(sql`update person set lifecycle_stage = 'member', updated_at = now() where id = ${input.personId}::uuid and lifecycle_stage <> 'member'`);
        out.push({
          description: `${plan.name} · ${person!.first_name} ${person!.last_name}${price < plan.price_cents ? " (family)" : ""}`,
          unitCents: price,
          quantity: 1,
          planId: plan.id,
          membershipId: m!.id,
          periodStart: today,
          periodEnd: next,
          startsMembership: true,
        });
      } else {
        out.push({ description: person ? `${plan.name} · ${person.first_name} ${person.last_name}` : plan.name, unitCents: plan.price_cents, quantity: 1, planId: plan.id });
      }
    } else {
      const d = String(line.description ?? "").trim().slice(0, 120);
      if (!d || !Number.isInteger(line.unitCents) || line.unitCents <= 0 || line.unitCents > 10_000_00 || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 99) {
        throw new GymError("invalid_line");
      }
      out.push({ description: d, unitCents: line.unitCents, quantity: line.quantity });
    }
  }
  const total = out.reduce((s, l) => s + l.unitCents * l.quantity, 0);
  if (total <= 0) throw new GymError("empty_sale");
  if (input.method === "card" && !customer?.payment_method_id) throw new GymError("no_card");

  const number = await nextInvoiceNumber(tx);
  const [inv] = await tx.execute<{ id: string }>(sql`
    insert into invoice (id, tenant_id, number, kind, status, person_id, billing_customer_id, currency, total_cents, created_by_user_id)
    values (gen_random_uuid(), app_tenant(), ${number}, 'sale', 'open', ${payer}::uuid, ${customer?.id ?? null}::uuid, ${t!.currency}, ${total}, ${userId})
    returning id`);
  for (const l of out) {
    await tx.execute(sql`
      insert into invoice_line (id, tenant_id, invoice_id, person_id, plan_id, membership_id, period_start, period_end, starts_membership, description, quantity, unit_cents, amount_cents)
      values (gen_random_uuid(), app_tenant(), ${inv!.id}::uuid, ${input.personId}::uuid, ${l.planId ?? null}::uuid, ${l.membershipId ?? null}::uuid,
              ${l.periodStart ?? null}::date, ${l.periodEnd ? sql`(${l.periodEnd}::date - 1)` : null}, ${l.startsMembership ?? false},
              ${l.description}, ${l.quantity}, ${l.unitCents}, ${l.unitCents * l.quantity})`);
  }
  if (input.method === "cash") await recordCashPayment(tx, inv!.id, userId);
  return { invoiceId: inv!.id, number, totalCents: total };
}

// --- Member app ----------------------------------------------------------------------------

export type MemberReceipt = {
  id: string;
  number: number;
  date: string;
  status: "open" | "paid" | "void";
  pastDue: boolean;
  totalCents: number;
  paidCents: number;
  refundedCents: number;
  currency: string;
  lines: { description: string; amountCents: number }[];
  paidWith: string | null;
};

export type MemberBilling = {
  isPayer: boolean;
  card: Card | null;
  pastDueCents: number;
  nextBill: { date: string; amountCents: number } | null;
  receipts: MemberReceipt[];
  currency: string;
};

/** Receipts, card and balance for the signed-in member (RLS: only invoices they pay). */
export async function memberBilling(tx: Tx): Promise<MemberBilling> {
  const [me] = await tx.execute<{ currency: string }>(sql`select currency from tenant where id = app_tenant()`);
  const cust = await tx.execute<{ id: string; card_brand: string | null; card_last4: string | null; card_exp_month: number | null; card_exp_year: number | null }>(sql`
    select bc.id, bc.card_brand, bc.card_last4, bc.card_exp_month, bc.card_exp_year from billing_customer bc
    join person p on p.id = bc.person_id where p.user_id = app_user() limit 1`);
  const c = cust[0];
  const invoices = await tx.execute<{ id: string; number: number; created_at: string; bill_date: string | null; status: MemberReceipt["status"]; past_due_since: string | null; total_cents: number; paid_cents: number; refunded_cents: number; currency: string; lines: { d: string; a: number }[]; paid_with: string | null }>(sql`
    select i.id, i.number, i.created_at::text, i.bill_date::text, i.status::text, i.past_due_since::text, i.total_cents, i.paid_cents, i.refunded_cents, i.currency,
           coalesce((select json_agg(json_build_object('d', l.description, 'a', l.amount_cents) order by l.created_at) from invoice_line l where l.invoice_id = i.id), '[]') as lines,
           (select case when pay.method = 'cash' then 'Cash' else initcap(coalesce(pay.card_brand, 'card')) || ' ' || coalesce(pay.card_last4, '') end
              from payment pay where pay.invoice_id = i.id and pay.status = 'succeeded' order by pay.succeeded_at desc limit 1) as paid_with
    from invoice i
    join person p on p.id = i.person_id
    where p.user_id = app_user() and i.status <> 'void'
    order by i.created_at desc
    limit 24`);
  const [next] = c
    ? await tx.execute<{ d: string; amount: number }>(sql`
        select m.next_bill_date::text as d, sum(coalesce(m.price_cents, mp.price_cents))::int as amount
        from membership m join membership_plan mp on mp.id = m.plan_id
        where m.billing_customer_id = ${c.id}::uuid and m.status in ('active', 'pending_cancel') and mp.type = 'recurring' and m.next_bill_date is not null
        group by m.next_bill_date order by m.next_bill_date limit 1`)
    : [];
  const receipts = invoices.map((i) => ({
    id: i.id,
    number: i.number,
    date: i.bill_date ?? i.created_at.slice(0, 10),
    status: i.status,
    pastDue: i.status === "open" && i.past_due_since !== null,
    totalCents: i.total_cents,
    paidCents: i.paid_cents,
    refundedCents: i.refunded_cents,
    currency: i.currency,
    lines: i.lines.map((l) => ({ description: l.d, amountCents: l.a })),
    paidWith: i.paid_with,
  }));
  return {
    isPayer: !!c,
    card: c?.card_last4 ? { brand: c.card_brand ?? "card", last4: c.card_last4, expMonth: c.card_exp_month, expYear: c.card_exp_year } : null,
    pastDueCents: receipts.filter((r) => r.pastDue).reduce((s, r) => s + r.totalCents - r.paidCents, 0),
    nextBill: next ? { date: next.d, amountCents: next.amount } : null,
    receipts,
    currency: me?.currency ?? "USD",
  };
}
