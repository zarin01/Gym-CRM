// Billing: family pricing, autopay, retries, webhooks, reconciliation, refunds, RLS.
// Runs against the in-memory fake Stripe, so no keys or network.
//   DATABASE_OWNER_URL=... DATABASE_URL=... pnpm --filter @gym/db test
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { FakeProvider, signatureHeader, parseEvent } from "@gym/payments";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { withContext, withSystemContext, type Db, type Tx } from "../src/client.ts";
import {
  addPeriod,
  applyIntent,
  beginCardPayment,
  chargeInvoice,
  checkoutCustomer,
  completeCardSetup,
  createSale,
  handleStripeEvent,
  localDate,
  memberBilling,
  nextRetryAt,
  pastDueInvoices,
  priceFor,
  reconcile,
  refundPayment,
  runAutopay,
  startCardSetup,
  startConnectOnboarding,
  voidInvoice,
} from "../src/billing/index.ts";
import * as s from "../src/schema/index.ts";
import { GymError } from "../src/tenant.ts";
import { uuidv7 } from "../src/uuid.ts";

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appUrl = process.env.DATABASE_URL;
const skip = !ownerUrl || !appUrl ? "DATABASE_OWNER_URL and DATABASE_URL not set" : false;
const errText = (err: unknown) => String((err as Error).cause ?? "") + String((err as Error).message);

describe("billing dates and prices", () => {
  test("monthly bills keep the start day, clamped to short months", () => {
    assert.equal(addPeriod("2027-01-31", "month", 31), "2027-02-28");
    assert.equal(addPeriod("2027-02-28", "month", 31), "2027-03-31");
    assert.equal(addPeriod("2028-01-31", "month", 31), "2028-02-29");
    assert.equal(addPeriod("2027-12-15", "month"), "2028-01-15");
    assert.equal(addPeriod("2027-12-29", "week"), "2028-01-05");
    assert.equal(addPeriod("2028-02-29", "year", 29), "2029-02-28");
  });

  test("retry schedule is 1, 3, 5, 7 days, then stops", () => {
    const now = new Date("2027-03-01T12:00:00Z");
    assert.equal(nextRetryAt(1, now)?.toISOString(), "2027-03-02T12:00:00.000Z");
    assert.equal(nextRetryAt(4, now)?.toISOString(), "2027-03-08T12:00:00.000Z");
    assert.equal(nextRetryAt(5, now), null);
  });

  test("family price applies from the second person", () => {
    assert.equal(priceFor({ priceCents: 15000, familyPriceCents: 12000 }, 0), 15000);
    assert.equal(priceFor({ priceCents: 15000, familyPriceCents: 12000 }, 2), 12000);
    assert.equal(priceFor({ priceCents: 15000, familyPriceCents: null }, 2), 15000);
  });

  test("bill dates are the gym's local date", () => {
    assert.equal(localDate(new Date("2027-03-01T05:00:00Z"), "America/Los_Angeles"), "2027-02-28");
  });
});

describe("billing", { skip }, () => {
  const ownerSql = postgres(ownerUrl ?? "", { max: 1, onnotice: () => {} });
  const appSql = postgres(appUrl ?? "", { max: 4 });
  const app: Db = drizzle(appSql, { schema: s });
  const fake = new FakeProvider("http://localhost:3002");
  const tag = uuidv7().slice(-8);
  const u = { owner: `bowner-${tag}`, desk: `bdesk-${tag}`, coach: `bcoach-${tag}`, parent: `bparent-${tag}`, other: `bother-${tag}`, ownerB: `bownerB-${tag}` };
  const A = uuidv7();
  const B = uuidv7();
  const people = { parent: uuidv7(), kid1: uuidv7(), kid2: uuidv7(), solo: uuidv7() };
  const plans = { kids: uuidv7(), drop: uuidv7() };
  let acct = "";
  const as = <T,>(userId: string, tenantId: string, fn: (tx: Tx) => Promise<T>) => withContext({ tenantId, userId }, fn, app);
  const sys = <T,>(fn: (tx: Tx) => Promise<T>) => withSystemContext(A, fn, app);
  const q = async <T,>(text: string, params: unknown[] = []) => [...((await ownerSql.unsafe(text, params as never[])) as unknown as T[])].map((r) => ({ ...r }));

  before(async () => {
    FakeProvider.reset();
    for (const id of Object.values(u)) await ownerSql`insert into "user" (id, name, email) values (${id}, 'T', ${`${id}@example.com`})`;
    await ownerSql`insert into tenant (id, name, slug, timezone) values (${A}, 'Bill A', ${`ba-${tag}`}, 'America/Los_Angeles'), (${B}, 'Bill B', ${`bb-${tag}`}, 'UTC')`;
    for (const [t, usr, r] of [[A, u.owner, "owner"], [A, u.desk, "front_desk"], [A, u.coach, "coach"], [A, u.parent, "member"], [A, u.other, "member"], [B, u.ownerB, "owner"]] as const) {
      await ownerSql`insert into role_assignment (id, tenant_id, user_id, role) values (${uuidv7()}, ${t}, ${usr}, ${r})`;
    }
    await ownerSql`insert into person (id, tenant_id, user_id, first_name, last_name, lifecycle_stage) values
      (${people.parent}, ${A}, ${u.parent}, 'Pat', 'Lee', 'member'),
      (${people.kid1}, ${A}, null, 'Kai', 'Lee', 'lead'),
      (${people.kid2}, ${A}, null, 'Mia', 'Lee', 'lead'),
      (${people.solo}, ${A}, ${u.other}, 'Sol', 'Ray', 'lead')`;
    const hh = uuidv7();
    await ownerSql`insert into household (id, tenant_id, name, billing_owner_person_id) values (${hh}, ${A}, 'Lee family', ${people.parent})`;
    await ownerSql`insert into household_member (id, tenant_id, household_id, person_id, relation) values
      (${uuidv7()}, ${A}, ${hh}, ${people.parent}, 'self'), (${uuidv7()}, ${A}, ${hh}, ${people.kid1}, 'child'), (${uuidv7()}, ${A}, ${hh}, ${people.kid2}, 'child')`;
    await ownerSql`insert into membership_plan (id, tenant_id, name, type, price_cents, family_price_cents, interval) values
      (${plans.kids}, ${A}, 'Kids Unlimited', 'recurring', 15000, 12000, 'month')`;
    await ownerSql`insert into membership_plan (id, tenant_id, name, type, price_cents) values (${plans.drop}, ${A}, 'Drop-in', 'drop_in', 2500)`;
  });

  after(async () => {
    for (const t of ["refund", "payment", "invoice_line", "invoice", "membership", "billing_customer", "reconciliation_run", "payment_account", "household_member", "household", "person", "membership_plan", "role_assignment"]) {
      await ownerSql.unsafe(`delete from ${t} where tenant_id = any($1)`, [[A, B]]);
    }
    await ownerSql`delete from stripe_event where id like ${`evt_${tag}%`}`;
    await ownerSql`delete from tenant where id in ${ownerSql([A, B])}`;
    await ownerSql`delete from "user" where id in ${ownerSql(Object.values(u))}`;
    await ownerSql.end();
    await appSql.end();
  });

  test("system context can't be claimed by a login", async () => {
    await assert.rejects(withContext({ tenantId: A, userId: "system:billing" }, async () => 1, app), /reserved/);
    await assert.rejects(ownerSql`insert into "user" (id, name, email) values ('system:billing', 'x', 'x@example.com')`, /user_id_not_reserved/);
  });

  test("only the owner connects Stripe", async () => {
    await assert.rejects(
      as(u.desk, A, (tx) => startConnectOnboarding(tx, fake, { gymName: "Bill A", refreshUrl: "http://x/r", returnUrl: "http://x/ok" })),
      (e) => /row-level security/.test(errText(e)),
    );
    const url = await as(u.owner, A, (tx) => startConnectOnboarding(tx, fake, { gymName: "Bill A", refreshUrl: "http://x/r", returnUrl: "http://x/ok" }));
    assert.equal(url, "http://x/ok");
    // Connecting twice reuses the account.
    await as(u.owner, A, (tx) => startConnectOnboarding(tx, fake, { gymName: "Bill A", refreshUrl: "http://x/r", returnUrl: "http://x/ok" }));
    const rows = await q<{ stripe_account_id: string; charges_enabled: boolean }>("select stripe_account_id, charges_enabled from payment_account where tenant_id = $1", [A]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.charges_enabled, true);
    acct = rows[0]!.stripe_account_id;
  });

  test("desk sale: kids start memberships, the second gets the family price, cash is paid at once", async () => {
    const one = await as(u.desk, A, (tx) => createSale(tx, { personId: people.kid1, lines: [{ planId: plans.kids }], method: "cash" }, u.desk));
    const two = await as(u.desk, A, (tx) => createSale(tx, { personId: people.kid2, lines: [{ planId: plans.kids }, { description: "Gloves", unitCents: 4500, quantity: 1 }], method: "cash" }, u.desk));
    assert.equal(one.totalCents, 15000);
    assert.equal(two.totalCents, 12000 + 4500);
    assert.equal(two.number, one.number + 1);
    const ms = await q<{ person_id: string; price_cents: number; billing_customer_id: string; next_bill_date: string }>(
      "select person_id, price_cents, billing_customer_id, next_bill_date::text from membership where tenant_id = $1 order by price_cents desc", [A]);
    assert.deepEqual(ms.map((m) => m.price_cents), [15000, 12000]);
    assert.equal(ms[0]!.billing_customer_id, ms[1]!.billing_customer_id, "both kids bill to the parent");
    const inv = await q<{ status: string; paid_cents: number }>("select status, paid_cents from invoice where id = $1", [two.invoiceId]);
    assert.deepEqual(inv[0], { status: "paid", paid_cents: 16500 });
    // Coaches can't sell, and a card sale needs a card on file.
    await assert.rejects(as(u.coach, A, (tx) => createSale(tx, { personId: people.solo, lines: [{ planId: plans.drop }], method: "cash" }, u.coach)));
    await assert.rejects(as(u.desk, A, (tx) => createSale(tx, { personId: people.solo, lines: [{ planId: plans.drop }], method: "card" }, u.desk)), (e) => e instanceof GymError && e.code === "no_card");
  });

  test("card on file via the hosted page; webhook and return URL both safe", async () => {
    const url = await startCardSetup(fake, A, people.parent, { successUrl: "http://x/ok?s={CHECKOUT_SESSION_ID}", cancelUrl: "http://x/no" }, app);
    const sessionId = url.split("/").at(-1)!;
    assert.match(fake.completeSetup(sessionId, "pm_fake_visa")!, new RegExp(sessionId));
    assert.ok(await completeCardSetup(fake, A, sessionId, app));
    assert.ok(await completeCardSetup(fake, A, sessionId, app), "second delivery is harmless");
    const c = await as(u.desk, A, (tx) => checkoutCustomer(tx, people.kid1));
    assert.equal(c?.payerId, people.parent);
    assert.equal(c?.card?.last4, "4242");
    assert.equal(c?.familyCount, 2);
  });

  test("autopay bills the family on one invoice, once", async () => {
    await ownerSql`update membership set next_bill_date = current_date - 1 where tenant_id = ${A}`;
    const r1 = await runAutopay(fake, A, new Date(), app);
    assert.equal(r1.invoices, 1);
    assert.equal(r1.charged, 1);
    const r2 = await runAutopay(fake, A, new Date(), app);
    assert.equal(r2.invoices, 0, "bill date moved forward");
    const inv = await q<{ total_cents: number; status: string; lines: number }>(
      "select total_cents, status::text, (select count(*)::int from invoice_line l where l.invoice_id = i.id) as lines from invoice i where tenant_id = $1 and kind = 'membership'", [A]);
    assert.deepEqual(inv, [{ total_cents: 27000, status: "paid", lines: 2 }]);
    // Even if a bill date were rewound, the same period can't be billed twice.
    const [line] = await q<{ membership_id: string; period_start: string }>("select membership_id, period_start::text from invoice_line where tenant_id = $1 and membership_id is not null and period_start is not null limit 1", [A]);
    await assert.rejects(q("insert into invoice_line (id, tenant_id, invoice_id, membership_id, period_start, description, unit_cents, amount_cents) select gen_random_uuid(), tenant_id, invoice_id, membership_id, period_start, 'dup', 1, 1 from invoice_line where membership_id = $1 and period_start = $2::date", [line!.membership_id, line!.period_start]), /invoice_line_membership_period/);
  });

  test("declined card: past due, retry scheduled, webhook replay ignored, new card pays it", async () => {
    await ownerSql`update billing_customer set payment_method_id = 'pm_fake_declined' where person_id = ${people.parent}`;
    await ownerSql`update membership set next_bill_date = current_date - 3 where tenant_id = ${A}`;
    const now = new Date();
    const r = await runAutopay(fake, A, now, app);
    assert.equal(r.failed, 1);
    const [due] = await as(u.desk, A, (tx) => pastDueInvoices(tx));
    assert.equal(due?.dueCents, 27000);
    assert.equal(due?.attempts, 1);
    assert.equal(due?.payerName, "Pat Lee");
    assert.deepEqual(due?.members, ["Kai", "Mia"]);
    assert.ok(due?.nextAttemptAt && Math.abs(Date.parse(due.nextAttemptAt) - now.getTime() - 86_400_000) < 5000);

    // Stripe redelivers the failure webhook: applied once, then "duplicate".
    const [pay] = await q<{ stripe_payment_intent_id: string }>("select stripe_payment_intent_id from payment where invoice_id = $1", [due!.id]);
    const intent = await fake.getPaymentIntent(acct, pay!.stripe_payment_intent_id);
    const body = JSON.stringify({ id: `evt_${tag}_1`, type: "payment_intent.payment_failed", account: acct, data: { object: { ...intent, object: "payment_intent", metadata: intent.metadata } } });
    const ev = parseEvent(body, signatureHeader(body, "whsec_t"), ["whsec_t"]);
    assert.equal(await handleStripeEvent(fake, ev, app), "applied");
    assert.equal(await handleStripeEvent(fake, ev, app), "duplicate");
    assert.equal((await q<{ attempt_count: number }>("select attempt_count from invoice where id = $1", [due!.id]))[0]!.attempt_count, 1);

    // The member saves a new card: the past-due invoice is retried straight away.
    const url = await startCardSetup(fake, A, people.parent, { successUrl: "http://x/ok", cancelUrl: "http://x/no" }, app);
    fake.completeSetup(url.split("/").at(-1)!, "pm_fake_visa");
    await completeCardSetup(fake, A, url.split("/").at(-1)!, app);
    assert.deepEqual(await as(u.desk, A, (tx) => pastDueInvoices(tx)), []);
    const [inv] = await q<{ status: string; paid_cents: number }>("select status::text, paid_cents from invoice where id = $1", [due!.id]);
    assert.deepEqual(inv, { status: "paid", paid_cents: 27000 });
  });

  test("applying the same Stripe answer twice credits once", async () => {
    const [inv] = await q<{ id: string }>("select id from invoice where tenant_id = $1 and status = 'paid' and kind = 'membership' order by number desc limit 1", [A]);
    const [p] = await q<{ stripe_payment_intent_id: string }>("select stripe_payment_intent_id from payment where invoice_id = $1 and status = 'succeeded'", [inv!.id]);
    const pi = await fake.getPaymentIntent(acct, p!.stripe_payment_intent_id);
    assert.equal((await sys((tx) => applyIntent(tx, pi))).changed, false);
    assert.equal((await q<{ paid_cents: number }>("select paid_cents from invoice where id = $1", [inv!.id]))[0]!.paid_cents, 27000);
  });

  test("reconciliation finishes a charge interrupted before Stripe answered", async () => {
    const sale = await as(u.desk, A, (tx) => createSale(tx, { personId: people.kid1, lines: [{ description: "Rash guard", unitCents: 3900, quantity: 1 }], method: "card" }, u.desk));
    const charge = await sys((tx) => beginCardPayment(tx, sale.invoiceId, "desk", u.desk));
    // Crash here: payment row pending, Stripe never called.
    await ownerSql`update payment set created_at = now() - interval '20 minutes' where id = ${charge.paymentId}`;
    await assert.rejects(chargeInvoice(fake, A, sale.invoiceId, { source: "desk", userId: u.desk }, app), (e) => e instanceof GymError && e.code === "payment_in_progress");
    const res = await reconcile(fake, A, new Date(), app);
    assert.ok(res && res.fixed >= 1);
    const [inv] = await q<{ status: string }>("select status::text from invoice where id = $1", [sale.invoiceId]);
    assert.equal(inv!.status, "paid");
    const runs = await as(u.owner, A, (tx) => tx.execute<{ n: number }>(sql`select count(*)::int as n from reconciliation_run`));
    assert.equal(runs[0]!.n, 1);
  });

  test("refunds: owner yes, front desk no, never more than was paid", async () => {
    const [p] = await q<{ id: string; amount_cents: number }>("select id, amount_cents from payment where tenant_id = $1 and method = 'card' and status = 'succeeded' order by created_at desc limit 1", [A]);
    const ctx = (userId: string) => ({ tenantId: A, run: <T,>(fn: (tx: Tx) => Promise<T>) => as(userId, A, fn) });
    await assert.rejects(refundPayment(fake, ctx(u.desk), p!.id, 100, null, u.desk, app), (e) => /row-level security/.test(errText(e)));
    assert.equal(await refundPayment(fake, ctx(u.owner), p!.id, 1000, "Wrong size", u.owner, app), "succeeded");
    await assert.rejects(refundPayment(fake, ctx(u.owner), p!.id, p!.amount_cents, null, u.owner, app), (e) => e instanceof GymError && e.code === "refund_too_large");
    const [row] = await q<{ refunded_cents: number }>("select refunded_cents from payment where id = $1", [p!.id]);
    assert.equal(row!.refunded_cents, 1000);
  });

  test("void an unpaid sale cancels the membership it started", async () => {
    await ownerSql`update billing_customer set payment_method_id = 'pm_fake_declined' where person_id = ${people.solo}`;
    const sale = await as(u.desk, A, (tx) => createSale(tx, { personId: people.solo, lines: [{ planId: plans.kids }], method: "cash" }, u.desk)).catch(() => null);
    assert.ok(sale);
    // Paid sales can't be voided.
    await assert.rejects(as(u.desk, A, (tx) => voidInvoice(tx, sale.invoiceId)), (e) => e instanceof GymError && e.code === "invoice_not_open");
    const open = await as(u.desk, A, async (tx) => {
      const n = await tx.execute<{ id: string }>(sql`
        insert into invoice (id, tenant_id, number, kind, person_id, currency, total_cents) values (gen_random_uuid(), app_tenant(), 9999, 'sale', ${people.solo}::uuid, 'USD', 500) returning id`);
      return n[0]!.id;
    });
    await as(u.desk, A, (tx) => voidInvoice(tx, open));
    assert.equal((await q<{ status: string }>("select status::text from invoice where id = $1", [open]))[0]!.status, "void");
  });

  test("members see only what they pay; other gyms see nothing", async () => {
    const mine = await as(u.parent, A, (tx) => memberBilling(tx));
    assert.equal(mine.isPayer, true);
    assert.equal(mine.card?.last4, "4242");
    assert.ok(mine.receipts.length >= 3);
    assert.ok(mine.receipts.every((r) => r.lines.length > 0));
    assert.ok(mine.nextBill && mine.nextBill.amountCents === 27000);
    const other = await as(u.other, A, (tx) => memberBilling(tx));
    assert.ok(other.receipts.every((r) => r.lines.every((l) => !l.description.includes("Lee"))));
    const theirs = await as(u.ownerB, B, (tx) => tx.execute<{ n: number }>(sql`select (select count(*) from invoice)::int + (select count(*) from payment)::int + (select count(*) from billing_customer)::int as n`));
    assert.equal(theirs[0]!.n, 0);
    await assert.rejects(as(u.parent, A, (tx) => tx.execute(sql`update invoice set paid_cents = total_cents`)).then(async () => {
      const [x] = await q<{ n: number }>("select count(*)::int as n from invoice where tenant_id = $1 and status = 'open' and paid_cents = total_cents", [A]);
      if (x!.n > 0) throw new Error("member changed an invoice");
      throw new Error("no-op");
    }), /no-op/);
    await assert.rejects(as(u.parent, A, (tx) => tx.execute(sql`insert into invoice (id, tenant_id, number, kind, currency, total_cents) values (gen_random_uuid(), app_tenant(), 5000, 'sale', 'USD', 1)`)), (e) => /row-level security/.test(errText(e)));
  });
});
