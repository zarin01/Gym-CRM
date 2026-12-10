import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DESK_ROLES, getMemberGym, myGyms, withContext, type MyGym, type Role, type Tx } from "@gym/db";
import { getSession, managerNeeds2fa } from "./tenant-context";

/** Which gym this desk computer shows, when the login is staff at several. */
export const DESK_GYM_COOKIE = "desk_gym";

export type DeskGym = { tenantId: string; slug: string; name: string; timezone: string };
export type DeskCtx =
  | { state: "signed_out" }
  | { state: "not_staff"; email: string }
  | { state: "ok"; userId: string; email: string; roles: Role[]; gyms: MyGym[]; gym: DeskGym };

const isStaff = (g: MyGym) => g.roles.some((r) => (DESK_ROLES as readonly string[]).includes(r));

/**
 * The desk is a plain page any computer can open: signed out it shows only a
 * login. Signed in, it needs a staff role (owner, admin, front desk, coach)
 * at the chosen gym. Roles come from the database, never the request.
 */
export const deskContext = cache(async (): Promise<DeskCtx> => {
  const session = await getSession();
  if (!session) return { state: "signed_out" };
  const { user } = session;
  const gyms = (await myGyms(user.id)).filter(isStaff);
  const wanted = (await cookies()).get(DESK_GYM_COOKIE)?.value;
  const pick = gyms.find((g) => g.slug === wanted) ?? gyms[0];
  if (!pick) return { state: "not_staff", email: user.email };
  if (managerNeeds2fa(pick.roles) && !(user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled) {
    redirect(`/account/security?required=1&next=${encodeURIComponent("/desk")}`);
  }
  const gym = await withContext({ tenantId: pick.id, userId: user.id }, getMemberGym);
  if (!gym) return { state: "not_staff", email: user.email };
  return {
    state: "ok",
    userId: user.id,
    email: user.email,
    roles: pick.roles,
    gyms,
    gym: { tenantId: gym.tenantId, slug: gym.slug, name: gym.name, timezone: gym.timezone },
  };
});

/** Run fn as the signed-in staff login at the desk's gym. */
export async function asDesk<T>(fn: (tx: Tx, ctx: Extract<DeskCtx, { state: "ok" }>) => Promise<T>): Promise<T> {
  const ctx = await deskContext();
  if (ctx.state !== "ok") throw new Error("not_staff");
  return withContext({ tenantId: ctx.gym.tenantId, userId: ctx.userId }, (tx) => fn(tx, ctx));
}
