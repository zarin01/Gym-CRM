import Link from "next/link";
import { AuthCard, AuthForm, Field } from "@/components/auth/form";
import { TRUST_DEVICE_DAYS } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { verifyTwoFactor } from "../../actions";

export const metadata = { title: "Two-step sign-in" };

export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  return (
    <AuthCard
      title="Enter your code"
      subtitle="Open your authenticator app and enter the 6-digit code for Gym CRM. Lost your phone? Use one of your backup codes."
      footer={<Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="underline">Start over</Link>}
    >
      <AuthForm action={verifyTwoFactor} submit="Verify">
        <input type="hidden" name="next" value={next} />
        <Field label="Code" name="code" inputMode="text" autoComplete="one-time-code" autoFocus required maxLength={20} />
        <label className="flex items-center gap-2 text-sm text-zinc-600">
          <input type="checkbox" name="trust" className="h-4 w-4 rounded border-zinc-300" />
          Trust this device for {TRUST_DEVICE_DAYS} days
        </label>
      </AuthForm>
    </AuthCard>
  );
}
