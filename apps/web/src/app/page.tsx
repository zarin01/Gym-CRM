import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-10 px-6 py-16">
      <div>
        <p className="text-sm font-semibold uppercase tracking-widest text-brand-600">Mockups · mock data</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight">Gym CRM</h1>
        <p className="mt-3 max-w-xl text-zinc-600">
          Clickable mockups for the 3 Lions Muay Thai pilot. Nothing here touches a database yet.
        </p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Link href="/app" className="group rounded-lg border border-zinc-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-950 text-lg font-semibold text-gold-400">3L</div>
          <h2 className="text-lg font-semibold">Member app</h2>
          <p className="mt-1 text-sm text-zinc-600">Phone PWA. Opens on Today, one-tap booking and check-in, rank progress, parent switches between kids.</p>
          <span className="mt-4 inline-block text-sm font-medium text-brand-600 group-hover:underline">Open member app →</span>
        </Link>
        <Link href="/dashboard" className="group rounded-lg border border-zinc-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-lg font-semibold text-white">$</div>
          <h2 className="text-lg font-semibold">Owner dashboard</h2>
          <p className="mt-1 text-sm text-zinc-600">Desktop-first. Money, members and leads at a glance, every number clicks through to the people.</p>
          <span className="mt-4 inline-block text-sm font-medium text-brand-600 group-hover:underline">Open dashboard →</span>
        </Link>
      </div>
    </main>
  );
}
