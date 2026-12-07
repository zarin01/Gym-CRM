import "server-only";
import { type Db, enqueueJob, type Job, type JobHandler, PermanentJobError, runJobs, type Tx } from "@gym/db";
import { type Email, EmailError, sendEmail } from "@gym/email";
import { after } from "next/server";
import { reportError } from "./observability/sentry";

/**
 * Job handlers. Billing (charge retries, dunning) and nightly Stripe
 * reconciliation register here when Stripe lands; the queue, retries and
 * dead-job alerts are already in place for them.
 */
export const handlers: Record<string, JobHandler> = {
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
