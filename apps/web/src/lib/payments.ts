import "server-only";
import { type PaymentProvider, providerFromEnv, webhookSecretsFromEnv } from "@gym/payments";
import { appUrl } from "./app-url";

let cached: PaymentProvider | null | undefined;

/**
 * The payment processor for this deployment: Stripe (test keys only for now)
 * when STRIPE_SECRET_KEY is set, the in-memory demo processor in local dev,
 * none in production without a key. See docs/billing.md.
 */
export function paymentProvider(): PaymentProvider | null {
  if (cached === undefined) cached = providerFromEnv(process.env, appUrl());
  return cached;
}

export const webhookSecrets = () => webhookSecretsFromEnv(process.env);

/** Short label for screens. */
export function providerLabel(p: PaymentProvider | null): string {
  return !p ? "Not set up" : p.mode === "fake" ? "Demo payments (no real cards)" : "Stripe test mode";
}
