"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon, type IconName } from "@/components/icon";
import { gym, household } from "@/mock/data";
import { MemberStateProvider, useMember, useProfile } from "./state";

const tabs: { href: string; label: string; icon: IconName }[] = [
  { href: "/app", label: "Today", icon: "home" },
  { href: "/app/schedule", label: "Schedule", icon: "calendar" },
  { href: "/app/progress", label: "Progress", icon: "trophy" },
  { href: "/app/account", label: "Account", icon: "user" },
];

export function MemberShell({ children }: { children: React.ReactNode }) {
  return (
    <MemberStateProvider>
      <Frame>{children}</Frame>
    </MemberStateProvider>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const { dark } = useMember();
  return (
    <div className={dark ? "dark" : ""}>
      {/* On desktop the app sits in a phone-sized frame; on a phone it fills the screen. */}
      <div className="flex min-h-dvh items-center justify-center bg-zinc-200 sm:py-8 dark:bg-zinc-900">
        <div className="relative flex h-dvh w-full max-w-[420px] flex-col overflow-hidden bg-zinc-50 text-zinc-900 sm:h-[min(860px,calc(100dvh-4rem))] sm:rounded-[2.5rem] sm:border-8 sm:border-zinc-950 sm:shadow-2xl dark:bg-zinc-950 dark:text-zinc-100">
          <Header />
          <main className="flex-1 overflow-y-auto px-4 pb-28 pt-2">{children}</main>
          <TabBar />
        </div>
      </div>
    </div>
  );
}

function Header() {
  const { setProfileId, dark, toggleDark } = useMember();
  const profile = useProfile();
  const [open, setOpen] = useState(false);
  return (
    <header className="relative z-30 flex shrink-0 items-center justify-between bg-zinc-50/90 px-4 pb-3 pt-4 backdrop-blur dark:bg-zinc-950/90">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-sm font-black text-gold-400">3L</div>
        <span className="font-semibold">{gym.short}</span>
      </div>
      <div className="flex items-center gap-2">
        <button onClick={toggleDark} className="rounded-full p-2 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800" aria-label="Toggle dark mode">
          <Icon name={dark ? "sun" : "moon"} className="h-5 w-5" />
        </button>
        <div className="relative">
          <button
            onClick={() => setOpen((o) => !o)}
            className="flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white py-1 pl-1 pr-2.5 text-sm font-medium dark:border-zinc-800 dark:bg-zinc-900"
            aria-haspopup="menu"
            aria-expanded={open}
          >
            <Avatar initials={profile.initials} />
            {profile.name.split(" ")[0]}
            <Icon name="down" className="h-4 w-4 text-zinc-400" />
          </button>
          {open && (
            <div role="menu" className="animate-pop absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-1 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
              <p className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-zinc-400">Switch profile</p>
              {household.profiles.map((p) => (
                <button
                  key={p.id}
                  role="menuitem"
                  onClick={() => { setProfileId(p.id); setOpen(false); }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 ${p.id === profile.id ? "font-semibold" : ""}`}
                >
                  <Avatar initials={p.initials} />
                  <span className="flex-1">{p.name}{p.age ? <span className="text-zinc-400"> · {p.age}</span> : null}</span>
                  {p.id === profile.id && <Icon name="check" className="h-4 w-4 text-brand-500" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export function Avatar({ initials, size = "h-7 w-7 text-xs" }: { initials: string; size?: string }) {
  return <span className={`flex ${size} items-center justify-center rounded-full bg-zinc-900 font-semibold text-white dark:bg-zinc-700`}>{initials}</span>;
}

function TabBar() {
  const path = usePathname();
  return (
    <nav className="absolute inset-x-0 bottom-0 z-20 border-t border-zinc-200 bg-white/95 pb-5 pt-2 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
      <ul className="grid grid-cols-4">
        {tabs.map((t) => {
          const active = t.href === "/app" ? path === "/app" : path.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link href={t.href} className={`flex flex-col items-center gap-1 py-1 text-[11px] font-medium ${active ? "text-brand-600 dark:text-brand-500" : "text-zinc-400"}`}>
                <Icon name={t.icon} className="h-6 w-6" />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
