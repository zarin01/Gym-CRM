import { Badge, Button, PageHeader } from "@/components/dash/ui";
import { leadColumns } from "@/mock/data";

export default function LeadsPage() {
  return (
    <>
      <PageHeader title="Leads" subtitle="Every trial request lands here. Follow-up texts run on their own." actions={<><Button>Funnel report</Button><Button variant="primary">Add lead</Button></>} />
      <div className="-mx-6 flex gap-4 overflow-x-auto px-6 pb-4">
        {leadColumns.map((col) => (
          <div key={col.key} className="w-64 shrink-0 rounded-xl bg-zinc-100 p-2">
            <p className="flex items-center justify-between px-2 py-1.5 text-sm font-semibold">{col.title}<span className="text-xs font-normal text-zinc-500">{col.cards.length}</span></p>
            <div className="space-y-2">
              {col.cards.map((c) => (
                <div key={c.name} className="cursor-grab rounded-lg border border-zinc-200 bg-white p-3 shadow-sm transition hover:shadow">
                  <p className="text-sm font-medium">{c.name}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <Badge tone={c.program === "Kids" ? "amber" : "zinc"}>{c.program}</Badge>
                    <span className="text-xs text-zinc-500">{c.when}</span>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-500">via {c.source}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
