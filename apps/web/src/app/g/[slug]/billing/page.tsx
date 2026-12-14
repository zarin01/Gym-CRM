import { redirect } from "next/navigation";
import {
  billingStats,
  can,
  formatMoney,
  lastReconciliation,
  listBillingPlans,
  paymentAccount,
  pastDueInvoices,
  recentPayments,
  syncAccount,
  withContext,
} from "@gym/db";
import { PersonPhoto } from "@/components/person-photo";
import { paymentProvider, providerLabel } from "@/lib/payments";
import { gymContext } from "@/lib/tenant-context";
import { connectStripeAction, recordCashAction, refundAction, retryInvoiceAction, runBillingNowAction, savePlanAction, voidInvoiceAction } from "./actions";

const okText: Record<string, string> = {
  connected: "Back from Stripe. Status updated below.",
  onboarding_resume: "The Stripe link expired. Press Continue setup to pick up where you left off.",
  ran: "Billing ran: due memberships billed, retries charged, and Stripe checked.",
  charged: "Charged. The invoice is paid.",
  cash_recorded: "Cash recorded. The invoice is paid.",
  voided: "Invoice voided.",
  refunded: "Refunded.",
  refund_pending: "Refund sent to Stripe. It will show as refunded once the bank confirms.",
  plan_saved: "Plan saved. New prices apply to new memberships; current members keep theirs.",
};
const errText: Record<string, string> = {
  payments_not_configured: "Payments aren't set up on this server yet (see docs/billing.md).",
  payments_not_ready: "Connect Stripe and finish its setup before charging cards.",
  forbidden: "Your login can't do that.",
  not_found: "That invoice or payment isn't here anymore.",
  no_card: "No card on file for this payer.",
  declined: "The card was declined again. It stays on the past-due list.",
  charge_pending: "Stripe hasn't answered yet. We'll check again automatically.",
  payment_in_progress: "A charge for this invoice is already in progress.",
  invoice_not_open: "That invoice is already paid or voided.",
  refund_too_large: "That's more than is left to refund on this payment.",
  not_refundable: "Only successful payments can be refunded.",
  refund_failed: "Stripe couldn't refund that payment.",
  invalid_price: "Prices must be in dollars, and the family price can't be more than the full price.",
  stripe_error: "Stripe returned an error. Try again in a minute.",
};

const th = "px-3 py-2 text-left text-xs font-medium text-zinc-500";
const td = "px-3 py-2";
const btn = "rounded border border-zinc-300 px-2 py-1 text-xs font-medium hover:bg-zinc-50";
const ago = (iso: string, now: number) => {
  const d = Math.floor((now - Date.parse(iso)) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "1 day" : `${d} days`;
};

export default async function BillingPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await gymContext(slug);
  if (!can(ctx.roles, "billing.view")) redirect(`/g/${slug}`);
  const provider = paymentProvider();
  const manage = can(ctx.roles, "billing.manage");
  const owner = can(ctx.roles, "billing.connect");
  const now = new Date();

  const data = await withContext({ tenantId: ctx.tenantId, userId: ctx.userId }, async (tx) => {
    // Coming back from Stripe onboarding: refresh the account status (owner only, RLS).
    const account = sp.ok === "connected" && owner && provider ? await syncAccount(tx, provider) : await paymentAccount(tx, provider);
    return {
      account,
      stats: await billingStats(tx, now),
      pastDue: await pastDueInvoices(tx),
      payments: await recentPayments(tx, 40),
      plans: manage ? await listBillingPlans(tx) : [],
      recon: manage ? await lastReconciliation(tx) : null,
    };
  });
  const { account, stats, pastDue, payments, plans, recon } = data;
  const money = (c: number) => formatMoney(c, stats.currency);
  const ready = !!account?.charges_enabled;

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Billing</h1>
          <p className="text-sm text-zinc-500">
            {providerLabel(provider)} · autopay runs hourly, failed cards retry after 1, 3, 5 and 7 days, and every night is checked against Stripe.
          </p>
        </div>
        {manage && provider && ready && (
          <form action={runBillingNowAction.bind(null, slug)}>
            <button className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50">Run billing now</button>
          </form>
        )}
      </div>

      {sp.ok && okText[sp.ok] && <p className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{okText[sp.ok]}</p>}
      {sp.err && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{errText[sp.err] ?? "Something went wrong. Try again."}</p>}

      <section className="rounded-md border border-zinc-200 bg-white">
        <header className="flex items-center gap-3 border-b border-zinc-200 px-4 py-2.5">
          <h2 className="text-sm font-semibold">Stripe</h2>
          <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${ready ? "bg-emerald-50 text-emerald-700" : "bg-zinc-100 text-zinc-600"}`}>
            {ready ? "Taking payments" : account ? "Setup not finished" : "Not connected"}
          </span>
          {owner && provider && (!account || !ready) && (
            <form action={connectStripeAction.bind(null, slug)} className="ml-auto">
              <button className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700">{account ? "Continue setup" : "Connect Stripe"}</button>
            </form>
          )}
        </header>
        <div className="px-4 py-3 text-sm text-zinc-600">
          {!provider ? (
            <p>Payments aren&apos;t configured on this server. Add the Stripe keys from docs/billing.md.</p>
          ) : account ? (
            <p>
              Account <span className="font-mono text-xs">{account.stripe_account_id}</span> · charges {account.charges_enabled ? "on" : "off"} · payouts {account.payouts_enabled ? "on" : "off"}
              {account.disabled_reason && <> · Stripe needs: {account.disabled_reason.replaceAll("_", " ").replace(".", ": ")}</>}
            </p>
          ) : (
            <p>
              Your gym gets its own Stripe account: money goes straight to your bank, you see everything in Stripe&apos;s dashboard, and Stripe&apos;s fees come out of each payment.
              {!owner && " Only the owner can connect it."}
            </p>
          )}
        </div>
      </section>

      <div className="grid grid-cols-3 divide-x divide-zinc-200 rounded-md border border-zinc-200 bg-white text-sm">
        <div className="px-4 py-3">
          <p className="text-xs text-zinc-500">Collected this month</p>
          <p className="text-lg font-semibold tabular-nums">{can(ctx.roles, "revenue.view") ? money(stats.collectedThisMonthCents) : "—"}</p>
        </div>
        <div className="px-4 py-3">
          <p className="text-xs text-zinc-500">Past due</p>
          <p className={`text-lg font-semibold tabular-nums ${stats.pastDueCount ? "text-red-700" : ""}`}>
            {money(stats.pastDueCents)} <span className="text-sm font-normal text-zinc-500">· {stats.pastDueCount}</span>
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-xs text-zinc-500">Autopay next 7 days</p>
          <p className="text-lg font-semibold tabular-nums">{money(stats.upcomingCents)}</p>
        </div>
      </div>

      <section className="rounded-md border border-zinc-200 bg-white">
        <header className="flex items-baseline gap-3 border-b border-zinc-200 px-4 py-2.5">
          <h2 className="text-sm font-semibold">Past due</h2>
          <p className="text-xs text-zinc-500">Retries run on their own. When a member saves a new card in the app, we charge it straight away.</p>
        </header>
        {pastDue.length === 0 ? (
          <p className="px-4 py-3 text-sm text-zinc-500">Nobody owes anything. Nice.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-100">
              <tr>
                <th className={th}>Payer</th>
                <th className={`${th} text-right`}>Owes</th>
                <th className={th}>Since</th>
                <th className={th}>Last try</th>
                <th className={th}>Next try</th>
                <th className={th}>Card</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {pastDue.map((i) => (
                <tr key={i.id}>
                  <td className={td}>
                    <div className="flex items-center gap-2.5">
                      <PersonPhoto id={i.payerId} name={i.payerName} url={i.payerPhoto} size={28} />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{i.payerName}</p>
                        <p className="truncate text-xs text-zinc-500">#{i.number}{i.members.length ? ` · ${i.members.join(", ")}` : ""}</p>
                      </div>
                    </div>
                  </td>
                  <td className={`${td} text-right font-medium tabular-nums`}>{money(i.dueCents)}</td>
                  <td className={`${td} text-zinc-600`}>{ago(i.pastDueSince, now.getTime())}</td>
                  <td className={`${td} max-w-48 truncate text-zinc-600`} title={i.lastFailure ?? ""}>{i.attempts ? `${i.attempts}× · ` : ""}{i.lastFailure ?? "—"}</td>
                  <td className={`${td} text-zinc-600`}>{i.nextAttemptAt ? new Date(i.nextAttemptAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "Staff"}</td>
                  <td className={`${td} text-zinc-600`}>{i.card ? `${i.card.brand} ${i.card.last4}` : <span className="text-red-700">None</span>}</td>
                  <td className={`${td} text-right`}>
                    <div className="flex justify-end gap-1.5">
                      {i.card && ready && (
                        <form action={retryInvoiceAction.bind(null, slug, i.id)}>
                          <button className={btn}>Charge card</button>
                        </form>
                      )}
                      <form action={recordCashAction.bind(null, slug, i.id)}>
                        <button className={btn}>Paid cash</button>
                      </form>
                      {can(ctx.roles, "billing.refund") && (
                        <form action={voidInvoiceAction.bind(null, slug, i.id)}>
                          <button className={`${btn} text-zinc-500`}>Void</button>
                        </form>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="rounded-md border border-zinc-200 bg-white">
        <header className="border-b border-zinc-200 px-4 py-2.5">
          <h2 className="text-sm font-semibold">Payments</h2>
        </header>
        {payments.length === 0 ? (
          <p className="px-4 py-3 text-sm text-zinc-500">No payments yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-100">
              <tr>
                <th className={th}>Date</th>
                <th className={th}>#</th>
                <th className={th}>Payer</th>
                <th className={th}>For</th>
                <th className={th}>Paid by</th>
                <th className={`${th} text-right`}>Amount</th>
                <th className={th}>Status</th>
                {can(ctx.roles, "billing.refund") && <th className={th} />}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {payments.map((p) => (
                <tr key={p.id} className={p.status === "failed" ? "text-zinc-500" : ""}>
                  <td className={`${td} whitespace-nowrap text-zinc-600`}>{new Date(p.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</td>
                  <td className={`${td} text-zinc-500 tabular-nums`}>{p.invoiceNumber}</td>
                  <td className={`${td} whitespace-nowrap font-medium`}>{p.payerName}</td>
                  <td className={`${td} max-w-64 truncate text-zinc-600`} title={p.description}>{p.description}</td>
                  <td className={`${td} whitespace-nowrap text-zinc-600`}>{p.method === "cash" ? "Cash" : (p.card ?? "Card")}</td>
                  <td className={`${td} text-right tabular-nums`}>
                    {money(p.amountCents)}
                    {p.refundedCents > 0 && <span className="block text-xs text-zinc-500">−{money(p.refundedCents)} refunded</span>}
                  </td>
                  <td className={td}>
                    {p.status === "succeeded" ? (
                      <span className="text-emerald-700">Paid</span>
                    ) : p.status === "failed" ? (
                      <span className="text-red-700" title={p.failure ?? ""}>Failed</span>
                    ) : (
                      <span className="text-amber-700">Pending</span>
                    )}
                  </td>
                  {can(ctx.roles, "billing.refund") && (
                    <td className={`${td} text-right`}>
                      {p.status === "succeeded" && p.refundedCents < p.amountCents && (
                        <details className="relative inline-block text-left">
                          <summary className="cursor-pointer list-none text-xs font-medium text-zinc-500 hover:text-zinc-900">Refund</summary>
                          <form action={refundAction.bind(null, slug, p.id)} className="absolute right-0 z-10 mt-1 w-56 space-y-2 border border-zinc-200 bg-white p-3 shadow-sm">
                            <label className="block text-xs text-zinc-500">
                              Amount
                              <input name="amount" defaultValue={((p.amountCents - p.refundedCents) / 100).toFixed(2)} inputMode="decimal" className="mt-1 w-full rounded border border-zinc-300 px-2 py-1 text-sm" />
                            </label>
                            <input name="reason" placeholder="Reason (optional)" maxLength={200} className="w-full rounded border border-zinc-300 px-2 py-1 text-sm" />
                            <button className="w-full rounded bg-zinc-900 py-1.5 text-xs font-medium text-white">Refund to {p.method === "cash" ? "cash" : "card"}</button>
                          </form>
                        </details>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {manage && (
        <section className="rounded-md border border-zinc-200 bg-white">
          <header className="flex items-baseline gap-3 border-b border-zinc-200 px-4 py-2.5">
            <h2 className="text-sm font-semibold">Plans and prices</h2>
            <p className="text-xs text-zinc-500">Family price = what each extra person in the same household pays. Changes apply to new members only.</p>
          </header>
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-100">
              <tr>
                <th className={th}>Plan</th>
                <th className={th}>Price</th>
                <th className={th}>Family price</th>
                <th className={th}>On sale</th>
                <th className={`${th} text-right`}>Members</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {plans.map((p) => (
                <tr key={p.id} className={p.active ? "" : "text-zinc-400"}>
                  <td className={td}>
                    <p className="font-medium">{p.name}</p>
                    <p className="text-xs text-zinc-500">{p.type === "recurring" ? `Every ${p.interval}` : p.type === "punch_card" ? `${p.credits ?? ""} class pack` : p.type === "drop_in" ? "Drop-in" : "Private"}</p>
                  </td>
                  <td className={td}>
                    <input form={`plan-${p.id}`} name="price" defaultValue={(p.priceCents / 100).toFixed(2)} inputMode="decimal" aria-label="Price" className="w-24 rounded border border-zinc-300 px-2 py-1 tabular-nums" />
                  </td>
                  <td className={td}>
                    {p.type === "recurring" ? (
                      <input form={`plan-${p.id}`} name="family" defaultValue={p.familyPriceCents === null ? "" : (p.familyPriceCents / 100).toFixed(2)} placeholder="Same" inputMode="decimal" aria-label="Family price" className="w-24 rounded border border-zinc-300 px-2 py-1 tabular-nums" />
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                  </td>
                  <td className={td}>
                    <input form={`plan-${p.id}`} type="checkbox" name="active" defaultChecked={p.active} aria-label="On sale" className="h-4 w-4 accent-zinc-900" />
                  </td>
                  <td className={`${td} text-right text-zinc-600 tabular-nums`}>{p.members}</td>
                  <td className={`${td} text-right`}>
                    <form id={`plan-${p.id}`} action={savePlanAction.bind(null, slug, p.id)}>
                      <button className={btn}>Save</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {manage && provider && (
        <section className="rounded-md border border-zinc-200 bg-white px-4 py-3 text-sm">
          <h2 className="text-sm font-semibold">Stripe check</h2>
          {recon ? (
            <>
              <p className="mt-1 text-zinc-600">
                Last run {new Date(recon.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · {recon.checked} Stripe payments checked ·{" "}
                {recon.fixed} fixed · {recon.issues.length ? <span className="text-red-700">{recon.issues.length} need a look</span> : "everything matches"}
              </p>
              {recon.issues.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-zinc-600">
                  {recon.issues.slice(0, 20).map((i) => (
                    <li key={`${i.kind}-${i.stripeId ?? i.paymentId}`}>
                      <span className="font-mono">{i.stripeId ?? i.paymentId}</span> · {i.detail}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="mt-1 text-zinc-600">Hasn&apos;t run yet. It runs every night, or press Run billing now.</p>
          )}
        </section>
      )}
    </div>
  );
}
