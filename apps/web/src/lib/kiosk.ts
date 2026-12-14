import "server-only";
import { cookies } from "next/headers";

/** Random device token for a self check-in iPad. Only its hash is in the database. */
export const KIOSK_COOKIE = "kiosk_device";
export const KIOSK_COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

export async function kioskToken(): Promise<string | null> {
  const v = (await cookies()).get(KIOSK_COOKIE)?.value;
  return v && /^[A-Za-z0-9_-]{20,100}$/.test(v) ? v : null;
}
