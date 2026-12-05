import Link from "next/link";
import { getAuth } from "@/lib/auth";
import { authHeaders, getSession, requireUser } from "@/lib/tenant-context";
import { safeNext } from "@/lib/safe-next";
import { describeDevice } from "@/lib/user-agent";
import { AuthForm, Field } from "@/components/auth/form";
import { deleteMyLogin, revokeOtherSessions, revokeSession } from "./actions";
import { TwoFactorPanel } from "./two-factor";

export const metadata = { title: "Sign-in and security" };

const when = (d: Date | string) => new Date(d).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ required?: string; next?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser("/account/security");
  const current = (await getSession())?.session.id;
  const sessions = await getAuth().api.listSessions({ headers: await authHeaders() });
  sessions.sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
  const twoFactorOn = Boolean((user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled);
  const next = sp.next ? safeNext(sp.next) : null;

  return (
    <main className="mx-auto max-w-2xl space-y-8 px-6 py-10">
      <div>
        <Link href={next ?? "/gyms"} className="text-sm text-zinc-500 hover:text-zinc-900">← Back</Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Sign-in and security</h1>
        <p className="text-sm text-zinc-500">{user.email}</p>
      </div>

      {sp.required && !twoFactorOn && (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Owners and admins need two-step sign-in, because your account can see member and payment details. Set it up below to continue.
        </p>
      )}
      {sp.required && twoFactorOn && next && (
        <p className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          All set. <Link href={next} className="font-semibold underline">Continue to your gym</Link>
        </p>
      )}

      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <h2 className="mb-3 font-semibold">Two-step sign-in</h2>
        <TwoFactorPanel enabled={twoFactorOn} />
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Where you're signed in</h2>
          {sessions.length > 1 && (
            <form action={revokeOtherSessions}><button className="text-sm font-medium text-brand-700 hover:underline">Sign out everywhere else</button></form>
          )}
        </div>
        <ul className="divide-y divide-zinc-100">
          {sessions.map((s) => (
            <li key={s.id} data-testid="session-row" className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="text-sm font-medium">
                  {describeDevice(s.userAgent)}
                  {s.id === current && <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800">This device</span>}
                </p>
                <p className="text-xs text-zinc-500">
                  {s.ipAddress ? `${s.ipAddress} · ` : ""}Signed in {when(s.createdAt)} · Last active {when(s.updatedAt)}
                </p>
              </div>
              {s.id !== current && (
                <form action={revokeSession.bind(null, s.id)}><button className="text-sm text-zinc-500 hover:text-zinc-900">Sign out</button></form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <h2 className="font-semibold">Your data</h2>
        <p className="mt-1 text-sm text-zinc-600">Download everything your gyms hold about you, as a JSON file.</p>
        <a href="/account/export" className="mt-3 inline-block rounded-lg border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-50">Download my data</a>
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-medium text-brand-700">Delete my login</summary>
          <div className="mt-3 space-y-3">
            <p className="text-sm text-zinc-600">
              Deletes your login and signs you out everywhere. Your gyms keep their records about you (like payments) but they're no longer linked to you. To have a gym erase those too, ask the gym.
            </p>
            <AuthForm action={deleteMyLogin} submit="Delete my login">
              <Field label="Your password" name="password" type="password" autoComplete="current-password" required />
              <Field label="Type DELETE to confirm" name="confirm" autoComplete="off" required />
            </AuthForm>
          </div>
        </details>
      </section>
    </main>
  );
}
