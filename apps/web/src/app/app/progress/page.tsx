"use client";

import { Icon, type IconName } from "@/components/icon";
import { Avatar, PageHeader } from "@/components/member/shell";
import { useProfile } from "@/components/member/state";
import { Armband, Card, Ring, SectionTitle } from "@/components/member/ui";
import { armbands, type Profile } from "@/mock/data";

/** Deterministic mock attendance for the last 12 weeks (7 cells per week). */
function attendance(p: Profile) {
  const seed = p.id.split("").reduce((a, ch) => a + ch.charCodeAt(0), 0);
  return Array.from({ length: 12 * 7 }, (_, i) => {
    const v = (i * 37 + seed * 11) % 17;
    return v < 3 ? 2 : v < 6 ? 1 : 0;
  });
}

export default function ProgressPage() {
  const p = useProfile();
  const left = p.classesNeeded - p.classesToward;
  const next = armbands[p.rankIndex + 1];
  const cells = attendance(p);
  const thisMonth = cells.slice(-28).filter(Boolean).length;

  return (
    <div>
      <PageHeader eyebrow={p.program} title="Progress" />

      <Card className="flex flex-col items-center py-8">
        <Ring value={p.classesToward} max={p.classesNeeded} size={184} stroke={16}>
          <span className="text-5xl font-extrabold tracking-tight">{p.classesToward}</span>
          <span className="text-sm font-semibold text-zinc-400">of {p.classesNeeded}</span>
        </Ring>
        <p className="mt-5 text-xl font-extrabold tracking-tight">{left === 0 ? "Ready for your next stripe!" : `${left} classes to go`}</p>
        <p className="mt-1 text-sm text-zinc-500">until stripe {p.stripes + 1} on your {armbands[p.rankIndex]?.name.toLowerCase()} armband</p>
        <Armband index={p.rankIndex} stripes={p.stripes} className="mt-4" />
      </Card>

      <div className="mt-3 grid grid-cols-3 gap-3">
        <Stat icon="flame" tint="text-gold-500 bg-gold-400/15" value={`${p.streakWeeks}`} label="Week streak" />
        <Stat icon="calendar" tint="text-sky-600 bg-sky-500/10" value={`${thisMonth}`} label="Last 4 wks" />
        <Stat icon="trophy" tint="text-emerald-600 bg-emerald-500/10" value={`${p.totalClasses}`} label="All time" />
      </div>

      <SectionTitle>Consistency</SectionTitle>
      <Card>
        <div className="grid auto-cols-fr grid-flow-col grid-rows-7 gap-1" role="img" aria-label="Attendance over the last 12 weeks">
          {cells.map((v, i) => (
            <span key={i} className={`h-3.5 rounded-[4px] ${v === 2 ? "bg-brand-500" : v === 1 ? "bg-brand-500/40" : "bg-zinc-100 dark:bg-zinc-800"}`} />
          ))}
        </div>
        <div className="mt-3 flex justify-between text-xs font-semibold text-zinc-400"><span>12 weeks ago</span><span>This week</span></div>
      </Card>

      <SectionTitle>Armband path</SectionTitle>
      <Card>
        <div className="flex items-center gap-1">
          {armbands.map((a, i) => (
            <div key={a.name} className="relative flex-1" title={a.name}>
              <div className={`h-3 rounded-full ring-1 ring-black/10 ${i > p.rankIndex ? "opacity-20" : ""}`} style={{ background: a.color }} />
              {i === p.rankIndex && <span className="absolute -top-1 left-1/2 h-5 w-5 -translate-x-1/2 rounded-full border-4 border-white bg-zinc-900 shadow dark:border-zinc-900 dark:bg-white" />}
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="font-bold">{armbands[p.rankIndex]?.name}</span>
          {next && <span className="flex items-center gap-1 text-zinc-500">Next: {next.name}<Icon name="chevron" className="h-4 w-4" /></span>}
        </div>
      </Card>

      {p.coachNote && (
        <>
          <SectionTitle>From your coach</SectionTitle>
          <Card>
            <p className="text-[17px] font-medium leading-snug">&ldquo;{p.coachNote}&rdquo;</p>
            <div className="mt-4 flex items-center gap-2.5">
              <Avatar initials={p.coach.split(" ").map((w) => w[0]).join("")} size="h-8 w-8 text-xs" />
              <span className="text-sm font-semibold">{p.coach}</span>
            </div>
          </Card>
        </>
      )}

      <SectionTitle>Milestones</SectionTitle>
      <Card>
        <ol className="relative space-y-5 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-0.5 before:bg-zinc-100 dark:before:bg-zinc-800">
          {p.history.map((h, i) => (
            <li key={h.label} className="relative flex items-start gap-4">
              <span className={`relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${i === 0 ? "bg-brand-500 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300"}`}>
                <Icon name={i === 0 ? "sparkle" : "check"} className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="font-bold">{h.label}</p>
                <p className="text-sm text-zinc-500">{h.date}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

function Stat({ icon, tint, value, label }: { icon: IconName; tint: string; value: string; label: string }) {
  return (
    <Card className="!p-4">
      <span className={`flex h-9 w-9 items-center justify-center rounded-full ${tint}`}><Icon name={icon} className="h-5 w-5" /></span>
      <p className="mt-3 text-2xl font-extrabold tracking-tight">{value}</p>
      <p className="text-xs font-semibold text-zinc-400">{label}</p>
    </Card>
  );
}
