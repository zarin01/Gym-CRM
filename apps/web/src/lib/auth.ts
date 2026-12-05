import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { getDb, rateLimitHit, schema } from "@gym/db";
import { passwordResetEmail } from "@gym/email";
import { deliver } from "./email";
import { appUrl } from "./app-url";
import { ipHeaderNames } from "./client-ip";

const RESET_TTL_MINUTES = 60;
export const TRUST_DEVICE_DAYS = 30;

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET must be set (32+ chars)");
  const baseURL = process.env.BETTER_AUTH_URL ?? appUrl();
  const secure = process.env.NODE_ENV === "production" || baseURL.startsWith("https://");
  return betterAuth({
    appName: "Gym CRM",
    secret,
    baseURL,
    trustedOrigins: [baseURL],
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification, twoFactor: schema.twoFactor },
    }),
    // Members can delete their own login (password required). Gym records about
    // them stay with the gym, unlinked; the gym can erase those separately.
    user: { deleteUser: { enabled: true } },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: RESET_TTL_MINUTES * 60,
      revokeSessionsOnPasswordReset: true,
      // Our own link (not Better Auth's callback URL), so the token lands on our page.
      sendResetPassword: async ({ user, token }) => {
        await deliver({
          ...passwordResetEmail({ name: user.name, url: `${appUrl()}/reset-password?token=${encodeURIComponent(token)}`, expiresInMinutes: RESET_TTL_MINUTES }),
          to: user.email,
          tags: { kind: "password_reset" },
        });
        // (Queued: the job payload, reset link included, is encrypted at rest and deleted a week after sending.)
      },
    },
    // 30-day sessions, refreshed daily. Changing 2FA or deleting the account needs
    // a session from the last hour ("fresh"), or the password again.
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24, freshAge: 60 * 60 },
    // Our forms use server actions, which have their own limits (lib/rate-limit.ts).
    // This covers the HTTP endpoints, with counters shared in Postgres across instances.
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      customStorage: { consume: (key, rule) => rateLimitHit(`ba:${key}`, rule) },
    },
    telemetry: { enabled: false },
    advanced: {
      useSecureCookies: secure,
      cookiePrefix: "gymcrm",
      // Lax, not Strict: Strict drops the cookie when someone opens an invite or
      // reset link from their inbox, so they'd look signed out. CSRF is covered
      // by Origin checks (Next server actions, Better Auth, and proxy.ts).
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure, path: "/" },
      ipAddress: { ipAddressHeaders: ipHeaderNames() },
    },
    plugins: [
      twoFactor({
        issuer: "Gym CRM",
        trustDeviceMaxAge: TRUST_DEVICE_DAYS * 24 * 60 * 60,
        twoFactorCookieMaxAge: 10 * 60,
        accountLockout: { enabled: true, maxFailedAttempts: 5, durationSeconds: 15 * 60 },
        backupCodeOptions: { amount: 10, length: 10 },
      }),
      // Must be last: lets server actions set the session cookie.
      nextCookies(),
    ],
  });
}

let _auth: ReturnType<typeof createAuth> | undefined;

/** Created on first use so builds and mockups don't need a database or secrets. */
export function getAuth() {
  if (!_auth) _auth = createAuth();
  return _auth;
}

export type Auth = ReturnType<typeof createAuth>;
