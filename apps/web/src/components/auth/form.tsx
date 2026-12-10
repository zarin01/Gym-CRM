"use client";

import { useActionState, useEffect } from "react";

declare global {
  interface Window {
    turnstile?: { reset: (el?: string | HTMLElement) => void };
  }
}

export type FormState = { error?: string; ok?: string; link?: string } | undefined;

export function AuthForm({
  action,
  submit,
  children,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  submit: string;
  children: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  // Turnstile tokens are single use: get a fresh one after each failed submit.
  useEffect(() => {
    if (state?.error) window.turnstile?.reset();
  }, [state]);
  return (
    <form action={formAction} className="space-y-4">
      {children}
      {state?.error && <p role="alert" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">{state.error}</p>}
      {state?.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{state.ok}</p>}
      {state?.link && (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3">
          <p className="mb-1 text-xs font-medium text-zinc-500">Invite link (shown once, expires in 7 days)</p>
          <input readOnly value={state.link} data-testid="invite-link" onFocus={(e) => e.currentTarget.select()} className="w-full rounded border border-zinc-300 bg-white px-2 py-1 font-mono text-xs" />
        </div>
      )}
      <button disabled={pending} className="w-full rounded-lg bg-zinc-900 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-60">
        {pending ? "One sec…" : submit}
      </button>
    </form>
  );
}

export function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-zinc-700">{label}</span>
      <input {...props} className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10" />
    </label>
  );
}

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-gold-400">G</span>
          <span className="font-semibold">Gym CRM</span>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
        {footer && <div className="mt-4 text-center text-sm text-zinc-500">{footer}</div>}
      </div>
    </main>
  );
}
