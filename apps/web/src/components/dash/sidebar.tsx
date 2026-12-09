"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icon";
import { useCheckout } from "./checkout";

export const nav: { href: string; label: string; icon: IconName }[] = [
  { href: "/dashboard", label: "Home", icon: "home" },
  { href: "/dashboard/desk", label: "Front desk", icon: "check" },
  { href: "/dashboard/people", label: "People", icon: "users" },
  { href: "/dashboard/schedule", label: "Schedule", icon: "calendar" },
  { href: "/dashboard/billing", label: "Billing", icon: "card" },
  { href: "/dashboard/leads", label: "Leads", icon: "funnel" },
  { href: "/dashboard/ranks", label: "Ranks", icon: "trophy" },
  { href: "/dashboard/payroll", label: "Payroll", icon: "wallet" },
  { href: "/dashboard/marketing", label: "Marketing", icon: "megaphone" },
  { href: "/dashboard/reports", label: "Reports", icon: "chart" },
  { href: "/dashboard/inventory", label: "Inventory", icon: "box" },
];

const footer: typeof nav = [
  { href: "/dashboard/settings", label: "Settings", icon: "settings" },
  { href: "/dashboard/help", label: "Help · talk to a human", icon: "help" },
];

export function Sidebar() {
  const path = usePathname();
  const { open } = useCheckout();
  const item = (n: (typeof nav)[number]) => {
    const active = n.href === "/dashboard" ? path === n.href : path.startsWith(n.href);
    return (
      <li key={n.href}>
        <Link href={n.href} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${active ? "bg-white/10 text-white" : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"}`}>
          <Icon name={n.icon} className="h-[18px] w-[18px]" />
          {n.label}
        </Link>
      </li>
    );
  };
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-zinc-950 px-3 py-5 lg:flex">
      <Link href="/dashboard" className="mb-6 flex items-center gap-2.5 px-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-sm font-black text-gold-400">3L</span>
        <span>
          <span className="block text-sm font-semibold text-white">3 Lions Muay Thai</span>
          <span className="block text-xs text-zinc-500">Main gym</span>
        </span>
      </Link>
      <button onClick={() => open()} className="mb-4 flex items-center gap-3 rounded-lg bg-brand-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
        <Icon name="bag" className="h-[18px] w-[18px]" /> Checkout
        <kbd className="ml-auto rounded bg-white/15 px-1.5 text-[10px]">C</kbd>
      </button>
      <ul className="space-y-0.5">{nav.map(item)}</ul>
      <ul className="mt-auto space-y-0.5 border-t border-white/10 pt-4">{footer.map(item)}</ul>
    </aside>
  );
}

/** Compact nav for tablets at the front desk. */
export function MobileNav() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-zinc-200 bg-white px-3 py-2 lg:hidden">
      {[...nav, ...footer.slice(0, 1)].map((n) => {
        const active = n.href === "/dashboard" ? path === n.href : path.startsWith(n.href);
        return (
          <Link key={n.href} href={n.href} className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${active ? "bg-zinc-900 text-white" : "text-zinc-600"}`}>{n.label}</Link>
        );
      })}
    </nav>
  );
}
