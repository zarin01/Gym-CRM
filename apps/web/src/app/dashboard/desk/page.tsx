"use client";

import { useMemo, useState } from "react";
import { useCheckout } from "@/components/dash/checkout";
import { Badge, PageHeader } from "@/components/dash/ui";
import { Icon } from "@/components/icon";
import { classes, type Person, people } from "@/mock/data";

// Front desk check-in. Built for a tablet on the desk: big targets, search
// first, today's classes beside it. Mockup state; the real version calls
// app_check_in(session, person, 'kiosk') the same way the member app does.

const today = classes.filter((c) => c.day === 0);
const isKid = (p: Person) => p.tags?.includes("Kid") ?? false;

/** Mock roster: kids in kids classes, adult members and trials elsewhere. */
function rosterFor(classId: string): Person[] {
  const c = today.find((x) => x.id === classId)!;
  const pool = people.filter((p) => p.stage !== "former" && p.stage !== "lead" && (c.program === "Kids" ? isKid(p) : !isKid(p)));
  const offset = Number(classId.replace(/\D/g, "")) % Math.max(1, pool.length);
  return [...pool.slice(offset), ...pool.slice(0, offset)].slice(0, c.program === "Kids" ? 4 : 7);
}

type Flag = { label: string; tone: "red" | "amber" | "blue" | "green" | "zinc" };

function flagsFor(p: Person): Flag[] {
  const f: Flag[] = [];
  if (p.status === "failed_payment") f.push({ label: "Card declined", tone: "red" });
  if (p.status === "on_hold") f.push({ label: "On hold", tone: "amber" });
  if (p.status === "pending_cancel") f.push({ label: "Cancelling", tone: "amber" });
  if (p.stage === "trial") f.push({ label: "Trial", tone: "blue" });
  for (const t of p.tags ?? []) {
    if (t === "Stripe due") f.push({ label: "Stripe due", tone: "green" });
    else if (t === "No-show") f.push({ label: "Missed last booking", tone: "amber" });
    else if (t === "Kid") f.push({ label: "Kid", tone: "zinc" });
    else if (t.endsWith("credits left")) f.push({ label: t, tone: "amber" });
  }
  return f;
}

const initials = (name: string) => name.split(" ").map((w) => w[0]).join("").slice(0, 2);

export default function DeskPage() {
  const { open } = useCheckout();
  const [classId, setClassId] = useState(today.find((c) => c.plan)?.id ?? today[0]!.id);
  const [checked, setChecked] = useState<Record<string, Set<string>>>({});
  const [q, setQ] = useState("");
  const [notice, setNotice] = useState<{ person: Person; text: string } | null>(null);

  const cls = today.find((c) => c.id === classId)!;
  const inClass = checked[classId] ?? new Set<string>();
  // Booked people, plus walk-ins checked in from search.
  const roster = useMemo(() => {
    const booked = rosterFor(classId);
    const walkIns = people.filter((p) => inClass.has(p.id) && !booked.includes(p));
    return [...booked, ...walkIns];
  }, [classId, inClass]);

  const checkIn = (p: Person) => {
    setChecked((prev) => {
      const set = new Set(prev[classId] ?? []);
      if (set.has(p.id)) set.delete(p.id);
      else set.add(p.id);
      return { ...prev, [classId]: set };
    });
    if (inClass.has(p.id)) return setNotice(null);
    if (p.status === "failed_payment") setNotice({ person: p, text: `${p.name.split(" ")[0]} is checked in, but their card was declined. Take a payment now?` });
    else if (p.status === "on_hold") setNotice({ person: p, text: `${p.name.split(" ")[0]} is checked in while on hold. Want to end the hold early?` });
    else if (p.stage === "trial") setNotice({ person: p, text: `${p.name.split(" ")[0]}'s first class. Say hi, and offer a membership after class.` });
    else setNotice(null);
  };

  const ql = q.trim().toLowerCase();
  const digits = ql.replace(/\D/g, "");
  const results = ql
    ? people.filter((p) => p.stage !== "former" && (p.name.toLowerCase().includes(ql) || (digits.length >= 3 && p.phone.replace(/\D/g, "").includes(digits)))).slice(0, 6)
    : [];

  return (
    <>
      <PageHeader
        title="Front desk"
        subtitle="Friday, December 4 · tap someone to check them in"
        actions={
          <button onClick={() => open()} className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-3 text-base font-semibold text-white shadow-sm hover:bg-zinc-700">
            <Icon name="bag" className="h-5 w-5" /> Checkout
          </button>
        }
      />

      {/* Search first: most people walk up and say their name. */}
      <label className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-5 py-4 shadow-sm focus-within:border-zinc-900">
        <Icon name="search" className="h-6 w-6 text-zinc-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name or phone"
          className="w-full bg-transparent text-lg outline-none placeholder:text-zinc-400"
          aria-label="Search members by name or phone"
        />
        {q && <button onClick={() => setQ("")} className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100" aria-label="Clear search"><Icon name="x" className="h-5 w-5" /></button>}
      </label>
      {ql && (
        <ul className="mt-2 divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          {results.length === 0 && (
            <li className="flex items-center justify-between px-5 py-4 text-sm text-zinc-500">
              No one found.
              <button onClick={() => open({ add: "qs-drop" })} className="rounded-lg bg-zinc-100 px-3 py-2 font-semibold text-zinc-900 hover:bg-zinc-200">Sell a day pass</button>
            </li>
          )}
          {results.map((p) => (
            <PersonRow key={p.id} p={p} checkedIn={inClass.has(p.id)} onCheckIn={() => { checkIn(p); setQ(""); }} onSell={() => open({ personId: p.id })} cta={`Check in to ${cls.time}`} />
          ))}
        </ul>
      )}

      {notice && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-amber-50 px-5 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <Icon name="alert" className="h-5 w-5 shrink-0" />
          <p className="flex-1">{notice.text}</p>
          {notice.person.status === "failed_payment" && (
            <button onClick={() => open({ personId: notice.person.id, add: "qs-unl" })} className="rounded-lg bg-zinc-900 px-3 py-2 font-semibold text-white">Take payment</button>
          )}
          <button onClick={() => setNotice(null)} className="rounded-lg p-1 hover:bg-amber-100" aria-label="Dismiss"><Icon name="x" className="h-4 w-4" /></button>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
        <section>
          <h2 className="mb-3 text-sm font-semibold text-zinc-500">Today&apos;s classes</h2>
          <ul className="space-y-2">
            {today.map((c) => {
              const n = checked[c.id]?.size ?? 0;
              const active = c.id === classId;
              return (
                <li key={c.id}>
                  <button
                    onClick={() => setClassId(c.id)}
                    aria-pressed={active}
                    className={`flex w-full items-center gap-4 rounded-2xl p-4 text-left transition ${active ? "bg-zinc-900 text-white" : "border border-zinc-200 bg-white hover:border-zinc-400"}`}
                  >
                    <div className="w-16">
                      <p className="font-bold tabular-nums">{c.time.replace(/ (AM|PM)/, "")}</p>
                      <p className={`text-xs ${active ? "text-white/60" : "text-zinc-400"}`}>{c.time.slice(-2)}</p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{c.name}</p>
                      <p className={`text-xs ${active ? "text-white/60" : "text-zinc-500"}`}>{c.coach}</p>
                    </div>
                    <span className={`rounded-lg px-2 py-1 text-xs font-semibold tabular-nums ${active ? "bg-white/15" : "bg-zinc-100 text-zinc-600"}`}>{n} in</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="rounded-2xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
            <div>
              <h2 className="text-lg font-bold">{cls.name}</h2>
              <p className="text-sm text-zinc-500">{cls.time} to {cls.end} · {cls.coach}</p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold tabular-nums">{inClass.size}<span className="text-base font-medium text-zinc-400"> / {roster.length}</span></p>
              <p className="text-xs text-zinc-500">checked in</p>
            </div>
          </div>
          <ul className="divide-y divide-zinc-100">
            {roster.map((p) => (
              <PersonRow key={p.id} p={p} checkedIn={inClass.has(p.id)} onCheckIn={() => checkIn(p)} onSell={() => open({ personId: p.id })} />
            ))}
          </ul>
          <div className="border-t border-zinc-100 px-5 py-3 text-sm text-zinc-500">
            Not on the list? Search above to check in a walk-in, or{" "}
            <button onClick={() => open({ add: "qs-drop" })} className="font-semibold text-zinc-900 underline">sell a day pass</button>.
          </div>
        </section>
      </div>
    </>
  );
}

function PersonRow({ p, checkedIn, onCheckIn, onSell, cta = "Check in" }: { p: Person; checkedIn: boolean; onCheckIn: () => void; onSell: () => void; cta?: string }) {
  const flags = flagsFor(p);
  return (
    <li className="flex items-center gap-4 px-5 py-3">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${checkedIn ? "bg-emerald-500 text-white" : "bg-zinc-100 text-zinc-700"}`}>
        {checkedIn ? <Icon name="check" className="h-5 w-5" /> : initials(p.name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{p.name}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-zinc-500">{p.plan === "—" ? p.stage : p.plan}{p.rank ? ` · ${p.rank}` : ""}</span>
          {flags.map((f) => <Badge key={f.label} tone={f.tone}>{f.label}</Badge>)}
        </div>
      </div>
      <button onClick={onSell} className="hidden rounded-xl border border-zinc-200 px-3 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 sm:block" aria-label={`Sell to ${p.name}`}>
        Sell
      </button>
      <button
        onClick={onCheckIn}
        aria-pressed={checkedIn}
        className={`min-w-[120px] rounded-xl px-4 py-2.5 text-sm font-bold transition active:scale-95 ${checkedIn ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "bg-brand-600 text-white hover:bg-brand-700"}`}
      >
        {checkedIn ? "Checked in" : cta}
      </button>
    </li>
  );
}
