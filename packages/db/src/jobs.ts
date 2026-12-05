import { sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "./client.ts";
import { decryptField, encryptField } from "./crypto.ts";

/**
 * Background jobs on Postgres (tables and functions: migrations 0009/0010).
 *
 *   await enqueueJob(tx, "email.send", email, { key: `invite:${id}` })
 *
 * Enqueue inside the same transaction as the change that needs the job (the
 * outbox pattern): if the change rolls back, so does the job. A worker
 * (runJobs) claims ready jobs with SKIP LOCKED, calls the handler, and on
 * failure retries with exponential backoff (30s, 1m, 2m... capped at 1h, with
 * jitter). After maxAttempts the job is "dead" and onDead fires (we report
 * it to Sentry), so nothing fails silently.
 *
 * Handlers must be idempotent: a job can run twice if a worker dies after the
 * side effect but before marking it done. Pass an idempotency key downstream
 * (Resend, Stripe) to make that safe.
 */

export type JobKind = `${string}.${string}`;
export type EnqueueOptions = { key?: string; runAt?: Date; maxAttempts?: number };
export type Job<P = unknown> = { id: number; tenantId: string | null; kind: JobKind; payload: P; attempts: number; maxAttempts: number };
export type JobHandler = (job: Job) => Promise<void>;

/** Throw this from a handler when retrying can't help (bad address, missing record). */
export class PermanentJobError extends Error {}

const aad = (kind: string) => `job.payload:${kind}`;

export async function enqueueJob(txOrDb: Tx | Db, kind: JobKind, payload: unknown, opts: EnqueueOptions = {}): Promise<number> {
  const enc = encryptField(JSON.stringify(payload), aad(kind));
  const rows = await txOrDb.execute<{ id: string }>(
    sql`select app_job_enqueue(${kind}, ${enc}, ${opts.runAt ?? null}::timestamptz, ${opts.key ?? null}, ${opts.maxAttempts ?? 8}) as id`,
  );
  return Number(rows[0]!.id);
}

/** Seconds until the next try after `attempt` failures: 30s doubling, capped at 1h, ±20% jitter. */
export function backoffSeconds(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(3600, 30 * 2 ** Math.max(0, attempt - 1));
  return Math.max(1, Math.round(base * (0.8 + 0.4 * random())));
}

export type RunOptions = {
  /** Most jobs to process in this run. */
  limit?: number;
  /** Stop claiming new jobs after this long (serverless time limits). */
  budgetMs?: number;
  /** How long a claimed job is ours before another worker may retry it. */
  leaseSeconds?: number;
  onDead?: (job: Job, error: Error) => Promise<void> | void;
  db?: Db;
};

export type RunResult = { done: number; retried: number; dead: number };

export async function runJobs(handlers: Record<string, JobHandler>, opts: RunOptions = {}): Promise<RunResult> {
  const db = opts.db ?? getDb();
  const limit = opts.limit ?? 50;
  const deadline = Date.now() + (opts.budgetMs ?? 45_000);
  const result: RunResult = { done: 0, retried: 0, dead: 0 };
  let processed = 0;

  while (processed < limit && Date.now() < deadline) {
    const batch = await db.execute<{ id: string; tenant_id: string | null; kind: JobKind; payload_enc: string; attempts: number; max_attempts: number }>(
      sql`select * from app_job_claim(${Math.min(10, limit - processed)}, ${opts.leaseSeconds ?? 300})`,
    );
    if (batch.length === 0) break;
    for (const row of batch) {
      processed++;
      const base = { id: Number(row.id), tenantId: row.tenant_id, kind: row.kind, attempts: row.attempts, maxAttempts: row.max_attempts };
      let job: Job = { ...base, payload: undefined };
      try {
        job = { ...base, payload: JSON.parse(decryptField(row.payload_enc, aad(row.kind))) };
        const handler = handlers[row.kind];
        if (!handler) throw new PermanentJobError(`no handler for ${row.kind}`);
        await handler(job);
        await db.execute(sql`select app_job_complete(${job.id})`);
        result.done++;
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        const retry = err instanceof PermanentJobError ? null : backoffSeconds(row.attempts);
        const [r] = await db.execute<{ status: string }>(sql`select app_job_fail(${job.id}, ${`${err.name}: ${err.message}`}, ${retry}) as status`);
        if (r?.status === "dead") {
          result.dead++;
          await opts.onDead?.(job, err);
        } else {
          result.retried++;
        }
      }
    }
  }
  return result;
}

export type JobStats = { queued: number; running: number; dead: number; oldestReadySeconds: number };

export async function jobStats(db: Db = getDb()): Promise<JobStats> {
  const [r] = await db.execute<{ queued: number; running: number; dead: number; oldest_ready_seconds: number }>(sql`select * from app_job_stats()`);
  return { queued: r!.queued, running: r!.running, dead: r!.dead, oldestReadySeconds: r!.oldest_ready_seconds };
}

/** Delete old finished jobs and expired rate-limit counters. */
export async function pruneJobs(db: Db = getDb()): Promise<number> {
  const [r] = await db.execute<{ n: number }>(sql`select app_job_prune() as n`);
  return r!.n;
}
