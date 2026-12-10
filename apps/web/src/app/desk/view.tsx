"use client";

// Front desk check-in. Flat, list-first: today's classes on the left, the
// picked class on the right with its coach and everyone booked or checked in.
import type { DeskPerson, DeskRank, DeskRosterEntry, DeskSession } from "@gym/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { type Customer, useCheckout } from "@/components/dash/checkout";
import { Icon } from "@/components/icon";
import { PersonPhoto } from "@/components/person-photo";
import { deskCheckInAction, deskSearchAction, deskNewKioskLinkAction, deskSignOutAction, deskSwitchGymAction, deskTurnOffKioskAction, deskUndoAction } from "./actions";

type Gym = { slug: string; name: string; timezone: string };

export function DeskView({
  gym,
  gyms,
  email,
  canUndo,
  sessions,
  selectedId,
  roster,
  nowIso,
}: {
  gym: Gym;
  gyms: { slug: string; name: string }[];
  email: string;
  canUndo: boolean;
  sessions: DeskSession[];
  selectedId: string | null;
  roster: DeskRosterEntry[];
  nowIso: string;
}) {
  const router = useRouter();
  const selected = sessions.find((s) => s.id === selectedId) ?? null;
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Keep the list fresh while the desk sits open (members check in from the app too).
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(t);
  }, [router]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const fmt = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: gym.timezone });
  const today = new Date(nowIso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: gym.timezone });

  return (
    <div className="flex h-screen flex-col">
      <TopBar gym={gym} gyms={gyms} email={email} canKiosk={canUndo} today={today} selected={selected} onNotice={setNotice} fmt={fmt} />

      <div className="flex min-h-0 flex-1">
        {/* Today's classes */}
        <aside className="flex w-80 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50">
          <p className="border-b border-zinc-200 px-4 py-2.5 text-xs font-semibold tracking-wider text-zinc-500 uppercase">Today · {sessions.length} classes</p>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {sessions.map((s) => (
              <SessionItem key={s.id} s={s} active={s.id === selectedId} nowIso={nowIso} fmt={fmt} />
            ))}
            {!sessions.length && <li className="px-4 py-6 text-sm text-zinc-500">No classes on the schedule today.</li>}
          </ul>
        </aside>

        {/* Selected class */}
        <main className="min-w-0 flex-1 overflow-y-auto">
          {selected ? (
            <ClassPanel s={selected} roster={roster} canUndo={canUndo} fmt={fmt} onNotice={setNotice} />
          ) : (
            <p className="p-8 text-sm text-zinc-500">Pick a class on the left.</p>
          )}
        </main>
      </div>

      {notice && (
        <div role="status" className={`fixed bottom-5 left-1/2 -translate-x-1/2 px-4 py-2.5 text-sm font-medium text-white shadow-lg ${notice.tone === "ok" ? "bg-emerald-700" : "bg-brand-700"}`}>
          {notice.text}
        </div>
      )}
    </div>
  );
}

// --- Top bar: gym, date, search-to-check-in, checkout ------------------------

function TopBar({
  gym,
  gyms,
  email,
  canKiosk,
  today,
  selected,
  onNotice,
  fmt,
}: {
  gym: Gym;
  gyms: { slug: string; name: string }[];
  email: string;
  canKiosk: boolean;
  today: string;
  selected: DeskSession | null;
  onNotice: (n: { tone: "ok" | "err"; text: string }) => void;
  fmt: (iso: string) => string;
}) {
  const { open } = useCheckout();
  return (
    <header className="flex h-14 shrink-0 items-center gap-4 border-b border-zinc-200 bg-zinc-900 px-4 text-white">
      <div className="min-w-0">
        {gyms.length > 1 ? (
          <form action={deskSwitchGymAction} className="flex items-center gap-1">
            <select
              name="slug"
              defaultValue={gym.slug}
              onChange={(e) => e.currentTarget.form?.requestSubmit()}
              aria-label="Gym"
              className="bg-transparent text-sm font-semibold outline-none [&>option]:text-zinc-900"
            >
              {gyms.map((g) => (
                <option key={g.slug} value={g.slug}>
                  {g.name}
                </option>
              ))}
            </select>
          </form>
        ) : (
          <p className="truncate text-sm font-semibold">{gym.name}</p>
        )}
        <p className="text-xs text-zinc-400">Front desk · {today}</p>
      </div>

      <Search selected={selected} onNotice={onNotice} fmt={fmt} />

      <button
        type="button"
        onClick={() => open()}
        className="inline-flex h-9 items-center gap-2 rounded-md bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
      >
        <Icon name="bag" className="h-4 w-4" /> Checkout
      </button>
      <details className="relative">
        <summary className="flex h-9 cursor-pointer list-none items-center rounded-md px-2 text-zinc-300 hover:bg-white/10 hover:text-white" aria-label="Menu">
          <Icon name="settings" className="h-5 w-5" />
        </summary>
        <div className="absolute top-11 right-0 z-30 w-72 border border-zinc-200 bg-white text-sm text-zinc-800 shadow-lg">
          <p className="truncate border-b border-zinc-100 px-3 py-2 text-xs text-zinc-500">Signed in as {email}</p>
          <Link href="/dashboard" className="block px-3 py-2 hover:bg-zinc-50">
            Open dashboard
          </Link>
          {canKiosk && <KioskLinkItem onNotice={onNotice} />}
          <form action={deskSignOutAction} className="border-t border-zinc-100">
            <button className="block w-full px-3 py-2 text-left hover:bg-zinc-50">Sign out</button>
          </form>
        </div>
      </details>
    </header>
  );
}

function Search({ selected, onNotice, fmt }: { selected: DeskSession | null; onNotice: (n: { tone: "ok" | "err"; text: string }) => void; fmt: (iso: string) => string }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<DeskPerson[]>([]);
  const [pending, start] = useTransition();
  const seq = useRef(0);
  const router = useRouter();

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      return;
    }
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const r = await deskSearchAction(term);
      if (n === seq.current) setResults(r);
    }, 200);
    return () => clearTimeout(t);
  }, [q]);

  const checkIn = (p: DeskPerson) =>
    start(async () => {
      if (!selected) return;
      const r = await deskCheckInAction(selected.id, p.id);
      if (r.ok) {
        onNotice({ tone: "ok", text: `${p.firstName} checked in to ${selected.name}` });
        setQ("");
        router.refresh();
      } else onNotice({ tone: "err", text: r.error });
    });

  return (
    <div className="relative mx-auto w-full max-w-md">
      <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setQ("")}
        placeholder="Find a member by name or phone"
        aria-label="Find a member"
        className="h-9 w-full rounded-md bg-white/10 pr-3 pl-9 text-sm text-white placeholder:text-zinc-400 outline-none focus:bg-white focus:text-zinc-900"
      />
      {q.trim().length >= 2 && (
        <div className="absolute top-11 right-0 left-0 z-30 max-h-[70vh] overflow-y-auto border border-zinc-200 bg-white text-zinc-900 shadow-lg">
          {results.map((p) => (
            <div key={p.id} className="flex items-center gap-3 border-b border-zinc-100 px-3 py-2 last:border-0">
              <PersonPhoto id={p.id} name={`${p.firstName} ${p.lastName}`} url={p.photoUrl} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {p.firstName} {p.lastName}
                </p>
                <p className="truncate text-xs text-zinc-500">
                  <PersonMeta p={p} />
                </p>
              </div>
              <button
                type="button"
                disabled={!selected || pending}
                onClick={() => checkIn(p)}
                className="shrink-0 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-40"
              >
                {selected ? `Check in · ${fmt(selected.startsAt)}` : "Pick a class"}
              </button>
            </div>
          ))}
          {!results.length && <p className="px-3 py-3 text-sm text-zinc-500">No one matches “{q.trim()}”.</p>}
        </div>
      )}
    </div>
  );
}

/** Menu item: make the gym's self check-in link for the front iPad, or turn it off. */
function KioskLinkItem({ onNotice }: { onNotice: (n: { tone: "ok" | "err"; text: string }) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const make = () =>
    start(async () => {
      const r = await deskNewKioskLinkAction();
      if (r.ok) setUrl(`${window.location.origin}${r.path}`);
      else onNotice({ tone: "err", text: r.error });
    });
  const off = () =>
    start(async () => {
      const r = await deskTurnOffKioskAction();
      setUrl(null);
      onNotice(r.ok ? { tone: "ok", text: r.count ? "Check-in link turned off" : "No check-in link was on" } : { tone: "err", text: r.error });
    });
  return (
    <div className="border-t border-zinc-100 px-3 py-2">
      <p className="font-medium">Self check-in link</p>
      <p className="text-xs text-zinc-500">Open it on the front iPad and bookmark it. No login needed. A new link turns the old one off.</p>
      {url && (
        <div className="mt-2 space-y-1.5">
          <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Check-in link" className="w-full border border-zinc-300 bg-zinc-50 px-2 py-1 font-mono text-[11px]" />
          <div className="flex gap-2">
            <button type="button" onClick={() => navigator.clipboard?.writeText(url).then(() => onNotice({ tone: "ok", text: "Link copied" }))} className="rounded-md bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-white">
              Copy
            </button>
            <a href={url} className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium">
              Open here
            </a>
          </div>
        </div>
      )}
      <div className="mt-2 flex gap-3 text-xs">
        <button type="button" disabled={pending} onClick={make} className="font-semibold text-zinc-900 underline disabled:opacity-50">
          {url ? "Make another" : "Get link"}
        </button>
        <button type="button" disabled={pending} onClick={off} className="text-zinc-500 underline disabled:opacity-50">
          Turn off
        </button>
      </div>
    </div>
  );
}

// --- Class list ----------------------------------------------------------------

function SessionItem({ s, active, nowIso, fmt }: { s: DeskSession; active: boolean; nowIso: string; fmt: (iso: string) => string }) {
  const now = Date.parse(nowIso);
  const start = Date.parse(s.startsAt);
  const end = start + s.durationMin * 60_000;
  const state = now >= end ? "done" : now >= start ? "now" : "upcoming";
  return (
    <li>
      <Link
        href={`/desk?s=${s.id}`}
        scroll={false}
        aria-current={active ? "true" : undefined}
        className={`flex gap-3 border-b border-l-4 border-b-zinc-200 px-3 py-3 ${active ? "border-l-brand-600 bg-white" : "border-l-transparent hover:bg-white"} ${state === "done" && !active ? "opacity-55" : ""}`}
      >
        <div className="w-[4.75rem] shrink-0 whitespace-nowrap">
          <p className="text-sm font-semibold tabular-nums">{fmt(s.startsAt)}</p>
          {state === "now" && <p className="mt-0.5 text-[11px] font-bold tracking-wider text-brand-600 uppercase">Now</p>}
          {state === "done" && <p className="mt-0.5 text-[11px] text-zinc-500">Done</p>}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{s.name}</p>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
            {s.coach ? (
              <>
                <PersonPhoto id={s.coach.id} name={s.coach.name} url={s.coach.photoUrl} size={18} />
                <span className="truncate">{s.coach.name}</span>
              </>
            ) : (
              <span>No coach set</span>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right text-xs tabular-nums">
          <p className="font-semibold text-zinc-900">
            {s.checkedIn}
            <span className="font-normal text-zinc-500">/{s.booked}</span>
          </p>
          <p className="text-zinc-500">in</p>
        </div>
      </Link>
    </li>
  );
}

// --- Selected class ------------------------------------------------------------

function ClassPanel({
  s,
  roster,
  canUndo,
  fmt,
  onNotice,
}: {
  s: DeskSession;
  roster: DeskRosterEntry[];
  canUndo: boolean;
  fmt: (iso: string) => string;
  onNotice: (n: { tone: "ok" | "err"; text: string }) => void;
}) {
  const end = new Date(Date.parse(s.startsAt) + s.durationMin * 60_000).toISOString();
  const waitlist = roster.filter((r) => r.status === "waitlisted");
  const people = roster.filter((r) => r.status !== "waitlisted");
  return (
    <div>
      <div className="flex flex-wrap items-start gap-6 border-b border-zinc-200 px-6 py-5">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-zinc-500 tabular-nums">
            {fmt(s.startsAt)} – {fmt(end)}
            {s.programName ? ` · ${s.programName}` : ""}
          </p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">{s.name}</h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-zinc-600">
            Rank required:
            {s.minRank ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-900">
                <Swatch color={s.minRank.color} /> {s.minRank.name} and up
              </span>
            ) : (
              <span className="font-medium text-zinc-900">Open to all</span>
            )}
          </p>
        </div>
        {s.coach && (
          <div className="flex items-center gap-3">
            <PersonPhoto id={s.coach.id} name={s.coach.name} url={s.coach.photoUrl} size={52} />
            <div>
              <p className="text-xs font-semibold tracking-wider text-zinc-500 uppercase">Coach</p>
              <p className="text-base font-semibold">{s.coach.name}</p>
            </div>
          </div>
        )}
      </div>

      <dl className="grid grid-cols-3 border-b border-zinc-200 text-center">
        <Stat label="Checked in" value={String(s.checkedIn)} strong />
        <Stat label="Booked" value={s.capacity ? `${s.booked} / ${s.capacity}` : String(s.booked)} />
        <Stat label="Waitlist" value={String(s.waitlisted)} />
      </dl>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-left text-xs font-semibold tracking-wider text-zinc-500 uppercase">
            <th className="py-2.5 pl-6 font-semibold">Member</th>
            <th className="py-2.5 font-semibold">Rank</th>
            <th className="hidden py-2.5 font-semibold lg:table-cell">Membership</th>
            <th className="py-2.5 font-semibold">Status</th>
            <th className="py-2.5 pr-6">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <RosterRow key={p.id} p={p} s={s} canUndo={canUndo} fmt={fmt} onNotice={onNotice} />
          ))}
          {!people.length && (
            <tr>
              <td colSpan={5} className="px-6 py-8 text-zinc-500">
                No one is booked yet. Search above to check someone in.
              </td>
            </tr>
          )}
        </tbody>
        {waitlist.length > 0 && (
          <tbody>
            <tr className="border-b border-zinc-200 bg-zinc-50">
              <td colSpan={5} className="px-6 py-2 text-xs font-semibold tracking-wider text-zinc-500 uppercase">
                Waitlist
              </td>
            </tr>
            {waitlist.map((p) => (
              <RosterRow key={p.id} p={p} s={s} canUndo={canUndo} fmt={fmt} onNotice={onNotice} />
            ))}
          </tbody>
        )}
      </table>
    </div>
  );
}

function RosterRow({
  p,
  s,
  canUndo,
  fmt,
  onNotice,
}: {
  p: DeskRosterEntry;
  s: DeskSession;
  canUndo: boolean;
  fmt: (iso: string) => string;
  onNotice: (n: { tone: "ok" | "err"; text: string }) => void;
}) {
  const router = useRouter();
  const { open } = useCheckout();
  const [pending, start] = useTransition();
  const name = `${p.firstName} ${p.lastName}`;
  const act = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, ok: string) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        onNotice({ tone: "ok", text: ok });
        router.refresh();
      } else onNotice({ tone: "err", text: r.error });
    });
  const customer: Customer = { id: p.id, name, detail: p.membership ?? stageLabel[p.stage], cardOnFile: p.membershipStatus === "active" };

  return (
    <tr className={`border-b border-zinc-100 ${p.checkedInAt ? "bg-emerald-50/60" : ""} ${pending ? "opacity-60" : ""}`}>
      <td className="py-2.5 pl-6">
        <div className="flex items-center gap-3">
          <PersonPhoto id={p.id} name={name} url={p.photoUrl} size={40} />
          <div className="min-w-0">
            <p className="truncate font-medium">{name}</p>
            <Tags p={p} />
          </div>
        </div>
      </td>
      <td className="py-2.5">{p.rank ? <RankCell rank={p.rank} /> : <span className="text-zinc-400">—</span>}</td>
      <td className="hidden py-2.5 text-zinc-600 lg:table-cell">{p.membership ?? <span className="text-zinc-400">None</span>}</td>
      <td className="py-2.5">
        {p.checkedInAt ? (
          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
            <Icon name="check" className="h-4 w-4" /> In · {fmt(p.checkedInAt)}
          </span>
        ) : p.status === "waitlisted" ? (
          <span className="text-amber-700">Waitlist</span>
        ) : (
          <span className="text-zinc-600">Booked</span>
        )}
      </td>
      <td className="py-2.5 pr-6">
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={() => open({ customer })} className="rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900">
            Sell
          </button>
          {p.checkedInAt ? (
            canUndo && (
              <button
                type="button"
                disabled={pending}
                onClick={() => act(() => deskUndoAction(s.id, p.id), `Undid ${p.firstName}'s check-in`)}
                className="w-24 rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Undo
              </button>
            )
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() => act(() => deskCheckInAction(s.id, p.id), `${p.firstName} checked in`)}
              className="w-24 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700"
            >
              Check in
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

// --- Bits ------------------------------------------------------------------------

const stageLabel: Record<DeskPerson["stage"], string> = { lead: "Lead", trial: "Trial", member: "Member", former: "Former member" };

function Tags({ p }: { p: DeskRosterEntry }) {
  const tags: { text: string; tone: string }[] = [];
  if (p.isTrial || p.stage === "trial") tags.push({ text: "Trial", tone: "text-sky-700" });
  if (p.isMinor) tags.push({ text: "Kid", tone: "text-zinc-500" });
  if (p.membershipStatus === "on_hold") tags.push({ text: "On hold", tone: "text-amber-700" });
  if (p.membershipStatus === "pending_cancel") tags.push({ text: "Cancelling", tone: "text-amber-700" });
  if (p.stage === "lead") tags.push({ text: "Lead", tone: "text-sky-700" });
  if (p.stage === "former") tags.push({ text: "Former member", tone: "text-brand-700" });
  if (!tags.length) return null;
  return (
    <p className="text-xs">
      {tags.map((t, i) => (
        <span key={t.text} className={`font-medium ${t.tone}`}>
          {i > 0 && <span className="text-zinc-300"> · </span>}
          {t.text}
        </span>
      ))}
    </p>
  );
}

function PersonMeta({ p }: { p: DeskPerson }) {
  const bits = [p.rank ? `${p.rank.name}${p.rank.stripes ? ` ${p.rank.stripes}★` : ""}` : null, p.membership ?? stageLabel[p.stage], p.isMinor ? "Kid" : null];
  return <>{bits.filter(Boolean).join(" · ")}</>;
}

function RankCell({ rank }: { rank: DeskRank }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Swatch color={rank.color} stripes={rank.stripes} />
      <span className="text-zinc-800">{rank.name}</span>
    </span>
  );
}

/** Flat belt/armband swatch; white bars for stripes. */
function Swatch({ color, stripes = 0 }: { color: string | null; stripes?: number }) {
  return (
    <span className="relative inline-flex h-3 w-7 shrink-0 items-center justify-end gap-[2px] border border-black/15 pr-1" style={{ background: color ?? "#d4d4d8" }}>
      {Array.from({ length: Math.min(stripes, 4) }, (_, i) => (
        <span key={i} className="h-full w-[2px] bg-white" />
      ))}
    </span>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="border-r border-zinc-200 py-3 last:border-r-0">
      <dt className="text-xs font-semibold tracking-wider text-zinc-500 uppercase">{label}</dt>
      <dd className={`mt-0.5 text-xl tabular-nums ${strong ? "font-bold text-emerald-700" : "font-semibold"}`}>{value}</dd>
    </div>
  );
}
