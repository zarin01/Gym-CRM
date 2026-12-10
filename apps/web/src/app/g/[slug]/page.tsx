import { can, eq, isSetupComplete, roleLabels, schema, withContext } from "@gym/db";
import Link from "next/link";
import { gymContext } from "@/lib/tenant-context";

export default async function GymHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await gymContext(slug);
  const [gym] = await withContext({ tenantId: ctx.tenantId, userId: ctx.userId }, (tx) =>
    tx.select({ name: schema.tenant.name, settings: schema.tenant.settings }).from(schema.tenant).where(eq(schema.tenant.id, ctx.tenantId)),
  );
  const staff = can(ctx.roles, "people.view");
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">{gym?.name}</h1>
      <p className="mt-1 text-sm text-zinc-500">You&apos;re signed in as {ctx.roles.map((r) => roleLabels[r]).join(" and ")}.</p>
      {can(ctx.roles, "gym.settings") && !isSetupComplete(gym?.settings) && (
        <div className="mt-5 flex items-center gap-4 rounded-md border border-zinc-200 bg-white px-4 py-3">
          <div className="text-sm">
            <p className="font-semibold">Finish setting up your gym</p>
            <p className="text-zinc-500">Pick what you teach, how members rank up, and what you sell. Takes about two minutes.</p>
          </div>
          <Link href={`/g/${slug}/setup`} className="ml-auto shrink-0 rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700">Start setup</Link>
        </div>
      )}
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
