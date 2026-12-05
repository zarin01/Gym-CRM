import "server-only";
import { type Email, sendEmail } from "@gym/email";
import { reportError } from "./observability/sentry";

/**
 * Send a transactional email. Returns false instead of throwing, so a mail
 * outage never breaks the action that triggered it; failures go to Sentry.
 */
export async function deliver(email: Email): Promise<boolean> {
  try {
    await sendEmail(email);
    return true;
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    await reportError({ platform: "node", type: err.name, message: err.message, stack: err.stack, tags: { area: "email", kind: email.tags?.kind ?? "unknown" } });
    return false;
  }
}
