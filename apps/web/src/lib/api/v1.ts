import "server-only";
import type { ApiErrorBody, ApiErrorCode, Role } from "@gym/api";
import { currentRoles, tenantIdBySlug, withContext, type Role as DbRole } from "@gym/db";
import { getAuth } from "@/lib/auth";
import { managerNeeds2fa } from "@/lib/tenant-context";
import { reportError } from "@/lib/observability/sentry";

// Compile-time check: the wire Role type must match the database's.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _rolesMatch: Same<Role, DbRole> = true;
void _rolesMatch;

const NO_STORE = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

export const json = <T>(body: T, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...headers } });

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  two_factor_required: 403,
  not_found: 404,
  upgrade_required: 426,
  rate_limited: 429,
  internal: 500,
};

export class ApiFail extends Error {
  code: ApiErrorCode;
  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export const fail = (code: ApiErrorCode, message: string) =>
  json<ApiErrorBody>({ error: { code, message } }, STATUS[code]);

/** Wraps a v1 handler: ApiFail becomes its JSON error, anything else a reported 500 with no details. */
export function handler<A extends unknown[]>(fn: (req: Request, ...rest: A) => Promise<Response>) {
  return async (req: Request, ...rest: A): Promise<Response> => {
    try {
      return await fn(req, ...rest);
    } catch (err) {
      if (err instanceof ApiFail) return fail(err.code, err.message);
      await reportError({ platform: "node", type: (err as Error)?.name ?? "Error", message: String((err as Error)?.message ?? err), stack: (err as Error)?.stack, route: new URL(req.url).pathname, tags: { area: "api" } });
      return fail("internal", "Something went wrong.");
    }
  };
}

export type ApiUser = { id: string; name: string; email: string; twoFactorEnabled: boolean };

/**
 * The signed-in user from the session cookie. Mobile bearer tokens will be
 * added here (Better Auth bearer plugin) when the Expo app starts; the
 * response shapes don't change.
 */
export async function requireApiUser(req: Request): Promise<ApiUser> {
  const session = await getAuth().api.getSession({ headers: req.headers });
  if (!session) throw new ApiFail("unauthorized", "Sign in to continue.");
  const u = session.user as { id: string; name: string; email: string; twoFactorEnabled?: boolean | null };
  return { id: u.id, name: u.name, email: u.email, twoFactorEnabled: !!u.twoFactorEnabled };
}

/** Same rules as gymContext(): unknown gym and no role both look like 404; managers need 2FA. */
export async function requireApiGym(user: ApiUser, slug: string) {
  const tenantId = await tenantIdBySlug(slug);
  if (!tenantId) throw new ApiFail("not_found", "Gym not found.");
  const roles = await withContext({ tenantId, userId: user.id }, currentRoles);
  if (roles.length === 0) throw new ApiFail("not_found", "Gym not found.");
  if (managerNeeds2fa(roles) && !user.twoFactorEnabled) throw new ApiFail("two_factor_required", "Turn on two-factor authentication to use this gym.");
  return { tenantId, roles };
}
