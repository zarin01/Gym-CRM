import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { CheckoutButton, CheckoutProvider } from "@/components/dash/checkout";
import { MobileNav, Sidebar } from "@/components/dash/sidebar";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <CheckoutProvider>
    <div className="flex min-h-screen bg-zinc-50">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex items-center gap-4 border-b border-zinc-200 bg-white/90 px-6 py-3 backdrop-blur">
          <label className="flex flex-1 items-center gap-2 rounded-lg bg-zinc-100 px-3 py-2 text-sm text-zinc-500 md:max-w-md">
            <Icon name="search" className="h-4 w-4" />
            <input placeholder="Search people, plans, classes…" className="w-full bg-transparent outline-none placeholder:text-zinc-400" />
            <kbd className="hidden rounded border border-zinc-300 px-1.5 text-[10px] sm:block">⌘K</kbd>
          </label>
          <div className="ml-auto flex items-center gap-2">
            <CheckoutButton />
            <Link href="/dashboard/desk" className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700">
              <Icon name="check" className="h-4 w-4" /> Front desk check-in
            </Link>
          </div>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white">OW</span>
        </header>
        <MobileNav />
        <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
      </div>
    </div>
    </CheckoutProvider>
  );
}
