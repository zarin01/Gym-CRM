import { sql } from "drizzle-orm";
import { getDb, type Db } from "./client.ts";

export type StaffRole = "owner" | "manager" | "front_desk" | "coach" | "member";

/** Resolve a gym from its slug (subdomain or path), before any tenant context exists. */
export async function tenantIdBySlug(slug: string, db: Db = getDb()): Promise<string | null> {
  const rows = await db.execute<{ id: string | null }>(sql`select app_tenant_id_by_slug(${slug}) as id`);
  return rows[0]?.id ?? null;
}

/** Roles a login holds at a gym. Empty means no access. */
export async function userRoles(userId: string, tenantId: string, db: Db = getDb()) {
  return db.execute<{ role: StaffRole; location_id: string | null }>(
    sql`select role, location_id from app_user_roles(${userId}, ${tenantId}::uuid)`,
  );
}
