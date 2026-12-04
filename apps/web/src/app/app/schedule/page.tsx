"use client";

import { useState } from "react";
import { useMember, useProfile } from "@/components/member/state";
import { Card } from "@/components/member/ui";
import { classes, household, type ClassItem } from "@/mock/data";

const days = ["Fri 4", "Sat 5", "Sun 6", "Mon 7", "Tue 8", "Wed 9", "Thu 10"];
const programs = ["All", "Adults", "Kids", "Fight Team", "Open"] as const;

export default function SchedulePage() {
  const [day, setDay] = useState(0);
  const [program, setProgram] = useState<(typeof programs)[number]>("All");
  const list = classes.filter((c) => c.day === day && (program === "All" || c.program === program));

  return (
    <div>
      <h1 className="px-1 text-2xl font-bold tracking-tight">Schedule</h1>
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {days.map((d, i) => {
          const [dow, num] = d.split(" ");
          return (
            <button key={d} onClick={() => setDay(i)} className={`flex min-w-[52px] flex-col items-center rounded-2xl py-2 text-sm ${i === day ? "bg-brand-600 text-white" : "bg-white text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300"}`}>
              <span className="text-[11px] opacity-80">{dow}</span>
              <span className="text-lg font-semibold">{num}</span>
            </button>
          );
        })}
      </div>
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
        {programs.map((p) => (
          <button key={p} onClick={() => setProgram(p)} className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${p === program ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900" : "border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"}`}>
            {p}
          </button>
        ))}
      </div>
      <div className="mt-4 space-y-3">
        {list.length === 0 && <p className="py-10 text-center text-sm text-zinc-500">No classes for this filter.</p>}
        {list.map((c) => <ClassRow key={c.id} c={c} />)}
      </div>
    </div>
  );
}

function ClassRow({ c }: { c: ClassItem }) {
  const { isBooked, toggleBooking, profileId } = useMember();
  const profile = useProfile();
  const booked = isBooked(c.id);
  const spots = c.capacity - c.booked - (booked ? 1 : 0);
  const full = spots <= 0 && !booked;
  const isParent = profileId === household.parentId;
  const kids = household.profiles.filter((p) => p.age);
  const allKidsBooked = kids.every((k) => isBooked(c.id, k.id));

  return (
    <Card className="flex items-center gap-3">
      <div className="w-16 shrink-0">
        <p className="text-sm font-semibold">{c.time.replace(" ", " ")}</p>
        <p className="text-xs text-zinc-500">{c.end}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{c.name}</p>
        <p className="text-xs text-zinc-500">{c.coach} · <span className={spots <= 3 ? "font-medium text-brand-500" : ""}>{full ? "Full" : `${spots} spots left`}</span></p>
        {isParent && c.program === "Kids" && (
          <button onClick={() => toggleBooking(c.id, kids.map((k) => k.id))} className="mt-1 text-xs font-medium text-brand-600 dark:text-brand-500">
            {allKidsBooked ? "✓ Both kids booked" : "Book both kids"}
          </button>
        )}
      </div>
      <button
        onClick={() => toggleBooking(c.id)}
        className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition active:scale-95 ${
          booked ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : full ? "border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300" : "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
        }`}
      >
        {booked ? "Booked ✓" : full ? "Waitlist" : "Book"}
      </button>
    </Card>
  );
}
