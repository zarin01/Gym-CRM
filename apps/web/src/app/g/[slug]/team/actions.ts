"use server";

import { and, eq, invitableRoles, INVITE_TTL_DAYS, newInviteToken, recordEvent, type Role, roleLabels, schema, sql } from "@gym/db";
import { inviteEmail } from "@gym/email";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/auth/form";
import { deliver } from "@/lib/email";
import { appUrl, asGym, getSession } from "@/lib/tenant-context";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function createInvite(slug: string, _: FormState, data: FormData): Promise<FormState> {
  const email = String(data.get("email") ?? "").trim().toLowerCase();
  const role = String(data.get("role") ?? "") as Role;
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email." };
  const { token, tokenHash } = newInviteToken();
  const created = await asGym(slug, "member.invite", async (tx, ctx) => {
    if (!invitableRoles(ctx.roles).includes(role)) return null;
    const [inv] = await tx
      .insert(schema.invite)
      .values({
        tenantId: ctx.tenantId,
        email,
        role,
        tokenHash,
        invitedByUserId: ctx.userId,
        expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 864e5),
      })
      .returning({ id: schema.invite.id });
    const [gym] = await tx.select({ name: schema.tenant.name }).from(schema.tenant).where(eq(schema.tenant.id, ctx.tenantId));
    return { inviteId: inv!.id, gymName: gym?.name ?? "your gym" };
  });
  if (!created) return { error: "You can't invite someone with that role." };

  // Send after the invite is committed, outside the transaction.
  const link = `${appUrl()}/invite/${token}`;
  const emailed = await deliver({
    ...inviteEmail({
      gymName: created.gymName,
      inviterName: (await getSession())?.user.name,
      roleLabel: roleLabels[role],
      url: link,
      expiresInDays: INVITE_TTL_DAYS,
    }),
    to: email,
    tags: { kind: "invite" },
    idempotencyKey: `invite:${created.inviteId}`,
  });
  if (emailed) await asGym(slug, "member.invite", (tx) => recordEvent(tx, "invite.emailed", { table: "invite", rowId: created.inviteId }));
  revalidatePath(`/g/${slug}/team`);
  // The link is still shown once, in case the email is slow or lands in spam.
  return {
    ok: emailed ? `Invite emailed to ${email}.` : `Invite created for ${email}, but the email didn't send. Share the link instead.`,
    link,
  };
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
