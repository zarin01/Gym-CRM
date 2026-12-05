"use client";

import { useState } from "react";
import { Badge } from "@/components/dash/ui";
import { promotionQueue } from "@/mock/data";

export function PromotionQueue() {
  const [approved, setApproved] = useState<Set<string>>(new Set());
  return (
    <ul className="divide-y divide-zinc-100">
      {promotionQueue.map((p) => {
        const ok = approved.has(p.name);
        return (
          <li key={p.name} className="flex flex-wrap items-center gap-4 px-5 py-3">
            <div className="min-w-40 flex-1">
              <p className="text-sm font-medium">{p.name}</p>
              <p className="text-xs text-zinc-500">{p.track} · recommended by {p.coach}</p>
            </div>
            <p className="text-sm"><span className="text-zinc-500">{p.from}</span> → <span className="font-semibold">{p.to}</span></p>
            <span className="w-20 text-sm tabular-nums text-zinc-600">{p.classes}</span>
            {p.ready ? <Badge tone="green">Eligible</Badge> : <Badge tone="amber">Not yet</Badge>}
            {ok ? (
              <span className="w-24 text-right text-sm font-medium text-emerald-600">Approved ✓</span>
            ) : (
              <button disabled={!p.ready} onClick={() => setApproved((s) => new Set(s).add(p.name))} className="w-24 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white disabled:bg-zinc-200 disabled:text-zinc-400">
                Approve
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
