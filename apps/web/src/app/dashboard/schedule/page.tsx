import { Button, PageHeader } from "@/components/dash/ui";
import { Icon } from "@/components/icon";
import { classes, type ClassItem } from "@/mock/data";

const days = ["Fri 4", "Sat 5", "Sun 6", "Mon 7", "Tue 8", "Wed 9", "Thu 10"];
const tone: Record<ClassItem["program"], string> = {
  Adults: "border-l-zinc-900 bg-zinc-50",
  Kids: "border-l-gold-500 bg-amber-50",
  "Fight Team": "border-l-brand-600 bg-brand-50",
  Open: "border-l-sky-500 bg-sky-50",
};

export default function SchedulePage() {
  return (
    <>
      <PageHeader title="Schedule" subtitle="Week of Dec 4 · Main gym" actions={<><Button>Embed on website</Button><Button variant="primary"><Icon name="plus" className="h-4 w-4" />Add class</Button></>} />
      <div className="mb-4 flex flex-wrap gap-4 text-xs text-zinc-600">
        {Object.entries(tone).map(([k, v]) => <span key={k} className="flex items-center gap-1.5"><span className={`h-3 w-3 rounded-sm border-l-4 ${v}`} />{k}</span>)}
      </div>
      <div className="grid gap-3 md:grid-cols-4 xl:grid-cols-7">
        {days.map((d, i) => (
          <div key={d} className="rounded-xl border border-zinc-200 bg-white">
            <p className={`border-b border-zinc-100 px-3 py-2 text-sm font-semibold ${i === 0 ? "text-brand-600" : ""}`}>{d}{i === 0 && " · Today"}</p>
            <div className="space-y-2 p-2">
              {classes.filter((c) => c.day === i).map((c) => (
                <button key={c.id} className={`block w-full rounded-lg border-l-4 p-2 text-left transition hover:shadow ${tone[c.program]}`}>
                  <p className="text-xs font-medium text-zinc-500">{c.time}</p>
                  <p className="text-sm font-semibold leading-tight">{c.name}</p>
                  <p className="mt-1 flex justify-between text-xs text-zinc-500"><span>{c.coach}</span><span className={c.booked >= c.capacity ? "font-semibold text-brand-600" : ""}>{c.booked}/{c.capacity}</span></p>
                </button>
              ))}
              {classes.every((c) => c.day !== i) && <p className="px-1 py-4 text-center text-xs text-zinc-400">No classes</p>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
