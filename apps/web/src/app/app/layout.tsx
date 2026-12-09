import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "@/app/(auth)/actions";
import { BareFrame, MemberShell } from "@/components/member/shell";
import { memberContext } from "@/lib/member";

export const metadata: Metadata = { title: "Member app", manifest: "/manifest.webmanifest", appleWebApp: { capable: true, title: "Gym", statusBarStyle: "black-translucent" } };

export default async function MemberLayout({ children }: { children: React.ReactNode }) {
  const ctx = await memberContext();
  if (!ctx.gym || ctx.profiles.length === 0) {
    return (
      <BareFrame>
        <div className="flex h-full flex-col items-center justify-center text-center">
          <h1 className="text-2xl font-extrabold tracking-tight">{ctx.gym ? `You're not a member at ${ctx.gym.name} yet` : "No gym yet"}</h1>
          <p className="mt-2 text-[15px] text-zinc-500">
            {ctx.gym
              ? "Your login isn't linked to a member profile here. Ask the front desk for an invite."
              : "Join a gym with the invite link they sent you."}
          </p>
          <p className="mt-4 rounded-2xl bg-white p-4 text-left text-xs text-zinc-500">
            Local demo: run <code className="font-mono">SEED_OWNER_EMAILS=you@example.com pnpm db:seed</code> to link your login to the demo member in each demo gym.
          </p>
          <div className="mt-6 flex gap-4 text-sm font-semibold">
            <Link href="/gyms" className="underline">Your gyms</Link>
            <form action={signOut}><button className="underline">Sign out</button></form>
          </div>
        </div>
      </BareFrame>
    );
  }
  return (
    <MemberShell gym={ctx.gym} gyms={ctx.gyms.map((g) => ({ slug: g.slug, name: g.name }))} profiles={ctx.profiles}>
      {children}
    </MemberShell>
  );
}
