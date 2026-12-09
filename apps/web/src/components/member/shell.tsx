"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon, type IconName } from "@/components/icon";
import type { MemberGym, MemberProfile } from "@gym/db";
import { switchGymAction } from "@/app/app/actions";
import { type GymLink, MemberStateProvider, useMember, useProfile } from "./state";
import { Sheet } from "./ui";

const tabs: { href: string; label: string; icon: IconName }[] = [
  { href: "/app", label: "Today", icon: "home" },
  { href: "/app/schedule", label: "Schedule", icon: "calendar" },
  { href: "/app/progress", label: "Progress", icon: "trophy" },
  { href: "/app/account", label: "Account", icon: "user" },
];

export function MemberShell({ gym, gyms, profiles, children }: { gym: MemberGym; gyms: GymLink[]; profiles: MemberProfile[]; children: React.ReactNode }) {
  return (
    <MemberStateProvider gym={gym} gyms={gyms} profiles={profiles}>
      <Frame>{children}</Frame>
    </MemberStateProvider>
  );
}

/** Frame without data, for the signed-in-but-not-a-member state. */
export function BareFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-zinc-200 sm:py-8">
      <div className="relative flex h-dvh w-full max-w-[420px] flex-col overflow-hidden bg-[#f4f4f2] text-zinc-900 sm:h-[min(860px,calc(100dvh-4rem))] sm:rounded-[2.75rem] sm:shadow-[0_30px_80px_-20px_rgba(0,0,0,.35)] sm:ring-1 sm:ring-black/5">
        <main className="flex-1 overflow-y-auto px-5 pb-10 pt-6">{children}</main>
      </div>
    </div>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const { dark, gym } = useMember();
  const path = usePathname();
  // Per-gym brand colour: overriding the theme variables recolours every brand-* class.
  const brand = gym.config.brandColor;
  const style = brand ? ({ "--color-brand-500": brand, "--color-brand-600": brand, "--color-brand-700": brand } as React.CSSProperties) : undefined;
  return (
    <div className={dark ? "dark" : ""} style={style}>
      {/* On desktop the app sits in a phone-sized frame; on a phone it fills the screen. */}
      <div className="flex min-h-dvh items-center justify-center bg-zinc-200 sm:py-8 dark:bg-black">
        <div
          id="member-app"
          className="relative flex h-dvh w-full max-w-[420px] flex-col overflow-hidden bg-[#f4f4f2] text-zinc-900 sm:h-[min(860px,calc(100dvh-4rem))] sm:rounded-[2.75rem] sm:shadow-[0_30px_80px_-20px_rgba(0,0,0,.35)] sm:ring-1 sm:ring-black/5 dark:bg-zinc-950 dark:text-zinc-50"
        >
          {/* Keyed by path so each tab opens at the top, like a native app. */}
          <main key={path} className="flex-1 overflow-y-auto px-5 pb-32 pt-6">{children}</main>
          <TabBar />
        </div>
      </div>
    </div>
  );
}

/** Big page title with the profile switcher on the right. Every member screen starts with this. */
export function PageHeader({ eyebrow, title }: { eyebrow?: string; title: string }) {
  return (
    <header className="mb-5 flex items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="text-[13px] font-semibold text-zinc-500 dark:text-zinc-400">{eyebrow}</p>}
        <h1 className="truncate text-[32px] font-extrabold leading-tight tracking-tight">{title}</h1>
      </div>
      <ProfileSwitcher />
    </header>
  );
}

function ProfileSwitcher() {
  const { setProfileId, profiles, gyms, gym } = useMember();
  const profile = useProfile();
  const [open, setOpen] = useState(false);
  const tone = (id: string) => profileTone(profiles, id);
  return (
    <>
      <button onClick={() => setOpen(true)} className="relative shrink-0 rounded-full active:scale-95" aria-label={`Switch profile, current: ${profile.firstName} ${profile.lastName}`} aria-haspopup="dialog">
        <Avatar initials={profile.initials} size="h-11 w-11 text-sm" tone={tone(profile.id)} />
        <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white shadow ring-2 ring-[#f4f4f2] dark:bg-zinc-800 dark:ring-zinc-950">
          <Icon name="down" className="h-3 w-3 text-zinc-600 dark:text-zinc-300" />
        </span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Who's training?">
        <ul className="space-y-2">
          {profiles.map((p) => {
            const active = p.id === profile.id;
            return (
              <li key={p.id}>
                <button
                  onClick={() => { setProfileId(p.id); setOpen(false); }}
                  className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left transition ${active ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700"}`}
                >
                  <Avatar initials={p.initials} size="h-10 w-10 text-sm" tone={tone(p.id)} />
                  <span className="flex-1">
                    <span className="block font-semibold">{p.firstName} {p.lastName}</span>
                    <span className={`block text-xs ${active ? "opacity-70" : "text-zinc-500 dark:text-zinc-400"}`}>{[p.age ? `Age ${p.age}` : "You", p.rank?.trackName].filter(Boolean).join(" · ")}</span>
                  </span>
                  {active && <Icon name="check" className="h-5 w-5" />}
                </button>
              </li>
            );
          })}
        </ul>
        {gyms.length > 1 && (
          <>
            <p className="mb-2 mt-6 text-sm font-bold text-zinc-400">Your gyms</p>
            <ul className="space-y-2">
              {gyms.map((g) => (
                <li key={g.slug}>
                  <form action={switchGymAction.bind(null, g.slug)}>
                    <button className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ${g.slug === gym.slug ? "ring-2 ring-zinc-900 dark:ring-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>
                      <GymMark name={g.name} />
                      <span className="flex-1 font-semibold">{g.name}</span>
                      {g.slug === gym.slug && <Icon name="check" className="h-5 w-5" />}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </>
        )}
      </Sheet>
    </>
  );
}

const tones = [
  "bg-gradient-to-br from-rose-400 to-brand-600",
  "bg-gradient-to-br from-sky-400 to-indigo-600",
  "bg-gradient-to-br from-amber-300 to-orange-600",
  "bg-gradient-to-br from-emerald-300 to-teal-600",
];

/** Stable avatar colour per family member, by their position in the household. */
export function profileTone(profiles: { id: string }[], id: string): number {
  return Math.max(0, profiles.findIndex((p) => p.id === id));
}

export function Avatar({ initials, size = "h-7 w-7 text-xs", tone }: { initials: string; size?: string; tone?: number }) {
  return (
    <span className={`flex ${size} items-center justify-center rounded-full font-bold text-white ${tone === undefined ? "bg-zinc-800" : tones[tone % tones.length]}`}>
      {initials}
    </span>
  );
}

/** Rounded square with a gym's initials, used until gyms upload a logo. */
export function GymMark({ name, size = "h-10 w-10 text-xs" }: { name: string; size?: string }) {
  const initials = name.split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w)).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return <span className={`flex ${size} shrink-0 items-center justify-center rounded-xl bg-brand-600 font-black text-white`}>{initials}</span>;
}

function TabBar() {
  const path = usePathname();
  return (
    <nav className="absolute inset-x-0 bottom-0 z-20 px-4 pb-5 pt-2" aria-label="Member app">
      <ul className="grid grid-cols-4 rounded-[1.75rem] bg-white/90 p-1.5 shadow-[0_8px_30px_-8px_rgba(0,0,0,.18)] ring-1 ring-black/5 backdrop-blur-xl dark:bg-zinc-900/90 dark:ring-white/10">
        {tabs.map((t) => {
          const active = t.href === "/app" ? path === "/app" : path.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-[1.25rem] py-2 text-[11px] font-semibold transition ${active ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"}`}
              >
                <Icon name={t.icon} className="h-[22px] w-[22px]" />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
