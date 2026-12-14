import { FakeProvider } from "./fake.ts";
import { StripeProvider } from "./stripe.ts";
import type { PaymentProvider } from "./types.ts";

/**
 * Which processor this deployment uses:
 *   STRIPE_SECRET_KEY=sk_test_...  real Stripe (test mode only for now)
 *   unset, in local dev            the in-memory demo processor
 *   unset, PAYMENTS_DEMO=1         the demo processor on a production build that
 *                                  isn't the production site (e2e, a demo preview)
 *   otherwise                      none: billing pages say it isn't set up
 */
export function providerFromEnv(env: Record<string, string | undefined> = process.env, appUrl = "http://localhost:3000"): PaymentProvider | null {
  const key = env.STRIPE_SECRET_KEY?.trim();
  if (key) return new StripeProvider({ secretKey: key });
  if (env.VERCEL_ENV === "production") return null;
  if (env.NODE_ENV === "production" && env.PAYMENTS_DEMO !== "1") return null;
  return new FakeProvider(appUrl);
}

/** Webhook signing secrets, comma separated (platform + Connect endpoints, or during rotation). */
export function webhookSecretsFromEnv(env: Record<string, string | undefined> = process.env): string[] {
  return (env.STRIPE_WEBHOOK_SECRET ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}
