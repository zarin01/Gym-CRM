// In-memory stand-in for Stripe, for local demos and tests (never production).
// Behaves like test mode with the two test cards that matter for billing:
//   pm_fake_visa      always succeeds (Visa 4242)
//   pm_fake_declined  always declines (Visa 0341, "card_declined")
// Same idempotency key = same object back, like Stripe.
// State lives on globalThis so it survives Next.js dev reloads.
import { createHash } from "node:crypto";
import type { AccountStatus, Card, CreateIntent, PaymentIntentView, PaymentProvider, RefundView, SetupSession } from "./types.ts";

export const FAKE_CARDS: Record<string, Card & { declines: boolean }> = {
  pm_fake_visa: { brand: "visa", last4: "4242", expMonth: 12, expYear: 2030, declines: false },
  pm_fake_declined: { brand: "visa", last4: "0341", expMonth: 12, expYear: 2030, declines: true },
};

type Store = {
  intents: Map<string, PaymentIntentView & { account: string }>;
  byKey: Map<string, string>;
  sessions: Map<string, SetupSession & { account: string; successUrl: string; cancelUrl: string }>;
  refunds: Map<string, RefundView>;
};

const g = globalThis as { __gymFakeStripe?: Store };
const store = (): Store => (g.__gymFakeStripe ??= { intents: new Map(), byKey: new Map(), sessions: new Map(), refunds: new Map() });

const short = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 20);

export class FakeProvider implements PaymentProvider {
  readonly mode = "fake" as const;
  readonly appUrl: string;
  constructor(appUrl = "http://localhost:3000") {
    this.appUrl = appUrl;
  }

  /** Forget everything (tests). */
  static reset() {
    g.__gymFakeStripe = undefined;
  }

  async createAccount(_input: { businessName: string }, idempotencyKey: string): Promise<AccountStatus> {
    return this.getAccount(`acct_fake_${short(idempotencyKey)}`);
  }

  async accountOnboardingUrl(_accountId: string, urls: { refreshUrl: string; returnUrl: string }) {
    // No forms to fill in: onboarding is instantly complete.
    return urls.returnUrl;
  }

  async getAccount(accountId: string): Promise<AccountStatus> {
    return { id: accountId, chargesEnabled: true, payoutsEnabled: true, detailsSubmitted: true, disabledReason: null, livemode: false };
  }

  async createCustomer(_accountId: string, _input: { name: string }, idempotencyKey: string) {
    return { id: `cus_fake_${short(idempotencyKey)}` };
  }

  async createSetupSession(accountId: string, input: { customerId: string; currency: string; successUrl: string; cancelUrl: string; metadata: Record<string, string> }) {
    const id = `cs_fake_${short(`${input.customerId}:${Date.now()}:${Math.random()}`)}`;
    const s = { id, url: `${this.appUrl}/fake-stripe/setup/${id}`, status: "open" as const, customerId: input.customerId, paymentMethodId: null, card: null, metadata: input.metadata };
    store().sessions.set(id, { ...s, account: accountId, successUrl: input.successUrl, cancelUrl: input.cancelUrl });
    return s;
  }

  async getSetupSession(_accountId: string, sessionId: string): Promise<SetupSession> {
    const s = store().sessions.get(sessionId);
    if (!s) return { id: sessionId, url: null, status: "expired", customerId: null, paymentMethodId: null, card: null, metadata: {} };
    const { account: _a, successUrl: _s, cancelUrl: _c, ...view } = s;
    return view;
  }

  /** The fake hosted page calls this. Returns where to send the browser. */
  completeSetup(sessionId: string, paymentMethodId: keyof typeof FAKE_CARDS | null): string | null {
    const s = store().sessions.get(sessionId);
    if (s?.status !== "open") return null;
    if (!paymentMethodId) return s.cancelUrl;
    const { declines: _d, ...card } = FAKE_CARDS[paymentMethodId]!;
    Object.assign(s, { status: "complete", paymentMethodId, card });
    return s.successUrl.replace("{CHECKOUT_SESSION_ID}", sessionId);
  }

  async createPaymentIntent(accountId: string, input: CreateIntent, idempotencyKey: string): Promise<PaymentIntentView> {
    const st = store();
    const existing = st.byKey.get(idempotencyKey);
    if (existing) return { ...st.intents.get(existing)! };
    const card = FAKE_CARDS[input.paymentMethodId];
    const ok = card ? !card.declines : false;
    const pi = {
      id: `pi_fake_${short(idempotencyKey)}`,
      status: ok ? ("succeeded" as const) : ("requires_payment_method" as const),
      amount: input.amount,
      amountReceived: ok ? input.amount : 0,
      currency: input.currency.toLowerCase(),
      metadata: { ...input.metadata },
      card: card ? { brand: card.brand, last4: card.last4 } : null,
      chargeId: ok ? `ch_fake_${short(idempotencyKey)}` : null,
      failureCode: ok ? null : card ? "card_declined" : "resource_missing",
      failureMessage: ok ? null : card ? "Your card was declined." : "No such payment method.",
      created: Math.floor(Date.now() / 1000),
    };
    st.intents.set(pi.id, { ...pi, account: accountId });
    st.byKey.set(idempotencyKey, pi.id);
    return { ...pi };
  }

  async getPaymentIntent(_accountId: string, id: string): Promise<PaymentIntentView> {
    const pi = store().intents.get(id);
    if (!pi) throw new Error(`No such payment_intent: ${id}`);
    const { account: _a, ...view } = pi;
    return view;
  }

  async listPaymentIntents(accountId: string, createdGte: number): Promise<PaymentIntentView[]> {
    return [...store().intents.values()]
      .filter((p) => p.account === accountId && p.created >= createdGte)
      .map(({ account: _a, ...v }) => v)
      .sort((a, b) => b.created - a.created);
  }

  async createRefund(_accountId: string, input: { paymentIntentId: string; amount: number; metadata: Record<string, string> }, idempotencyKey: string): Promise<RefundView> {
    const id = `re_fake_${short(idempotencyKey)}`;
    const st = store();
    const prev = st.refunds.get(id);
    if (prev) return prev;
    const r: RefundView = { id, status: "succeeded", amount: input.amount, paymentIntentId: input.paymentIntentId, metadata: input.metadata };
    st.refunds.set(id, r);
    return r;
  }
}
