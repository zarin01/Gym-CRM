"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { Avatar, PageHeader } from "@/components/member/shell";
import { useMember, useProfile } from "@/components/member/state";
import { Armband, Card, Ring, SectionTitle, Sheet } from "@/components/member/ui";
import { classes, gym, type ClassItem } from "@/mock/data";

const week = ["M", "T", "W", "T", "F", "S", "S"];
const TODAY = 4; // mock "today" is Friday

export default function TodayPage() {
  const profile = useProfile();
  const { isBooked, isCheckedIn, checkIn } = useMember();
  const [showQr, setShowQr] = useState(false);
  const todays = classes.filter((c) => c.day === 0);
  const next = todays.find((c) => isBooked(c.id));
  const others = todays.filter((c) => c.id !== next?.id);
  const checkedIn = next ? isCheckedIn(next.id) : false;
  const first = profile.name.split(" ")[0];
  const trained = new Set(checkedIn ? [...profile.thisWeek, TODAY] : profile.thisWeek);

  return (
    <div>
      <PageHeader eyebrow="Friday, December 4" title={`Hey, ${first}`} />

      {next ? (
        <section className="relative overflow-hidden rounded-[2rem] bg-zinc-900 p-6 text-white shadow-[0_20px_40px_-20px_rgba(0,0,0,.5)] dark:bg-zinc-900 dark:ring-1 dark:ring-white/10">
          <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-brand-500/40 blur-3xl" />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Up next · today
            </span>
            <p className="mt-5 text-5xl font-extrabold tracking-tight">{next.time.replace(" PM", "").replace(" AM", "")}<span className="ml-1 text-xl font-bold text-white/60">{next.time.slice(-2)}</span></p>
            <h2 className="mt-1 text-xl font-bold">{next.name}</h2>
            <p className="mt-1 text-sm text-white/60">{next.coach} · until {next.end}</p>
            <div className="mt-4 flex items-center gap-2">
              <div className="flex -space-x-2">
                {["JS", "KR", "AL"].map((i, n) => (
                  <span key={i} className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-700 text-[10px] font-bold ring-2 ring-zinc-900" style={{ zIndex: 3 - n }}>{i}</span>
                ))}
              </div>
              <span className="text-sm text-white/70">{next.booked} going · {next.capacity - next.booked} spots left</span>
            </div>

            {checkedIn ? (
              <div className="animate-pop mt-6 flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-4 text-lg font-bold text-white">
                <Icon name="check" className="h-6 w-6" /> You&apos;re checked in
              </div>
            ) : (
              <div className="mt-6 flex gap-2">
                <button onClick={() => checkIn(next.id)} className="flex-1 rounded-2xl bg-brand-500 py-4 text-lg font-bold text-white transition active:scale-[.98]">
                  Check in
                </button>
                <button onClick={() => setShowQr(true)} className="rounded-2xl bg-white/10 px-4 transition active:scale-95" aria-label="Show check-in code">
                  <Icon name="qr" className="h-6 w-6" />
                </button>
              </div>
            )}
          </div>
        </section>
      ) : (
        <Card className="py-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800"><Icon name="calendar" className="h-7 w-7 text-zinc-500" /></div>
          <p className="mt-4 text-lg font-bold">Nothing booked today</p>
          <p className="mt-1 text-sm text-zinc-500">Grab a spot before they fill up.</p>
          <Link href="/app/schedule" className="mt-5 inline-block rounded-full bg-zinc-900 px-6 py-3 text-sm font-bold text-white dark:bg-white dark:text-zinc-900">Find a class</Link>
        </Card>
      )}

      <Card className="mt-4">
        <div className="flex items-center justify-between">
          <p className="font-bold">This week</p>
          <p className="text-sm text-zinc-500"><span className="font-bold text-zinc-900 dark:text-white">{trained.size}</span> classes</p>
        </div>
        <ol className="mt-4 grid grid-cols-7 gap-1.5 text-center">
          {week.map((d, i) => {
            const done = trained.has(i);
            const today = i === TODAY;
            return (
              <li key={i} className="flex flex-col items-center gap-1.5">
                <span className={`text-[11px] font-semibold ${today ? "text-zinc-900 dark:text-white" : "text-zinc-400"}`}>{d}</span>
                <span className={`flex h-9 w-9 items-center justify-center rounded-full ${done ? "bg-brand-500 text-white" : today ? "ring-2 ring-zinc-900 dark:ring-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>
                  {done && <Icon name="check" className="h-4 w-4" />}
                </span>
              </li>
            );
          })}
        </ol>
      </Card>

      {next?.plan && (
        <>
          <SectionTitle>Today&apos;s session</SectionTitle>
          <Card className="!p-2">
            <ol>
              {next.plan.map((step, i) => (
                <li key={step} className="flex items-center gap-4 rounded-2xl px-3 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-sm font-bold dark:bg-zinc-800">{i + 1}</span>
                  <span className="text-[15px] font-medium">{step}</span>
                </li>
              ))}
            </ol>
          </Card>
        </>
      )}

      <SectionTitle>Your progress</SectionTitle>
      <Link href="/app/progress" className="block">
        <Card className="flex items-center gap-4 transition active:scale-[.99]">
          <Ring value={profile.classesToward} max={profile.classesNeeded} size={72} stroke={8}>
            <span className="text-lg font-extrabold">{profile.classesToward}</span>
          </Ring>
          <div className="min-w-0 flex-1">
            <Armband index={profile.rankIndex} stripes={profile.stripes} />
            <p className="mt-2 font-bold">{profile.classesNeeded - profile.classesToward} classes to next stripe</p>
            <p className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500"><Icon name="flame" className="h-4 w-4 text-gold-500" />{profile.streakWeeks}-week streak</p>
          </div>
          <Icon name="chevron" className="h-5 w-5 text-zinc-300" />
        </Card>
      </Link>

      {others.length > 0 && (
        <>
          <SectionTitle action={<Link href="/app/schedule" className="text-sm font-semibold text-brand-600 dark:text-brand-500">See all</Link>}>Also today</SectionTitle>
          <div className="-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-2">
            {others.map((c) => <MiniClass key={c.id} c={c} />)}
          </div>
        </>
      )}

      <SectionTitle>From {gym.short}</SectionTitle>
      <Card className="flex gap-4">
        <Avatar initials="3L" size="h-10 w-10 text-xs shrink-0" tone="maya" />
        <div>
          <p className="text-sm font-bold">Front desk <span className="font-normal text-zinc-400">· 2d</span></p>
          <p className="mt-0.5 text-[15px] leading-snug">{gym.announcement}</p>
        </div>
      </Card>

      <Sheet open={showQr} onClose={() => setShowQr(false)} title="Check-in code">
        <div className="flex flex-col items-center">
          <FakeQr />
          <p className="mt-4 text-center text-sm text-zinc-500">Hold this up to the kiosk at the front desk.</p>
        </div>
      </Sheet>
    </div>
  );
}

function MiniClass({ c }: { c: ClassItem }) {
  const { isBooked, toggleBooking } = useMember();
  const booked = isBooked(c.id);
  const full = c.capacity - c.booked <= 0 && !booked;
  return (
    <Card className="w-[220px] shrink-0 snap-start">
      <p className="text-sm font-semibold text-zinc-500">{c.time}</p>
      <p className="mt-1 line-clamp-1 font-bold">{c.name}</p>
      <p className="text-sm text-zinc-500">{c.coach}</p>
      <button
        onClick={() => toggleBooking(c.id)}
        className={`mt-4 w-full rounded-full py-2.5 text-sm font-bold transition active:scale-95 ${booked ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : full ? "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200" : "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"}`}
      >
        {booked ? "Booked" : full ? "Join waitlist" : "Book"}
      </button>
    </Card>
  );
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
