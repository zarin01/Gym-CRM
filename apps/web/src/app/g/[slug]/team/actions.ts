"use server";

import { and, eq, invitableRoles, INVITE_TTL_DAYS, newInviteToken, recordEvent, type Role, roleLabels, schema, sql } from "@gym/db";
import { inviteEmail } from "@gym/email";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/auth/form";
import { kickJobs, queueEmail } from "@/lib/jobs";
import { checkLimits } from "@/lib/rate-limit";
import { appUrl, asGym, getSession, gymContext } from "@/lib/tenant-context";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function createInvite(slug: string, _: FormState, data: FormData): Promise<FormState> {
  const email = String(data.get("email") ?? "").trim().toLowerCase();
  const role = String(data.get("role") ?? "") as Role;
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email." };
  const ctx = await gymContext(slug);
  const blocked = await checkLimits([["inviteUser", ctx.userId], ["inviteGym", ctx.tenantId]]);
  if (blocked) return { error: blocked };
  const { token, tokenHash } = newInviteToken();
  const link = `${appUrl()}/invite/${token}`;
  const inviterName = (await getSession())?.user.name;
  const created = await asGym(slug, "member.invite", async (tx, ctx) => {
    if (!invitableRoles(ctx.roles).includes(role)) return false;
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
    // Queued in the same transaction as the invite: both happen or neither does.
    // The job retries if the email provider is down and alerts if it never sends.
    await queueEmail(
      tx,
      {
        ...inviteEmail({ gymName: gym?.name ?? "your gym", inviterName, roleLabel: roleLabels[role], url: link, expiresInDays: INVITE_TTL_DAYS }),
        to: email,
        tags: { kind: "invite" },
      },
      `invite:${inv!.id}`,
    );
    await recordEvent(tx, "invite.email_queued", { table: "invite", rowId: inv!.id });
    return true;
  });
  if (!created) return { error: "You can't invite someone with that role." };
  kickJobs();
  revalidatePath(`/g/${slug}/team`);
  // The link is still shown once, in case the email is slow or lands in spam.
  return { ok: `Invite sent to ${email}.`, link };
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
