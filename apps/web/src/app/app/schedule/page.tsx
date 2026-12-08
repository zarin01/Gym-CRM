"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
import { PageHeader } from "@/components/member/shell";
import { useMember } from "@/components/member/state";
import { Card } from "@/components/member/ui";
import { classes, household, type ClassItem } from "@/mock/data";

const days = [
  { dow: "Fri", num: 4 }, { dow: "Sat", num: 5 }, { dow: "Sun", num: 6 }, { dow: "Mon", num: 7 },
  { dow: "Tue", num: 8 }, { dow: "Wed", num: 9 }, { dow: "Thu", num: 10 },
];
const programs = ["All", "Adults", "Kids", "Fight Team", "Open"] as const;

function partOfDay(time: string) {
  const [h = "0"] = time.split(":");
  const hour = (Number(h) % 12) + (time.endsWith("PM") ? 12 : 0);
  return hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
}

export default function SchedulePage() {
  const { isBooked } = useMember();
  const [day, setDay] = useState(0);
  const [program, setProgram] = useState<(typeof programs)[number]>("All");
  const list = classes.filter((c) => c.day === day && (program === "All" || c.program === program));
  const groups = ["Morning", "Afternoon", "Evening"].map((g) => ({ g, items: list.filter((c) => partOfDay(c.time) === g) })).filter((x) => x.items.length);

  return (
    <div>
      <PageHeader eyebrow="December" title="Schedule" />

      <div className="-mx-5 flex gap-1 overflow-x-auto px-5 pb-1">
        {days.map((d, i) => {
          const active = i === day;
          const hasBooking = classes.some((c) => c.day === i && isBooked(c.id));
          return (
            <button key={d.num} onClick={() => setDay(i)} aria-pressed={active} className="flex min-w-[50px] flex-1 flex-col items-center gap-1.5 py-1">
              <span className={`text-xs font-semibold ${active ? "text-zinc-900 dark:text-white" : "text-zinc-400"}`}>{i === 0 ? "Today" : d.dow}</span>
              <span className={`flex h-11 w-11 items-center justify-center rounded-full text-lg font-bold transition ${active ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-700 dark:text-zinc-300"}`}>{d.num}</span>
              <span className={`h-1.5 w-1.5 rounded-full ${hasBooking ? "bg-brand-500" : "bg-transparent"}`} />
            </button>
          );
        })}
      </div>

      <div className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5">
        {programs.map((p) => (
          <button
            key={p}
            onClick={() => setProgram(p)}
            aria-pressed={p === program}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${p === program ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-white text-zinc-600 shadow-[0_1px_2px_rgba(0,0,0,.06)] dark:bg-zinc-900 dark:text-zinc-300"}`}
          >
            {p}
          </button>
        ))}
      </div>

      {groups.length === 0 && (
        <div className="py-16 text-center">
          <Icon name="calendar" className="mx-auto h-8 w-8 text-zinc-300" />
          <p className="mt-3 font-bold">No classes here</p>
          <p className="text-sm text-zinc-500">Try another day or program.</p>
        </div>
      )}
      {groups.map(({ g, items }) => (
        <div key={g}>
          <h2 className="mb-3 mt-7 px-1 text-sm font-bold text-zinc-400">{g}</h2>
          <div className="space-y-3">{items.map((c) => <ClassRow key={c.id} c={c} />)}</div>
        </div>
      ))}
    </div>
  );
}

function ClassRow({ c }: { c: ClassItem }) {
  const { isBooked, toggleBooking, profileId } = useMember();
  const booked = isBooked(c.id);
  const taken = c.booked + (booked ? 1 : 0);
  const spots = c.capacity - taken;
  const full = spots <= 0 && !booked;
  const isParent = profileId === household.parentId;
  const kids = household.profiles.filter((p) => p.age);
  const allKidsBooked = kids.every((k) => isBooked(c.id, k.id));
  const kidNames = kids.map((k) => k.name.split(" ")[0]).join(" and ");

  return (
    <Card className={`!p-4 ${booked ? "ring-2 ring-emerald-500/60" : ""}`}>
      <div className="flex items-center gap-4">
        <div className="w-14 shrink-0">
          <p className="text-[15px] font-extrabold leading-tight">{c.time.slice(0, -3)}</p>
          <p className="text-xs font-semibold text-zinc-400">{c.time.slice(-2)}</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 font-bold leading-snug">{c.name}</p>
          <p className="mt-0.5 text-sm text-zinc-500">{c.coach}</p>
        </div>
        <button
          onClick={() => toggleBooking(c.id)}
          aria-label={booked ? `Cancel booking for ${c.name}` : full ? `Join waitlist for ${c.name}` : `Book ${c.name}`}
          className={`shrink-0 rounded-full px-4 py-2.5 text-sm font-bold transition active:scale-95 ${
            booked ? "bg-emerald-500 text-white" : full ? "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200" : "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
          }`}
        >
          {booked ? <span className="flex items-center gap-1"><Icon name="check" className="h-4 w-4" />Booked</span> : full ? "Waitlist" : "Book"}
        </button>
      </div>

      <div className="mt-3 flex items-center gap-3 pl-[72px]">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div className={`h-full rounded-full ${spots <= 3 ? "bg-brand-500" : "bg-zinc-300 dark:bg-zinc-600"}`} style={{ width: `${Math.min(100, (taken / c.capacity) * 100)}%` }} />
        </div>
        <span className={`text-xs font-semibold ${spots <= 3 ? "text-brand-600 dark:text-brand-500" : "text-zinc-400"}`}>{full || spots <= 0 ? "Full" : `${spots} left`}</span>
      </div>

      {isParent && c.program === "Kids" && (
        <button
          onClick={() => toggleBooking(c.id, kids.map((k) => k.id))}
          className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-semibold ${allKidsBooked ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"}`}
        >
          {allKidsBooked ? <><Icon name="check" className="h-4 w-4" /> {kidNames} booked</> : <><Icon name="users" className="h-4 w-4" /> Book {kidNames}</>}
        </button>
      )}
    </Card>
  );
}
