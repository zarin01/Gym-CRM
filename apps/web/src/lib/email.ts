import "server-only";
import { getDb } from "@gym/db";
import type { Email } from "@gym/email";
import { kickJobs, queueEmail } from "./jobs";

/**
 * Send a transactional email through the job queue: retried with backoff if
 * the provider is down, and reported to Sentry if it finally fails.
 * For emails tied to a database change, call queueEmail(tx, ...) inside that
 * transaction instead, then kickJobs().
 */
export async function deliver(email: Email, key?: string): Promise<void> {
  await queueEmail(getDb(), email, key);
  kickJobs();
}
