import { GymError, kioskInfo, kioskRoster, kioskSessions, withKiosk } from "@gym/db";
import Link from "next/link";
import { validKioskToken } from "@/lib/kiosk";
import { KioskView } from "../view";

// The link is the key: never send it to other sites as a referrer.
export const metadata = { title: "Check in", referrer: "no-referrer" as const };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function KioskPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ s?: string }> }) {
  const raw = (await params).token;
  const token = validKioskToken(raw) ? raw : null;
  const sp = await searchParams;
  const data = token
    ? await withKiosk(async (tx) => {
        const info = await kioskInfo(tx, token);
        if (!info) return null;
        const sessions = await kioskSessions(tx, token);
        const open = sessions.filter((s) => s.open);
        const selected = sessions.find((s) => sp.s && UUID_RE.test(sp.s) && s.id === sp.s) ?? open[0] ?? sessions[0] ?? null;
        const roster = selected?.open ? await kioskRoster(tx, token, selected.id) : [];
        return { info, sessions, selected, roster };
      }).catch((err) => {
        if (err instanceof GymError) return null;
        throw err;
      })
    : null;

  if (!data) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-100 px-6">
        <div className="w-full max-w-md border border-zinc-200 bg-white p-8 text-center">
          <h1 className="text-xl font-semibold">This check-in link doesn't work</h1>
          <p className="mt-2 text-sm text-zinc-600">It may have been turned off. Staff can get the current link on the front desk page, under the menu.</p>
          <Link href="/desk" className="mt-6 inline-block bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700">
            Go to front desk
          </Link>
        </div>
      </main>
    );
  }

  return (
    <KioskView
      token={token as string}
      gymName={data.info.gymName}
      timezone={data.info.timezone}
      sessions={data.sessions}
      selectedId={data.selected?.id ?? null}
      roster={data.roster}
    />
  );
}
