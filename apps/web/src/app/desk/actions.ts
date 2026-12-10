"use server";

import { bookingErrors, createKioskDevice, deskCheckIn, revokeAllKioskDevices, deskSearch, deskUndoCheckIn, GymError, type DeskPerson } from "@gym/db";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { asDesk, DESK_GYM_COOKIE, deskContext } from "@/lib/desk";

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

/** Sign out and land back on the desk login, not the main sign-in page. */
export async function deskSignOutAction() {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/desk");
}

/**
 * Make the gym's self check-in link (and turn off the old one). Open it on the
 * front iPad: no login, it goes straight to today's classes. The token is
 * only shown now; the database keeps its hash. Owner, admin, front desk (RLS).
 */
export async function deskNewKioskLinkAction(): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const ctx = await deskContext();
  if (ctx.state !== "ok") return { ok: false, error: "Sign in again." };
  try {
    const token = await asDesk(async (tx) => {
      await revokeAllKioskDevices(tx);
      return createKioskDevice(tx, `${ctx.gym.name} check-in`, ctx.userId);
    });
    return { ok: true, path: `/kiosk/${token}` };
  } catch {
    return { ok: false, error: "Only owners, admins and front desk can make the check-in link." };
  }
}

/** Turn off the gym's check-in link(s). */
export async function deskTurnOffKioskAction(): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  try {
    return { ok: true, count: await asDesk((tx) => revokeAllKioskDevices(tx)) };
  } catch {
    return { ok: false, error: "Only owners, admins and front desk can do that." };
  }
}
