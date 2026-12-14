import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { getMemberGym, listMyProfiles, myGyms, withContext, type MemberGym, type MemberProfile, type MyGym, type Tx } from "@gym/db";
import { requireUser } from "./tenant-context";

/** Which gym the member app shows, when a login belongs to several. */
export const GYM_COOKIE = "member_gym";

export type MemberCtx = {
  userId: string;
  gyms: MyGym[];
  gym: MemberGym | null;
  profiles: MemberProfile[];
};

/**
 * Signed-in login, the gym picked for the member app (cookie, else the first
 * gym where they're a member, else the first gym), and their profiles there.
 * The cookie is only a preference: it must name one of the login's own gyms.
 */
export const memberContext = cache(async (): Promise<MemberCtx> => {
  const user = await requireUser("/app");
  const gyms = await myGyms(user.id);
  const wanted = (await cookies()).get(GYM_COOKIE)?.value;
  const pick = gyms.find((g) => g.slug === wanted) ?? gyms.find((g) => g.roles.includes("member")) ?? gyms[0];
  if (!pick) return { userId: user.id, gyms, gym: null, profiles: [] };
  return withContext({ tenantId: pick.id, userId: user.id }, async (tx) => {
    const gym = await getMemberGym(tx);
    const profiles = gym ? await listMyProfiles(tx, gym.timezone) : [];
    return { userId: user.id, gyms, gym, profiles };
  });
});

/** Run fn as the signed-in login at the member app's gym. Throws if there is none. */
export async function asMember<T>(fn: (tx: Tx, ctx: MemberCtx & { gym: MemberGym }) => Promise<T>): Promise<T> {
  const ctx = await memberContext();
  if (!ctx.gym) throw new Error("no_gym");
  const gym = ctx.gym;
  return withContext({ tenantId: gym.tenantId, userId: ctx.userId }, (tx) => fn(tx, { ...ctx, gym }));
}
