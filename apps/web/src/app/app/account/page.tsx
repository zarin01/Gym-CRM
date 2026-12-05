"use client";

import { useState } from "react";
import { Icon, type IconName } from "@/components/icon";
import { Avatar } from "@/components/member/shell";
import { Card, SectionTitle } from "@/components/member/ui";
import { household, memberAccount as acct } from "@/mock/data";

export default function AccountPage() {
  const [sheet, setSheet] = useState<null | "hold" | "card">(null);
  return (
    <div>
      <h1 className="px-1 text-2xl font-bold tracking-tight">Account</h1>

      <Card className="mt-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Membership</p>
            <p className="mt-1 font-semibold">{acct.plan}</p>
            <p className="text-sm text-zinc-500">{acct.price} · renews {acct.renews}</p>
          </div>
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">Active</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <ActionBtn icon="card" label="Update card" onClick={() => setSheet("card")} />
          <ActionBtn icon="pause" label="Request hold" onClick={() => setSheet("hold")} />
        </div>
        <p className="mt-3 text-xs text-zinc-500">{acct.card}</p>
      </Card>

      {sheet && (
        <Card className="animate-pop mt-3 border-brand-500/40">
          {sheet === "hold" ? (
            <>
              <p className="font-semibold">Pause your membership</p>
              <p className="mt-1 text-sm text-zinc-500">Billing stops while you&apos;re on hold. We&apos;ll remind you 3 days before it ends.</p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                {["2 weeks", "1 month", "2 months"].map((d) => <button key={d} className="rounded-xl border border-zinc-200 py-2 font-medium hover:border-brand-500 dark:border-zinc-700">{d}</button>)}
              </div>
            </>
          ) : (
            <>
              <p className="font-semibold">Update payment method</p>
              <p className="mt-1 text-sm text-zinc-500">Card entry is handled by Stripe. We never see or store your card number.</p>
            </>
          )}
          <button onClick={() => setSheet(null)} className="mt-3 text-sm font-medium text-zinc-500">Close</button>
        </Card>
      )}

      <SectionTitle>Family</SectionTitle>
      <Card className="!p-0">
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {household.profiles.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar initials={p.initials} size="h-9 w-9 text-sm" />
              <div className="flex-1">
                <p className="text-sm font-medium">{p.name}</p>
                <p className="text-xs text-zinc-500">{p.program}{p.age ? ` · age ${p.age}` : " · billing owner"}</p>
              </div>
              <span className="text-xs text-emerald-600 dark:text-emerald-400">Waiver signed</span>
            </li>
          ))}
        </ul>
      </Card>

      <SectionTitle>Shop · pick up at the desk</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        {acct.shop.map((s) => (
          <Card key={s.name} className="flex flex-col">
            <div className="mb-3 flex h-16 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-400 dark:bg-zinc-800"><Icon name="bag" className="h-7 w-7" /></div>
            <p className="text-sm font-semibold">{s.name}</p>
            <p className="text-xs text-zinc-500">{s.detail}</p>
            <p className="mt-2 text-sm font-bold">{s.price}</p>
          </Card>
        ))}
      </div>

      <SectionTitle>Invoices</SectionTitle>
      <Card className="!p-0">
        <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
          {acct.invoices.map((inv) => (
            <li key={inv.date} className="flex justify-between px-4 py-3"><span>{inv.date}</span><span className="text-zinc-500">{inv.amount} · {inv.status}</span></li>
          ))}
        </ul>
      </Card>

      <button className="mt-6 w-full py-3 text-sm text-zinc-500">Cancel membership</button>
    </div>
  );
}

function ActionBtn({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center justify-center gap-2 rounded-2xl bg-zinc-100 py-3 text-sm font-medium dark:bg-zinc-800">
      <Icon name={icon} className="h-4 w-4" />{label}
    </button>
  );
}
