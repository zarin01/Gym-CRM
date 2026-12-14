import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { FakeProvider, formEncode, parseEvent, providerFromEnv, signatureHeader, STRIPE_API_VERSION, StripeProvider, verifySignature, WebhookSignatureError } from "../src/index.ts";

describe("formEncode", () => {
  test("nests objects and arrays the way Stripe expects", () => {
    const s = formEncode({ a: 1, b: { c: "x y", d: { e: true } }, f: ["card"], skip: undefined, n: null });
    assert.equal(decodeURIComponent(s), "a=1&b[c]=x y&b[d][e]=true&f[]=card");
  });
});

describe("webhook signatures", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ id: "evt_1", type: "payment_intent.succeeded", account: "acct_1", data: { object: { id: "pi_1", status: "succeeded", amount: 500, amount_received: 500, currency: "usd", metadata: { payment_id: "p1" } } } });

  test("accepts a valid signature, with any of several secrets", () => {
    const h = signatureHeader(body, secret);
    verifySignature(body, h, ["whsec_other", secret]);
    const e = parseEvent(body, h, [secret]);
    assert.equal(e.account, "acct_1");
    assert.equal(e.data.kind, "payment_intent");
    if (e.data.kind === "payment_intent") assert.equal(e.data.intent.metadata.payment_id, "p1");
  });

  test("rejects tampering, wrong secret, replays and missing headers", () => {
    const h = signatureHeader(body, secret);
    assert.throws(() => verifySignature(`${body} `, h, [secret]), WebhookSignatureError);
    assert.throws(() => verifySignature(body, h, ["whsec_nope"]), WebhookSignatureError);
    const old = signatureHeader(body, secret, Math.floor(Date.now() / 1000) - 600);
    assert.throws(() => verifySignature(body, old, [secret]), /tolerance/);
    assert.throws(() => verifySignature(body, null, [secret]), /missing/);
    assert.throws(() => verifySignature(body, "t=1", [secret]), /malformed/);
  });
});

describe("StripeProvider", () => {
  test("refuses live keys", () => {
    assert.throws(() => new StripeProvider({ secretKey: "sk_live_x" }), /test keys/);
  });

  test("sends version, account and idempotency headers; returns declined intents instead of throwing", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ error: { code: "card_declined", message: "Declined", payment_intent: { id: "pi_x", status: "requires_payment_method", amount: 100, currency: "usd", metadata: {}, last_payment_error: { code: "card_declined", decline_code: "insufficient_funds", message: "Declined" } } } }), { status: 402 });
    }) as unknown as typeof fetch;
    const p = new StripeProvider({ secretKey: "sk_test_x", fetch: fetchFake });
    const pi = await p.createPaymentIntent("acct_9", { amount: 100, currency: "USD", customerId: "cus_1", paymentMethodId: "pm_1", offSession: true, description: "x", metadata: { a: "b" } }, "key-1");
    assert.equal(pi.status, "requires_payment_method");
    assert.equal(pi.failureCode, "insufficient_funds");
    const h = calls[0]!.init.headers as Record<string, string>;
    assert.equal(h["stripe-version"], STRIPE_API_VERSION);
    assert.equal(h["stripe-account"], "acct_9");
    assert.equal(h["idempotency-key"], "key-1");
    assert.match(String(calls[0]!.init.body), /off_session=true/);
  });

  test("retries 5xx with the same idempotency key, then gives up with a retryable error", async () => {
    const keys: string[] = [];
    const fetchFake = (async (_url: string, init: RequestInit) => {
      keys.push((init.headers as Record<string, string>)["idempotency-key"]!);
      return new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 });
    }) as unknown as typeof fetch;
    const p = new StripeProvider({ secretKey: "sk_test_x", fetch: fetchFake, maxRetries: 1 });
    await assert.rejects(p.createCustomer("acct", { name: "A", metadata: {} }, "k"), (e: Error & { retryable?: boolean }) => e.retryable === true);
    assert.deepEqual(keys, ["k", "k"]);
  });
});

describe("FakeProvider", () => {
  test("same idempotency key returns the same intent; the decline card declines", async () => {
    FakeProvider.reset();
    const f = new FakeProvider();
    const base = { amount: 1000, currency: "usd", customerId: "cus", offSession: true, description: "d", metadata: {} };
    const a = await f.createPaymentIntent("acct", { ...base, paymentMethodId: "pm_fake_visa" }, "k1");
    const b = await f.createPaymentIntent("acct", { ...base, paymentMethodId: "pm_fake_visa" }, "k1");
    assert.equal(a.id, b.id);
    assert.equal(a.status, "succeeded");
    const d = await f.createPaymentIntent("acct", { ...base, paymentMethodId: "pm_fake_declined" }, "k2");
    assert.equal(d.status, "requires_payment_method");
    assert.equal((await f.listPaymentIntents("acct", 0)).length, 2);
  });

  test("providerFromEnv: fake outside production, none in production without a key", () => {
    assert.equal(providerFromEnv({ NODE_ENV: "development" })?.mode, "fake");
    assert.equal(providerFromEnv({ NODE_ENV: "production" }), null);
    assert.equal(providerFromEnv({ STRIPE_SECRET_KEY: "sk_test_1" })?.mode, "stripe");
    assert.equal(providerFromEnv({ NODE_ENV: "production", PAYMENTS_DEMO: "1" })?.mode, "fake");
    assert.equal(providerFromEnv({ NODE_ENV: "production", PAYMENTS_DEMO: "1", VERCEL_ENV: "production" }), null);
  });
});
