import Link from "next/link";

export const metadata = { title: "Check in" };

/** Bare /kiosk: the real page lives at the gym's secret link. */
export default function KioskHelp() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-100 px-6">
      <div className="w-full max-w-md border border-zinc-200 bg-white p-8 text-center">
        <h1 className="text-xl font-semibold">Open your gym's check-in link</h1>
        <p className="mt-2 text-sm text-zinc-600">Staff can get it on the front desk page, under the menu. Open it on the front iPad and bookmark it.</p>
        <Link href="/desk" className="mt-6 inline-block bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700">
          Go to front desk
        </Link>
      </div>
    </main>
  );
}
