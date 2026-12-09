"use client";

import type { MemberSession } from "@gym/db";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { BookButton, ClassSheet } from "@/components/member/classes";
import { checkInState, dayKey, dayLabel, endLabel, relativeStart, timeLabel, timeParts } from "@/components/member/format";
import { GymMark, PageHeader } from "@/components/member/shell";
import { useMember, useProfile } from "@/components/member/state";
import { Card, RankBadge, Ring, SectionTitle, Sheet } from "@/components/member/ui";
import { checkInAction } from "./actions";

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];

export function TodayView({ sessions, now }: { sessions: MemberSession[]; now: number }) {
  const { gym } = useMember();
  const profile = useProfile();
  const tz = gym.timezone;
  const [showQr, setShowQr] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const mine = (s: MemberSession) => s.mine[profile.id] === "booked" || s.mine[profile.id] === "attended";
  const next = sessions.find((s) => mine(s) && checkInState(s.startsAt, s.durationMin, now) !== "over");
  const todayKey = dayKey(new Date(now), tz);
  const others = sessions.filter((s) => s.id !== next?.id && dayKey(s.startsAt, tz) === todayKey && checkInState(s.startsAt, s.durationMin, now) !== "over");
  const checkedIn = next?.mine[profile.id] === "attended";
  const window = next ? checkInState(next.startsAt, next.durationMin, now) : "early";
  const isToday = next ? dayKey(next.startsAt, tz) === todayKey : false;
  const trained = new Set(profile.thisWeek);
  const todayIdx = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(dayLabel(new Date(now), tz, { weekday: "short" }));
  const open = sessions.find((s) => s.id === openId) ?? null;
  const t = gym.config.terms;

  const doCheckIn = () =>
    next &&
    start(async () => {
      setError(null);
      const r = await checkInAction(next.id, profile.id);
      if (!r.ok) setError(r.error);
    });

  return (
    <div>
      <PageHeader eyebrow={dayLabel(new Date(now), tz, { weekday: "long", month: "long", day: "numeric" })} title={`Hey, ${profile.firstName}`} />

      {next ? (
        <section className="relative overflow-hidden rounded-[2rem] bg-zinc-900 p-6 text-white shadow-[0_20px_40px_-20px_rgba(0,0,0,.5)] dark:ring-1 dark:ring-white/10">
          <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-brand-500/40 blur-3xl" />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Up next · {isToday ? relativeStart(next.startsAt, now) : dayLabel(next.startsAt, tz, { weekday: "long" })}
            </span>
            <p className="mt-5 text-5xl font-extrabold tracking-tight">
              {timeParts(next.startsAt, tz).time}
              <span className="ml-1 text-xl font-bold text-white/60">{timeParts(next.startsAt, tz).ampm}</span>
            </p>
            <button onClick={() => setOpenId(next.id)} className="mt-1 flex items-center gap-1 text-left text-xl font-bold">
              {next.name} <Icon name="chevron" className="h-5 w-5 text-white/50" />
            </button>
            <p className="mt-1 text-sm text-white/60">{next.coachName ?? "Coach TBA"} · until {endLabel(next.startsAt, next.durationMin, tz)}</p>
            <p className="mt-3 text-sm text-white/70">
              {next.taken} going{next.capacity !== null ? ` · ${Math.max(0, next.capacity - next.taken)} spots left` : ""}
            </p>

            {checkedIn ? (
              <div className="animate-pop mt-6 flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-4 text-lg font-bold text-white">
                <Icon name="check" className="h-6 w-6" /> You&apos;re checked in
              </div>
            ) : window === "open" ? (
              <div className="mt-6 flex gap-2">
                <button onClick={doCheckIn} disabled={pending} className="flex-1 rounded-2xl bg-brand-500 py-4 text-lg font-bold text-white transition active:scale-[.98] disabled:opacity-70">
                  {pending ? "Checking in…" : "Check in"}
                </button>
                <button onClick={() => setShowQr(true)} className="rounded-2xl bg-white/10 px-4 transition active:scale-95" aria-label="Show check-in code">
                  <Icon name="qr" className="h-6 w-6" />
                </button>
              </div>
            ) : (
              <div className="mt-6 rounded-2xl bg-white/10 py-4 text-center text-sm font-semibold text-white/70">
                Check-in opens an hour before {t.session}
              </div>
            )}
            {error && <p className="mt-2 text-center text-sm font-semibold text-rose-300">{error}</p>}
          </div>
        </section>
      ) : (
        <Card className="py-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800"><Icon name="calendar" className="h-7 w-7 text-zinc-500" /></div>
          <p className="mt-4 text-lg font-bold">Nothing booked this week</p>
          <p className="mt-1 text-sm text-zinc-500">Grab a spot before they fill up.</p>
          <Link href="/app/schedule" className="mt-5 inline-block rounded-full bg-zinc-900 px-6 py-3 text-sm font-bold text-white dark:bg-white dark:text-zinc-900">Find a {t.session}</Link>
        </Card>
      )}

      <Card className="mt-4">
        <div className="flex items-center justify-between">
          <p className="font-bold">This week</p>
          <p className="text-sm text-zinc-500"><span className="font-bold text-zinc-900 dark:text-white">{trained.size}</span> {trained.size === 1 ? t.session : t.sessions}</p>
        </div>
        <ol className="mt-4 grid grid-cols-7 gap-1.5 text-center">
          {WEEK.map((d, i) => {
            const done = trained.has(i);
            const today = i === todayIdx;
            return (
              <li key={`${d}-${i}`} className="flex flex-col items-center gap-1.5">
                <span className={`text-[11px] font-semibold ${today ? "text-zinc-900 dark:text-white" : "text-zinc-400"}`}>{d}</span>
                <span className={`flex h-9 w-9 items-center justify-center rounded-full ${done ? "bg-brand-500 text-white" : today ? "ring-2 ring-zinc-900 dark:ring-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>
                  {done && <Icon name="check" className="h-4 w-4" />}
                </span>
              </li>
            );
          })}
        </ol>
      </Card>

      <SectionTitle>{gym.config.terms.progress}</SectionTitle>
      <Link href="/app/progress" className="block">
        <Card className="flex items-center gap-4 transition active:scale-[.99]">
          {profile.rank ? (
            <>
              <Ring value={profile.classesSinceRank} max={profile.classesNeeded ?? 1} size={72} stroke={8}>
                <span className="text-lg font-extrabold">{profile.classesSinceRank}</span>
              </Ring>
              <div className="min-w-0 flex-1">
                <RankBadge rank={profile.rank} />
                <p className="mt-2 font-bold">
                  {profile.classesNeeded === null ? "Top of the ladder" : profile.classesSinceRank >= profile.classesNeeded ? `Ready for ${profile.nextRank?.name.toLowerCase()}!` : `${profile.classesNeeded - profile.classesSinceRank} ${t.sessions} to ${profile.nextRank?.name.toLowerCase()}`}
                </p>
                <Streak weeks={profile.streakWeeks} />
              </div>
            </>
          ) : profile.benchmarks.length ? (
            <div className="min-w-0 flex-1">
              <p className="font-bold">{profile.benchmarks.length} lifts and tests tracked</p>
              <p className="mt-0.5 text-sm text-zinc-500">Latest PR: {latestPr(profile.benchmarks)}</p>
              <Streak weeks={profile.streakWeeks} />
            </div>
          ) : (
            <div className="min-w-0 flex-1">
              <p className="font-bold">{profile.totalClasses} {t.sessions} so far</p>
              <Streak weeks={profile.streakWeeks} />
            </div>
          )}
          <Icon name="chevron" className="h-5 w-5 text-zinc-300" />
        </Card>
      </Link>

      {others.length > 0 && (
        <>
          <SectionTitle action={<Link href="/app/schedule" className="text-sm font-semibold text-brand-600 dark:text-brand-500">See all</Link>}>Also today</SectionTitle>
          <div className="-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-2">
            {others.map((s) => (
              <Card key={s.id} className="w-[220px] shrink-0 snap-start">
                <button onClick={() => setOpenId(s.id)} className="block w-full text-left">
                  <p className="text-sm font-semibold text-zinc-500">{timeLabel(s.startsAt, tz)}</p>
                  <p className="mt-1 line-clamp-1 font-bold">{s.name}</p>
                  <p className="text-sm text-zinc-500">{s.coachName ?? "Coach TBA"}</p>
                </button>
                <div className="mt-4 [&_button]:w-full"><BookButton s={s} /></div>
              </Card>
            ))}
          </div>
        </>
      )}

      {gym.config.announcement && (
        <>
          <SectionTitle>From {gym.name}</SectionTitle>
          <Card className="flex gap-4">
            <GymMark name={gym.name} />
            <div>
              <p className="text-sm font-bold">Front desk</p>
              <p className="mt-0.5 text-[15px] leading-snug">{gym.config.announcement}</p>
            </div>
          </Card>
        </>
      )}

      <Sheet open={showQr} onClose={() => setShowQr(false)} title="Check-in code">
        <div className="flex flex-col items-center">
          <FakeQr />
          <p className="mt-4 text-center text-sm text-zinc-500">Hold this up to the kiosk at the front desk.</p>
        </div>
      </Sheet>
      <ClassSheet s={open} onClose={() => setOpenId(null)} />
    </div>
  );
}

function Streak({ weeks }: { weeks: number }) {
  if (!weeks) return null;
  return <p className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500"><Icon name="flame" className="h-4 w-4 text-gold-500" />{weeks}-week streak</p>;
}

/** The benchmark whose most recent result is also the best. */
function latestPr(bms: { name: string; best: number | null; latest: number | null; history: { recordedAt: string }[] }[]): string {
  const prs = bms.filter((b) => b.latest !== null && b.latest === b.best);
  const latest = prs.sort((a, b) => (b.history.at(-1)?.recordedAt ?? "").localeCompare(a.history.at(-1)?.recordedAt ?? ""))[0];
  return latest?.name ?? "none yet";
}

function FakeQr() {
  // Decorative stand-in for a signed, short-lived check-in code.
  const cells = Array.from({ length: 121 }, (_, i) => ((i * 7919) % 13) % 3 === 0 || [0, 1, 2, 11, 12, 13, 22, 23, 24].includes(i));
  return (
    <div className="rounded-3xl bg-white p-5 ring-1 ring-zinc-200">
      <div className="grid grid-cols-11 gap-0.5">
        {cells.map((on, i) => <span key={i} className={`h-4 w-4 rounded-[2px] ${on ? "bg-zinc-900" : "bg-white"}`} />)}
      </div>
    </div>
  );
}
