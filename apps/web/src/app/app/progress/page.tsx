"use client";

import { Icon } from "@/components/icon";
import { useProfile } from "@/components/member/state";
import { Armband, Card, Ring, SectionTitle } from "@/components/member/ui";
import { armbands } from "@/mock/data";

export default function ProgressPage() {
  const p = useProfile();
  return (
    <div>
      <h1 className="px-1 text-2xl font-bold tracking-tight">Progress</h1>
      <p className="px-1 text-sm text-zinc-500">{p.program}</p>

      <Card className="mt-4 flex flex-col items-center py-6">
        <Ring value={p.classesToward} max={p.classesNeeded} size={168} stroke={14}>
          <span className="text-4xl font-bold">{p.classesToward}</span>
          <span className="text-xs text-zinc-500">of {p.classesNeeded} classes</span>
        </Ring>
        <p className="mt-4 font-semibold">{p.classesNeeded - p.classesToward === 0 ? "Ready for your next stripe!" : `${p.classesNeeded - p.classesToward} classes to your next stripe`}</p>
        <Armband index={p.rankIndex} stripes={p.stripes} className="mt-3" />
      </Card>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Card>
          <Icon name="flame" className="h-5 w-5 text-gold-500" />
          <p className="mt-2 text-2xl font-bold">{p.streakWeeks} wks</p>
          <p className="text-xs text-zinc-500">Training streak</p>
        </Card>
        <Card>
          <Icon name="check" className="h-5 w-5 text-emerald-500" />
          <p className="mt-2 text-2xl font-bold">{p.totalClasses}</p>
          <p className="text-xs text-zinc-500">Classes all time</p>
        </Card>
      </div>

      <SectionTitle>Armband path</SectionTitle>
      <Card>
        <div className="flex items-center gap-1">
          {armbands.map((a, i) => (
            <div key={a.name} className="flex-1" title={a.name}>
              <div className={`h-3 rounded-full ring-1 ring-black/10 ${i > p.rankIndex ? "opacity-25" : ""}`} style={{ background: a.color }} />
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-zinc-500"><span>White</span><span>Black</span></div>
      </Card>

      {p.coachNote && (
        <>
          <SectionTitle>Coach note</SectionTitle>
          <Card><p className="text-sm italic">&ldquo;{p.coachNote}&rdquo;</p></Card>
        </>
      )}

      <SectionTitle>History</SectionTitle>
      <Card className="!p-0">
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {p.history.map((h) => (
            <li key={h.label} className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="font-medium">{h.label}</span>
              <span className="text-zinc-500">{h.date}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
