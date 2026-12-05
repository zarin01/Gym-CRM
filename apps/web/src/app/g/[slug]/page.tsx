import { can, eq, roleLabels, schema, withContext } from "@gym/db";
import Link from "next/link";
import { gymContext } from "@/lib/tenant-context";

export default async function GymHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await gymContext(slug);
  const [gym] = await withContext({ tenantId: ctx.tenantId, userId: ctx.userId }, (tx) =>
    tx.select({ name: schema.tenant.name }).from(schema.tenant).where(eq(schema.tenant.id, ctx.tenantId)),
  );
  const staff = can(ctx.roles, "people.view");
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">{gym?.name}</h1>
      <p className="mt-1 text-sm text-zinc-500">You&apos;re signed in as {ctx.roles.map((r) => roleLabels[r]).join(" and ")}.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {staff && (
          <Link href="/dashboard" className="rounded-xl border border-zinc-200 bg-white p-5 hover:border-zinc-400">
            <p className="font-semibold">Owner dashboard</p>
            <p className="mt-1 text-sm text-zinc-500">Mockup with sample data for now.</p>
          </Link>
        )}
        <Link href="/app" className="rounded-xl border border-zinc-200 bg-white p-5 hover:border-zinc-400">
          <p className="font-semibold">Member app</p>
          <p className="mt-1 text-sm text-zinc-500">Mockup with sample data for now.</p>
        </Link>
        {can(ctx.roles, "member.invite") && (
          <Link href={`/g/${slug}/team`} className="rounded-xl border border-zinc-200 bg-white p-5 hover:border-zinc-400">
            <p className="font-semibold">Team & invites</p>
            <p className="mt-1 text-sm text-zinc-500">Invite coaches, front desk and members.</p>
          </Link>
        )}
      </div>
    </>
  );
}
