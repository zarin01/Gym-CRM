"use server";

import {
  bookSession,
  bookingErrors,
  cancelBooking,
  checkIn,
  GymError,
  logBenchmarkResult,
  sessionRoster,
  type RosterEntry,
} from "@gym/db";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { asMember, GYM_COOKIE, memberContext } from "@/lib/member";

export type ActionResult = { ok: true; status?: string } | { ok: false; error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function run(fn: () => Promise<unknown>): Promise<ActionResult> {
  try {
    const r = await fn();
    const status = typeof r === "string" ? r : undefined;
    revalidatePath("/app", "layout");
    return { ok: true, status };
  } catch (err) {
    if (err instanceof GymError) return { ok: false, error: bookingErrors[err.code] ?? "Something went wrong. Try again." };
    throw err;
  }
}

function ids(...values: string[]) {
  if (!values.every((v) => UUID_RE.test(v))) throw new GymError("not_found");
}

export async function bookAction(sessionId: string, personIds: string[]): Promise<ActionResult> {
  return run(async () => {
    ids(sessionId, ...personIds);
    if (personIds.length === 0 || personIds.length > 8) throw new GymError("forbidden");
    let last: string | undefined;
    await asMember(async (tx) => {
      for (const p of personIds) last = await bookSession(tx, sessionId, p);
    });
    return last;
  });
}

export async function cancelAction(sessionId: string, personIds: string[]): Promise<ActionResult> {
  return run(async () => {
    ids(sessionId, ...personIds);
    if (personIds.length === 0 || personIds.length > 8) throw new GymError("forbidden");
    await asMember(async (tx) => {
      for (const p of personIds) await cancelBooking(tx, sessionId, p);
    });
  });
}

export async function checkInAction(sessionId: string, personId: string): Promise<ActionResult> {
  return run(async () => {
    ids(sessionId, personId);
    await asMember((tx) => checkIn(tx, sessionId, personId, "app"));
  });
}

export async function rosterAction(sessionId: string): Promise<RosterEntry[]> {
  if (!UUID_RE.test(sessionId)) return [];
  return asMember((tx) => sessionRoster(tx, sessionId));
}

export async function logResultAction(benchmarkId: string, personId: string, value: number): Promise<ActionResult> {
  return run(async () => {
    ids(benchmarkId, personId);
    await asMember((tx) => logBenchmarkResult(tx, benchmarkId, personId, Number(value)));
  });
}

/** Switch the member app to another of the login's gyms. */
export async function switchGymAction(slug: string): Promise<void> {
  const { gyms } = await memberContext();
  if (!gyms.some((g) => g.slug === slug)) return;
  (await cookies()).set(GYM_COOKIE, slug, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  redirect("/app");
}
