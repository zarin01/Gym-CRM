import Link from "next/link";
import { AuthCard, AuthForm } from "@/components/auth/form";
import { getSession } from "@/lib/tenant-context";
import { signOut } from "@/app/(auth)/actions";
import { acceptInviteAction } from "./actions";

export const metadata = { title: "Join your gym", referrer: "no-referrer" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const session = await getSession();
  const next = encodeURIComponent(`/invite/${token}`);
  if (!session) {
    return (
      <AuthCard title="You're invited" subtitle="Create an account or sign in with the email the invite was sent to.">
        <div className="space-y-2">
          <Link href={`/sign-up?next=${next}`} className="block rounded-lg bg-zinc-900 py-2.5 text-center text-sm font-semibold text-white">Create account</Link>
          <Link href={`/sign-in?next=${next}`} className="block rounded-lg border border-zinc-300 py-2.5 text-center text-sm font-semibold">Sign in</Link>
        </div>
      </AuthCard>
    );
  }
  return (
    <AuthCard
      title="You're invited"
      subtitle={`Accept as ${session.user.email}`}
      footer={<form action={signOut}><button className="underline">Not you? Sign out</button></form>}
    >
      <AuthForm action={acceptInviteAction.bind(null, token)} submit="Join gym"><span /></AuthForm>
    </AuthCard>
  );
}
