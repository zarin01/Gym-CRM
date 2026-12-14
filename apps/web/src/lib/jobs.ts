import "server-only";
import { billingTenants, type Db, enqueueJob, getDb, type Job, type JobHandler, localDate, PermanentJobError, reconcile, runAutopay, runJobs, sql, type Tx } from "@gym/db";
import { type Email, EmailError, sendEmail } from "@gym/email";
import { after } from "next/server";
import { reportError } from "./observability/sentry";
import { paymentProvider } from "./payments";

const billingPayload = (job: Job) => {
  const tenantId = (job.payload as { tenantId?: string }).tenantId;
  if (!tenantId) throw new PermanentJobError("missing tenantId");
  const provider = paymentProvider();
  if (!provider) throw new PermanentJobError("payments not configured");
  return { tenantId, provider };
};

/** Job handlers. Billing jobs are queued per gym by scheduleBilling(). */
export const handlers: Record<string, JobHandler> = {
  // Bill what's due today and charge new invoices and due retries. Idempotent.
  "billing.autopay": async (job) => {
    const { tenantId, provider } = billingPayload(job);
    await runAutopay(provider, tenantId);
  },
  // Compare the last 3 days with Stripe and fix what the webhooks missed.
  "billing.reconcile": async (job) => {
    const { tenantId, provider } = billingPayload(job);
    const r = await reconcile(provider, tenantId);
    if (r?.issues.length) {
      await reportError({ platform: "node", type: "BillingMismatch", message: `${r.issues.length} reconciliation issue(s): ${r.issues.map((i) => i.kind).join(", ")}`, tags: { area: "billing", tenant: tenantId } });
    }
  },
  "email.send": async (job: Job) => {
    try {
      await sendEmail(job.payload as Email);
    } catch (e) {
      // Bad address or misconfiguration won't fix itself: stop retrying.
      if (e instanceof EmailError && /invalid recipient|invalid tag/.test(e.message)) throw new PermanentJobError(e.message);
      throw e;
    }
  },
};

/** Out of retries: alert, so a lost email or charge is never silent. */
async function onDead(job: Job, err: Error) {
  await reportError({
    platform: "node",
    type: "JobDead",
    message: `${job.kind} failed ${job.attempts}x: ${err.message}`,
    stack: err.stack,
    tags: { area: "jobs", kind: job.kind, ...(job.tenantId ? { tenant: job.tenantId } : {}) },
  });
}

export function processJobs(opts: { limit?: number; budgetMs?: number } = {}) {
  return runJobs(handlers, { ...opts, onDead });
}

/**
 * Run a few ready jobs right after this response is sent, so emails go out in
 * seconds. The every-minute cron (/api/jobs/run) picks up retries and anything
 * this misses.
 */
export function kickJobs() {
  after(async () => {
    try {
      await processJobs({ limit: 10, budgetMs: 15_000 });
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      await reportError({ platform: "node", type: err.name, message: `kickJobs: ${err.message}`, stack: err.stack, tags: { area: "jobs" } });
    }
  });
}

/**
 * Queue an email. Pass the request's transaction to make it part of the same
 * change (rolled back together). Use a stable `key` so retries and double
 * submits send once (it's also passed to Resend as its idempotency key).
 */
export async function queueEmail(txOrDb: Tx | Db, email: Email, key?: string): Promise<void> {
  await enqueueJob(txOrDb, "email.send", { ...email, idempotencyKey: email.idempotencyKey ?? key }, { key: key ? `email:${key}` : undefined });
}

/**
 * Called by the every-minute cron. Queues one autopay job per gym per hour and
 * one reconciliation per gym per local day. Job keys make repeats no-ops, so
 * it doesn't matter how often the cron fires.
 */
export async function scheduleBilling(now = new Date()): Promise<number> {
  const provider = paymentProvider();
  if (!provider) return 0;
  const db = getDb();
  const hour = now.toISOString().slice(0, 13);
  let queued = 0;
  for (const g of await billingTenants(provider, db)) {
    await enqueueJob(db, "billing.autopay", { tenantId: g.tenantId }, { key: `billing:autopay:${g.tenantId}:${hour}`, maxAttempts: 3 });
    await enqueueJob(db, "billing.reconcile", { tenantId: g.tenantId }, { key: `billing:reconcile:${g.tenantId}:${localDate(now, g.timezone)}`, maxAttempts: 5 });
    queued++;
  }
  await db.execute(sql`select app_stripe_event_prune()`);
  return queued;
}
