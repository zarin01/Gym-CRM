"use client";

import { useActionState } from "react";
import { Field } from "@/components/auth/form";
import { confirmTwoFactor, disableTwoFactor, newBackupCodes, startTwoFactor, type TwoFactorState } from "./actions";

const btn = "rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-60";
const ghost = "rounded-lg border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-50 disabled:opacity-60";

function Msg({ s }: { s: TwoFactorState }) {
  if (!s) return null;
  if ("error" in s && s.error) return <p role="alert" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">{s.error}</p>;
  if ("ok" in s && s.ok) return <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{s.ok}</p>;
  return null;
}

function BackupCodes({ codes }: { codes: string[] }) {
  return (
    <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-4">
      <p className="text-sm font-semibold text-amber-900">Save these backup codes somewhere safe</p>
      <p className="text-sm text-amber-800">Each works once if you lose your phone. They won't be shown again.</p>
      <ul data-testid="backup-codes" className="grid grid-cols-2 gap-1 font-mono text-sm">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
    </div>
  );
}

export function TwoFactorPanel({ enabled }: { enabled: boolean }) {
  const [setup, setupAction, setupPending] = useActionState(async (s: TwoFactorState, d: FormData) => {
    return d.get("intent") === "confirm" ? confirmTwoFactor(s, d) : startTwoFactor(s, d);
  }, undefined);
  const [manage, manageAction, managePending] = useActionState(async (s: TwoFactorState, d: FormData) => {
    return d.get("intent") === "disable" ? disableTwoFactor(s, d) : newBackupCodes(s, d);
  }, undefined);

  if (setup?.step === "codes") {
    return (
      <div className="space-y-3">
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Two-step sign-in is on.</p>
        <BackupCodes codes={setup.backupCodes} />
      </div>
    );
  }

  if (enabled) {
    return (
      <form action={manageAction} className="space-y-3">
        <p className="text-sm text-zinc-600">On. You'll enter a code from your authenticator app when you sign in on a new device.</p>
        <Msg s={manage} />
        {manage?.step === "codes" && <BackupCodes codes={manage.backupCodes} />}
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <div className="flex gap-2">
          <button name="intent" value="codes" disabled={managePending} className={ghost}>New backup codes</button>
          <button name="intent" value="disable" disabled={managePending} className={ghost}>Turn off</button>
        </div>
      </form>
    );
  }

  if (setup?.step === "scan") {
    return (
      <form action={setupAction} className="space-y-3">
        <ol className="list-decimal space-y-2 pl-5 text-sm text-zinc-700">
          <li>
            In your authenticator app (Google Authenticator, 1Password, Authy…), add an account and enter this key, or{" "}
            <a href={setup.uri} className="underline">open it in the app</a> on this phone.
            <code data-testid="totp-secret" className="mt-1 block break-all rounded bg-zinc-100 px-2 py-1 font-mono text-sm">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
          </li>
          <li>Enter the 6-digit code it shows.</li>
        </ol>
        <Msg s={setup} />
        <Field label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" required />
        <button name="intent" value="confirm" disabled={setupPending} className={btn}>Turn on</button>
      </form>
    );
  }

  return (
    <form action={setupAction} className="space-y-3">
      <p className="text-sm text-zinc-600">Off. Add a code from your phone at sign-in, so a stolen password isn't enough.</p>
      <Msg s={setup} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      <button name="intent" value="start" disabled={setupPending} className={btn}>Set up two-step sign-in</button>
    </form>
  );
}
