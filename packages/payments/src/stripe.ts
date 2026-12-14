// Stripe over plain fetch (no SDK, per the repo's minimal-deps policy).
// Connect model: each gym has its own Stripe account, created with controller
// properties equivalent to a Standard account (full Dashboard, the gym pays
// Stripe's fees and owns disputes). We make direct charges on that account by
// sending the Stripe-Account header, so money never sits with the platform.
import { setTimeout as sleep } from "node:timers/promises";
import {
  type AccountStatus,
  type Card,
  type CreateIntent,
  type IntentStatus,
  type PaymentIntentView,
  type PaymentProvider,
  ProviderError,
  type RefundView,
  type SetupSession,
} from "./types.ts";

/** Pinned so Stripe can't change response shapes under us. Bump deliberately. */
export const STRIPE_API_VERSION = "2026-11-18.endive";

type Params = { [k: string]: string | number | boolean | null | undefined | Params | (string | number)[] };

/** Stripe's form encoding: a[b][c]=v, arrays as a[]=v. Null/undefined skipped. */
export function formEncode(params: Params, prefix = ""): string {
  const out: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) for (const item of v) out.push(`${encodeURIComponent(`${key}[]`)}=${encodeURIComponent(String(item))}`);
    else if (typeof v === "object") {
      const inner = formEncode(v, key);
      if (inner) out.push(inner);
    } else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out.join("&");
}

type Raw = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number => (typeof v === "number" ? v : 0);
const obj = (v: unknown): Raw | null => (v && typeof v === "object" ? (v as Raw) : null);
const meta = (v: unknown): Record<string, string> => {
  const o = obj(v) ?? {};
  return Object.fromEntries(Object.entries(o).filter(([, x]) => typeof x === "string")) as Record<string, string>;
};

function toAccount(a: Raw): AccountStatus {
  return {
    id: String(a.id),
    chargesEnabled: a.charges_enabled === true,
    payoutsEnabled: a.payouts_enabled === true,
    detailsSubmitted: a.details_submitted === true,
    disabledReason: str(obj(a.requirements)?.disabled_reason),
    livemode: a.livemode === true,
  };
}

function toCard(pm: Raw | null): Card | null {
  const c = obj(pm?.card);
  if (!c) return null;
  return { brand: String(c.brand ?? "card"), last4: String(c.last4 ?? ""), expMonth: num(c.exp_month), expYear: num(c.exp_year) };
}

export function toIntent(p: Raw): PaymentIntentView {
  const err = obj(p.last_payment_error);
  const pm = obj(p.payment_method) ?? obj(err?.payment_method);
  const card = toCard(pm);
  const charge = p.latest_charge;
  return {
    id: String(p.id),
    status: String(p.status) as IntentStatus,
    amount: num(p.amount),
    amountReceived: num(p.amount_received),
    currency: String(p.currency ?? "usd"),
    metadata: meta(p.metadata),
    card: card ? { brand: card.brand, last4: card.last4 } : null,
    chargeId: typeof charge === "string" ? charge : str(obj(charge)?.id),
    failureCode: str(err?.decline_code) ?? str(err?.code),
    failureMessage: str(err?.message),
    created: num(p.created),
  };
}

function toRefund(r: Raw): RefundView {
  return {
    id: String(r.id),
    status: String(r.status) as RefundView["status"],
    amount: num(r.amount),
    paymentIntentId: str(r.payment_intent),
    metadata: meta(r.metadata),
  };
}

function toSetup(s: Raw): SetupSession {
  const si = obj(s.setup_intent);
  const pm = obj(si?.payment_method);
  return {
    id: String(s.id),
    url: str(s.url),
    status: String(s.status) as SetupSession["status"],
    customerId: typeof s.customer === "string" ? s.customer : str(obj(s.customer)?.id),
    paymentMethodId: pm ? String(pm.id) : str(si?.payment_method),
    card: toCard(pm),
    metadata: meta(s.metadata),
  };
}

export type StripeOptions = {
  secretKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Extra tries on network errors, 429 and 5xx (same idempotency key). */
  maxRetries?: number;
};

export class StripeProvider implements PaymentProvider {
  readonly mode = "stripe" as const;
  #key: string;
  #base: string;
  #fetch: typeof fetch;
  #retries: number;

  constructor(opts: StripeOptions) {
    if (!/^(sk|rk)_test_/.test(opts.secretKey)) {
      // Test mode only until the pilot gym signs off on a full billing cycle (roadmap gate B).
      throw new Error("Only Stripe test keys (sk_test_/rk_test_) are allowed for now.");
    }
    this.#key = opts.secretKey;
    this.#base = opts.baseUrl ?? "https://api.stripe.com";
    this.#fetch = opts.fetch ?? fetch;
    this.#retries = opts.maxRetries ?? 2;
  }

  async #call(method: "GET" | "POST", path: string, opts: { params?: Params; account?: string; idempotencyKey?: string } = {}): Promise<Raw> {
    const body = opts.params ? formEncode(opts.params) : "";
    const url = method === "GET" && body ? `${this.#base}${path}?${body}` : `${this.#base}${path}`;
    const headers: Record<string, string> = { authorization: `Bearer ${this.#key}`, "stripe-version": STRIPE_API_VERSION };
    if (opts.account) headers["stripe-account"] = opts.account;
    if (method === "POST") {
      headers["content-type"] = "application/x-www-form-urlencoded";
      // Without a key a retried POST could double-charge, so every POST gets one.
      if (!opts.idempotencyKey) throw new Error(`POST ${path} needs an idempotency key`);
      headers["idempotency-key"] = opts.idempotencyKey;
    }
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.#fetch(url, { method, headers, body: method === "POST" ? body : undefined, signal: AbortSignal.timeout(30_000) });
      } catch (e) {
        if (attempt < this.#retries) {
          await sleep(500 * 3 ** attempt);
          continue;
        }
        throw new ProviderError(`Stripe unreachable: ${(e as Error).message}`, 0, null, true);
      }
      const json = (await res.json().catch(() => ({}))) as Raw;
      if (res.ok) return json;
      const err = obj(json.error) ?? {};
      // A declined card comes back as 402 with the PaymentIntent attached: that's a result, not an error.
      const pi = obj(err.payment_intent);
      if (pi && method === "POST" && path === "/v1/payment_intents") return pi;
      const shouldRetry = res.headers.get("stripe-should-retry");
      const retryable = shouldRetry ? shouldRetry === "true" : res.status === 429 || res.status >= 500 || err.code === "lock_timeout";
      if (retryable && attempt < this.#retries) {
        await sleep(500 * 3 ** attempt);
        continue;
      }
      throw new ProviderError(str(err.message) ?? `Stripe ${res.status}`, res.status, str(err.code), retryable);
    }
  }

  async createAccount(input: { businessName: string; email?: string; country?: string; metadata: Record<string, string> }, idempotencyKey: string) {
    const a = await this.#call("POST", "/v1/accounts", {
      idempotencyKey,
      params: {
        // Standard-style account: the gym owns it, logs into the full Stripe Dashboard,
        // pays Stripe's fees and handles its own disputes.
        controller: {
          stripe_dashboard: { type: "full" },
          fees: { payer: "account" },
          losses: { payments: "stripe" },
          requirement_collection: "stripe",
        },
        country: input.country,
        email: input.email,
        business_profile: { name: input.businessName },
        metadata: input.metadata,
      },
    });
    return toAccount(a);
  }

  async accountOnboardingUrl(accountId: string, urls: { refreshUrl: string; returnUrl: string }) {
    // Account links are single-use and short-lived; a fresh key each time is correct here.
    const l = await this.#call("POST", "/v1/account_links", {
      idempotencyKey: `acctlink_${accountId}_${Date.now()}`,
      params: { account: accountId, refresh_url: urls.refreshUrl, return_url: urls.returnUrl, type: "account_onboarding" },
    });
    return String(l.url);
  }

  async getAccount(accountId: string) {
    return toAccount(await this.#call("GET", `/v1/accounts/${encodeURIComponent(accountId)}`));
  }

  async createCustomer(accountId: string, input: { name: string; email?: string | null; metadata: Record<string, string> }, idempotencyKey: string) {
    const c = await this.#call("POST", "/v1/customers", { account: accountId, idempotencyKey, params: { name: input.name, email: input.email ?? undefined, metadata: input.metadata } });
    return { id: String(c.id) };
  }

  async createSetupSession(accountId: string, input: { customerId: string; currency: string; successUrl: string; cancelUrl: string; metadata: Record<string, string> }) {
    const s = await this.#call("POST", "/v1/checkout/sessions", {
      account: accountId,
      idempotencyKey: `setup_${input.customerId}_${Date.now()}`,
      params: {
        mode: "setup",
        customer: input.customerId,
        currency: input.currency.toLowerCase(),
        allowed_payment_method_types: ["card"],
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        metadata: input.metadata,
        setup_intent_data: { metadata: input.metadata },
      },
    });
    return toSetup(s);
  }

  async getSetupSession(accountId: string, sessionId: string) {
    const s = await this.#call("GET", `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      account: accountId,
      params: { expand: ["setup_intent.payment_method"] },
    });
    return toSetup(s);
  }

  async createPaymentIntent(accountId: string, input: CreateIntent, idempotencyKey: string) {
    const p = await this.#call("POST", "/v1/payment_intents", {
      account: accountId,
      idempotencyKey,
      params: {
        amount: input.amount,
        currency: input.currency.toLowerCase(),
        customer: input.customerId,
        payment_method: input.paymentMethodId,
        confirm: true,
        off_session: input.offSession ? true : undefined,
        // Saved card only: never redirect (nobody is there to follow it).
        automatic_payment_methods: { enabled: true, allow_redirects: "never" },
        description: input.description,
        metadata: input.metadata,
        application_fee_amount: input.applicationFee || undefined,
        expand: ["payment_method"],
      },
    });
    return toIntent(p);
  }

  async getPaymentIntent(accountId: string, id: string) {
    return toIntent(await this.#call("GET", `/v1/payment_intents/${encodeURIComponent(id)}`, { account: accountId, params: { expand: ["payment_method"] } }));
  }

  async listPaymentIntents(accountId: string, createdGte: number) {
    const out: PaymentIntentView[] = [];
    let after: string | undefined;
    // Cap pages so one huge gym can't stall the nightly run; it resumes tomorrow.
    for (let page = 0; page < 20; page++) {
      const r = await this.#call("GET", "/v1/payment_intents", {
        account: accountId,
        params: { limit: 100, created: { gte: createdGte }, starting_after: after, expand: ["data.payment_method"] },
      });
      const data = Array.isArray(r.data) ? (r.data as Raw[]) : [];
      out.push(...data.map(toIntent));
      if (r.has_more !== true || data.length === 0) break;
      after = String(data.at(-1)!.id);
    }
    return out;
  }

  async createRefund(accountId: string, input: { paymentIntentId: string; amount: number; metadata: Record<string, string> }, idempotencyKey: string) {
    const r = await this.#call("POST", "/v1/refunds", {
      account: accountId,
      idempotencyKey,
      params: { payment_intent: input.paymentIntentId, amount: input.amount, metadata: input.metadata },
    });
    return toRefund(r);
  }
}

export { toRefund, toSetup, toAccount };
