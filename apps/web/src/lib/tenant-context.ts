import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { can, currentRoles, tenantIdBySlug, withContext, type Permission, type Role, type Tx } from "@gym/db";
import { getAuth } from "./auth";

/** The verified session for this request, or null. Cached per request. */
export const getSession = cache(async () => {
  // Read request headers first: this marks the route dynamic, so builds never construct auth.
  const h = await headers();
  return getAuth().api.getSession({ headers: h });
});

/** Signed-in user or redirect to sign-in (coming back to `next` afterwards). */
export async function requireUser(next: string) {
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  return session.user;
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

export function appUrl() {
  return process.env.APP_URL ?? process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
}
