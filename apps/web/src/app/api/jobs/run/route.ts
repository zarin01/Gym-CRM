import { timingSafeEqual } from "node:crypto";
import { jobStats, pruneJobs } from "@gym/db";
import { processJobs, scheduleBilling } from "@/lib/jobs";
import { reportError } from "@/lib/observability/sentry";

export const maxDuration = 60;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/**
 * Job worker, called every minute by Vercel Cron (vercel.json) with
 * Authorization: Bearer $CRON_SECRET. Queues billing per gym, runs ready jobs
 * and retries, prunes old ones, and alerts if the queue is backing up or has dead jobs.
 */
export async function GET(req: Request) {
  if (!authorized(req)) return new Response("Not found", { status: 404 });
  const billingGyms = await scheduleBilling();
  const result = await processJobs({ limit: 200, budgetMs: 45_000 });
  const pruned = await pruneJobs();
  const stats = await jobStats();
  if (stats.oldestReadySeconds > 15 * 60) {
    await reportError({ platform: "node", type: "JobQueueBacklog", message: `Oldest ready job has waited ${stats.oldestReadySeconds}s`, tags: { area: "jobs" } });
  }
  return Response.json({ ...result, pruned, stats, billingGyms });
}
