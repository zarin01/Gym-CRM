"use client";

// Self check-in for the front iPad. Members pick the class, tap their photo,
// confirm, done. Big touch targets, flat look, nothing a member can break.
import type { KioskPerson, KioskSession } from "@gym/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { PersonPhoto } from "@/components/person-photo";
import { kioskCheckInAction, kioskSearchAction } from "./actions";

export function KioskView({
  gymName,
  timezone,
  sessions,
  selectedId,
  roster,
}: {
  gymName: string;
  timezone: string;
  sessions: KioskSession[];
  selectedId: string | null;
  roster: KioskPerson[];
}) {
  const router = useRouter();
  const selected = sessions.find((s) => s.id === selectedId) ?? null;
  const [confirm, setConfirm] = useState<KioskPerson | null>(null);
  const [done, setDone] = useState<{ name: string; already: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [pending, start] = useTransition();

  const fmt = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone });

  // Stay fresh (bookings from the app, the next class opening) unless someone is mid check-in.
  const busy = confirm !== null || done !== null || q.length > 0;
  useEffect(() => {
    if (busy) return;
    const t = setInterval(() => router.refresh(), 20_000);
    return () => clearInterval(t);
  }, [busy, router]);
  useEffect(() => {
    if (!done && !error) return;
    const t = setTimeout(() => {
      setDone(null);
      setError(null);
    }, 3000);
    return () => clearTimeout(t);
  }, [done, error]);

  const checkIn = (p: KioskPerson) =>
    start(async () => {
      if (!selected) return;
      const r = await kioskCheckInAction(selected.id, p.id);
      setConfirm(null);
      setQ("");
      if (r.ok) {
        setDone({ name: p.displayName.split(" ")[0] ?? p.displayName, already: r.already });
        router.refresh();
      } else setError(r.error);
    });

  const open = sessions.filter((s) => s.open);
  const next = sessions.find((s) => !s.open);

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900 select-none">
      <header className="flex h-16 shrink-0 items-center justify-between bg-zinc-900 px-6 text-white">
        <p className="text-lg font-semibold">{gymName}</p>
        <Clock timezone={timezone} />
      </header>

      {/* Class picker */}
      {sessions.length > 0 && (
        <nav className="flex shrink-0 gap-2 overflow-x-auto border-b border-zinc-200 bg-white px-6 py-3">
          {sessions.map((s) => {
            const active = s.id === selectedId;
            return (
              <Link
                key={s.id}
                href={`/kiosk?s=${s.id}`}
                replace
                scroll={false}
                aria-current={active ? "true" : undefined}
                className={`shrink-0 rounded-md border px-4 py-2.5 text-left ${active ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white"} ${s.open ? "" : "opacity-60"}`}
              >
                <p className="text-sm font-semibold tabular-nums">{fmt(s.startsAt)}</p>
                <p className="text-sm">{s.name}</p>
              </Link>
            );
          })}
        </nav>
      )}

      <main className="flex-1 px-6 py-6">
        {!selected ? (
          <Empty title="No more classes today" body="See you next time." />
        ) : !selected.open ? (
          <Empty title={`Check-in for ${selected.name} opens at ${fmt(new Date(Date.parse(selected.startsAt) - 3600_000).toISOString())}`} body={open.length ? "Pick a class above." : "That's an hour before class starts."} />
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-sm text-zinc-500 tabular-nums">
                  {fmt(selected.startsAt)} · {selected.checkedIn} of {selected.booked} checked in
                </p>
                <h1 className="text-3xl font-semibold tracking-tight">{selected.name}</h1>
                <p className="mt-1 text-lg text-zinc-600">Tap your photo to check in.</p>
              </div>
              {selected.coach && (
                <div className="flex items-center gap-3">
                  <PersonPhoto id={selected.coach.id} name={selected.coach.name} url={selected.coach.photoUrl} size={56} />
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-zinc-500 uppercase">Coach</p>
                    <p className="text-lg font-semibold">{selected.coach.name}</p>
                  </div>
                </div>
              )}
            </div>

            <PeopleGrid people={roster} onPick={setConfirm} />
            {!roster.length && <p className="py-6 text-lg text-zinc-500">No one has booked yet. Find your name below.</p>}

            <Search q={q} setQ={setQ} onPick={setConfirm} />
          </>
        )}
        {!open.length && next && selected?.id !== next.id && <p className="mt-6 text-center text-zinc-500">Next class: {next.name} at {fmt(next.startsAt)}</p>}
      </main>

      <footer className="flex justify-end px-4 pb-3">
        <Link href="/desk" className="px-2 py-1 text-xs text-zinc-400 hover:text-zinc-700">
          Staff
        </Link>
      </footer>

      {confirm && selected && (
        <Overlay>
          <PersonPhoto id={confirm.id} name={confirm.displayName} url={confirm.photoUrl} size={132} className="mx-auto" />
          <p className="mt-5 text-2xl font-semibold">{confirm.displayName}</p>
          <p className="mt-1 text-lg text-zinc-600">
            Check in to {selected.name} at {fmt(selected.startsAt)}?
          </p>
          <div className="mt-8 grid grid-cols-2 gap-3">
            <button type="button" onClick={() => setConfirm(null)} className="rounded-md border border-zinc-300 py-4 text-lg font-medium">
              Not me
            </button>
            <button type="button" disabled={pending} onClick={() => checkIn(confirm)} className="rounded-md bg-emerald-600 py-4 text-lg font-semibold text-white disabled:opacity-60">
              {pending ? "Checking in…" : "Check in"}
            </button>
          </div>
        </Overlay>
      )}
      {done && (
        <Overlay onTap={() => setDone(null)}>
          <span className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-emerald-600 text-white">
            <Icon name="check" className="h-12 w-12" />
          </span>
          <p className="mt-6 text-3xl font-semibold">{done.already ? `You're already in, ${done.name}` : `You're in, ${done.name}!`}</p>
          <p className="mt-2 text-lg text-zinc-600">Have a great class.</p>
        </Overlay>
      )}
      {error && (
        <Overlay onTap={() => setError(null)}>
          <p className="text-2xl font-semibold">Couldn't check in</p>
          <p className="mt-2 text-lg text-zinc-600">{error}</p>
        </Overlay>
      )}
    </div>
  );
}

function PeopleGrid({ people, onPick }: { people: KioskPerson[]; onPick: (p: KioskPerson) => void }) {
  return (
    <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      {people.map((p) => (
        <li key={p.id}>
          <button
            type="button"
            disabled={p.checkedIn}
            onClick={() => onPick(p)}
            className={`relative flex w-full flex-col items-center rounded-md border bg-white px-2 pt-5 pb-4 active:bg-zinc-100 ${p.checkedIn ? "border-emerald-500" : "border-zinc-200"}`}
          >
            <PersonPhoto id={p.id} name={p.displayName} url={p.photoUrl} size={88} className={p.checkedIn ? "opacity-60" : ""} />
            <span className="mt-3 w-full truncate text-center text-base font-medium">{p.displayName}</span>
            {p.checkedIn ? (
              <span className="mt-0.5 inline-flex items-center gap-1 text-sm font-medium text-emerald-700">
                <Icon name="check" className="h-4 w-4" /> Checked in
              </span>
            ) : (
              <span className="mt-0.5 text-sm text-zinc-500">Tap to check in</span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Search({ q, setQ, onPick }: { q: string; setQ: (v: string) => void; onPick: (p: KioskPerson) => void }) {
  const [results, setResults] = useState<KioskPerson[]>([]);
  const seq = useRef(0);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      return;
    }
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const r = await kioskSearchAction(term);
      if (n === seq.current) setResults(r);
    }, 200);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <section className="mt-8 border-t border-zinc-200 pt-6">
      <h2 className="text-lg font-semibold">Not on the list?</h2>
      <div className="relative mt-3 max-w-xl">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-zinc-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Type your first or last name"
          aria-label="Your name"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="h-14 w-full rounded-md border border-zinc-300 bg-white pr-4 pl-12 text-lg outline-none focus:border-zinc-900"
        />
      </div>
      {q.trim().length >= 2 && (
        <div className="mt-4">
          <PeopleGrid people={results} onPick={onPick} />
          {!results.length && <p className="text-zinc-500">No one matches. Ask the front desk or your coach.</p>}
        </div>
      )}
    </section>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-auto max-w-lg py-20 text-center">
      <p className="text-2xl font-semibold">{title}</p>
      <p className="mt-2 text-lg text-zinc-500">{body}</p>
    </div>
  );
}

function Overlay({ children, onTap }: { children: React.ReactNode; onTap?: () => void }) {
  const body = <div className="w-full max-w-md bg-white p-8 text-center shadow-2xl">{children}</div>;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/60 px-6">
      {onTap ? (
        <button type="button" onClick={onTap} className="w-full max-w-md">
          {body}
        </button>
      ) : (
        body
      )}
    </div>
  );
}

function Clock({ timezone }: { timezone: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  if (!now) return null;
  return (
    <p className="text-right">
      <span className="block text-lg font-semibold tabular-nums">{now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone })}</span>
      <span className="block text-xs text-zinc-400">{now.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: timezone })}</span>
    </p>
  );
}
