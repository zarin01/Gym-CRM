"use client";

import type { MemberSession, RosterEntry } from "@gym/db";
import { useEffect, useState, useTransition } from "react";
import { bookAction, cancelAction, rosterAction } from "@/app/app/actions";
import { Icon } from "@/components/icon";
import { Avatar, profileTone } from "./shell";
import { endLabel, timeLabel, timeParts } from "./format";
import { useMember, useProfile } from "./state";
import { Card, Sheet } from "./ui";

/** Book / cancel for the profile being viewed, or for all the kids from a parent's view. */
export function useBooking(s: MemberSession) {
  const { profiles } = useMember();
  const profile = useProfile();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const status = s.mine[profile.id] ?? null;
  const active = status === "booked" || status === "waitlisted" || status === "attended";
  const kids = profiles.filter((p) => p.age !== null);
  const kidsClass = s.ageGroup === "kids";
  const forKids = profile.isSelf && kidsClass && kids.length > 0;
  const eligible = s.eligible[profile.id] !== false;
  const spots = s.capacity === null ? null : Math.max(0, s.capacity - s.taken);
  const full = spots !== null && spots <= 0;

  const act = (fn: () => ReturnType<typeof bookAction>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error);
    });

  return {
    pending,
    error,
    status,
    active,
    eligible,
    spots,
    full,
    forKids,
    kids,
    kidsBooked: kids.filter((k) => s.mine[k.id] === "booked" || s.mine[k.id] === "waitlisted"),
    toggle: () => act(() => (active ? cancelAction(s.id, [profile.id]) : bookAction(s.id, [profile.id]))),
    bookKids: (ids: string[]) => act(() => bookAction(s.id, ids)),
    cancelKids: (ids: string[]) => act(() => cancelAction(s.id, ids)),
  };
}

export function BookButton({ s, size = "md" }: { s: MemberSession; size?: "md" | "lg" }) {
  const b = useBooking(s);
  if (s.status !== "scheduled") return null;
  const base = size === "lg" ? "w-full rounded-lg py-4 text-base" : "rounded-md px-4 py-2.5 text-sm";
  if (!b.eligible && !b.active) {
    return <span className={`${base} flex items-center justify-center gap-1 bg-zinc-100 font-semibold text-zinc-400 dark:bg-zinc-800`}><Icon name="lock" className="h-4 w-4" />{size === "lg" ? "Rank required" : "Locked"}</span>;
  }
  const label = b.status === "attended" ? "Checked in" : b.status === "booked" ? "Booked" : b.status === "waitlisted" ? "On waitlist" : b.full ? "Waitlist" : "Book";
  const tone =
    b.status === "booked" || b.status === "attended"
      ? "bg-emerald-500 text-white"
      : b.status === "waitlisted"
        ? "bg-amber-400 text-zinc-900"
        : b.full
          ? "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
          : "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900";
  return (
    <span className={size === "lg" ? "block" : "shrink-0"}>
      <button
        onClick={(e) => { e.stopPropagation(); b.toggle(); }}
        disabled={b.pending || b.status === "attended"}
        aria-label={b.active ? `Cancel ${s.name}` : `${label} ${s.name}`}
        className={`${base} flex items-center justify-center gap-1 font-semibold transition disabled:opacity-70 ${tone}`}
      >
        {(b.status === "booked" || b.status === "attended") && <Icon name="check" className="h-4 w-4" />}
        {b.pending ? "…" : size === "lg" && b.active && b.status !== "attended" ? `${label} · tap to cancel` : label}
      </button>
      {b.error && <span className="mt-1 block text-right text-xs font-semibold text-brand-600">{b.error}</span>}
    </span>
  );
}

function KidsRow({ s }: { s: MemberSession }) {
  const b = useBooking(s);
  if (!b.forKids || s.status !== "scheduled") return null;
  const names = b.kids.map((k) => k.firstName).join(" and ");
  const all = b.kidsBooked.length === b.kids.length;
  return (
    <button
      onClick={(e) => { e.stopPropagation(); all ? b.cancelKids(b.kids.map((k) => k.id)) : b.bookKids(b.kids.filter((k) => !b.kidsBooked.includes(k)).map((k) => k.id)); }}
      disabled={b.pending}
      className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-semibold ${all ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"}`}
    >
      {all ? <><Icon name="check" className="h-4 w-4" /> {names} booked</> : <><Icon name="users" className="h-4 w-4" /> Book {names}</>}
    </button>
  );
}

export function RankDot({ color, className = "h-3 w-3" }: { color: string | null; className?: string }) {
  return <span className={`inline-block shrink-0 rounded-full ring-1 ring-black/15 ${className}`} style={{ background: color ?? "#d4d4d8" }} />;
}

/** A class in the schedule list. Tap for details. */
export function ClassRow({ s, onOpen }: { s: MemberSession; onOpen: () => void }) {
  const { gym } = useMember();
  const tz = gym.timezone;
  const { time, ampm } = timeParts(s.startsAt, tz);
  const spots = s.capacity === null ? null : s.capacity - s.taken;
  const booked = Object.values(s.mine).some((v) => v === "booked" || v === "attended");
  return (
    <Card className={`!p-0 ${booked ? "border-l-[3px] !border-l-emerald-500" : ""}`}>
      <div className="p-4">
        <div className="flex items-center gap-4">
          <button onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-4 text-left" aria-label={`${s.name} details`}>
          <div className="w-14 shrink-0">
            <p className="text-[15px] font-semibold leading-tight">{time}</p>
            <p className="text-xs font-semibold text-zinc-400">{ampm}</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 font-semibold leading-snug">{s.name}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-zinc-500">
              {s.coachName ?? "Coach TBA"}
              {s.minRank && (
                <span className="flex items-center gap-1 text-xs font-semibold"><span aria-hidden>·</span><RankDot color={s.minRank.color} className="h-2.5 w-2.5" />{s.minRank.name}+</span>
              )}
            </p>
          </div>
          </button>
          <BookButton s={s} />
        </div>
        {s.capacity !== null && (
          <div className="mt-3 flex items-center gap-3 pl-[72px]">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div className={`h-full rounded-full ${spots! <= 3 ? "bg-brand-500" : "bg-zinc-300 dark:bg-zinc-600"}`} style={{ width: `${Math.min(100, (s.taken / s.capacity) * 100)}%` }} />
            </div>
            <span className={`text-xs font-semibold ${spots! <= 3 ? "text-brand-600 dark:text-brand-500" : "text-zinc-400"}`}>{spots! <= 0 ? "Full" : `${spots} left`}</span>
          </div>
        )}
        <KidsRow s={s} />
      </div>
    </Card>
  );
}

/** Class details: time, coach, rank needed, spots and who's coming. */
export function ClassSheet({ s, onClose }: { s: MemberSession | null; onClose: () => void }) {
  if (!s) return null;
  // Keyed on what changes after a booking, so the roster reloads then.
  return <ClassDetails key={`${s.id}-${s.taken}-${s.waitlisted}-${JSON.stringify(s.mine)}`} s={s} onClose={onClose} />;
}

function ClassDetails({ s, onClose }: { s: MemberSession; onClose: () => void }) {
  const { gym, profiles } = useMember();
  const [roster, setRoster] = useState<RosterEntry[] | null>(null);
  useEffect(() => {
    let live = true;
    rosterAction(s.id).then((r) => live && setRoster(r));
    return () => {
      live = false;
    };
  }, [s.id]);
  const tz = gym.timezone;
  const coming = roster?.filter((r) => r.status !== "waitlisted") ?? [];
  const waiting = roster?.filter((r) => r.status === "waitlisted") ?? [];
  const hiddenKids = coming.filter((r) => r.displayName === null).length;
  const named = coming.filter((r) => r.displayName !== null);
  const spots = s.capacity === null ? null : Math.max(0, s.capacity - s.taken);
  const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "short", day: "numeric" }).format(new Date(s.startsAt));

  return (
    <Sheet open onClose={onClose} title={s.name}>
      <div className="-mt-2 max-h-[65vh] overflow-y-auto">
        <p className="text-sm font-semibold text-zinc-500">{dateLabel} · {timeLabel(s.startsAt, tz)} to {endLabel(s.startsAt, s.durationMin, tz)}</p>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <Fact label={gym.config.terms.coach.replace(/^./, (c) => c.toUpperCase())} value={s.coachName ?? "TBA"} />
          <Fact
            label={`${gym.config.terms.rank} needed`}
            value={s.minRank ? <span className="flex items-center gap-1.5"><RankDot color={s.minRank.color} />{s.minRank.name}+</span> : "All levels"}
          />
          <Fact label="Spots" value={spots === null ? "Open" : spots === 0 ? `Full${s.waitlisted ? ` · ${s.waitlisted} waiting` : ""}` : `${spots} of ${s.capacity}`} />
        </div>

        <div className="mt-5"><BookButton s={s} size="lg" /></div>

        <div className="mt-6 flex items-baseline justify-between">
          <h3 className="font-semibold">Who&apos;s coming</h3>
          <span className="text-sm text-zinc-500">{s.taken} {s.taken === 1 ? "person" : "people"}</span>
        </div>
        {roster === null ? (
          <div className="mt-3 space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-11 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800" />)}</div>
        ) : roster.length === 0 && s.taken > 0 ? (
          <p className="mt-2 text-sm text-zinc-500">This gym keeps the class list private.</p>
        ) : coming.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">Nobody yet. Be the first!</p>
        ) : (
          <ul className="mt-3 space-y-1">
            {named.map((r, i) => (
              <li key={`${r.displayName}-${i}`} className="flex items-center gap-3 rounded-lg px-1 py-1.5">
                <Avatar initials={r.initials ?? "?"} size="h-9 w-9 text-xs" tone={r.isMine ? profileTone(profiles, profiles.find((p) => `${p.firstName} ${p.lastName}` === r.displayName)?.id ?? "") : undefined} />
                <span className="flex-1 font-semibold">{r.displayName}{r.isMine && <span className="ml-1.5 text-xs font-semibold text-zinc-400">You{r.isMinor ? "r kid" : ""}</span>}</span>
                {r.rankName && <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500"><RankDot color={r.rankColor} />{r.rankName}</span>}
                {r.status === "attended" && <Icon name="check" className="h-4 w-4 text-emerald-500" />}
              </li>
            ))}
            {hiddenKids > 0 && <li className="px-1 py-1.5 text-sm text-zinc-500">+ {hiddenKids} {hiddenKids === 1 ? "kid" : "kids"}</li>}
          </ul>
        )}
        {waiting.length > 0 && <p className="mt-3 text-sm text-zinc-500">{waiting.length} on the waitlist</p>}
      </div>
    </Sheet>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-zinc-100 p-3 dark:bg-zinc-800">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">{label}</p>
      <div className="mt-1 text-sm font-semibold">{value}</div>
    </div>
  );
}
