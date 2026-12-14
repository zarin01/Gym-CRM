"use server";

import {
  can,
  chargeInvoice,
  GymError,
  getGymSettings,
  reconcile,
  recordCashPayment,
  refundPayment,
  runAutopay,
  sql,
  startConnectOnboarding,
  updatePlanPricing,
  voidInvoice,
  withContext,
} from "@gym/db";
import { ProviderError } from "@gym/payments";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { appUrl } from "@/lib/app-url";
import { paymentProvider } from "@/lib/payments";
import { asGym, Forbidden, gymContext } from "@/lib/tenant-context";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Back to the billing page with a fixed message code (page.tsx maps codes to text). */
function back(slug: string, kind: "ok" | "err", code: string): never {
  revalidatePath(`/g/${slug}/billing`);
  redirect(`/g/${slug}/billing?${kind}=${encodeURIComponent(code)}`);
}

function codeOf(e: unknown): string {
  if (e instanceof GymError) return e.code;
  if (e instanceof Forbidden) return "forbidden";
  if (e instanceof ProviderError) return "stripe_error";
  throw e;
}

export async function connectStripeAction(slug: string) {
  const provider = paymentProvider();
  if (!provider) back(slug, "err", "payments_not_configured");
  let url: string;
  try {
    url = await asGym(slug, "billing.connect", async (tx, ctx) => {
      const gym = await getGymSettings(tx, ctx.tenantId);
      const base = `${appUrl()}/g/${slug}/billing`;
      return startConnectOnboarding(tx, provider, { gymName: gym.name, refreshUrl: `${base}?ok=onboarding_resume`, returnUrl: `${base}?ok=connected` });
    });
  } catch (e) {
    back(slug, "err", codeOf(e));
  }
  redirect(url);
}

/** Autopay + reconciliation for this gym now (the cron does this hourly / nightly). */
export async function runBillingNowAction(slug: string) {
  const provider = paymentProvider();
  if (!provider) back(slug, "err", "payments_not_configured");
  let code = "ran";
  try {
    const ctx = await gymContext(slug);
    if (!can(ctx.roles, "billing.manage")) throw new Forbidden("billing.run");
    await runAutopay(provider, ctx.tenantId);
    await reconcile(provider, ctx.tenantId);
  } catch (e) {
    code = codeOf(e);
    back(slug, "err", code);
  }
  back(slug, "ok", code);
}

/** Charge the card on file again for a past-due invoice. */
export async function retryInvoiceAction(slug: string, invoiceId: string) {
  const provider = paymentProvider();
  if (!provider || !UUID_RE.test(invoiceId)) back(slug, "err", "not_found");
  let outcome: string;
  try {
    // Visible to this login under RLS, or not found.
    const { tenantId, userId } = await asGym(slug, "billing.charge", async (tx, ctx) => {
      const r = await tx.execute(sql`select id from invoice where id = ${invoiceId}::uuid`);
      if (!r.length) throw new GymError("not_found");
      return ctx;
    });
    outcome = (await chargeInvoice(provider, tenantId, invoiceId, { source: "retry", userId })).outcome;
  } catch (e) {
    back(slug, "err", codeOf(e));
  }
  back(slug, outcome === "succeeded" ? "ok" : "err", outcome === "succeeded" ? "charged" : outcome === "pending" ? "charge_pending" : "declined");
}

export async function recordCashAction(slug: string, invoiceId: string) {
  if (!UUID_RE.test(invoiceId)) back(slug, "err", "not_found");
  try {
    await asGym(slug, "billing.charge", (tx, ctx) => recordCashPayment(tx, invoiceId, ctx.userId));
  } catch (e) {
    back(slug, "err", codeOf(e));
  }
  back(slug, "ok", "cash_recorded");
}

export async function voidInvoiceAction(slug: string, invoiceId: string) {
  if (!UUID_RE.test(invoiceId)) back(slug, "err", "not_found");
  try {
    await asGym(slug, "billing.refund", (tx) => voidInvoice(tx, invoiceId));
  } catch (e) {
    back(slug, "err", codeOf(e));
  }
  back(slug, "ok", "voided");
}

export async function refundAction(slug: string, paymentId: string, data: FormData) {
  if (!UUID_RE.test(paymentId)) back(slug, "err", "not_found");
  const cents = Math.round(Number(String(data.get("amount") ?? "").replace(/[$,\s]/g, "")) * 100);
  const reason = String(data.get("reason") ?? "").trim().slice(0, 200) || null;
  let result: string;
  try {
    const ctx = await gymContext(slug);
    if (!can(ctx.roles, "billing.refund")) throw new Forbidden("billing.refund");
    result = await refundPayment(paymentProvider(), { tenantId: ctx.tenantId, run: (fn) => withContext({ tenantId: ctx.tenantId, userId: ctx.userId }, fn) }, paymentId, cents, reason, ctx.userId);
  } catch (e) {
    back(slug, "err", codeOf(e));
  }
  back(slug, result === "failed" ? "err" : "ok", result === "failed" ? "refund_failed" : result === "pending" ? "refund_pending" : "refunded");
}

const dollars = (v: FormDataEntryValue | null): number | null => {
  const s = String(v ?? "").replace(/[$,\s]/g, "");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : Number.NaN;
};

export async function savePlanAction(slug: string, planId: string, data: FormData) {
  if (!UUID_RE.test(planId)) back(slug, "err", "not_found");
  const price = dollars(data.get("price"));
  const family = dollars(data.get("family"));
  try {
    if (price === null) throw new GymError("invalid_price");
    await asGym(slug, "billing.manage", (tx) => updatePlanPricing(tx, planId, { priceCents: price, familyPriceCents: family, active: data.get("active") === "on" }));
  } catch (e) {
    back(slug, "err", codeOf(e));
  }
  back(slug, "ok", "plan_saved");
}
