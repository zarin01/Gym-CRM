import { GymError, kioskInfo, kioskRoster, kioskSessions, withKiosk } from "@gym/db";
import Link from "next/link";
import { kioskToken } from "@/lib/kiosk";
import { KioskView } from "./view";

export const metadata = { title: "Check in" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function KioskPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const token = await kioskToken();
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
          <h1 className="text-xl font-semibold">Self check-in isn't set up on this device</h1>
          <p className="mt-2 text-sm text-zinc-600">A front desk, admin or owner login can set it up from the front desk page, under the menu.</p>
          <Link href="/desk" className="mt-6 inline-block bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700">
            Go to front desk
          </Link>
        </div>
      </main>
    );
  }

  return (
    <KioskView
      gymName={data.info.gymName}
      timezone={data.info.timezone}
      sessions={data.sessions}
      selectedId={data.selected?.id ?? null}
      roster={data.roster}
    />
  );
}
