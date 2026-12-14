// Stripe webhook signatures: Stripe-Signature: t=<unix>,v1=<hex hmac>[,v1=...]
// The signed payload is `${t}.${rawBody}`, HMAC-SHA256 with the endpoint secret.
// We check every v1 against every configured secret (rotation, or separate
// platform and Connect endpoints) in constant time, and reject old timestamps
// so a captured request can't be replayed later.
import { createHmac, timingSafeEqual } from "node:crypto";
import { toAccount, toIntent, toRefund, toSetup } from "./stripe.ts";
import type { AccountStatus, PaymentIntentView, RefundView, SetupSession } from "./types.ts";

export class WebhookSignatureError extends Error {}

export function signPayload(payload: string, secret: string, t: number): string {
  return createHmac("sha256", secret).update(`${t}.${payload}`, "utf8").digest("hex");
}

/** Builds a valid header (tests, the fake provider). */
export function signatureHeader(payload: string, secret: string, t = Math.floor(Date.now() / 1000)): string {
  return `t=${t},v1=${signPayload(payload, secret, t)}`;
}

export function verifySignature(payload: string, header: string | null, secrets: string[], opts: { toleranceSec?: number; now?: number } = {}): void {
  if (!header) throw new WebhookSignatureError("missing signature");
  const parts = header.split(",").map((p) => p.trim().split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isFinite(t) || sigs.length === 0) throw new WebhookSignatureError("malformed signature");
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - t) > (opts.toleranceSec ?? 300)) throw new WebhookSignatureError("timestamp outside tolerance");
  for (const secret of secrets) {
    const want = Buffer.from(signPayload(payload, secret, t), "hex");
    for (const sig of sigs) {
      const got = Buffer.from(sig, "hex");
      if (got.length === want.length && timingSafeEqual(got, want)) return;
    }
  }
  throw new WebhookSignatureError("signature mismatch");
}

export type StripeEvent = {
  id: string;
  type: string;
  /** Connected account the event happened on (Connect endpoints). */
  account: string | null;
  livemode: boolean;
  created: number;
  data:
    | { kind: "account"; account: AccountStatus }
    | { kind: "payment_intent"; intent: PaymentIntentView }
    | { kind: "setup_session"; session: SetupSession }
    | { kind: "refund"; refund: RefundView }
    | { kind: "other" };
};

/** Verify, then parse into the few shapes we act on. Everything else is "other" (acknowledged, ignored). */
export function parseEvent(payload: string, header: string | null, secrets: string[], opts?: { toleranceSec?: number; now?: number }): StripeEvent {
  verifySignature(payload, header, secrets, opts);
  const e = JSON.parse(payload) as { id: string; type: string; account?: string; livemode?: boolean; created?: number; data?: { object?: Record<string, unknown> } };
  const o = e.data?.object ?? {};
  let data: StripeEvent["data"] = { kind: "other" };
  if (e.type === "account.updated") data = { kind: "account", account: toAccount(o) };
  else if (e.type.startsWith("payment_intent.")) data = { kind: "payment_intent", intent: toIntent(o) };
  else if (e.type === "checkout.session.completed" && o.mode === "setup") data = { kind: "setup_session", session: toSetup(o) };
  else if (e.type.startsWith("refund.")) data = { kind: "refund", refund: toRefund(o) };
  return { id: e.id, type: e.type, account: e.account ?? null, livemode: e.livemode === true, created: e.created ?? 0, data };
}
