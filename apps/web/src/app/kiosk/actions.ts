"use server";

import { bookingErrors, GymError, kioskCheckIn, kioskSearch, withKiosk, type KioskPerson } from "@gym/db";
import { revalidatePath } from "next/cache";
import { validKioskToken } from "@/lib/kiosk";

export type KioskResult = { ok: true; already: boolean } | { ok: false; error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kioskErrors: Record<string, string> = {
  ...bookingErrors,
  kiosk_unknown: "This check-in link was turned off. Ask the front desk for the new one.",
  not_found: "We couldn't find that. Ask the front desk.",
  rank_required: "This class needs a higher rank. Check with your coach.",
  session_full: "This class is full. Check with your coach.",
};

export async function kioskCheckInAction(token: string, sessionId: string, personId: string): Promise<KioskResult> {
  if (!validKioskToken(token)) return { ok: false, error: kioskErrors.kiosk_unknown! };
  if (!UUID_RE.test(sessionId) || !UUID_RE.test(personId)) return { ok: false, error: kioskErrors.not_found! };
  try {
    const r = await withKiosk((tx) => kioskCheckIn(tx, token, sessionId, personId));
    revalidatePath(`/kiosk/${token}`);
    return { ok: true, already: r === "already" };
  } catch (err) {
    if (err instanceof GymError) return { ok: false, error: kioskErrors[err.code] ?? "Something went wrong. Ask the front desk." };
    throw err;
  }
}

export async function kioskSearchAction(token: string, query: string): Promise<KioskPerson[]> {
  if (!validKioskToken(token) || typeof query !== "string") return [];
  try {
    return await withKiosk((tx) => kioskSearch(tx, token, query));
  } catch (err) {
    if (err instanceof GymError) return [];
    throw err;
  }
}
