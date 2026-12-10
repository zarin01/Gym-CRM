import "server-only";

/** Check-in link tokens are 43-char base64url (32 random bytes). Only the hash is stored. */
export function validKioskToken(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{40,100}$/.test(v);
}
