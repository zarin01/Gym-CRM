import Link from "next/link";
import { AuthCard, AuthForm, Field } from "@/components/auth/form";
import { resetPassword } from "../actions";

export const metadata = { title: "Choose a new password", referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token) {
    return (
      <AuthCard title="Link not valid" subtitle="This reset link is missing its code.">
        <Link href="/forgot-password" className="text-sm font-medium text-zinc-900 underline">Request a new link</Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Choose a new password" subtitle="You'll be signed out on other devices.">
      <AuthForm action={resetPassword} submit="Save password">
        <input type="hidden" name="token" value={token} />
        <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={10} required />
        <Field label="Confirm password" name="confirm" type="password" autoComplete="new-password" minLength={10} required />
      </AuthForm>
    </AuthCard>
  );
}
