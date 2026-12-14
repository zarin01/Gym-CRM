import Link from "next/link";
import { deskRoster, deskSessions, startOfZonedDay, withContext } from "@gym/db";
import { AuthForm, Field } from "@/components/auth/form";
import { BotFields } from "@/components/auth/bot-fields";
import { deskContext } from "@/lib/desk";
import { kioskToken } from "@/lib/kiosk";
import { signIn } from "../(auth)/actions";
import { deskSignOutAction } from "./actions";
import { DeskView } from "./view";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function DeskPage({ searchParams }: { searchParams: Promise<{ s?: string; card?: string }> }) {
  const ctx = await deskContext();

  if (ctx.state === "signed_out") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-100 px-4">
        <div className="w-full max-w-sm border border-zinc-200 bg-white p-8">
          <p className="text-xs font-semibold tracking-widest text-zinc-500 uppercase">Front desk</p>
          <h1 className="mt-1 mb-6 text-xl font-semibold">Sign in to check people in</h1>
          <AuthForm action={signIn} submit="Sign in">
            <input type="hidden" name="next" value="/desk" />
            <Field label="Email" name="email" type="email" autoComplete="username" required />
            <Field label="Password" name="password" type="password" autoComplete="current-password" required />
            <BotFields action="sign_in" />
          </AuthForm>
          <p className="mt-6 text-xs text-zinc-500">Use a front desk, coach or owner login. This computer stays signed in until someone signs out.</p>
          {(await kioskToken()) && (
            <Link href="/kiosk" className="mt-4 block border-t border-zinc-100 pt-4 text-sm font-medium text-zinc-700 hover:text-zinc-900">
              ← Back to self check-in
            </Link>
          )}
        </div>
      </main>
    );
  }

  if (ctx.state === "not_staff") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-100 px-4">
        <div className="w-full max-w-sm border border-zinc-200 bg-white p-8">
          <h1 className="text-lg font-semibold">This login isn't staff at a gym</h1>
          <p className="mt-2 text-sm text-zinc-600">{ctx.email} can't use the front desk. Sign in with a front desk, coach or owner login.</p>
          <form action={deskSignOutAction} className="mt-6">
            <button className="w-full bg-zinc-900 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700">Sign out</button>
          </form>
        </div>
      </main>
    );
  }

  const now = new Date();
  const from = startOfZonedDay(now, ctx.gym.timezone);
  const to = startOfZonedDay(now, ctx.gym.timezone, 1);
  const sp = await searchParams;
  const data = await withContext({ tenantId: ctx.gym.tenantId, userId: ctx.userId }, async (tx) => {
    const sessions = await deskSessions(tx, from, to);
    // Default: the class running now, else the next one, else the last one today.
    const t = now.getTime();
    const auto =
      sessions.find((s) => t >= Date.parse(s.startsAt) - 15 * 60_000 && t < Date.parse(s.startsAt) + s.durationMin * 60_000) ??
      sessions.find((s) => Date.parse(s.startsAt) > t) ??
      sessions.at(-1);
    const selected = sessions.find((s) => sp.s && UUID_RE.test(sp.s) && s.id === sp.s) ?? auto ?? null;
    const roster = selected ? await deskRoster(tx, selected.id) : [];
    return { sessions, selected, roster };
  });

  return (
    <DeskView
      initialNotice={sp.card === "saved" ? { tone: "ok", text: "Card saved. Anything owed is being charged now." } : sp.card === "failed" ? { tone: "err", text: "The card wasn't saved. Try again." } : null}
      gym={ctx.gym}
      gyms={ctx.gyms.map((g) => ({ slug: g.slug, name: g.name }))}
      email={ctx.email}
      canUndo={ctx.roles.some((r) => r === "owner" || r === "admin" || r === "front_desk")}
      sessions={data.sessions}
      selectedId={data.selected?.id ?? null}
      roster={data.roster}
      nowIso={now.toISOString()}
      kioskHere={(await kioskToken()) !== null}
    />
  );
}
