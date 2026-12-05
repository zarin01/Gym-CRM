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
