import { sql } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { getDb, withContext, type Db, type Tx } from "./client.ts";
import type { Role } from "./schema/_shared.ts";

export type { Role };

/** Resolve a gym from its slug (subdomain or path), before any tenant context exists. */
export async function tenantIdBySlug(slug: string, db: Db = getDb()): Promise<string | null> {
  const rows = await db.execute<{ id: string | null }>(sql`select app_tenant_id_by_slug(${slug}) as id`);
  return rows[0]?.id ?? null;
}

/** The caller's roles at the gym set on this transaction. Read from role_assignment, not trusted input. */
export async function currentRoles(tx: Tx): Promise<Role[]> {
  const rows = await tx.execute<{ roles: Role[] }>(sql`select app_roles() as roles`);
  return rows[0]?.roles ?? [];
}

export type MyGym = { id: string; name: string; slug: string; roles: Role[] };

export function myGyms(userId: string, db?: Db): Promise<MyGym[]> {
  return withContext(
    { userId },
    async (tx) => [...(await tx.execute<MyGym>(sql`select id, name, slug, roles from app_my_tenants()`))],
    db,
  );
}

export class GymError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

/** Postgres raises short codes (e.g. 'slug_taken'); surface them as GymError. */
function pgCode(err: unknown): string | undefined {
  let e: unknown = err;
  while (e && typeof e === "object") {
    const msg = (e as { message?: string }).message;
    if (msg && /^[a-z_]+$/.test(msg)) return msg;
    e = (e as { cause?: unknown }).cause;
  }
  return undefined;
}

async function mapErrors<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (err) {
    const code = pgCode(err);
    throw code ? new GymError(code) : err;
  }
}

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

/** Creates a gym with the caller as owner. */
export function createGym(userId: string, name: string, slug: string, db?: Db): Promise<string> {
  return mapErrors(
    withContext(
      { userId },
      async (tx) => {
        const rows = await tx.execute<{ id: string }>(sql`select app_create_tenant(${name}, ${slug}) as id`);
        return rows[0]!.id;
      },
      db,
    ),
  );
}

// ---------- invites ----------

export const INVITE_TTL_DAYS = 7;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** 256-bit random token. Only its hash is stored. */
export function newInviteToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export type AcceptedInvite = { tenantId: string; slug: string; role: Role };

export function acceptInvite(userId: string, token: string, db?: Db): Promise<AcceptedInvite> {
  return mapErrors(
    withContext(
      { userId },
      async (tx) => {
        const rows = await tx.execute<{ tenant_id: string; slug: string; role: Role }>(
          sql`select tenant_id, slug, role from app_accept_invite(${hashToken(token)})`,
        );
        const r = rows[0]!;
        return { tenantId: r.tenant_id, slug: r.slug, role: r.role };
      },
      db,
    ),
  );
}
