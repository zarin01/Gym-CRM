"use client";

import type { BenchmarkSummary } from "@gym/db";
import { useState, useTransition } from "react";
import { Icon, type IconName } from "@/components/icon";
import { RankDot } from "@/components/member/classes";
import { benchmarkValue, dayLabel } from "@/components/member/format";
import { PageHeader } from "@/components/member/shell";
import { useMember, useProfile } from "@/components/member/state";
import { Card, RankBadge, Ring, SectionTitle, Sheet } from "@/components/member/ui";
import { logResultAction } from "../actions";

export default function ProgressPage() {
  const p = useProfile();
  const { gym } = useMember();
  const t = gym.config.terms;
  const last4 = p.weekly.slice(-4).reduce((a, b) => a + b, 0);

  return (
    <div>
      <PageHeader eyebrow={p.rank?.trackName ?? gym.config.label} title={t.progress} />

      {p.rank ? <RankHero /> : p.benchmarks.length ? <BenchmarkHero /> : <AttendanceHero />}

      <div className="mt-3 grid grid-cols-3 gap-3">
        <Stat icon="flame" tint="text-gold-500 bg-gold-400/15" value={`${p.streakWeeks}`} label="Week streak" />
        <Stat icon="calendar" tint="text-sky-600 bg-sky-500/10" value={`${last4}`} label="Last 4 wks" />
        <Stat icon="trophy" tint="text-emerald-600 bg-emerald-500/10" value={`${p.totalClasses}`} label="All time" />
      </div>

      {p.benchmarks.length > 0 && <Benchmarks list={p.benchmarks} personId={p.id} />}

      <SectionTitle>Consistency</SectionTitle>
      <Card>
        <div className="flex h-28 items-end gap-1.5" role="img" aria-label={`${t.sessions} per week, last 12 weeks`}>
          {p.weekly.map((n, i) => {
            const max = Math.max(3, ...p.weekly);
            return (
              <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1">
                <div className={`w-full rounded-md ${i === p.weekly.length - 1 ? "bg-brand-500" : n ? "bg-brand-500/40" : "bg-zinc-100 dark:bg-zinc-800"}`} style={{ height: `${Math.max(8, (n / max) * 100)}%` }} />
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex justify-between text-xs font-semibold text-zinc-400"><span>12 weeks ago</span><span>This week</span></div>
      </Card>

      {p.history.length > 0 && (
        <>
          <SectionTitle>Milestones</SectionTitle>
          <Card>
            <ol className="relative space-y-5 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-0.5 before:bg-zinc-100 dark:before:bg-zinc-800">
              {p.history.map((h, i) => (
                <li key={`${h.date}-${h.label}`} className="relative flex items-start gap-4">
                  <span className={`relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${i === 0 ? "bg-brand-500 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300"}`}>
                    <Icon name={i === 0 ? "sparkle" : "check"} className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="font-semibold">{h.label}</p>
                    <p className="text-sm text-zinc-500">{dayLabel(`${h.date}T12:00:00Z`, "UTC", { month: "short", day: "numeric", year: "numeric" })}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </>
      )}
    </div>
  );
}

function RankHero() {
  const p = useProfile();
  const { gym } = useMember();
  const rank = p.rank!;
  const need = p.classesNeeded;
  const left = need === null ? 0 : Math.max(0, need - p.classesSinceRank);
  return (
    <Card className="flex flex-col items-center py-8">
      <Ring value={p.classesSinceRank} max={need ?? 1} size={168} stroke={8}>
        <span className="text-4xl font-semibold tracking-tight">{p.classesSinceRank}</span>
        <span className="text-sm font-semibold text-zinc-400">{need === null ? gym.config.terms.sessions : `of ${need}`}</span>
      </Ring>
      <p className="mt-5 text-xl font-semibold tracking-tight">
        {need === null ? "Top of the ladder" : left === 0 ? `Ready for ${p.nextRank?.name.toLowerCase()}!` : `${left} ${gym.config.terms.sessions} to go`}
      </p>
      {p.nextRank && left > 0 && (
        <p className="mt-1 flex items-center gap-1.5 text-sm text-zinc-500">until <RankDot color={p.nextRank.color} className="h-2.5 w-2.5" /> {p.nextRank.name.toLowerCase()}</p>
      )}
      <RankBadge rank={rank} className="mt-4" />
      <p className="mt-3 text-xs text-zinc-400">Your coach decides promotions. Attendance is one part of it.</p>
    </Card>
  );
}

function BenchmarkHero() {
  const p = useProfile();
  const prs = p.benchmarks.filter((b) => b.history.length > 1 && b.latest === b.best).length;
  return (
    <Card className="py-7 text-center">
      <p className="text-sm font-semibold text-zinc-400">Personal records</p>
      <p className="mt-1 text-4xl font-semibold tracking-tight">{prs}</p>
      <p className="mt-1 text-sm text-zinc-500">of {p.benchmarks.length} lifts and tests are at their best right now</p>
    </Card>
  );
}

function AttendanceHero() {
  const p = useProfile();
  const { gym } = useMember();
  return (
    <Card className="py-7 text-center">
      <p className="text-4xl font-semibold tracking-tight">{p.totalClasses}</p>
      <p className="mt-1 text-sm text-zinc-500">{gym.config.terms.sessions} with us</p>
    </Card>
  );
}

function Benchmarks({ list, personId }: { list: BenchmarkSummary[]; personId: string }) {
  const [logging, setLogging] = useState<BenchmarkSummary | null>(null);
  return (
    <>
      <SectionTitle>Lifts &amp; tests</SectionTitle>
      <Card className="!p-2">
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {list.map((b) => {
            const first = b.history[0]?.value ?? null;
            const better = first !== null && b.best !== null && (b.higherIsBetter ? b.best > first : b.best < first);
            return (
              <li key={b.id}>
                <button onClick={() => setLogging(b)} className="flex w-full items-center gap-3 px-3 py-3 text-left">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{b.name}</p>
                    <p className="text-xs font-semibold text-zinc-400">{b.category}</p>
                  </div>
                  <Spark values={b.history.map((h) => h.value)} invert={!b.higherIsBetter} />
                  <div className="w-20 text-right">
                    <p className="font-semibold">{b.best === null ? "–" : benchmarkValue(b.best, b.unit)}</p>
                    {better && first !== null && b.best !== null && (
                      <p className="text-xs font-semibold text-emerald-600">{b.higherIsBetter ? "+" : "−"}{benchmarkValue(Math.abs(b.best - first), b.unit)}</p>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>
      {logging && <LogSheet b={logging} personId={personId} onClose={() => setLogging(null)} />}
    </>
  );
}

function LogSheet({ b, personId, onClose }: { b: BenchmarkSummary; personId: string; onClose: () => void }) {
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const timed = b.unit === "seconds";
  const parse = (v: string) => {
    if (!timed) return Number(v);
    const [m, s] = v.split(":");
    return s === undefined ? Number(m) : Number(m) * 60 + Number(s);
  };
  return (
    <Sheet open onClose={onClose} title={b.name}>
      <p className="text-sm text-zinc-500">Best: <span className="font-semibold text-zinc-900 dark:text-white">{b.best === null ? "–" : benchmarkValue(b.best, b.unit)}</span></p>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await logResultAction(b.id, personId, parse(value));
            if (r.ok) onClose();
            else setError(r.error);
          });
        }}
      >
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          inputMode={timed ? "text" : "decimal"}
          placeholder={timed ? "m:ss" : b.unit}
          aria-label={`New result in ${timed ? "minutes and seconds" : b.unit}`}
          className="min-w-0 flex-1 rounded-lg bg-zinc-100 px-4 py-3 text-lg font-semibold outline-none focus:ring-2 focus:ring-zinc-900 dark:bg-zinc-800"
        />
        <button disabled={pending || !value} className="rounded-lg bg-zinc-900 px-5 font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900">{pending ? "…" : "Log"}</button>
      </form>
      {error && <p className="mt-2 text-sm font-semibold text-brand-600">{error}</p>}
      <ul className="mt-5 space-y-1 text-sm">
        {[...b.history].reverse().slice(0, 5).map((h) => (
          <li key={h.recordedAt} className="flex justify-between text-zinc-500">
            <span>{dayLabel(h.recordedAt, "UTC", { month: "short", day: "numeric", year: "numeric" })}</span>
            <span className="font-semibold text-zinc-900 dark:text-white">{benchmarkValue(h.value, b.unit)}</span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** Tiny trend line. Inverted for timed efforts so "up" always means better. */
function Spark({ values, invert }: { values: number[]; invert: boolean }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pts = values.map((v, i) => {
    const y = max === min ? 0.5 : (v - min) / (max - min);
    return `${(i / (values.length - 1)) * 56},${20 - (invert ? 1 - y : y) * 18 + 1}`;
  });
  return (
    <svg width="56" height="22" viewBox="0 0 56 22" aria-hidden className="shrink-0 text-brand-500">
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Stat({ icon, tint, value, label }: { icon: IconName; tint: string; value: string; label: string }) {
  return (
    <Card className="!p-4">
      <span className={`flex h-8 w-8 items-center justify-center rounded-md ${tint}`}><Icon name={icon} className="h-5 w-5" /></span>
      <p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p>
      <p className="text-xs font-semibold text-zinc-400">{label}</p>
    </Card>
  );
}
