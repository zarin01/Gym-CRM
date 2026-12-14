// Billing work that talks to Stripe. The pattern everywhere:
//   1. a short transaction records our intent (a pending payment row),
//   2. commit, then call Stripe with an idempotency key made from that row's id,
//   3. a second transaction applies the answer (applyIntent).
// Webhooks and the nightly reconciliation apply the same answers again; every
// step is idempotent, so the order and number of deliveries don't matter.
import { type PaymentIntentView, type PaymentProvider, ProviderError, type StripeEvent } from "@gym/payments";
import { sql } from "drizzle-orm";
import { getDb, withSystemContext, type Db, type Tx } from "../client.ts";
import { GymError } from "../tenant.ts";
import { localDate } from "./dates.ts";
import { type ApplyResult, applyIntent, applyRefund, beginCardPayment, beginRefund, createAutopayInvoices, ensureBillingCustomer, failPayment, retryNowForCustomer } from "./ledger.ts";

export type AccountRow = { id: string; provider: string; stripe_account_id: string; charges_enabled: boolean; payouts_enabled: boolean; details_submitted: boolean; disabled_reason: string | null };

/** The gym's payment account, if it's connected in the current provider's mode. */
export async function paymentAccount(tx: Tx, provider: PaymentProvider | null): Promise<AccountRow | null> {
  const [r] = await tx.execute<AccountRow>(sql`
    select id, provider, stripe_account_id, charges_enabled, payouts_enabled, details_submitted, disabled_reason
    from payment_account where tenant_id = app_tenant()`);
  return r && provider && r.provider === provider.mode ? r : null;
}

async function requireAccount(tx: Tx, provider: PaymentProvider): Promise<AccountRow> {
  const a = await paymentAccount(tx, provider);
  if (!a?.charges_enabled) throw new GymError("payments_not_ready");
  return a;
}

// --- Connect onboarding ---------------------------------------------------------------

/**
 * Owner connects the gym's Stripe account: create it once (idempotent per gym
 * and mode), then send the owner to Stripe's hosted onboarding. Runs in the
 * owner's own context; RLS lets only owners write payment_account.
 */
export async function startConnectOnboarding(
  tx: Tx,
  provider: PaymentProvider,
  input: { gymName: string; email?: string; refreshUrl: string; returnUrl: string },
): Promise<string> {
  const [t] = await tx.execute<{ id: string }>(sql`select app_tenant() as id`);
  const tenantId = t!.id;
  let acct = await paymentAccount(tx, provider);
  if (!acct) {
    const created = await provider.createAccount(
      { businessName: input.gymName, email: input.email, metadata: { tenant_id: tenantId } },
      `acct_${provider.mode}_${tenantId}`,
    );
    // A row from the other mode (demo vs Stripe) is replaced, never mixed.
    await tx.execute(sql`delete from payment_account where tenant_id = app_tenant()`);
    await tx.execute(sql`
      insert into payment_account (id, tenant_id, provider, stripe_account_id, charges_enabled, payouts_enabled, details_submitted, disabled_reason, synced_at)
      values (gen_random_uuid(), app_tenant(), ${provider.mode}, ${created.id}, ${created.chargesEnabled}, ${created.payoutsEnabled}, ${created.detailsSubmitted}, ${created.disabledReason}, now())`);
    acct = (await paymentAccount(tx, provider))!;
  }
  return provider.accountOnboardingUrl(acct.stripe_account_id, { refreshUrl: input.refreshUrl, returnUrl: input.returnUrl });
}

/** Refresh the gym's account status from Stripe (return from onboarding, account.updated). */
export async function syncAccount(tx: Tx, provider: PaymentProvider): Promise<AccountRow | null> {
  const acct = await paymentAccount(tx, provider);
  if (!acct) return null;
  const s = await provider.getAccount(acct.stripe_account_id);
  await tx.execute(sql`
    update payment_account set charges_enabled = ${s.chargesEnabled}, payouts_enabled = ${s.payoutsEnabled}, details_submitted = ${s.detailsSubmitted},
      disabled_reason = ${s.disabledReason}, synced_at = now(), updated_at = now()
    where id = ${acct.id}::uuid`);
  return paymentAccount(tx, provider);
}

// --- Cards on file --------------------------------------------------------------------

/**
 * Start Stripe's hosted "save a card" page for a payer. The caller must have
 * already checked that the signed-in user may do this (the payer themselves,
 * or front desk). Returns the URL to send the browser to.
 */
export async function startCardSetup(
  provider: PaymentProvider,
  tenantId: string,
  payerPersonId: string,
  urls: { successUrl: string; cancelUrl: string },
  db: Db = getDb(),
): Promise<string> {
  const prep = await withSystemContext(tenantId, async (tx) => {
    const acct = await requireAccount(tx, provider);
    const cust = await ensureBillingCustomer(tx, payerPersonId);
    const [p] = await tx.execute<{ name: string; email: string | null; currency: string }>(sql`
      select p.first_name || ' ' || p.last_name as name, p.email, t.currency from person p join tenant t on t.id = p.tenant_id where p.id = ${payerPersonId}::uuid`);
    return { acct, cust, person: p! };
  }, db);
  let stripeCustomerId = prep.cust.stripe_customer_id;
  if (!stripeCustomerId) {
    const c = await provider.createCustomer(
      prep.acct.stripe_account_id,
      { name: prep.person.name, email: prep.person.email, metadata: { tenant_id: tenantId, billing_customer_id: prep.cust.id } },
      `cus_${prep.cust.id}`,
    );
    stripeCustomerId = c.id;
    await withSystemContext(tenantId, (tx) => tx.execute(sql`update billing_customer set stripe_customer_id = ${c.id}, updated_at = now() where id = ${prep.cust.id}::uuid and stripe_customer_id is null`), db);
  }
  const s = await provider.createSetupSession(prep.acct.stripe_account_id, {
    customerId: stripeCustomerId,
    currency: prep.person.currency,
    successUrl: urls.successUrl,
    cancelUrl: urls.cancelUrl,
    metadata: { tenant_id: tenantId, billing_customer_id: prep.cust.id },
  });
  if (!s.url) throw new Error("Stripe returned no setup URL");
  return s.url;
}

/**
 * Save the card from a finished setup page (return URL or webhook, whichever
 * comes first; both are safe), then retry anything this payer owes.
 * Returns the billing customer id, or null if the session isn't ours/complete.
 */
export async function completeCardSetup(provider: PaymentProvider, tenantId: string, sessionId: string, db: Db = getDb()): Promise<string | null> {
  const acct = await withSystemContext(tenantId, (tx) => requireAccount(tx, provider), db);
  const s = await provider.getSetupSession(acct.stripe_account_id, sessionId);
  if (s.status !== "complete" || !s.paymentMethodId || s.metadata.tenant_id !== tenantId) return null;
  const customerId = s.metadata.billing_customer_id;
  if (!customerId || !/^[0-9a-f-]{36}$/i.test(customerId)) return null;
  const retry = await withSystemContext(tenantId, async (tx) => {
    const updated = await tx.execute<{ id: string }>(sql`
      update billing_customer set payment_method_id = ${s.paymentMethodId}, card_brand = ${s.card?.brand ?? null}, card_last4 = ${s.card?.last4 ?? null},
        card_exp_month = ${s.card?.expMonth ?? null}, card_exp_year = ${s.card?.expYear ?? null}, updated_at = now()
      where id = ${customerId}::uuid and stripe_customer_id = ${s.customerId}
        and payment_method_id is distinct from ${s.paymentMethodId}
      returning id`);
    return updated.length ? retryNowForCustomer(tx, customerId) : [];
  }, db);
  for (const invoiceId of retry) await chargeInvoice(provider, tenantId, invoiceId, { source: "retry", userId: null }, db).catch(() => {});
  return customerId;
}

// --- Charging ----------------------------------------------------------------------------

export type ChargeResult = ApplyResult & { message?: string };

/**
 * Charge the card on file for what's left on an invoice. Safe to call twice:
 * a second call while one is in flight is refused (payment_in_progress).
 */
export async function chargeInvoice(
  provider: PaymentProvider,
  tenantId: string,
  invoiceId: string,
  opts: { source: "autopay" | "retry" | "desk" | "member"; userId: string | null },
  db: Db = getDb(),
): Promise<ChargeResult> {
  const { acct, charge } = await withSystemContext(tenantId, async (tx) => {
    const acct = await requireAccount(tx, provider);
    return { acct, charge: await beginCardPayment(tx, invoiceId, opts.source, opts.userId) };
  }, db);

  let pi: PaymentIntentView;
  try {
    pi = await provider.createPaymentIntent(
      acct.stripe_account_id,
      {
        amount: charge.amountCents,
        currency: charge.currency,
        customerId: charge.stripeCustomerId,
        paymentMethodId: charge.paymentMethodId,
        offSession: opts.source === "autopay" || opts.source === "retry",
        description: `Receipt #${charge.invoiceNumber}`,
        metadata: { tenant_id: tenantId, invoice_id: invoiceId, payment_id: charge.paymentId },
      },
      `pay_${charge.paymentId}`,
    );
  } catch (e) {
    // Network or Stripe outage: leave it pending; reconciliation re-sends the same request.
    if (e instanceof ProviderError && e.retryable) return { changed: false, outcome: "pending", paymentId: charge.paymentId, invoiceId, message: "Stripe didn't answer. We'll check again shortly." };
    const msg = e instanceof Error ? e.message : String(e);
    await withSystemContext(tenantId, (tx) => failPayment(tx, charge.paymentId, e instanceof ProviderError ? (e.code ?? "stripe_error") : "error", msg), db);
    return { changed: true, outcome: "failed", paymentId: charge.paymentId, invoiceId, message: msg };
  }
  const r = await withSystemContext(tenantId, (tx) => applyIntent(tx, pi), db);
  return { ...r, message: pi.failureMessage ?? undefined };
}

export type AutopayResult = { invoices: number; charged: number; failed: number; pending: number };

/** One gym's autopay pass: bill what's due today, then charge new invoices and due retries. */
export async function runAutopay(provider: PaymentProvider, tenantId: string, now = new Date(), db: Db = getDb()): Promise<AutopayResult> {
  const due = await withSystemContext(tenantId, async (tx) => {
    if (!(await paymentAccount(tx, provider))?.charges_enabled) return null;
    const [t] = await tx.execute<{ timezone: string }>(sql`select timezone from tenant where id = app_tenant()`);
    const created = await createAutopayInvoices(tx, localDate(now, t!.timezone), now);
    const ready = await tx.execute<{ id: string; attempt_count: number }>(sql`
      select id, attempt_count from invoice
      where tenant_id = app_tenant() and status = 'open' and next_attempt_at <= ${now.toISOString()}::timestamptz and total_cents > paid_cents
        and not exists (select 1 from payment p where p.invoice_id = invoice.id and p.status = 'pending')
      order by next_attempt_at limit 100`);
    return { created: created.length, ready };
  }, db);
  const out: AutopayResult = { invoices: due?.created ?? 0, charged: 0, failed: 0, pending: 0 };
  for (const inv of due?.ready ?? []) {
    try {
      const r = await chargeInvoice(provider, tenantId, inv.id, { source: inv.attempt_count > 0 ? "retry" : "autopay", userId: null }, db);
      if (r.outcome === "succeeded") out.charged++;
      else if (r.outcome === "failed") out.failed++;
      else out.pending++;
    } catch (e) {
      // no_card etc.: the invoice stays on the past-due list.
      if (e instanceof GymError) {
        await withSystemContext(tenantId, (tx) =>
          tx.execute(sql`update invoice set next_attempt_at = null, past_due_since = coalesce(past_due_since, now()),
                         last_failure = ${e.code === "no_card" ? "No card on file" : e.code}, updated_at = now()
                         where id = ${inv.id}::uuid and status = 'open'`), db);
        out.failed++;
      } else throw e;
    }
  }
  return out;
}

// --- Refunds ------------------------------------------------------------------------------

/** Refund part or all of a payment. The caller runs this in an owner/admin context (RLS on refund). */
export async function refundPayment(
  provider: PaymentProvider | null,
  ctx: { run: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>; tenantId: string },
  paymentId: string,
  amountCents: number,
  reason: string | null,
  userId: string,
  db: Db = getDb(),
): Promise<"succeeded" | "pending" | "failed"> {
  const start = await ctx.run((tx) => beginRefund(tx, paymentId, amountCents, reason, userId));
  if (start.method === "cash") return "succeeded";
  if (!provider || !start.stripePaymentIntentId) throw new GymError("payments_not_ready");
  const acct = await withSystemContext(ctx.tenantId, (tx) => requireAccount(tx, provider), db);
  const r = await provider.createRefund(
    acct.stripe_account_id,
    { paymentIntentId: start.stripePaymentIntentId, amount: start.amountCents, metadata: { tenant_id: ctx.tenantId, refund_id: start.refundId } },
    `refund_${start.refundId}`,
  );
  await withSystemContext(ctx.tenantId, (tx) => applyRefund(tx, { ...r, metadata: { ...r.metadata, refund_id: start.refundId } }), db);
  return r.status === "succeeded" ? "succeeded" : r.status === "failed" || r.status === "canceled" ? "failed" : "pending";
}

// --- Reconciliation -------------------------------------------------------------------------

export type ReconcileResult = { checked: number; fixed: number; issues: { kind: string; stripeId?: string; paymentId?: string; detail: string }[] };

/**
 * Nightly: compare the last 3 days of Stripe PaymentIntents with our payments.
 *  - Stripe knows an outcome we missed (lost webhook, crash): apply it.
 *  - A payment of ours is still pending: re-send the identical request
 *    (same idempotency key) to learn its fate, or fail it after 23 hours
 *    (Stripe forgets idempotency keys after 24).
 *  - A succeeded card payment Stripe doesn't have, or a charge made outside
 *    the app: report it for a human.
 */
export async function reconcile(provider: PaymentProvider, tenantId: string, now = new Date(), db: Db = getDb()): Promise<ReconcileResult | null> {
  const acct = await withSystemContext(tenantId, (tx) => paymentAccount(tx, provider), db);
  if (!acct) return null;
  const since = Math.floor(now.getTime() / 1000) - 3 * 86_400;
  const intents = await provider.listPaymentIntents(acct.stripe_account_id, since);
  const res: ReconcileResult = { checked: intents.length, fixed: 0, issues: [] };

  for (const pi of intents) {
    if (pi.metadata.tenant_id !== tenantId || !pi.metadata.payment_id) {
      if (pi.status === "succeeded") res.issues.push({ kind: "outside_app", stripeId: pi.id, detail: `Charge of ${pi.amount} ${pi.currency} made outside the app` });
      continue;
    }
    const r = await withSystemContext(tenantId, (tx) => applyIntent(tx, pi, now), db);
    if (r.changed) res.fixed++;
    if (r.outcome === "unknown") res.issues.push({ kind: "unknown_payment", stripeId: pi.id, paymentId: pi.metadata.payment_id, detail: "PaymentIntent names a payment we don't have" });
  }

  const seen = new Set(intents.map((p) => p.id));
  const local = await withSystemContext(tenantId, (tx) =>
    tx.execute<{ id: string; status: string; stripe_payment_intent_id: string | null; created_at: string; amount_cents: number; currency: string; invoice_id: string; number: number; stripe_customer_id: string | null; payment_method_id: string | null }>(sql`
      select p.id, p.status::text, p.stripe_payment_intent_id, p.created_at::text, p.amount_cents, i.currency, i.id as invoice_id, i.number,
             bc.stripe_customer_id, bc.payment_method_id
      from payment p join invoice i on i.id = p.invoice_id left join billing_customer bc on bc.id = i.billing_customer_id
      where p.method = 'card' and p.created_at >= ${new Date(since * 1000).toISOString()}::timestamptz
        and (p.status = 'pending' or (p.status = 'succeeded' and p.stripe_payment_intent_id is not null))`), db);

  for (const p of local) {
    if (p.status === "succeeded") {
      // The demo processor forgets everything on restart, so only real Stripe can prove a payment missing.
      if (provider.mode === "stripe" && !seen.has(p.stripe_payment_intent_id!)) res.issues.push({ kind: "missing_in_stripe", paymentId: p.id, stripeId: p.stripe_payment_intent_id!, detail: "Paid here, not found in Stripe" });
      continue;
    }
    if (p.stripe_payment_intent_id && seen.has(p.stripe_payment_intent_id)) continue; // applied above; still processing
    const age = now.getTime() - Date.parse(p.created_at);
    if (age < 10 * 60_000) continue; // may still be in flight
    if (age > 23 * 3600_000 || !p.stripe_customer_id || !p.payment_method_id) {
      if (await withSystemContext(tenantId, (tx) => failPayment(tx, p.id, "interrupted", "Charge was interrupted. It will be retried.", now), db)) res.fixed++;
      continue;
    }
    try {
      const pi = await provider.createPaymentIntent(
        acct.stripe_account_id,
        {
          amount: p.amount_cents,
          currency: p.currency,
          customerId: p.stripe_customer_id,
          paymentMethodId: p.payment_method_id,
          offSession: true,
          description: `Receipt #${p.number}`,
          metadata: { tenant_id: tenantId, invoice_id: p.invoice_id, payment_id: p.id },
        },
        `pay_${p.id}`,
      );
      const r = await withSystemContext(tenantId, (tx) => applyIntent(tx, pi, now), db);
      if (r.changed) res.fixed++;
    } catch (e) {
      // Params changed since (new card): Stripe refuses the reused key. Fail it; autopay retries.
      if (e instanceof ProviderError && !e.retryable) {
        if (await withSystemContext(tenantId, (tx) => failPayment(tx, p.id, "interrupted", "Charge was interrupted. It will be retried.", now), db)) res.fixed++;
      }
    }
  }

  await withSystemContext(tenantId, (tx) =>
    tx.execute(sql`insert into reconciliation_run (id, tenant_id, checked, fixed, issues) values (gen_random_uuid(), app_tenant(), ${res.checked}, ${res.fixed}, ${JSON.stringify(res.issues)}::jsonb)`), db);
  return res;
}

// --- Webhooks ---------------------------------------------------------------------------------

/**
 * Apply a verified Stripe event once. Throws on failure so the webhook route
 * answers 500 and Stripe redelivers (the event stays "process" until done).
 */
export async function handleStripeEvent(provider: PaymentProvider, event: StripeEvent, db: Db = getDb()): Promise<"applied" | "duplicate" | "ignored"> {
  const [b] = await db.execute<{ state: string; tenant_id: string | null }>(sql`select * from app_stripe_event_begin(${event.id}, ${event.type}, ${event.account})`);
  if (b!.state === "done") return "duplicate";
  const tenantId = b!.tenant_id;
  try {
    if (tenantId) {
      const d = event.data;
      if (d.kind === "account") await withSystemContext(tenantId, (tx) => syncAccount(tx, provider), db);
      else if (d.kind === "payment_intent" && d.intent.metadata.tenant_id === tenantId) {
        // Re-fetch: events can arrive out of order, the current state can't.
        const acct = await withSystemContext(tenantId, (tx) => paymentAccount(tx, provider), db);
        const pi = acct ? await provider.getPaymentIntent(acct.stripe_account_id, d.intent.id) : d.intent;
        await withSystemContext(tenantId, (tx) => applyIntent(tx, pi), db);
      } else if (d.kind === "setup_session") await completeCardSetup(provider, tenantId, d.session.id, db);
      else if (d.kind === "refund") await withSystemContext(tenantId, (tx) => applyRefund(tx, d.refund), db);
    }
    await db.execute(sql`select app_stripe_event_finish(${event.id}, null)`);
    return tenantId ? "applied" : "ignored";
  } catch (e) {
    await db.execute(sql`select app_stripe_event_finish(${event.id}, ${e instanceof Error ? e.message : String(e)})`);
    throw e;
  }
}

/** Gyms to run billing for, with the provider mode in use. */
export async function billingTenants(provider: PaymentProvider, db: Db = getDb()): Promise<{ tenantId: string; timezone: string }[]> {
  const rows = await db.execute<{ tenant_id: string; timezone: string }>(sql`select tenant_id, timezone from app_billing_tenants(${provider.mode})`);
  return rows.map((r) => ({ tenantId: r.tenant_id, timezone: r.timezone }));
}

/** Whether card payments work at the current gym. Any role may ask (members included). */
export async function cardPaymentsReady(tx: Tx, provider: PaymentProvider | null): Promise<boolean> {
  if (!provider) return false;
  const [r] = await tx.execute<{ ok: boolean }>(sql`select app_card_payments_ready(${provider.mode}) as ok`);
  return r?.ok === true;
}
