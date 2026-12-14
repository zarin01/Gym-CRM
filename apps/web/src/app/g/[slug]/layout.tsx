import Link from "next/link";
import { can, roleLabels } from "@gym/db";
import { gymContext } from "@/lib/tenant-context";
import { signOut } from "@/app/(auth)/actions";

export default async function GymLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await gymContext(slug);
  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-6 px-6 py-3">
          <Link href="/gyms" className="text-sm text-zinc-500 hover:text-zinc-900">← Gyms</Link>
          <nav className="flex gap-4 text-sm font-medium">
            <Link href={`/g/${slug}`}>Overview</Link>
            {can(ctx.roles, "billing.view") && <Link href={`/g/${slug}/billing`}>Billing</Link>}
            {can(ctx.roles, "member.invite") && <Link href={`/g/${slug}/team`}>Team & invites</Link>}
            {can(ctx.roles, "audit.view") && <Link href={`/g/${slug}/activity`}>Activity</Link>}
            {can(ctx.roles, "gym.settings") && <Link href={`/g/${slug}/settings`}>Settings</Link>}
          </nav>
          <span className="ml-auto text-xs text-zinc-500">{ctx.roles.map((r) => roleLabels[r]).join(", ")}</span>
          <Link href="/account/security" className="text-sm text-zinc-500 hover:text-zinc-900">Security</Link>
          <form action={signOut}><button className="text-sm text-zinc-500 hover:text-zinc-900">Sign out</button></form>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">{children}</main>
    </div>
  );
}
