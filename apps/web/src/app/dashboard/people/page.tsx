import Link from "next/link";
import { Badge, Button, PageHeader, Panel, Table } from "@/components/dash/ui";
import { Icon } from "@/components/icon";
import { people, type Person } from "@/mock/data";

const views: { key: string; label: string; filter: (p: Person) => boolean }[] = [
  { key: "all", label: "Everyone", filter: () => true },
  { key: "active", label: "Active members", filter: (p) => p.stage === "member" && p.status === "active" },
  { key: "failed_payment", label: "Failed payment", filter: (p) => p.status === "failed_payment" },
  { key: "on_hold", label: "On hold", filter: (p) => p.status === "on_hold" },
  { key: "pending_cancel", label: "Cancelling", filter: (p) => p.status === "pending_cancel" },
  { key: "punch", label: "Punch cards", filter: (p) => p.plan.includes("Punch") },
  { key: "missed14", label: "Missed 14+ days", filter: (p) => p.stage === "member" && p.daysSinceVisit >= 14 },
  { key: "leads", label: "Leads & trials", filter: (p) => p.stage === "lead" || p.stage === "trial" },
  { key: "kids", label: "Kids", filter: (p) => !!p.tags?.includes("Kid") },
  { key: "former", label: "Former", filter: (p) => p.stage === "former" },
];

const statusBadge: Record<string, { tone: "green" | "red" | "amber" | "blue" | "zinc"; label: string }> = {
  active: { tone: "green", label: "Active" },
  failed_payment: { tone: "red", label: "Payment failed" },
  on_hold: { tone: "blue", label: "On hold" },
  pending_cancel: { tone: "amber", label: "Cancelling" },
  cancelled: { tone: "zinc", label: "Cancelled" },
};

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view = "all" } = await searchParams;
  const current = views.find((v) => v.key === view) ?? views[0]!;
  const rows = people.filter(current.filter);

  return (
    <>
      <PageHeader title="People" subtitle="Everyone in one list, from first lead to former member." actions={<><Button>Import from Wodify</Button><Button variant="primary"><Icon name="plus" className="h-4 w-4" />Add person</Button></>} />
      <div className="mb-4 flex flex-wrap gap-2">
        {views.map((v) => {
          const n = people.filter(v.filter).length;
          return (
            <Link key={v.key} href={v.key === "all" ? "/dashboard/people" : `/dashboard/people?view=${v.key}`} className={`rounded-full border px-3 py-1 text-sm transition ${v.key === current.key ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-600 hover:border-zinc-400"}`}>
              {v.label} <span className="ml-1 opacity-60">{n}</span>
            </Link>
          );
        })}
      </div>
      <Panel>
        <Table head={["Name", "Stage", "Plan", "Rank", "Last visit", "Phone", ""]}>
          {rows.map((p) => {
            const s = statusBadge[p.status];
            return (
              <tr key={p.id} className="hover:bg-zinc-50">
                <td className="px-5 py-3">
                  <p className="font-medium">{p.name}</p>
                  <div className="mt-0.5 flex flex-wrap gap-1">{p.tags?.map((t) => <span key={t} className="text-xs text-zinc-500">#{t.replace(/\s/g, "")}</span>)}</div>
                </td>
                <td className="px-5 py-3">
                  {s ? <Badge tone={s.tone}>{s.label}</Badge> : <Badge tone={p.stage === "trial" ? "amber" : "blue"}>{p.stage === "trial" ? "Trial" : "Lead"}</Badge>}
                  {p.source && <p className="mt-0.5 text-xs text-zinc-500">{p.source}</p>}
                </td>
                <td className="px-5 py-3 text-zinc-600">{p.plan}</td>
                <td className="px-5 py-3 text-zinc-600">{p.rank ?? "—"}</td>
                <td className={`px-5 py-3 ${p.stage === "member" && p.daysSinceVisit >= 14 ? "font-medium text-brand-600" : "text-zinc-600"}`}>{p.lastVisit}</td>
                <td className="px-5 py-3 tabular-nums text-zinc-600">{p.phone}</td>
                <td className="px-5 py-3 text-right">
                  {p.status === "failed_payment" ? <Button>Retry card</Button> : p.stage === "trial" ? <Button>Send offer</Button> : p.stage === "lead" ? <Button>Book trial</Button> : <Button>Message</Button>}
                </td>
              </tr>
            );
          })}
        </Table>
        {rows.length === 0 && <p className="px-5 py-10 text-center text-sm text-zinc-500">Nobody here. Nice.</p>}
      </Panel>
    </>
  );
}
