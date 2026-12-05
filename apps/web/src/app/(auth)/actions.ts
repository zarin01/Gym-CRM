"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import type { FormState } from "@/components/auth/form";

const str = (d: FormData, k: string) => String(d.get(k) ?? "").trim();

export async function signIn(_: FormState, data: FormData): Promise<FormState> {
  try {
    await getAuth().api.signInEmail({
      body: { email: str(data, "email"), password: String(data.get("password") ?? "") },
      headers: await headers(),
    });
  } catch (e) {
    // Same message for unknown email and wrong password.
    if (e instanceof APIError) return { error: "Email or password is incorrect." };
    throw e;
  }
  redirect(safeNext(data.get("next")));
}

export async function signUp(_: FormState, data: FormData): Promise<FormState> {
  const name = str(data, "name");
  const password = String(data.get("password") ?? "");
  if (name.length < 2) return { error: "Please enter your name." };
  if (password.length < 10) return { error: "Use at least 10 characters for your password." };
  try {
    await getAuth().api.signUpEmail({ body: { name, email: str(data, "email").toLowerCase(), password }, headers: await headers() });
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

export async function requestPasswordReset(_: FormState, data: FormData): Promise<FormState> {
  const email = str(data, "email").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email." };
  try {
    await getAuth().api.requestPasswordReset({ body: { email }, headers: await headers() });
  } catch (e) {
    // Rate limits and the like. Never reveal whether the account exists.
    if (!(e instanceof APIError)) throw e;
  }
  return { ok: "If there's an account for that email, a reset link is on its way. It expires in an hour." };
}

export async function resetPassword(_: FormState, data: FormData): Promise<FormState> {
  const token = String(data.get("token") ?? "");
  const password = String(data.get("password") ?? "");
  if (password.length < 10) return { error: "Use at least 10 characters for your password." };
  if (password !== String(data.get("confirm") ?? "")) return { error: "Those passwords don't match." };
  try {
    await getAuth().api.resetPassword({ body: { token, newPassword: password }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError) return { error: "That reset link is invalid or has expired. Request a new one." };
    throw e;
  }
  redirect("/sign-in?reset=1");
}
