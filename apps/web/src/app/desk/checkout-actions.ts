"use server";

import {
  can,
  chargeInvoice,
  checkoutCustomer,
  type CheckoutCustomer,
  createSale,
  GymError,
  listBillingPlans,
  paymentAccount,
  payerFor,
  recordCashPayment,
  type SaleLine,
  startCardSetup,
  sql,
  voidInvoice,
} from "@gym/db";
import { ProviderError } from "@gym/payments";
import { revalidatePath } from "next/cache";
import { appUrl } from "@/lib/app-url";
import { asDesk, deskContext } from "@/lib/desk";
import { paymentProvider } from "@/lib/payments";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const messages: Record<string, string> = {
  forbidden: "Your login can't take payments. Ask the front desk or an owner.",
  no_card: "No card on file. Add one, or take cash.",
  person_required: "Pick who this is for. Memberships and class packs need a person.",
  plan_unavailable: "That plan isn't on sale anymore.",
  invalid_line: "Check the custom item: it needs a name and a price.",
  empty_sale: "Add something to sell first.",
  payments_not_ready: "Card payments aren't set up yet. Take cash, or connect Stripe on the Billing page.",
  payment_in_progress: "That charge is still going through.",
  invoice_not_open: "That sale is already paid or voided.",
  not_found: "That person or sale isn't here anymore.",
};
const msg = (e: unknown) => {
  if (e instanceof GymError) return messages[e.code] ?? "Something went wrong. Try again.";
  if (e instanceof ProviderError) return "Stripe didn't answer. Try again in a minute.";
  throw e;
};

/** Staff who can take money: owner, admin, front desk (coaches can check in but not sell). */
async function cashier() {
  const ctx = await deskContext();
  if (ctx.state !== "ok" || !can(ctx.roles, "billing.charge")) throw new GymError("forbidden");
  return ctx;
}

export type CheckoutPlan = { id: string; name: string; type: string; interval: string | null; priceCents: number; familyPriceCents: number | null; credits: number | null };
export type CheckoutData = { ok: true; plans: CheckoutPlan[]; cardsReady: boolean; demo: boolean; currency: string } | { ok: false; error: string };

export async function checkoutDataAction(): Promise<CheckoutData> {
  try {
    await cashier();
    const provider = paymentProvider();
    return await asDesk(async (tx) => {
      const plans = await listBillingPlans(tx, { activeOnly: true });
      const acct = await paymentAccount(tx, provider);
      const [t] = await tx.execute<{ currency: string }>(sql`select currency from tenant where id = app_tenant()`);
      return {
        ok: true as const,
        plans: plans.map(({ members: _m, active: _a, ...p }) => p),
        cardsReady: !!acct?.charges_enabled,
        demo: provider?.mode === "fake",
        currency: t!.currency,
      };
    });
  } catch (e) {
    return { ok: false, error: msg(e) };
  }
}

export async function checkoutCustomerAction(personId: string): Promise<CheckoutCustomer | null> {
  if (typeof personId !== "string" || !UUID_RE.test(personId)) return null;
  await cashier();
  return asDesk((tx) => checkoutCustomer(tx, personId));
}

export type SaleResult =
  | { ok: true; number: number; totalCents: number; paidWith: string }
  | { ok: false; error: string; invoiceId?: string; declined?: boolean };

export async function checkoutSaleAction(input: { personId: string | null; lines: SaleLine[]; method: "card" | "cash" }): Promise<SaleResult> {
  let invoiceId: string | undefined;
  try {
    const ctx = await cashier();
    if (input.personId !== null && (typeof input.personId !== "string" || !UUID_RE.test(input.personId))) throw new GymError("not_found");
    if (input.method !== "card" && input.method !== "cash") throw new GymError("invalid_line");
    const lines: SaleLine[] = (Array.isArray(input.lines) ? input.lines : []).map((l) =>
      "planId" in l
        ? { planId: UUID_RE.test(String(l.planId)) ? String(l.planId) : "00000000-0000-0000-0000-000000000000" }
        : { description: String(l.description ?? ""), unitCents: Number(l.unitCents), quantity: Number(l.quantity) },
    );
    const provider = paymentProvider();
    if (input.method === "card") {
      const ready = await asDesk(async (tx) => !!(await paymentAccount(tx, provider))?.charges_enabled);
      if (!ready || !provider) throw new GymError("payments_not_ready");
    }
    const sale = await asDesk((tx) => createSale(tx, { personId: input.personId, lines, method: input.method }, ctx.userId));
    invoiceId = sale.invoiceId;
    revalidatePath("/desk");
    if (input.method === "cash") return { ok: true, number: sale.number, totalCents: sale.totalCents, paidWith: "Cash" };
    const r = await chargeInvoice(provider!, ctx.gym.tenantId, sale.invoiceId, { source: "desk", userId: ctx.userId });
    if (r.outcome === "succeeded") {
      const [p] = await asDesk((tx) => tx.execute<{ card_brand: string | null; card_last4: string | null }>(sql`select card_brand, card_last4 from payment where id = ${r.paymentId!}::uuid`));
      return { ok: true, number: sale.number, totalCents: sale.totalCents, paidWith: p?.card_last4 ? `${(p.card_brand ?? "card").replace(/^./, (c) => c.toUpperCase())} ${p.card_last4}` : "Card" };
    }
    return { ok: false, invoiceId, declined: r.outcome === "failed", error: r.outcome === "failed" ? `Card declined${r.message ? `: ${r.message}` : "."} Take cash or void the sale.` : "Stripe hasn't answered yet. Check Billing in a minute before charging again." };
  } catch (e) {
    return { ok: false, error: msg(e), invoiceId };
  }
}

export async function checkoutCashInsteadAction(invoiceId: string): Promise<SaleResult> {
  try {
    const ctx = await cashier();
    if (!UUID_RE.test(invoiceId)) throw new GymError("not_found");
    const r = await asDesk(async (tx) => {
      await recordCashPayment(tx, invoiceId, ctx.userId);
      const [i] = await tx.execute<{ number: number; total_cents: number }>(sql`select number, total_cents from invoice where id = ${invoiceId}::uuid`);
      return i!;
    });
    revalidatePath("/desk");
    return { ok: true, number: r.number, totalCents: r.total_cents, paidWith: "Cash" };
  } catch (e) {
    return { ok: false, error: msg(e), invoiceId };
  }
}

export async function checkoutVoidAction(invoiceId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await cashier();
    if (!UUID_RE.test(invoiceId)) throw new GymError("not_found");
    await asDesk((tx) => voidInvoice(tx, invoiceId));
    revalidatePath("/desk");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: msg(e) };
  }
}

/** Stripe's hosted "save a card" page, opened on the desk screen for the payer to type their card. */
export async function checkoutCardSetupAction(personId: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    const ctx = await cashier();
    const provider = paymentProvider();
    if (!provider || !UUID_RE.test(personId)) throw new GymError("payments_not_ready");
    const payer = await asDesk(async (tx) => {
      const [p] = await tx.execute<{ id: string }>(sql`select id from person where id = ${personId}::uuid and erased_at is null`);
      if (!p) throw new GymError("not_found");
      return payerFor(tx, personId);
    });
    const url = await startCardSetup(provider, ctx.gym.tenantId, payer, {
      successUrl: `${appUrl()}/desk/card?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${appUrl()}/desk`,
    });
    return { ok: true, url };
  } catch (e) {
    return { ok: false, error: msg(e) };
  }
}
