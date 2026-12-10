// Self check-in kiosk: a front iPad members tap to check themselves in.
// Staff make a secret per-gym link from the front desk (RLS: owner, admin,
// front desk); the link carries a random token, never a staff login. Opening
// it shows today's classes; reads and check-ins go through app_kiosk_*
// (migration 0015), which check the token's hash.
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "./client.ts";
import { GymError } from "./tenant.ts";

export type KioskInfo = { deviceId: string; deviceName: string; gymName: string; timezone: string };
export type KioskSession = {
  id: string;
  startsAt: string;
  durationMin: number;
  name: string;
  coach: { id: string; name: string; photoUrl: string | null } | null;
  booked: number;
  checkedIn: number;
  open: boolean;
};
export type KioskPerson = { id: string; displayName: string; photoUrl: string | null; checkedIn?: boolean };

export function hashKioskToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Staff only (RLS). Returns the raw token for the device cookie; only its hash is stored. */
export async function createKioskDevice(tx: Tx, name: string, userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await tx.execute(sql`
    insert into kiosk_device (id, tenant_id, name, token_hash, created_by_user_id)
    values (gen_random_uuid(), app_tenant(), ${name.slice(0, 60) || "Front iPad"}, ${hashKioskToken(token)}, ${userId})`);
  return token;
}

/** Staff only (RLS). Turns off every check-in link for the gym. Returns how many. */
export async function revokeAllKioskDevices(tx: Tx): Promise<number> {
  const rows = await tx.execute(sql`
    update kiosk_device set revoked_at = now(), updated_at = now()
    where tenant_id = app_tenant() and revoked_at is null returning id`);
  return rows.length;
}

/** Staff only (RLS). Turns a kiosk off for good. */
export async function revokeKioskDevice(tx: Tx, token: string): Promise<boolean> {
  const rows = await tx.execute(sql`
    update kiosk_device set revoked_at = now(), updated_at = now()
    where token_hash = ${hashKioskToken(token)} and revoked_at is null returning id`);
  return rows.length > 0;
}

async function codes<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (err) {
    let e: unknown = err;
    while (e && typeof e === "object") {
      const msg = (e as { message?: string }).message;
      if (msg && /^[a-z_]+$/.test(msg)) throw new GymError(msg);
      e = (e as { cause?: unknown }).cause;
    }
    throw err;
  }
}

/** Run kiosk calls in one transaction (each app_kiosk_* scopes it to the device's gym). */
export function withKiosk<T>(fn: (tx: Tx) => Promise<T>, db: Db = getDb()): Promise<T> {
  return codes(db.transaction(fn));
}

/** Null when the token is unknown or revoked. */
export async function kioskInfo(tx: Tx, token: string): Promise<KioskInfo | null> {
  const rows = await tx.execute<{ device_id: string; device_name: string; gym_name: string; timezone: string }>(sql`select * from app_kiosk_info(${hashKioskToken(token)})`);
  const r = rows[0];
  return r ? { deviceId: r.device_id, deviceName: r.device_name, gymName: r.gym_name, timezone: r.timezone } : null;
}

export async function kioskSessions(tx: Tx, token: string): Promise<KioskSession[]> {
  const rows = await tx.execute<{
    session_id: string;
    starts_at: string;
    duration_min: number;
    name: string;
    coach_id: string | null;
    coach_name: string | null;
    coach_photo: string | null;
    booked: number;
    checked_in: number;
    open: boolean;
  }>(sql`select session_id, starts_at::text as starts_at, duration_min, name, coach_id, coach_name, coach_photo, booked, checked_in, open from app_kiosk_sessions(${hashKioskToken(token)})`);
  return rows.map((r) => ({
    id: r.session_id,
    startsAt: new Date(r.starts_at).toISOString(),
    durationMin: r.duration_min,
    name: r.name,
    coach: r.coach_id ? { id: r.coach_id, name: r.coach_name ?? "", photoUrl: r.coach_photo } : null,
    booked: r.booked,
    checkedIn: r.checked_in,
    open: r.open,
  }));
}

export async function kioskRoster(tx: Tx, token: string, sessionId: string): Promise<KioskPerson[]> {
  const rows = await tx.execute<{ person_id: string; display_name: string; photo_url: string | null; checked_in: boolean }>(
    sql`select * from app_kiosk_roster(${hashKioskToken(token)}, ${sessionId}::uuid)`,
  );
  return rows.map((r) => ({ id: r.person_id, displayName: r.display_name, photoUrl: r.photo_url, checkedIn: r.checked_in }));
}

export async function kioskSearch(tx: Tx, token: string, query: string): Promise<KioskPerson[]> {
  const rows = await tx.execute<{ person_id: string; display_name: string; photo_url: string | null }>(
    sql`select * from app_kiosk_search(${hashKioskToken(token)}, ${query.slice(0, 60)})`,
  );
  return rows.map((r) => ({ id: r.person_id, displayName: r.display_name, photoUrl: r.photo_url }));
}

export async function kioskCheckIn(tx: Tx, token: string, sessionId: string, personId: string): Promise<"checked_in" | "already"> {
  const rows = await tx.execute<{ s: "checked_in" | "already" }>(
    sql`select app_kiosk_check_in(${hashKioskToken(token)}, ${sessionId}::uuid, ${personId}::uuid) as s`,
  );
  return rows[0]!.s;
}
