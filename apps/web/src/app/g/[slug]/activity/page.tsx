import { auditTrail, can, inArray, schema, withContext } from "@gym/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Panel, Table } from "@/components/dash/ui";
import { gymContext } from "@/lib/tenant-context";

export const metadata = { title: "Activity" };

const PAGE = 50;

const tableLabels: Record<string, string> = {
  person: "Person",
  role_assignment: "Role",
  invite: "Invite",
  tenant: "Gym settings",
  membership: "Membership",
  membership_plan: "Plan",
  booking: "Booking",
  attendance: "Check-in",
  member_rank: "Rank",
  promotion_event: "Promotion",
};

const actionTone = { insert: "green", update: "blue", delete: "red" } as const;

function summarize(action: string, changes: Record<string, unknown> | null): string {
  if (!changes) return "";
  if (action === "update") return Object.keys(changes).map((k) => k.replaceAll("_", " ")).join(", ");
  const name = [changes.first_name, changes.last_name].filter(Boolean).join(" ");
  return String(name || changes.name || changes.email || changes.role || "");
}

export default async function ActivityPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ before?: string }> }) {
  const { slug } = await params;
  const before = Number((await searchParams).before) || undefined;
  const ctx = await gymContext(slug);
  if (!can(ctx.roles, "audit.view")) notFound();

  const { rows, names } = await withContext({ tenantId: ctx.tenantId, userId: ctx.userId }, async (tx) => {
    const rows = await auditTrail(tx, { limit: PAGE, beforeId: before });
    const ids = [...new Set(rows.map((r) => r.actorUserId).filter((x): x is string => !!x))];
    const users = ids.length
      ? await tx.select({ id: schema.user.id, name: schema.user.name }).from(schema.user).where(inArray(schema.user.id, ids))
      : [];
    return { rows, names: new Map(users.map((u) => [u.id, u.name])) };
  });

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Activity</h1>
      <p className="mt-1 text-sm text-zinc-500">Every change at this gym, who made it and when. This log can&apos;t be edited or deleted.</p>
      <Panel className="mt-6">
        {rows.length === 0 ? (
          <p className="px-5 py-6 text-sm text-zinc-500">Nothing yet.</p>
        ) : (
          <Table head={["When", "Who", "What", "Details"]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap px-5 py-3 text-zinc-500">
                  {r.createdAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                </td>
                <td className="px-5 py-3">{r.actorUserId ? (names.get(r.actorUserId) ?? "Former user") : <span className="text-zinc-400">System</span>}</td>
                <td className="px-5 py-3">
                  {r.action in actionTone ? (
                    <Badge tone={actionTone[r.action as keyof typeof actionTone]}>
                      {r.action === "insert" ? "Added" : r.action === "update" ? "Changed" : "Removed"} {tableLabels[r.tableName ?? ""] ?? r.tableName}
                    </Badge>
                  ) : (
                    <Badge>{r.action}</Badge>
                  )}
                </td>
                <td className="max-w-xs truncate px-5 py-3 text-zinc-600">{summarize(r.action, r.changes)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
      {rows.length === PAGE && (
        <p className="mt-4 text-right text-sm">
          <Link href={`/g/${slug}/activity?before=${rows.at(-1)!.id}`} className="font-medium text-zinc-900 underline">Older</Link>
        </p>
      )}
    </>
  );
}
