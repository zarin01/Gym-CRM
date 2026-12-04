import Link from "next/link";
import { Badge, PageHeader } from "@/components/dash/ui";

const reports = [
  { name: "Revenue", desc: "By plan, by month. Ties to Stripe payouts to the cent.", href: "/dashboard/billing" },
  { name: "Retention", desc: "Members who stayed, paused or left, by cohort.", href: "/dashboard/people?view=former" },
  { name: "Attendance", desc: "Check-ins by class, coach and time slot. Fill rate.", href: "/dashboard/schedule" },
  { name: "Lead conversion", desc: "Lead → trial → member by source and date range.", href: "/dashboard/leads" },
  { name: "At-risk members", desc: "Active members who haven't visited in 14+ days.", href: "/dashboard/people?view=missed14" },
  { name: "Payroll", desc: "Coach pay per period, classes and privates.", href: "/dashboard/payroll" },
];

export default function ReportsPage() {
  return (
    <>
      <PageHeader title="Reports" subtitle="A short list you can trust. Any report can be emailed on a schedule." />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {reports.map((r) => (
          <Link key={r.name} href={r.href} className="rounded-xl border border-zinc-200 bg-white p-5 transition hover:border-zinc-400">
            <div className="flex items-center justify-between"><h2 className="font-semibold">{r.name}</h2><Badge tone="green">Reconciled</Badge></div>
            <p className="mt-2 text-sm text-zinc-500">{r.desc}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
