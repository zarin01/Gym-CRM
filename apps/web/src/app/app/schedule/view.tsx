"use client";

import type { MemberSession } from "@gym/db";
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ClassRow, ClassSheet } from "@/components/member/classes";
import { dayKey, dayLabel, partOfDay } from "@/components/member/format";
import { PageHeader } from "@/components/member/shell";
import { useMember } from "@/components/member/state";

export function ScheduleView({ sessions, now }: { sessions: MemberSession[]; now: number }) {
  const { gym, profileId } = useMember();
  const tz = gym.timezone;
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(now + i * 86_400_000)), [now]);
  const [day, setDay] = useState(0);
  const [program, setProgram] = useState("All");
  const [openId, setOpenId] = useState<string | null>(null);
  const programs = ["All", ...new Set(sessions.map((s) => s.programName).filter((p): p is string => !!p))];
  const key = dayKey(days[day]!, tz);
  const list = sessions.filter((s) => dayKey(s.startsAt, tz) === key && (program === "All" || s.programName === program));
  const groups = (["Morning", "Afternoon", "Evening"] as const).map((g) => ({ g, items: list.filter((s) => partOfDay(s.startsAt, tz) === g) })).filter((x) => x.items.length);
  const open = sessions.find((s) => s.id === openId) ?? null;

  return (
    <div>
      <PageHeader eyebrow={dayLabel(days[0]!, tz, { month: "long" })} title="Schedule" />

      <div className="-mx-5 flex gap-1 overflow-x-auto px-5 pb-1">
        {days.map((d, i) => {
          const active = i === day;
          const k = dayKey(d, tz);
          const hasBooking = sessions.some((s) => dayKey(s.startsAt, tz) === k && (s.mine[profileId] === "booked" || s.mine[profileId] === "waitlisted"));
          return (
            <button key={k} onClick={() => setDay(i)} aria-pressed={active} className="flex min-w-[50px] flex-1 flex-col items-center gap-1.5 py-1">
              <span className={`text-xs font-semibold ${active ? "text-zinc-900 dark:text-white" : "text-zinc-400"}`}>{i === 0 ? "Today" : dayLabel(d, tz, { weekday: "short" })}</span>
              <span className={`flex h-10 w-10 items-center justify-center rounded-md text-base font-semibold transition ${active ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-700 dark:text-zinc-300"}`}>{dayLabel(d, tz, { day: "numeric" })}</span>
              <span className={`h-1.5 w-1.5 rounded-full ${hasBooking ? "bg-brand-500" : "bg-transparent"}`} />
            </button>
          );
        })}
      </div>

      {programs.length > 2 && (
        <div className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5">
          {programs.map((p) => (
            <button
              key={p}
              onClick={() => setProgram(p)}
              aria-pressed={p === program}
              className={`whitespace-nowrap rounded-md px-4 py-2 text-sm font-semibold transition ${p === program ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-white text-zinc-600 shadow-[0_1px_2px_rgba(0,0,0,.06)] dark:bg-zinc-900 dark:text-zinc-300"}`}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {groups.length === 0 && (
        <div className="py-16 text-center">
          <Icon name="calendar" className="mx-auto h-8 w-8 text-zinc-300" />
          <p className="mt-3 font-semibold">No {gym.config.terms.sessions} here</p>
          <p className="text-sm text-zinc-500">Try another day{programs.length > 2 ? " or program" : ""}.</p>
        </div>
      )}
      {groups.map(({ g, items }) => (
        <div key={g}>
          <h2 className="mb-3 mt-7 px-1 text-sm font-semibold text-zinc-400">{g}</h2>
          <div className="space-y-3">{items.map((s) => <ClassRow key={s.id} s={s} onOpen={() => setOpenId(s.id)} />)}</div>
        </div>
      ))}

      <ClassSheet s={open} onClose={() => setOpenId(null)} />
    </div>
  );
}
