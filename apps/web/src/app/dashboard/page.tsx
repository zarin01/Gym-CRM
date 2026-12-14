import Link from "next/link";
import { NeedsAttention } from "@/components/dash/attention";
import { QuickSaleTiles } from "@/components/dash/checkout";
import { Badge, PageHeader, Panel, Stat, money } from "@/components/dash/ui";
import { classes, kpis, leadColumns, revenueTrend } from "@/mock/data";

export default function DashboardHome() {
  const growth = ((kpis.mrr - kpis.mrrLastMonth) / kpis.mrrLastMonth) * 100;
  const today = classes.filter((c) => c.day === 0);
  return (
    <>
      <PageHeader title="Good morning" subtitle="Friday, December 4 · here's 3 Lions today" />

      <QuickSaleTiles />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Revenue this month" value={money(kpis.mrr)} sub={<span className="text-emerald-600">▲ {growth.toFixed(1)}% vs Nov</span>} href="/dashboard/reports" />
        <Stat label="Active members" value={String(kpis.activeMembers)} sub={`${kpis.onHold} on hold · ${kpis.pendingCancel} cancelling`} href="/dashboard/people?view=active" />
        <Stat label="Failed payments" value={String(kpis.failedPayments)} sub={`${money(kpis.failedAmount)} to recover`} href="/dashboard/people?view=failed_payment" tone="warn" />
        <Stat label="New leads (7d)" value={String(kpis.newLeads)} sub={`${kpis.trialsBooked} trials booked`} href="/dashboard/leads" />
        <Stat label="Check-ins today" value={String(kpis.checkInsToday)} sub={`${today.length} classes`} href="/dashboard/schedule" />
        <Stat label="Punch cards" value={String(kpis.punchCards)} sub="active, 1 low on credits" href="/dashboard/people?view=punch" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <NeedsAttention />
          <Panel title="Today's classes" action={<Link href="/dashboard/schedule" className="text-xs font-medium text-brand-600 hover:underline">Full schedule</Link>}>
            <ul className="divide-y divide-zinc-100">
              {today.map((c) => {
                const pct = c.booked / c.capacity;
                return (
                  <li key={c.id} className="flex items-center gap-4 px-5 py-3">
                    <span className="w-20 text-sm font-medium tabular-nums">{c.time}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{c.name}</p>
                      <p className="text-xs text-zinc-500">{c.coach}</p>
                    </div>
                    <div className="hidden w-40 sm:block">
                      <div className="h-1.5 rounded-full bg-zinc-100"><div className={`h-1.5 rounded-full ${pct >= 1 ? "bg-brand-500" : "bg-zinc-800"}`} style={{ width: `${Math.min(100, pct * 100)}%` }} /></div>
                    </div>
                    <span className="w-14 text-right text-sm tabular-nums text-zinc-600">{c.booked}/{c.capacity}</span>
                    {pct >= 1 && <Badge tone="red">Full</Badge>}
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Revenue, last 6 months" action={<Link href="/dashboard/reports" className="text-xs font-medium text-brand-600 hover:underline">Report</Link>}>
            <RevenueBars />
            <p className="border-t border-zinc-100 px-5 py-3 text-xs text-zinc-500">Reconciled with Stripe payouts nightly. Last check: 2:00 AM, no differences.</p>
          </Panel>
          <Panel title="Lead funnel (30 days)">
            <ul className="space-y-2.5 p-5">
              {[["Leads", 34], ["Trial booked", 19], ["Trial attended", 14], ["Joined", 9]].map(([label, n], i) => (
                <li key={label as string}>
                  <Link href="/dashboard/leads" className="group block">
                    <div className="mb-1 flex justify-between text-xs"><span className="text-zinc-600 group-hover:underline">{label}</span><span className="font-medium tabular-nums">{n}</span></div>
                    <div className="h-2 rounded-full bg-zinc-100"><div className="h-2 rounded-full bg-brand-500" style={{ width: `${((n as number) / 34) * 100}%`, opacity: 1 - i * 0.18 }} /></div>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="border-t border-zinc-100 px-5 py-3 text-xs text-zinc-500">Top source: website calendar ({leadColumns.flatMap((c) => c.cards).filter((c) => c.source === "Website calendar").length} this week)</p>
          </Panel>
        </div>
      </div>
    </>
  );
}

function RevenueBars() {
  const max = Math.max(...revenueTrend.map((r) => r.v));
  return (
    <div className="flex h-44 items-end gap-3 px-5 pb-3 pt-6">
      {revenueTrend.map((r, i) => {
        const last = i === revenueTrend.length - 1;
        return (
          <div key={r.m} className="flex flex-1 flex-col items-center gap-1.5">
            <span className={`text-[10px] tabular-nums ${last ? "font-semibold text-zinc-900" : "text-zinc-400"}`}>{(r.v / 1000).toFixed(1)}k</span>
            <div className={`w-full rounded-t-md ${last ? "bg-brand-500" : "bg-zinc-200"}`} style={{ height: `${(r.v / max) * 100}px` }} title={money(r.v)} />
            <span className="text-xs text-zinc-500">{r.m}</span>
          </div>
        );
      })}
    </div>
  );
}
