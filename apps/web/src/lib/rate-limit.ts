import "server-only";
import { type RateRule, rateLimitHit } from "@gym/db";
import { headers } from "next/headers";
import { clientIp } from "./client-ip";

/**
 * Limits for flows people (and bots) hammer. Each action checks every rule
 * that applies: per IP stops one source spraying many accounts, per email
 * stops many sources (a botnet) guessing one account's password.
 */
export const LIMITS = {
  signInIp: { window: 15 * 60, max: 30 },
  signInEmail: { window: 15 * 60, max: 10 },
  signUpIp: { window: 60 * 60, max: 10 },
  resetRequestIp: { window: 15 * 60, max: 10 },
  resetRequestEmail: { window: 60 * 60, max: 3 },
  resetSubmitIp: { window: 15 * 60, max: 20 },
  twoFactorIp: { window: 15 * 60, max: 20 },
  twoFactorUser: { window: 15 * 60, max: 10 },
  inviteUser: { window: 60 * 60, max: 30 },
  inviteGym: { window: 24 * 60 * 60, max: 200 },
  inviteAcceptIp: { window: 15 * 60, max: 30 },
} as const satisfies Record<string, RateRule>;

export type LimitName = keyof typeof LIMITS;

/**
 * Count one hit on each [rule, subject] pair. Returns null if all allow it,
 * or a friendly message with the longest wait.
 * A null subject (e.g. unknown IP) still counts, in a shared bucket.
 */
export async function checkLimits(checks: [LimitName, string | null][]): Promise<string | null> {
  let wait = 0;
  for (const [name, subject] of checks) {
    const r = await rateLimitHit(`${name}:${subject ?? "unknown"}`, LIMITS[name]);
    if (!r.allowed) wait = Math.max(wait, r.retryAfter);
  }
  if (!wait) return null;
  const minutes = Math.ceil(wait / 60);
  return `Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

export async function requestIp(): Promise<string | null> {
  return clientIp(await headers());
}
