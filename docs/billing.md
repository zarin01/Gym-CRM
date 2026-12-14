# Billing

Memberships, family billing, autopay with retries, the past-due list, front-desk
checkout and member receipts. Billing accuracy is the top complaint about other
gym software, so this is built for correctness first.

## The model

- **Stripe Connect.** Each gym has its own Stripe account (Standard-style: full
  Stripe Dashboard, the gym pays Stripe's fees and owns disputes). We make
  *direct charges* on that account, so money goes straight to the gym and never
  sits with us. The owner connects it from **Billing → Connect Stripe**.
- **Our own billing engine, not Stripe Billing.** We charge saved cards with
  PaymentIntents. That avoids Stripe Billing's extra fee and gives us full
  control over family pricing, holds and retries. The ledger lives in Postgres:
  - `invoice` what someone owes (autopay: one per payer per bill date, the
    whole family on it; desk: one per sale)
  - `invoice_line` one membership period or item. A unique index on
    `(membership_id, period_start)` makes it impossible to bill the same
    period twice, whatever the code does.
  - `payment` one attempt to collect. Card payments map 1:1 to a PaymentIntent.
  - `refund`, `billing_customer` (payer + card on file, display only),
    `payment_account` (the gym's Stripe account), `stripe_event`,
    `reconciliation_run`.
- **Prices are locked in.** `membership.price_cents` is set when the membership
  starts. Changing a plan's price only affects new members.
- **Family pricing.** The household's billing adult pays for everyone. The
  first person on recurring plans pays full price, each extra person pays the
  plan's family price (if it has one). Set it per plan on the Billing page.

## How a charge stays correct

1. A short transaction records a `pending` payment row.
2. After commit we call Stripe with idempotency key `pay_<payment id>`.
3. A second transaction applies Stripe's answer (`applyIntent`).

The same answer also arrives by webhook and by the nightly reconciliation.
Every step is idempotent and only moves forward, so order and duplicates don't
matter. If we crash between 1 and 3, reconciliation re-sends the identical
request: Stripe returns the same PaymentIntent instead of charging twice.

- **Webhooks** (`/api/webhooks/stripe`): signature checked on the raw body
  (5-minute tolerance), event id recorded so a redelivery is applied once,
  PaymentIntent re-fetched so out-of-order events can't regress state. A
  handler error answers 500 and Stripe retries for 3 days.
- **Autopay** runs hourly per gym (the every-minute cron queues one job per gym
  per hour; job keys dedupe). Bill dates use the gym's time zone. Monthly bills
  keep the start day, clamped to short months (31st → Feb 28 → Mar 31).
- **Retries** after a failed card: 1, 3, 5 and 7 days, then it stays on the
  past-due list for staff. Saving a new card retries everything owed at once.
- **Reconciliation** runs nightly per gym: lists the last 3 days of Stripe
  PaymentIntents, applies anything we missed, finishes or fails interrupted
  charges, and reports differences (charges made outside the app, payments
  Stripe doesn't have) to Sentry and the Billing page.

## Who can do what

RLS enforces it; `permissions.ts` mirrors it for the UI.

| | Owner | Admin | Front desk | Coach | Member |
|---|---|---|---|---|---|
| Connect Stripe | ✓ | | | | |
| See billing, past due, charge, take cash | ✓ | ✓ | ✓ | | |
| Refund, void, edit prices | ✓ | ✓ | | | |
| Own receipts and card | | | | | ✓ (the paying adult) |

Background work (autopay, webhooks, reconciliation) runs as the
`system:billing` principal via `withSystemContext(tenantId)`: owner rights at
that one gym only, recorded in the audit log. Logins can never carry that id.

## Running it

**Local demo (no keys).** Leave `STRIPE_SECRET_KEY` empty: an in-memory demo
processor stands in for Stripe. "Connect Stripe" completes instantly, and the
card page offers two test cards (4242 works, 0341 declines). The seed adds a
demo account, cards, three months of receipts and three past-due families to
each demo gym (`pnpm db:migrate && pnpm db:seed`, also for gyms seeded before).
Press **Run billing now** on the Billing page instead of waiting for the cron.

**Stripe test mode.**
1. Create a Stripe account, turn on Connect (Settings → Connect), and copy the
   test secret key into `STRIPE_SECRET_KEY` (`sk_test_...`).
2. Add a webhook endpoint for **connected accounts** pointing at
   `https://<app>/api/webhooks/stripe` with events `account.updated`,
   `payment_intent.*`, `checkout.session.completed`, `refund.*`, and put its
   signing secret in `STRIPE_WEBHOOK_SECRET`. Locally:
   `stripe listen --forward-connect-to localhost:3002/api/webhooks/stripe`.
3. As the gym owner, open Billing → Connect Stripe and finish Stripe's test
   onboarding.

Live keys are refused on purpose until the pilot gym bills one full cycle with
zero errors (roadmap gate B).

## Not built yet

- Card readers (Stripe Terminal) at the desk: card on file and cash only.
- Sales tax, pro-rating, holds that pause billing dates, cancellation flows in
  the member app (the sheets there are still placeholders).
- One shared bill date per family when members joined on different days.
- Emails for failed payments and receipts (nothing is sent anywhere yet).
