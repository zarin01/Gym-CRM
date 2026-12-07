"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/auth/form";
import { getAuth } from "@/lib/auth";
import { botCheck } from "@/lib/bot";
import { checkLimits, requestIp } from "@/lib/rate-limit";
import { safeNext } from "@/lib/safe-next";

const str = (d: FormData, k: string) => String(d.get(k) ?? "").trim();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signIn(_: FormState, data: FormData): Promise<FormState> {
  const email = str(data, "email").toLowerCase();
  const ip = await requestIp();
  const blocked = (await botCheck(data, "sign_in", ip)) ?? (await checkLimits([["signInIp", ip], ["signInEmail", email]]));
  if (blocked) return { error: blocked };
  const next = safeNext(data.get("next"));
  let res: Awaited<ReturnType<ReturnType<typeof getAuth>["api"]["signInEmail"]>>;
  try {
    res = await getAuth().api.signInEmail({
      body: { email, password: String(data.get("password") ?? "") },
      headers: await headers(),
    });
  } catch (e) {
    // Same message for unknown email and wrong password.
    if (e instanceof APIError) return { error: "Email or password is incorrect." };
    throw e;
  }
  // Password was right, but the account has 2FA: no session yet, only a
  // short-lived two-factor cookie. Finish on the code page.
  if ("twoFactorRedirect" in res && res.twoFactorRedirect) redirect(`/sign-in/two-factor?next=${encodeURIComponent(next)}`);
  redirect(next);
}

export async function verifyTwoFactor(_: FormState, data: FormData): Promise<FormState> {
  const ip = await requestIp();
  const blocked = await checkLimits([["twoFactorIp", ip]]);
  if (blocked) return { error: blocked };
  const code = str(data, "code").replace(/\s+/g, "");
  const trustDevice = data.get("trust") === "on";
  const auth = getAuth();
  try {
    if (/^\d{6}$/.test(code)) {
      await auth.api.verifyTOTP({ body: { code, trustDevice }, headers: await headers() });
    } else {
      await auth.api.verifyBackupCode({ body: { code, trustDevice }, headers: await headers() });
    }
  } catch (e) {
    if (e instanceof APIError) {
      const msg = String(e.message ?? "");
      if (/lock/i.test(msg)) return { error: "Too many wrong codes. Wait 15 minutes, then sign in again." };
      if (/expired|invalid two factor cookie|not found/i.test(msg)) return { error: "This sign-in timed out. Go back and sign in again." };
      return { error: "That code didn't work. Check your authenticator app and try again." };
    }
    throw e;
  }
  redirect(safeNext(data.get("next")));
}

export async function signUp(_: FormState, data: FormData): Promise<FormState> {
  const name = str(data, "name");
  const password = String(data.get("password") ?? "");
  const email = str(data, "email").toLowerCase();
  if (name.length < 2 || name.length > 100) return { error: "Please enter your name." };
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email." };
  if (password.length < 10) return { error: "Use at least 10 characters for your password." };
  const ip = await requestIp();
  const blocked = (await botCheck(data, "sign_up", ip)) ?? (await checkLimits([["signUpIp", ip]]));
  if (blocked) return { error: blocked };
  try {
    await getAuth().api.signUpEmail({ body: { name, email, password }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError) return { error: e.message || "Couldn't create that account." };
    throw e;
  }
  redirect(safeNext(data.get("next")));
}

export async function signOut() {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/sign-in");
}

const RESET_SENT = "If there's an account for that email, a reset link is on its way. It expires in an hour.";

export async function requestPasswordReset(_: FormState, data: FormData): Promise<FormState> {
  const email = str(data, "email").toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: "Enter a valid email." };
  const ip = await requestIp();
  const bot = await botCheck(data, "password_reset", ip);
  if (bot) return { error: bot };
  const ipBlocked = await checkLimits([["resetRequestIp", ip]]);
  if (ipBlocked) return { error: ipBlocked };
  // Per-email limit answers the same as success, so it can't be used to probe
  // which emails have accounts, and nobody can flood one inbox.
  if (await checkLimits([["resetRequestEmail", email]])) return { ok: RESET_SENT };
  try {
    await getAuth().api.requestPasswordReset({ body: { email }, headers: await headers() });
  } catch (e) {
    // Never reveal whether the account exists.
    if (!(e instanceof APIError)) throw e;
  }
  return { ok: RESET_SENT };
}

export async function resetPassword(_: FormState, data: FormData): Promise<FormState> {
  const token = String(data.get("token") ?? "");
  const password = String(data.get("password") ?? "");
  if (password.length < 10) return { error: "Use at least 10 characters for your password." };
  if (password !== String(data.get("confirm") ?? "")) return { error: "Those passwords don't match." };
  const blocked = await checkLimits([["resetSubmitIp", await requestIp()]]);
  if (blocked) return { error: blocked };
  try {
    await getAuth().api.resetPassword({ body: { token, newPassword: password }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError) return { error: "That reset link is invalid or has expired. Request a new one." };
    throw e;
  }
  redirect("/sign-in?reset=1");
}
