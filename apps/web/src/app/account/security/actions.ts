"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { soleOwnerGyms, withContext } from "@gym/db";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/auth/form";
import { getAuth } from "@/lib/auth";
import { checkLimits } from "@/lib/rate-limit";
import { getSession } from "@/lib/tenant-context";

export type TwoFactorState =
  | { step: "idle"; error?: string; ok?: string }
  | { step: "scan"; secret: string; uri: string; backupCodes: string[]; error?: string }
  | { step: "codes"; backupCodes: string[] }
  | undefined;

const PATH = "/account/security";
const pw = (d: FormData) => String(d.get("password") ?? "");

async function me() {
  const s = await getSession();
  if (!s) throw new Error("Not signed in");
  return s.user;
}

/** Step 1: check the password, create a secret (not active until confirmed). */
export async function startTwoFactor(_: TwoFactorState, data: FormData): Promise<TwoFactorState> {
  const user = await me();
  const blocked = await checkLimits([["twoFactorUser", user.id]]);
  if (blocked) return { step: "idle", error: blocked };
  try {
    const res = await getAuth().api.enableTwoFactor({ body: { password: pw(data) }, headers: await headers() });
    if (!("totpURI" in res) || !res.totpURI) return { step: "idle", error: "Couldn't start setup. Try again." };
    const secret = new URL(res.totpURI).searchParams.get("secret") ?? "";
    return { step: "scan", secret, uri: res.totpURI, backupCodes: res.backupCodes ?? [] };
  } catch (e) {
    if (e instanceof APIError) return { step: "idle", error: "That password isn't right." };
    throw e;
  }
}

/** Step 2: a code from the app proves it's set up; only then is 2FA switched on. */
export async function confirmTwoFactor(prev: TwoFactorState, data: FormData): Promise<TwoFactorState> {
  const user = await me();
  if (prev?.step !== "scan") return { step: "idle", error: "Start again." };
  const blocked = await checkLimits([["twoFactorUser", user.id]]);
  if (blocked) return { ...prev, error: blocked };
  const code = String(data.get("code") ?? "").replace(/\s+/g, "");
  try {
    await getAuth().api.verifyTOTP({ body: { code }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError) return { ...prev, error: "That code didn't match. Check the time on your phone and try the newest code." };
    throw e;
  }
  revalidatePath(PATH);
  return { step: "codes", backupCodes: prev.backupCodes };
}

export async function newBackupCodes(_: TwoFactorState, data: FormData): Promise<TwoFactorState> {
  const user = await me();
  const blocked = await checkLimits([["twoFactorUser", user.id]]);
  if (blocked) return { step: "idle", error: blocked };
  try {
    const res = await getAuth().api.generateBackupCodes({ body: { password: pw(data) }, headers: await headers() });
    return { step: "codes", backupCodes: res.backupCodes };
  } catch (e) {
    if (e instanceof APIError) return { step: "idle", error: "That password isn't right." };
    throw e;
  }
}

export async function disableTwoFactor(_: TwoFactorState, data: FormData): Promise<TwoFactorState> {
  const user = await me();
  const blocked = await checkLimits([["twoFactorUser", user.id]]);
  if (blocked) return { step: "idle", error: blocked };
  try {
    await getAuth().api.disableTwoFactor({ body: { password: pw(data) }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError) return { step: "idle", error: "That password isn't right, or your sign-in is too old. Sign in again and retry." };
    throw e;
  }
  revalidatePath(PATH);
  return { step: "idle", ok: "Two-step sign-in is off." };
}

/** Sign out one device. Takes the session id, never a token from the browser. */
export async function revokeSession(sessionId: string) {
  const h = await headers();
  const auth = getAuth();
  const mine = await auth.api.listSessions({ headers: h });
  const target = mine.find((s) => s.id === sessionId);
  if (target) await auth.api.revokeSession({ body: { token: target.token }, headers: h });
  revalidatePath(PATH);
}

export async function revokeOtherSessions() {
  await getAuth().api.revokeOtherSessions({ headers: await headers() });
  revalidatePath(PATH);
}

export async function deleteMyLogin(_: FormState, data: FormData): Promise<FormState> {
  const user = await me();
  if (String(data.get("confirm") ?? "").trim() !== "DELETE") return { error: "Type DELETE to confirm." };
  const blocked = await checkLimits([["twoFactorUser", user.id]]);
  if (blocked) return { error: blocked };
  const gyms = await withContext({ userId: user.id }, soleOwnerGyms);
  if (gyms.length) return { error: `You're the only owner of ${gyms.join(", ")}. Make someone else an owner first.` };
  try {
    await getAuth().api.deleteUser({ body: { password: pw(data) }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError) return { error: "That password isn't right." };
    throw e;
  }
  redirect("/sign-in");
}
