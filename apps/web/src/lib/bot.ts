import "server-only";
import { reportError } from "./observability/sentry";

/** Hidden field real people never fill in. Bots that fill every input do. */
export const HONEYPOT_FIELD = "company_website";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type BotAction = "sign_in" | "sign_up" | "password_reset";

let warned = false;

/**
 * Returns an error message if the form looks automated, or null.
 *  1. Honeypot: always on, free.
 *  2. Cloudflare Turnstile: on when TURNSTILE_SECRET_KEY is set (and the site
 *     key on the client). Invisible for most people; fails closed if
 *     Cloudflare can't be reached.
 */
export async function botCheck(data: FormData, action: BotAction, ip: string | null): Promise<string | null> {
  if (String(data.get(HONEYPOT_FIELD) ?? "") !== "") return "Something went wrong. Please try again.";

  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (process.env.NODE_ENV === "production" && !warned) {
      warned = true;
      console.warn("TURNSTILE_SECRET_KEY is not set: bot protection on auth forms is honeypot-only.");
    }
    return null;
  }
  const token = String(data.get("cf-turnstile-response") ?? "");
  if (!token || token.length > 2048) return "Please complete the check below and try again.";

  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(8000) });
    const out = (await res.json()) as { success?: boolean; action?: string; "error-codes"?: string[] };
    if (out.success && (!out.action || out.action === action)) return null;
    return "Please complete the check below and try again.";
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    await reportError({ platform: "node", type: err.name, message: `turnstile: ${err.message}`, tags: { area: "bot-check" } });
    return "We couldn't verify you're human just now. Please try again in a minute.";
  }
}
