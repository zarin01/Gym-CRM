"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icon";

type Item = { id: string; who: string; what: string; action: string; href: string; tone: "red" | "amber" | "blue" };

const items: Item[] = [
  { id: "a1", who: "Marcus Lee", what: "Card declined · $179", action: "Retry card", href: "/dashboard/people?view=failed_payment", tone: "red" },
  { id: "a2", who: "Nate Ortiz", what: "Card declined · $149 (household: Ortiz)", action: "Retry card", href: "/dashboard/people?view=failed_payment", tone: "red" },
  { id: "a3", who: "Diego Alvarez", what: "No-show for trial on Tue", action: "Send rebook text", href: "/dashboard/leads", tone: "amber" },
  { id: "a4", who: "Sofia Ramirez", what: "Hold ends Dec 9, billing resumes", action: "Send reminder", href: "/dashboard/people?view=on_hold", tone: "blue" },
  { id: "a5", who: "Chloe Martin", what: "Kids stripe due (24 / 24 classes)", action: "Award stripe", href: "/dashboard/ranks", tone: "blue" },
];

const dot = { red: "bg-brand-500", amber: "bg-amber-500", blue: "bg-sky-500" };

/** Clear the morning list without leaving the page. */
export function NeedsAttention() {
  const [done, setDone] = useState<Set<string>>(new Set());
  const left = items.length - done.size;
  return (
    <section className="rounded-xl border border-zinc-200 bg-white">
      <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5">
        <h2 className="text-sm font-semibold">Needs attention</h2>
        <span className="text-xs text-zinc-500">{left === 0 ? "All clear 🎉" : `${left} to do`}</span>
      </div>
      <ul className="divide-y divide-zinc-100">
        {items.map((i) => {
          const isDone = done.has(i.id);
          return (
            <li key={i.id} className={`flex items-center gap-3 px-5 py-3 transition ${isDone ? "opacity-50" : ""}`}>
              <span className={`h-2 w-2 shrink-0 rounded-full ${dot[i.tone]}`} />
              <Link href={i.href} className="min-w-0 flex-1 hover:underline">
                <p className="text-sm font-medium">{i.who}</p>
                <p className="truncate text-xs text-zinc-500">{i.what}</p>
              </Link>
              {isDone ? (
                <span className="flex items-center gap-1 text-xs font-medium text-emerald-600"><Icon name="check" className="h-4 w-4" />Done</span>
              ) : (
                <button onClick={() => setDone((d) => new Set(d).add(i.id))} className="whitespace-nowrap rounded-lg border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-50">
                  {i.action}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
