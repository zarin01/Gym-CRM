import Link from "next/link";
import { BotFields } from "@/components/auth/bot-fields";
import { AuthCard, AuthForm, Field } from "@/components/auth/form";
import { safeNext } from "@/lib/safe-next";
import { signIn } from "../actions";

export const metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  return (
    <AuthCard title="Welcome back" subtitle="Sign in to your gym." footer={<>New here? <Link href={`/sign-up?next=${encodeURIComponent(next)}`} className="font-medium text-zinc-900 underline">Create an account</Link></>}>
      {sp.reset && <p className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Password updated. Sign in with your new one.</p>}
      <AuthForm action={signIn} submit="Sign in">
        <input type="hidden" name="next" value={next} />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <BotFields action="sign_in" />
        <p className="-mt-2 text-right text-xs"><Link href="/forgot-password" className="text-zinc-500 hover:text-zinc-900">Forgot password?</Link></p>
      </AuthForm>
    </AuthCard>
  );
}
