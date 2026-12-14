// Demo billing data for a seeded gym (fake payments only, never real Stripe):
// a connected demo account, family prices, cards on file, three months of
// paid receipts, a couple of past-due families, and a few desk sales.
// Additive: skipped if the gym already has a payment account.
import { sql } from "drizzle-orm";
import type { Db } from "../client.ts";
import { addDays, addPeriod, anchorDayOf, type Interval, localDate } from "./dates.ts";
import { ensureBillingCustomer, nextInvoiceNumber, payerFor, priceNewMembership } from "./ledger.ts";

type Row = { id: string; person_id: string; start_date: string; plan_id: string; plan_name: string; price_cents: number; family_price_cents: number | null; interval: Interval; first_name: string; last_name: string };

export async function seedBilling(db: Db, tenantId: string, now = new Date()): Promise<{ invoices: number; pastDue: number } | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true), set_config('app.user_id', 'system:billing', true)`);
    const [has] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from payment_account where tenant_id = ${tenantId}::uuid`);
    if (has!.n > 0) return null;
    const [t] = await tx.execute<{ slug: string; timezone: string; currency: string }>(sql`select slug, timezone, currency from tenant where id = ${tenantId}::uuid`);
    const today = localDate(now, t!.timezone);

    await tx.execute(sql`
      insert into payment_account (id, tenant_id, provider, stripe_account_id, charges_enabled, payouts_enabled, details_submitted, synced_at)
      values (gen_random_uuid(), ${tenantId}::uuid, 'fake', ${`acct_fake_seed_${t!.slug}`}, true, true, true, now())`);
    // Family price on kids plans: 20% off each additional child.
    await tx.execute(sql`
      update membership_plan set family_price_cents = round(price_cents * 0.8 / 100) * 100
      where tenant_id = ${tenantId}::uuid and type = 'recurring' and (name ilike '%kid%' or name ilike '%youth%' or name ilike '%family%')`);

    const ms = await tx.execute<Row>(sql`
      select m.id, m.person_id, m.start_date::text, mp.id as plan_id, mp.name as plan_name, mp.price_cents, mp.family_price_cents, mp.interval::text as interval, p.first_name, p.last_name
      from membership m join membership_plan mp on mp.id = m.plan_id join person p on p.id = m.person_id
      where m.tenant_id = ${tenantId}::uuid and m.status in ('active', 'on_hold', 'pending_cancel') and mp.type = 'recurring' and mp.interval is not null
      order by p.dob nulls first, m.start_date, m.id`);

    // Lock in prices (adults first, so kids get the family price) and set bill dates.
    const byCustomer = new Map<string, (Row & { price: number; next: string })[]>();
    for (const m of ms) {
      const cust = await ensureBillingCustomer(tx, await payerFor(tx, m.person_id));
      const price = await priceNewMembership(tx, { id: m.plan_id, priceCents: m.price_cents, familyPriceCents: m.family_price_cents }, cust.id);
      let next = m.start_date;
      while (next <= today) next = addPeriod(next, m.interval, anchorDayOf(m.start_date));
      await tx.execute(sql`update membership set price_cents = ${price}, billing_customer_id = ${cust.id}::uuid, next_bill_date = ${next}::date where id = ${m.id}::uuid`);
      byCustomer.set(cust.id, [...(byCustomer.get(cust.id) ?? []), { ...m, price, next }]);
    }

    // Cards: most payers have a working card, two have one that declines, one has none.
    const customers = [...byCustomer.keys()];
    const declined = new Set(customers.slice(2, 4));
    const noCard = new Set(customers.slice(4, 5));
    for (const [i, id] of customers.entries()) {
      if (noCard.has(id)) continue;
      const pm = declined.has(id) ? "pm_fake_declined" : "pm_fake_visa";
      await tx.execute(sql`
        update billing_customer set stripe_customer_id = ${`cus_fake_seed_${id.slice(-12)}`}, payment_method_id = ${pm}, card_brand = 'visa',
          card_last4 = ${pm === "pm_fake_visa" ? "4242" : "0341"}, card_exp_month = ${(i % 12) + 1}, card_exp_year = 2029
        where id = ${id}::uuid`);
    }

    let invoices = 0;
    let pastDue = 0;
    const at = (date: string) => `${date}T17:00:00Z`;
    for (const [custId, lines] of byCustomer) {
      const [payer] = await tx.execute<{ person_id: string }>(sql`select person_id from billing_customer where id = ${custId}::uuid`);
      // Three past periods per membership, newest last.
      const periods = [3, 2, 1].map((back) =>
        lines.map((l) => {
          let start = l.next;
          for (let k = 0; k < back; k++) start = previous(start, l.interval, anchorDayOf(l.start_date));
          return { ...l, start, end: addDays(addPeriod(start, l.interval, anchorDayOf(l.start_date)), -1) };
        }).filter((l) => l.start >= l.start_date),
      );
      for (const [k, group] of periods.entries()) {
        if (!group.length) continue;
        const billDate = group[0]!.start;
        const total = group.reduce((s, l) => s + l.price, 0);
        // Latest period: declined cards failed twice; the payer with no card was never charged.
        const failing = (declined.has(custId) || noCard.has(custId)) && k === 2;
        const failure = noCard.has(custId) ? "No card on file" : "Your card was declined.";
        const number = await nextInvoiceNumber(tx);
        const [inv] = await tx.execute<{ id: string }>(sql`
          insert into invoice (id, tenant_id, number, kind, status, person_id, billing_customer_id, currency, total_cents, paid_cents, bill_date,
                               attempt_count, next_attempt_at, past_due_since, last_failure, paid_at, created_at)
          values (gen_random_uuid(), ${tenantId}::uuid, ${number}, 'membership', ${failing ? "open" : "paid"}::invoice_status, ${payer!.person_id}::uuid, ${custId}::uuid,
                  ${t!.currency}, ${total}, ${failing ? 0 : total}, ${billDate}::date,
                  ${failing && !noCard.has(custId) ? 2 : 0}, ${failing && !noCard.has(custId) ? new Date(now.getTime() + 3 * 86_400_000).toISOString() : null}::timestamptz,
                  ${failing ? at(billDate) : null}::timestamptz, ${failing ? failure : null},
                  ${failing ? null : at(billDate)}::timestamptz, ${at(billDate)}::timestamptz)
          returning id`);
        for (const l of group) {
          await tx.execute(sql`
            insert into invoice_line (id, tenant_id, invoice_id, person_id, plan_id, membership_id, period_start, period_end, description, unit_cents, amount_cents, created_at)
            values (gen_random_uuid(), ${tenantId}::uuid, ${inv!.id}::uuid, ${l.person_id}::uuid, ${l.plan_id}::uuid, ${l.id}::uuid, ${l.start}::date, ${l.end}::date,
                    ${`${l.plan_name} · ${l.first_name} ${l.last_name}${l.price < l.price_cents ? " (family)" : ""}`}, ${l.price}, ${l.price}, ${at(billDate)}::timestamptz)`);
        }
        const tries = noCard.has(custId) ? 0 : failing ? 2 : 1;
        for (let a = 0; a < tries; a++) {
          await tx.execute(sql`
            insert into payment (id, tenant_id, invoice_id, method, status, amount_cents, source, stripe_payment_intent_id, card_brand, card_last4,
                                 failure_code, failure_message, succeeded_at, failed_at, created_at)
            values (gen_random_uuid(), ${tenantId}::uuid, ${inv!.id}::uuid, 'card', ${failing ? "failed" : "succeeded"}::payment_status, ${total}, ${a ? "retry" : "autopay"},
                    ${`pi_fake_seed_${inv!.id.slice(-12)}_${a}`}, 'visa', ${failing ? "0341" : "4242"},
                    ${failing ? "card_declined" : null}, ${failing ? "Your card was declined." : null},
                    ${failing ? null : at(billDate)}::timestamptz, ${failing ? at(addDays(billDate, a * 1)) : null}::timestamptz, ${at(addDays(billDate, a))}::timestamptz)`);
        }
        if (noCard.has(custId) && !failing) {
          await tx.execute(sql`
            insert into payment (id, tenant_id, invoice_id, method, status, amount_cents, source, succeeded_at, created_at)
            values (gen_random_uuid(), ${tenantId}::uuid, ${inv!.id}::uuid, 'cash', 'succeeded', ${total}, 'desk', ${at(billDate)}::timestamptz, ${at(billDate)}::timestamptz)`);
        }
        invoices++;
        if (failing) pastDue++;
      }
    }

    // Two memberships due today, so "Run billing now" has something to show.
    await tx.execute(sql`
      update membership set next_bill_date = ${today}::date
      where id in (select m.id from membership m where m.tenant_id = ${tenantId}::uuid and m.next_bill_date is not null
                   and m.billing_customer_id = any(string_to_array(${customers.slice(0, 2).join(",")}, ',')::uuid[]) and m.status = 'active' limit 2)
        and not exists (select 1 from invoice_line l where l.membership_id = membership.id and l.period_start = ${today}::date)`);

    // A few desk sales this month.
    const drop = (await tx.execute<{ id: string; name: string; price_cents: number }>(sql`
      select id, name, price_cents from membership_plan where tenant_id = ${tenantId}::uuid and type = 'drop_in' limit 1`))[0];
    for (const [i, item] of [drop ? { d: drop.name, c: drop.price_cents, plan: drop.id } : null, { d: "Hand wraps", c: 1200, plan: null }, { d: "Water", c: 300, plan: null }].entries()) {
      if (!item) continue;
      const day = addDays(today, -(i * 2 + 1));
      const number = await nextInvoiceNumber(tx);
      const [inv] = await tx.execute<{ id: string }>(sql`
        insert into invoice (id, tenant_id, number, kind, status, currency, total_cents, paid_cents, paid_at, created_at)
        values (gen_random_uuid(), ${tenantId}::uuid, ${number}, 'sale', 'paid', ${t!.currency}, ${item.c}, ${item.c}, ${at(day)}::timestamptz, ${at(day)}::timestamptz) returning id`);
      await tx.execute(sql`
        insert into invoice_line (id, tenant_id, invoice_id, plan_id, description, unit_cents, amount_cents)
        values (gen_random_uuid(), ${tenantId}::uuid, ${inv!.id}::uuid, ${item.plan}::uuid, ${item.d}, ${item.c}, ${item.c})`);
      await tx.execute(sql`
        insert into payment (id, tenant_id, invoice_id, method, status, amount_cents, source, succeeded_at, created_at)
        values (gen_random_uuid(), ${tenantId}::uuid, ${inv!.id}::uuid, 'cash', 'succeeded', ${item.c}, 'desk', ${at(day)}::timestamptz, ${at(day)}::timestamptz)`);
      invoices++;
    }
    return { invoices, pastDue };
  });
}

/** The bill date before `date` (inverse of addPeriod for the same anchor). */
function previous(date: string, interval: Interval, anchor: number): string {
  if (interval === "week") return addDays(date, -7);
  const [y, m] = date.split("-").map(Number) as [number, number];
  const py = interval === "year" ? y - 1 : m === 1 ? y - 1 : y;
  const pm = interval === "year" ? m : m === 1 ? 12 : m - 1;
  const dim = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  return `${py}-${String(pm).padStart(2, "0")}-${String(Math.min(anchor, dim)).padStart(2, "0")}`;
}

