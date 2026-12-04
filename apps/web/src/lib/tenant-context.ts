import "server-only";
import { headers } from "next/headers";
import { tenantIdBySlug, userRoles, withTenant, type StaffRole, type Tx } from "@gym/db";
import { getAuth } from "./auth";

export class AccessDenied extends Error {}

/**
 * Resolves who is calling and which gym, then runs fn inside that gym's RLS context.
 * Every server action and route that touches gym data should go through this.
 */
export async function asTenantUser<T>(
  slug: string,
  allowed: StaffRole[],
  fn: (ctx: { tx: Tx; tenantId: string; userId: string; roles: StaffRole[] }) => Promise<T>,
): Promise<T> {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) throw new AccessDenied("Not signed in");
  const tenantId = await tenantIdBySlug(slug);
  if (!tenantId) throw new AccessDenied("Unknown gym");
  const roles = (await userRoles(session.user.id, tenantId)).map((r) => r.role);
  if (!roles.some((r) => allowed.includes(r))) throw new AccessDenied("No access to this gym");
  return withTenant(tenantId, (tx) => fn({ tx, tenantId, userId: session.user.id, roles }));
}
