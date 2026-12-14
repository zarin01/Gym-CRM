import { FakeProvider } from "@gym/payments";
import { notFound, redirect } from "next/navigation";
import { paymentProvider } from "@/lib/payments";

export const metadata = { title: "Demo card page" };

/**
 * Stand-in for Stripe's hosted card page when running with demo payments
 * (no STRIPE_SECRET_KEY, never in production). Pick a test card; no card
 * numbers are typed anywhere.
 */
export default async function FakeSetupPage({ params }: { params: Promise<{ id: string }> }) {
  const provider = paymentProvider();
  if (!(provider instanceof FakeProvider)) notFound();
  const { id } = await params;
  const session = await provider.getSetupSession("", id);
  if (session.status !== "open") notFound();

  async function choose(data: FormData) {
    "use server";
    const p = paymentProvider();
    if (!(p instanceof FakeProvider)) notFound();
    const pick = String(data.get("card"));
    const to = p.completeSetup(id, pick === "pm_fake_visa" || pick === "pm_fake_declined" ? pick : null);
    if (!to) notFound();
    redirect(to);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-100 px-4">
      <div className="w-full max-w-sm border border-zinc-200 bg-white p-6">
        <p className="text-xs font-semibold tracking-widest text-amber-700 uppercase">Demo payments</p>
        <h1 className="mt-1 text-lg font-semibold">Save a card</h1>
        <p className="mt-1 text-sm text-zinc-600">With real Stripe keys this is Stripe&apos;s own page. In the demo, pick a test card.</p>
        <form action={choose} className="mt-5 space-y-2">
          <button name="card" value="pm_fake_visa" className="flex w-full items-center justify-between border border-zinc-300 px-3 py-2.5 text-sm hover:bg-zinc-50">
            <span className="font-medium">Visa •••• 4242</span>
            <span className="text-xs text-zinc-500">always works</span>
          </button>
          <button name="card" value="pm_fake_declined" className="flex w-full items-center justify-between border border-zinc-300 px-3 py-2.5 text-sm hover:bg-zinc-50">
            <span className="font-medium">Visa •••• 0341</span>
            <span className="text-xs text-zinc-500">always declines</span>
          </button>
          <button name="card" value="cancel" className="w-full py-2 text-sm text-zinc-500 hover:text-zinc-900">Cancel</button>
        </form>
      </div>
    </main>
  );
}
