// What the billing engine needs from a payment processor. Stripe implements it
// over plain fetch (stripe.ts); FakeProvider (fake.ts) implements it in memory
// so local demos and tests run without keys or network.
//
// Every write takes an idempotency key. Pass a key derived from our own row id
// (never random), so a retry after a crash or timeout returns the same object
// instead of charging twice.

export type ProviderMode = "stripe" | "fake";

export type Card = { brand: string; last4: string; expMonth: number; expYear: number };

export type AccountStatus = {
  id: string;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  /** Why Stripe has paused the account, e.g. "requirements.past_due". */
  disabledReason: string | null;
  livemode: boolean;
};

export type SetupSession = {
  id: string;
  url: string | null;
  status: "open" | "complete" | "expired";
  customerId: string | null;
  paymentMethodId: string | null;
  card: Card | null;
  metadata: Record<string, string>;
};

/** Stripe PaymentIntent statuses we act on. */
export type IntentStatus = "succeeded" | "processing" | "requires_payment_method" | "requires_action" | "requires_confirmation" | "requires_capture" | "canceled";

export type PaymentIntentView = {
  id: string;
  status: IntentStatus;
  amount: number;
  amountReceived: number;
  currency: string;
  /** Our ids: tenant_id, invoice_id, payment_id. */
  metadata: Record<string, string>;
  card: { brand: string; last4: string } | null;
  chargeId: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  created: number;
};

export type RefundView = {
  id: string;
  status: "pending" | "requires_action" | "succeeded" | "failed" | "canceled";
  amount: number;
  paymentIntentId: string | null;
  metadata: Record<string, string>;
};

export type CreateIntent = {
  amount: number;
  currency: string;
  customerId: string;
  paymentMethodId: string;
  /** true for autopay (customer not present), false at the front desk. */
  offSession: boolean;
  description: string;
  metadata: Record<string, string>;
  /** Optional platform fee on top of Stripe's, in minor units. */
  applicationFee?: number;
};

export interface PaymentProvider {
  readonly mode: ProviderMode;
  createAccount(input: { businessName: string; email?: string; country?: string; metadata: Record<string, string> }, idempotencyKey: string): Promise<AccountStatus>;
  accountOnboardingUrl(accountId: string, urls: { refreshUrl: string; returnUrl: string }): Promise<string>;
  getAccount(accountId: string): Promise<AccountStatus>;

  createCustomer(accountId: string, input: { name: string; email?: string | null; metadata: Record<string, string> }, idempotencyKey: string): Promise<{ id: string }>;
  /** Hosted page where the customer saves a card (Checkout in setup mode). No card data touches our servers. */
  createSetupSession(accountId: string, input: { customerId: string; currency: string; successUrl: string; cancelUrl: string; metadata: Record<string, string> }): Promise<SetupSession>;
  getSetupSession(accountId: string, sessionId: string): Promise<SetupSession>;

  createPaymentIntent(accountId: string, input: CreateIntent, idempotencyKey: string): Promise<PaymentIntentView>;
  getPaymentIntent(accountId: string, id: string): Promise<PaymentIntentView>;
  /** Newest first. Used by nightly reconciliation. */
  listPaymentIntents(accountId: string, createdGte: number): Promise<PaymentIntentView[]>;

  createRefund(accountId: string, input: { paymentIntentId: string; amount: number; metadata: Record<string, string> }, idempotencyKey: string): Promise<RefundView>;
}

export class ProviderError extends Error {
  readonly status: number;
  /** Stripe error code, e.g. card_declined, idempotency_key_in_use. */
  readonly code: string | null;
  /** Retrying the same request may work (network, 5xx, 429, lock timeout). */
  readonly retryable: boolean;
  constructor(message: string, status: number, code: string | null, retryable: boolean) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}
