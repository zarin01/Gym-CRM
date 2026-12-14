import { handleStripeEvent } from "@gym/db";
import { parseEvent, WebhookSignatureError } from "@gym/payments";
import { reportError } from "@/lib/observability/sentry";
import { paymentProvider, webhookSecrets } from "@/lib/payments";

export const maxDuration = 30;

/**
 * Stripe webhook (Connect endpoint: events from every gym's account).
 * Verifies the signature on the raw body, records the event id so a
 * redelivery is applied once, and applies it. Answers 500 on failure so
 * Stripe retries (for up to 3 days); nightly reconciliation is the backstop.
 */
export async function POST(req: Request) {
  const provider = paymentProvider();
  const secrets = webhookSecrets();
  if (provider?.mode !== "stripe" || secrets.length === 0) return new Response("Not found", { status: 404 });
  const body = await req.text();
  let event: ReturnType<typeof parseEvent>;
  try {
    event = parseEvent(body, req.headers.get("stripe-signature"), secrets);
  } catch (e) {
    if (e instanceof WebhookSignatureError || e instanceof SyntaxError) return new Response("Bad signature", { status: 400 });
    throw e;
  }
  try {
    const result = await handleStripeEvent(provider, event);
    return Response.json({ received: true, result });
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    await reportError({ platform: "node", type: "StripeWebhook", message: `${event.type} ${event.id}: ${err.message}`, stack: err.stack, tags: { area: "billing" } });
    return new Response("Handler failed", { status: 500 });
  }
}
