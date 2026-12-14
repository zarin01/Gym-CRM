"use server";

import { bookingErrors, createKioskDevice, deskCheckIn, revokeKioskDevice, deskSearch, deskUndoCheckIn, GymError, type DeskPerson } from "@gym/db";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { asDesk, DESK_GYM_COOKIE, deskContext } from "@/lib/desk";
import { KIOSK_COOKIE, KIOSK_COOKIE_MAX_AGE, kioskToken } from "@/lib/kiosk";

export type DeskResult = { ok: true } | { ok: false; error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const deskErrors: Record<string, string> = {
  ...bookingErrors,
  forbidden: "Your login can't do that here.",
  rank_required: "Needs a higher rank. A coach can still add them.",
  too_early: "Check-in opens an hour before class.",
};

async function run(fn: () => Promise<unknown>): Promise<DeskResult> {
  try {
    await fn();
    revalidatePath("/desk");
    return { ok: true };
  } catch (err) {
    if (err instanceof GymError) return { ok: false, error: deskErrors[err.code] ?? "Something went wrong. Try again." };
    throw err;
  }
}

function ids(sessionId: string, personId: string) {
  if (!UUID_RE.test(sessionId) || !UUID_RE.test(personId)) throw new GymError("not_found");
}

export async function deskCheckInAction(sessionId: string, personId: string): Promise<DeskResult> {
  return run(async () => {
    ids(sessionId, personId);
    await asDesk((tx) => deskCheckIn(tx, sessionId, personId));
  });
}

export async function deskUndoAction(sessionId: string, personId: string): Promise<DeskResult> {
  return run(async () => {
    ids(sessionId, personId);
    await asDesk((tx) => deskUndoCheckIn(tx, sessionId, personId));
  });
}

export async function deskSearchAction(query: string): Promise<DeskPerson[]> {
  if (typeof query !== "string") return [];
  return asDesk((tx) => deskSearch(tx, query));
}

export async function deskSwitchGymAction(data: FormData) {
  const slug = String(data.get("slug") ?? "");
  const ctx = await deskContext();
  if (ctx.state === "ok" && ctx.gyms.some((g) => g.slug === slug)) {
    (await cookies()).set(DESK_GYM_COOKIE, slug, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  redirect("/desk");
}

/** Sign out and land back on the desk login, or on self check-in if this iPad is a kiosk. */
export async function deskSignOutAction() {
  await getAuth().api.signOut({ headers: await headers() });
  redirect((await kioskToken()) ? "/kiosk" : "/desk");
}

/**
 * Turn this device into the self check-in iPad: it gets its own device token
 * and the staff login is signed out, so members tapping it can't reach the
 * desk. Owner, admin and front desk only (RLS on kiosk_device).
 */
export async function deskStartKioskAction() {
  const ctx = await deskContext();
  if (ctx.state !== "ok") redirect("/desk");
  const jar = await cookies();
  const old = jar.get(KIOSK_COOKIE)?.value;
  const token = await asDesk(async (tx) => {
    if (old) await revokeKioskDevice(tx, old);
    return createKioskDevice(tx, `${ctx.gym.name} iPad`, ctx.userId);
  });
  jar.set(KIOSK_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: KIOSK_COOKIE_MAX_AGE });
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/kiosk");
}

/** Stop using this device for self check-in. */
export async function deskStopKioskAction() {
  const jar = await cookies();
  const token = jar.get(KIOSK_COOKIE)?.value;
  if (token) await asDesk((tx) => revokeKioskDevice(tx, token));
  jar.delete(KIOSK_COOKIE);
  redirect("/desk");
}
