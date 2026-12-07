import Link from "next/link";
import { BotFields } from "@/components/auth/bot-fields";
import { AuthCard, AuthForm, Field } from "@/components/auth/form";
import { requestPasswordReset } from "../actions";

export const metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="Forgot your password?"
      subtitle="We'll email you a link to choose a new one."
      footer={<Link href="/sign-in" className="font-medium text-zinc-900 underline">Back to sign in</Link>}
    >
      <AuthForm action={requestPasswordReset} submit="Email me a reset link">
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <BotFields action="password_reset" />
      </AuthForm>
    </AuthCard>
  );
}
