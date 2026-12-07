import { eq, inArray, sql } from "drizzle-orm";
import { recordEvent } from "./audit.ts";
import type { Tx } from "./client.ts";
import * as s from "./schema/index.ts";
import { getSensitive } from "./sensitive.ts";

/**
 * Everything the gym holds about one person, as plain JSON (data export /
 * subject access request). Runs under RLS, so callers only get what their
 * role may see: managers any member of their gym, members themselves and
 * their kids. Logs a person.exported event.
 */
export async function exportPerson(tx: Tx, personId: string) {
  const [person] = await tx.select().from(s.person).where(eq(s.person.id, personId));
  if (!person) return null;
  const [gym] = await tx.select({ name: s.tenant.name, slug: s.tenant.slug }).from(s.tenant).where(eq(s.tenant.id, person.tenantId));
  const households = await tx.select().from(s.householdMember).where(eq(s.householdMember.personId, personId));
  const householdIds = households.map((h) => h.householdId);
  const data = {
    format: "gym-crm.person-export.v1",
    exportedAt: new Date().toISOString(),
    gym,
    person,
    sensitive: await getSensitive(tx, personId),
    stageHistory: await tx.select().from(s.personStageEvent).where(eq(s.personStageEvent.personId, personId)),
    households: householdIds.length ? await tx.select().from(s.household).where(inArray(s.household.id, householdIds)) : [],
    householdMemberships: households,
    memberships: await tx.select().from(s.membership).where(eq(s.membership.personId, personId)),
    bookings: await tx.select().from(s.booking).where(eq(s.booking.personId, personId)),
    attendance: await tx.select().from(s.attendance).where(eq(s.attendance.personId, personId)),
    ranks: await tx.select().from(s.memberRank).where(eq(s.memberRank.personId, personId)),
    promotions: await tx.select().from(s.promotionEvent).where(eq(s.promotionEvent.personId, personId)),
  };
  await recordEvent(tx, "person.exported", { table: "person", rowId: personId });
  return data;
}

export type PersonExport = NonNullable<Awaited<ReturnType<typeof exportPerson>>>;

/** Right to erasure. Owners/admins only (checked in Postgres). See app_erase_person in migration 0008. */
export async function erasePerson(tx: Tx, personId: string): Promise<void> {
  await tx.execute(sql`select app_erase_person(${personId}::uuid)`);
}

/** The caller's person rows at the current gym (to export "my data"). */
export async function myPersonIds(tx: Tx): Promise<string[]> {
  const rows = await tx.execute<{ id: string }>(sql`select id from person where user_id = app_user()`);
  return rows.map((r) => r.id);
}

/** Gyms where this login is the only owner (can't delete the login while true). */
export async function soleOwnerGyms(tx: Tx): Promise<string[]> {
  const rows = await tx.execute<{ name: string }>(sql`select app_sole_owner_gyms() as name`);
  return rows.map((r) => r.name);
}
