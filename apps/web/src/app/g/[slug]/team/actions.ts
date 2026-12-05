"use server";

import { and, eq, invitableRoles, INVITE_TTL_DAYS, newInviteToken, type Role, schema, sql } from "@gym/db";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/auth/form";
import { appUrl, asGym } from "@/lib/tenant-context";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function createInvite(slug: string, _: FormState, data: FormData): Promise<FormState> {
  const email = String(data.get("email") ?? "").trim().toLowerCase();
  const role = String(data.get("role") ?? "") as Role;
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email." };
  return asGym(slug, "member.invite", async (tx, ctx) => {
    if (!invitableRoles(ctx.roles).includes(role)) return { error: "You can't invite someone with that role." };
    const { token, tokenHash } = newInviteToken();
    await tx.insert(schema.invite).values({
      tenantId: ctx.tenantId,
      email,
      role,
      tokenHash,
      invitedByUserId: ctx.userId,
      expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 864e5),
    });
    revalidatePath(`/g/${slug}/team`);
    // Email delivery comes later; for now the inviter copies the link.
    return { ok: `Invite created for ${email}.`, link: `${appUrl()}/invite/${token}` };
  });
}

export async function revokeInvite(slug: string, inviteId: string) {
  await asGym(slug, "member.invite", (tx) =>
    tx.update(schema.invite).set({ revokedAt: new Date() }).where(eq(schema.invite.id, inviteId)),
  );
  revalidatePath(`/g/${slug}/team`);
}

export async function removeRole(slug: string, assignmentId: string) {
  await asGym(slug, "roles.manage", async (tx, ctx) => {
    const [target] = await tx.select().from(schema.roleAssignment).where(eq(schema.roleAssignment.id, assignmentId));
    if (!target) return;
    if (target.role === "owner") {
      const [{ n } = { n: 0 }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.roleAssignment)
        .where(and(eq(schema.roleAssignment.tenantId, ctx.tenantId), eq(schema.roleAssignment.role, "owner")));
      if (n <= 1) return; // never remove the last owner
    }
    await tx.delete(schema.roleAssignment).where(eq(schema.roleAssignment.id, assignmentId));
  });
  revalidatePath(`/g/${slug}/team`);
}
