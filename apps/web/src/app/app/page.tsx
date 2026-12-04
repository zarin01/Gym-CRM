"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useMember, useProfile } from "@/components/member/state";
import { Armband, Card, Ring, SectionTitle } from "@/components/member/ui";
import { classes, gym } from "@/mock/data";

export default function TodayPage() {
  const profile = useProfile();
  const { isBooked, isCheckedIn, checkIn } = useMember();
  const [showQr, setShowQr] = useState(false);
  const next = classes.find((c) => c.day === 0 && isBooked(c.id));
  const checkedIn = next ? isCheckedIn(next.id) : false;
  const first = profile.name.split(" ")[0];

  return (
    <div>
      <p className="px-1 text-sm text-zinc-500">Friday, Dec 4</p>
      <h1 className="px-1 text-2xl font-bold tracking-tight">Hey {first} 👊</h1>

      {next ? (
        <Card className="mt-4 overflow-hidden !p-0">
          <div className="bg-gradient-to-br from-brand-600 to-brand-700 p-5 text-white">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/70">Your next class</p>
            <h2 className="mt-1 text-xl font-bold">{next.name}</h2>
            <p className="mt-1 text-sm text-white/80">{next.time} – {next.end} · {next.coach}</p>
            <p className="mt-0.5 text-sm text-white/80">{next.booked} of {next.capacity} spots booked</p>
          </div>
          <div className="p-4">
            {checkedIn ? (
              <div className="animate-pop flex items-center justify-center gap-2 rounded-2xl bg-emerald-500/10 py-4 font-semibold text-emerald-600 dark:text-emerald-400">
                <Icon name="check" className="h-6 w-6" /> Checked in. Have a great class!
              </div>
            ) : (
              <div className="flex gap-2">
                <button onClick={() => checkIn(next.id)} className="flex-1 rounded-2xl bg-zinc-900 py-4 text-lg font-semibold text-white active:scale-[.98] dark:bg-white dark:text-zinc-900">
                  Check in
                </button>
                <button onClick={() => setShowQr((s) => !s)} className="rounded-2xl border border-zinc-200 px-4 dark:border-zinc-700" aria-label="Show check-in QR">
                  <Icon name="qr" className="h-6 w-6" />
                </button>
              </div>
            )}
            {showQr && !checkedIn && <FakeQr />}
          </div>
          {next.plan && (
            <div className="border-t border-zinc-100 px-4 py-3 dark:border-zinc-800">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">Today&apos;s plan</p>
              <ol className="space-y-1.5 text-sm">
                {next.plan.map((step, i) => (
                  <li key={step} className="flex gap-2"><span className="w-4 text-zinc-400">{i + 1}</span>{step}</li>
                ))}
              </ol>
            </div>
          )}
        </Card>
      ) : (
        <Card className="mt-4 text-center">
          <p className="font-semibold">No class booked today</p>
          <p className="mt-1 text-sm text-zinc-500">Grab a spot before they fill up.</p>
          <Link href="/app/schedule" className="mt-3 inline-block rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white">See schedule</Link>
        </Card>
      )}

      <SectionTitle>Progress</SectionTitle>
      <Link href="/app/progress">
        <Card className="flex items-center gap-4 transition active:scale-[.99]">
          <Ring value={profile.classesToward} max={profile.classesNeeded} size={76} stroke={8}>
            <span className="text-lg font-bold">{profile.classesToward}</span>
          </Ring>
          <div className="flex-1">
            <Armband index={profile.rankIndex} stripes={profile.stripes} />
            <p className="mt-2 text-sm font-medium">{profile.classesNeeded - profile.classesToward} classes to your next stripe</p>
            <p className="mt-0.5 flex items-center gap-1 text-sm text-zinc-500"><Icon name="flame" className="h-4 w-4 text-gold-500" />{profile.streakWeeks}-week streak</p>
          </div>
          <Icon name="chevron" className="h-5 w-5 text-zinc-400" />
        </Card>
      </Link>

      <SectionTitle>From the gym</SectionTitle>
      <Card className="flex gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-400/20 text-gold-500"><Icon name="bell" className="h-5 w-5" /></div>
        <p className="text-sm">{gym.announcement}</p>
      </Card>
    </div>
  );
}

function FakeQr() {
  // Decorative stand-in for a signed, short-lived check-in code.
  const cells = Array.from({ length: 121 }, (_, i) => ((i * 7919) % 13) % 3 === 0 || [0, 1, 2, 11, 12, 13, 22, 23, 24].includes(i));
  return (
    <div className="animate-pop mt-3 flex flex-col items-center rounded-2xl bg-white p-4">
      <div className="grid grid-cols-11 gap-0.5">
        {cells.map((on, i) => <span key={i} className={`h-4 w-4 ${on ? "bg-zinc-900" : "bg-white"}`} />)}
      </div>
      <p className="mt-2 text-xs text-zinc-500">Scan at the front desk kiosk</p>
    </div>
  );
}
