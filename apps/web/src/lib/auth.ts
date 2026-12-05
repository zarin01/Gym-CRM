import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb, schema } from "@gym/db";
import { passwordResetEmail } from "@gym/email";
import { deliver } from "./email";
import { appUrl } from "./app-url";

const RESET_TTL_MINUTES = 60;

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET must be set (32+ chars)");
  return betterAuth({
    secret,
    baseURL: process.env.BETTER_AUTH_URL ?? appUrl(),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
    }),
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
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    rateLimit: { enabled: true, window: 60, max: 30 },
    telemetry: { enabled: false },
    advanced: { useSecureCookies: process.env.NODE_ENV === "production" },
    // Must be last: lets server actions set the session cookie.
    plugins: [nextCookies()],
  });
}

let _auth: ReturnType<typeof createAuth> | undefined;

/** Created on first use so builds and mockups don't need a database or secrets. */
export function getAuth() {
  if (!_auth) _auth = createAuth();
  return _auth;
}
