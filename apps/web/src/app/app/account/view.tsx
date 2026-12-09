"use client";

import Link from "next/link";
import { useState } from "react";
import { signOut } from "@/app/(auth)/actions";
import { Icon, type IconName } from "@/components/icon";
import { Avatar, PageHeader } from "@/components/member/shell";
import { Card, SectionTitle, Sheet, Toggle } from "@/components/member/ui";
import type { MemberAccount } from "@gym/db";
import { money } from "@/components/member/format";
import { profileTone } from "@/components/member/shell";
import { useMember, useSelf } from "@/components/member/state";
import { memberAccount as mockShop } from "@/mock/data";

type SheetName = null | "card" | "hold" | "invoices" | "cancel";

/** Demo shop items until inventory is wired to the member app. */
function shopFor(type: string) {
  if (type === "fitness")
    return [
      { name: "Lifting Belt", detail: "S / M / L", price: "$65" },
      { name: "Knee Sleeves", detail: "Pair, 7mm", price: "$48" },
      { name: "Chalk Ball", detail: "Refillable", price: "$9" },
      { name: "Gym Tee", detail: "Unisex sizes", price: "$28" },
    ];
  if (type === "golf")
    return [
      { name: "Golf Glove", detail: "Left / right", price: "$22" },
      { name: "Pro V1 Dozen", detail: "White", price: "$55" },
      { name: "Range Card", detail: "10 buckets", price: "$80" },
      { name: "Club Polo", detail: "S to XXL", price: "$45" },
    ];
  return mockShop.shop.map((s) => (s.name.startsWith("3 Lions") ? { ...s, name: "Boxing Gloves" } : s));
}

/** Next billing date: the start date's day of month, in the coming month if it's passed. */
function nextCharge(startDate: string, now: Date): Date {
  const day = Number(startDate.slice(8, 10));
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day));
  if (d <= now) d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

const short = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(d);

export function AccountView({ account, now }: { account: MemberAccount; now: number }) {
  const { dark, toggleDark, gym, profiles } = useMember();
  const owner = useSelf();
  const [sheet, setSheet] = useState<SheetName>(null);
  const [notify, setNotify] = useState(true);
  const close = () => setSheet(null);
  const mine = account.memberships.find((m) => m.personId === owner.id) ?? account.memberships[0];
  const family = account.memberships.filter((m) => m.status !== "cancelled");
  const monthly = family.filter((m) => m.type === "recurring").reduce((sum, m) => sum + m.priceCents, 0);
  const next = mine ? nextCharge(mine.startDate, new Date(now)) : null;
  // Demo receipts until Stripe is wired up: last three monthly charges.
  const receipts = next && monthly ? [1, 2, 3].map((i) => { const d = new Date(next); d.setUTCMonth(d.getUTCMonth() - i); return { date: d, amount: monthly }; }) : [];
  const status = mine?.status ?? "none";
  const statusLabel: Record<string, [string, string]> = {
    active: ["Active", "bg-emerald-400/15 text-emerald-300"],
    on_hold: ["On hold", "bg-amber-400/15 text-amber-300"],
    pending_cancel: ["Cancelling", "bg-rose-400/15 text-rose-300"],
    cancelled: ["Cancelled", "bg-white/10 text-white/60"],
    none: ["No plan", "bg-white/10 text-white/60"],
  };
  const [label, tone] = statusLabel[status] ?? statusLabel.none!;

  return (
    <div>
      <PageHeader eyebrow={gym.name} title="Account" />

      {/* Who you are */}
      <div className="flex items-center gap-4 px-1">
        <Avatar initials={owner.initials} size="h-16 w-16 text-xl" tone={profileTone(profiles, owner.id)} />
        <div>
          <p className="text-xl font-extrabold tracking-tight">{owner.firstName} {owner.lastName}</p>
          {mine && <p className="text-sm text-zinc-500">Member since {new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", year: "numeric" }).format(new Date(`${mine.startDate}T12:00:00Z`))}</p>}
        </div>
      </div>

      {/* Membership, styled like a wallet pass */}
      <section className="relative mt-6 overflow-hidden rounded-[2rem] bg-gradient-to-br from-zinc-900 via-zinc-900 to-brand-700 p-6 text-white shadow-[0_20px_40px_-20px_rgba(0,0,0,.5)]">
        <div className="pointer-events-none absolute -bottom-24 -right-10 h-56 w-56 rounded-full bg-brand-500/30 blur-3xl" />
        <div className="relative">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white/60">Membership</span>
            <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${tone}`}>
              <span className="h-1.5 w-1.5 rounded-full bg-current" /> {label}
            </span>
          </div>
          <p className="mt-4 text-2xl font-extrabold tracking-tight">{mine?.planName ?? "No membership"}</p>
          <p className="text-sm text-white/60">
            {family.length > 1 ? `${family.length} plans on this account` : mine ? `${money(mine.priceCents)}${mine.interval ? ` / ${mine.interval}` : ""}` : "Ask the front desk about plans"}
          </p>
          <div className="mt-8 flex items-end justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-white/50">Next payment</p>
              <p className="mt-0.5 font-bold">{next && monthly ? `${money(monthly)} on ${short(next)}` : "Nothing due"}</p>
            </div>
            <p className="font-mono text-sm text-white/70">•••• 4242</p>
          </div>
        </div>
      </section>

      <div className="mt-3 grid grid-cols-3 gap-3">
        <QuickAction icon="card" label="Payment" onClick={() => setSheet("card")} />
        <QuickAction icon="pause" label="Pause" onClick={() => setSheet("hold")} />
        <QuickAction icon="receipt" label="Receipts" onClick={() => setSheet("invoices")} />
      </div>

      <SectionTitle>Family</SectionTitle>
      <Card className="!p-2">
        <ul>
          {profiles.map((p) => {
            const plan = account.memberships.find((m) => m.personId === p.id);
            return (
              <li key={p.id} className="flex items-center gap-3 rounded-2xl px-3 py-3">
                <Avatar initials={p.initials} size="h-11 w-11 text-sm" tone={profileTone(profiles, p.id)} />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{p.firstName}</p>
                  <p className="truncate text-sm text-zinc-500">{[p.isSelf ? "You" : p.age ? `Age ${p.age}` : null, plan?.planName].filter(Boolean).join(" · ")}</p>
                </div>
                <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <Icon name="check" className="h-3 w-3" /> Waiver
                </span>
              </li>
            );
          })}
        </ul>
      </Card>

      {gym.config.features.proShop && <SectionTitle action={<span className="text-sm text-zinc-500">Pick up at the desk</span>}>Pro shop</SectionTitle>}
      {gym.config.features.proShop && <div className="-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-2">
        {shopFor(gym.config.businessType).map((s, i) => (
          <Card key={s.name} className="w-[156px] shrink-0 snap-start !p-3">
            <div className={`flex h-24 items-center justify-center rounded-2xl ${["bg-rose-50 text-rose-400", "bg-sky-50 text-sky-400", "bg-amber-50 text-amber-500", "bg-emerald-50 text-emerald-500"][i % 4]} dark:bg-zinc-800 dark:text-zinc-400`}>
              <Icon name="bag" className="h-8 w-8" />
            </div>
            <p className="mt-3 truncate text-sm font-bold">{s.name}</p>
            <p className="truncate text-xs text-zinc-500">{s.detail}</p>
            <p className="mt-2 font-extrabold">{s.price}</p>
          </Card>
        ))}
      </div>}

      <SectionTitle>Settings</SectionTitle>
      <Card className="!p-2">
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          <Row icon="moon" label="Dark mode" right={<Toggle on={dark} onChange={toggleDark} label="Dark mode" />} />
          <Row icon="bell" label="Class reminders" right={<Toggle on={notify} onChange={() => setNotify((n) => !n)} label="Class reminders" />} />
          <Row icon="lock" label="Login & security" href="/account/security" />
          <Row icon="help" label="Contact the gym" />
        </ul>
      </Card>

      <form action={signOut} className="mt-3">
        <button className="flex w-full items-center justify-center gap-2 rounded-[1.75rem] bg-white py-4 font-bold text-brand-600 shadow-[0_1px_2px_rgba(0,0,0,.04)] dark:bg-zinc-900 dark:text-brand-500">
          <Icon name="logout" className="h-5 w-5" /> Sign out
        </button>
      </form>

      <button onClick={() => setSheet("cancel")} className="mt-6 w-full py-2 text-sm font-medium text-zinc-400">Cancel membership</button>

      <Sheet open={sheet === "card"} onClose={close} title="Payment method">
        <div className="flex items-center gap-4 rounded-2xl bg-zinc-100 p-4 dark:bg-zinc-800">
          <span className="flex h-10 w-14 items-center justify-center rounded-lg bg-zinc-900 text-xs font-black italic text-white">VISA</span>
          <div className="flex-1">
            <p className="font-bold">Visa •••• 4242</p>
            <p className="text-sm text-zinc-500">{profiles.length > 1 ? `Used for all ${profiles.length} members` : "Used for your membership"}</p>
          </div>
        </div>
        <button className="mt-4 w-full rounded-2xl bg-zinc-900 py-4 font-bold text-white dark:bg-white dark:text-zinc-900">Update card</button>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-zinc-500"><Icon name="lock" className="h-3.5 w-3.5" />Secured by Stripe. We never see your card number.</p>
      </Sheet>

      <HoldSheet open={sheet === "hold"} onClose={close} />

      <Sheet open={sheet === "invoices"} onClose={close} title="Receipts">
        {receipts.length === 0 && <p className="text-sm text-zinc-500">No charges yet.</p>}
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {receipts.map((r) => (
            <li key={r.date.toISOString()} className="flex items-center justify-between py-3.5">
              <div>
                <p className="font-bold">{money(r.amount)}</p>
                <p className="text-sm text-zinc-500">{short(r.date)}, {r.date.getUTCFullYear()}</p>
              </div>
              <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">Paid</span>
            </li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={sheet === "cancel"} onClose={close} title="Before you go">
        <p className="text-[15px] text-zinc-600 dark:text-zinc-300">Need a break instead? A pause keeps your spot and your progress, and billing stops while you&apos;re away.</p>
        <button onClick={() => setSheet("hold")} className="mt-5 w-full rounded-2xl bg-zinc-900 py-4 font-bold text-white dark:bg-white dark:text-zinc-900">Pause instead</button>
        <button className="mt-2 w-full rounded-2xl py-3 font-semibold text-brand-600 dark:text-brand-500">Continue to cancel</button>
      </Sheet>
    </div>
  );
}

function HoldSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [length, setLength] = useState("1 month");
  return (
    <Sheet open={open} onClose={onClose} title="Pause membership">
      <p className="text-[15px] text-zinc-600 dark:text-zinc-300">Billing stops while you&apos;re on hold. We&apos;ll remind you 3 days before it ends.</p>
      <div className="mt-5 grid grid-cols-3 gap-2">
        {["2 weeks", "1 month", "2 months"].map((d) => (
          <button key={d} onClick={() => setLength(d)} aria-pressed={length === d} className={`rounded-2xl py-3 text-sm font-bold transition ${length === d ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-zinc-100 dark:bg-zinc-800"}`}>
            {d}
          </button>
        ))}
      </div>
      <button className="mt-5 w-full rounded-2xl bg-brand-500 py-4 font-bold text-white">Request {length} pause</button>
    </Sheet>
  );
}

function QuickAction({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-2 rounded-[1.5rem] bg-white py-4 text-sm font-bold shadow-[0_1px_2px_rgba(0,0,0,.04),0_6px_24px_-12px_rgba(0,0,0,.12)] transition active:scale-95 dark:bg-zinc-900 dark:shadow-none">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800"><Icon name={icon} className="h-5 w-5" /></span>
      {label}
    </button>
  );
}

function Row({ icon, label, right, href }: { icon: IconName; label: string; right?: React.ReactNode; href?: string }) {
  const body = (
    <>
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800"><Icon name={icon} className="h-[18px] w-[18px]" /></span>
      <span className="flex-1 font-semibold">{label}</span>
      {right ?? <Icon name="chevron" className="h-5 w-5 text-zinc-300" />}
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className="flex items-center gap-3 px-3 py-3">{body}</Link>
      ) : (
        <div className="flex items-center gap-3 px-3 py-3">{body}</div>
      )}
    </li>
  );
}
