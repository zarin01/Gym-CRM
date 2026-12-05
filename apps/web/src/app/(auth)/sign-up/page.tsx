import Link from "next/link";
import { BotFields } from "@/components/auth/bot-fields";
import { AuthCard, AuthForm, Field } from "@/components/auth/form";
import { safeNext } from "@/lib/safe-next";
import { signUp } from "../actions";

export const metadata = { title: "Create account" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  return (
    <AuthCard title="Create your account" subtitle="One login for every gym you belong to." footer={<>Have an account? <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="font-medium text-zinc-900 underline">Sign in</Link></>}>
      <AuthForm action={signUp} submit="Create account">
        <input type="hidden" name="next" value={next} />
        <Field label="Full name" name="name" autoComplete="name" required />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={10} required />
        <BotFields action="sign_up" />
      </AuthForm>
    </AuthCard>
  );
}
