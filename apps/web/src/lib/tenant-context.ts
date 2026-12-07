import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { can, currentRoles, tenantIdBySlug, withContext, type Permission, type Role, type Tx } from "@gym/db";
import { getAuth } from "./auth";

/** The verified session for this request, or null. Cached per request. */
/**
 * Request headers for Better Auth calls, with cookies from the cookie jar
 * rather than the raw request: after a server action replaced the session
 * (2FA turned on, password changed), the re-render must see the new cookie.
 */
export async function authHeaders(): Promise<Headers> {
  // Read request headers first: this marks the route dynamic, so builds never construct auth.
  const h = new Headers(await headers());
  const jar = (await cookies()).toString();
  if (jar) h.set("cookie", jar);
  else h.delete("cookie");
  return h;
}

export const getSession = cache(async () => getAuth().api.getSession({ headers: await authHeaders() }));

/** Signed-in user or redirect to sign-in (coming back to `next` afterwards). */
export async function requireUser(next: string) {
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  return session.user;
}

/** On unless REQUIRE_MANAGER_2FA=false (local dev only; ignored in production). */
export function managerNeeds2fa(roles: Role[]): boolean {
  const off = process.env.REQUIRE_MANAGER_2FA === "false" && process.env.NODE_ENV !== "production";
  return !off && roles.some((r) => r === "owner" || r === "admin");
}

export type GymCtx = { tenantId: string; slug: string; userId: string; roles: Role[] };

/**
 * Resolves the gym and the caller's roles (read from the database, never from
 * the request). 404s if the gym doesn't exist or the caller has no role there,
 * so gym slugs can't be probed.
 */
export const gymContext = cache(async (slug: string): Promise<GymCtx> => {
  const user = await requireUser(`/g/${slug}`);
  const tenantId = await tenantIdBySlug(slug);
  if (!tenantId) notFound();
  const roles = await withContext({ tenantId, userId: user.id }, currentRoles);
  if (roles.length === 0) notFound();
  // Owners and admins see every member's details and money: password alone isn't enough.
  if (managerNeeds2fa(roles) && !(user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled) {
    redirect(`/account/security?required=1&next=${encodeURIComponent(`/g/${slug}`)}`);
  }
  return { tenantId, slug, userId: user.id, roles };
});

export class Forbidden extends Error {}

/**
 * Run fn inside the gym's database context after an app-level permission check.
 * Postgres RLS re-checks every row underneath.
 */
export async function asGym<T>(slug: string, permission: Permission, fn: (tx: Tx, ctx: GymCtx) => Promise<T>): Promise<T> {
  const ctx = await gymContext(slug);
  if (!can(ctx.roles, permission)) throw new Forbidden(permission);
  return withContext({ tenantId: ctx.tenantId, userId: ctx.userId }, (tx) => fn(tx, ctx));
}

export { appUrl } from "./app-url";
