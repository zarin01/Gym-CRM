import { and, can, desc, eq, gt, invitableRoles, isNull, roleLabels, schema, withContext } from "@gym/db";
import { notFound } from "next/navigation";
import { Badge, Panel, Table } from "@/components/dash/ui";
import { gymContext } from "@/lib/tenant-context";
import { createInvite, removeRole, revokeInvite } from "./actions";
import { InviteForm } from "./invite-form";

export const metadata = { title: "Team & invites" };

export default async function TeamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await gymContext(slug);
  if (!can(ctx.roles, "member.invite")) notFound();
  const manage = can(ctx.roles, "roles.manage");

  const { people, invites } = await withContext({ tenantId: ctx.tenantId, userId: ctx.userId }, async (tx) => ({
    // RLS: managers see everyone's roles; front desk only sees their own row.
    people: await tx
      .select({ id: schema.roleAssignment.id, role: schema.roleAssignment.role, userId: schema.user.id, name: schema.user.name, email: schema.user.email })
      .from(schema.roleAssignment)
      .innerJoin(schema.user, eq(schema.user.id, schema.roleAssignment.userId))
      .orderBy(schema.roleAssignment.role, schema.user.name),
    invites: await tx
      .select()
      .from(schema.invite)
      .where(and(isNull(schema.invite.acceptedAt), isNull(schema.invite.revokedAt), gt(schema.invite.expiresAt, new Date())))
      .orderBy(desc(schema.invite.createdAt)),
  }));

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Team & invites</h1>
      <p className="mt-1 text-sm text-zinc-500">Parents don&apos;t need their own role: invite them as a member and add their kids to their household.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel title="Invite someone" className="lg:col-span-1">
          <div className="p-5"><InviteForm action={createInvite.bind(null, slug)} roles={invitableRoles(ctx.roles)} /></div>
        </Panel>
        <div className="space-y-6 lg:col-span-2">
          <Panel title="People with access">
            <Table head={["Name", "Email", "Role", ""]}>
              {people.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3 font-medium">{p.name}{p.userId === ctx.userId && <span className="text-zinc-400"> (you)</span>}</td>
                  <td className="px-5 py-3 text-zinc-600">{p.email}</td>
                  <td className="px-5 py-3"><Badge tone={p.role === "owner" ? "red" : p.role === "member" ? "zinc" : "blue"}>{roleLabels[p.role]}</Badge></td>
                  <td className="px-5 py-3 text-right">
                    {manage && p.userId !== ctx.userId && (p.role !== "owner" || ctx.roles.includes("owner")) && (
                      <form action={removeRole.bind(null, slug, p.id)}><button className="text-xs font-medium text-brand-600 hover:underline">Remove</button></form>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          </Panel>
          <Panel title="Pending invites">
            {invites.length === 0 ? (
              <p className="px-5 py-6 text-sm text-zinc-500">No pending invites.</p>
            ) : (
              <Table head={["Email", "Role", "Expires", ""]}>
                {invites.map((i) => (
                  <tr key={i.id}>
                    <td className="px-5 py-3">{i.email}</td>
                    <td className="px-5 py-3"><Badge>{roleLabels[i.role]}</Badge></td>
                    <td className="px-5 py-3 text-zinc-600">{i.expiresAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</td>
                    <td className="px-5 py-3 text-right">
                      <form action={revokeInvite.bind(null, slug, i.id)}><button className="text-xs font-medium text-brand-600 hover:underline">Revoke</button></form>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
