import { Button, PageHeader, Panel } from "@/components/dash/ui";
import { armbands } from "@/mock/data";
import { PromotionQueue } from "./queue";

const tracks = [
  { name: "Adult Muay Thai", members: 118, preset: "Muay Thai armband" },
  { name: "Kids Muay Thai", members: 52, preset: "Muay Thai armband (kids, with stripes)" },
];

export default function RanksPage() {
  return (
    <>
      <PageHeader title="Ranks" subtitle="Promotion day in one screen. Members get a push when you approve." actions={<><Button>Print certificates</Button><Button variant="primary">Approve all eligible</Button></>} />
      <Panel title="Promotion queue"><PromotionQueue /></Panel>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {tracks.map((t) => (
          <Panel key={t.name} title={t.name} action={<span className="text-xs text-zinc-500">{t.members} members</span>}>
            <div className="p-5">
              <div className="flex gap-1.5">
                {armbands.map((a) => <div key={a.name} title={a.name} className="h-8 flex-1 rounded ring-1 ring-black/10" style={{ background: a.color }} />)}
              </div>
              <p className="mt-3 text-xs text-zinc-500">Preset: {t.preset}. Requirements: min classes, min days in rank, grading score. Edit ladder and rules in Settings.</p>
            </div>
          </Panel>
        ))}
      </div>
    </>
  );
}
